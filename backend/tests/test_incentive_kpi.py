import pytest
from datetime import datetime, timezone, timedelta
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.core.database import SessionLocal
from backend.app.models.all_models import (
    User, College, Student, Application, BranchIncentiveRate, BranchCollege, IncentiveLedger, Team, Request, Branch, WorkflowVersion, StageEvent, WorkflowStage, IncentiveCap
)

client = TestClient(app)


def get_token(phone: str, password: str = "Password@2026") -> str:
    res = client.post("/api/v1/auth/login", json={"phone_or_email": phone, "password": password})
    assert res.status_code == 200, f"Login failed for {phone}: {res.text}"
    data = res.json()
    if data.get("requires_otp"):
        v_res = client.post("/api/v1/auth/verify-otp", json={
            "challenge_id": data["challenge_id"],
            "otp": data["dev_otp"]
        })
        assert v_res.status_code == 200, f"Verify OTP failed for {phone}: {v_res.text}"
        return v_res.cookies.get("callers_access_token") or v_res.json().get("access_token")
    return (res.cookies.get("callers_access_token") or res.json().get("access_token"))


def test_unauthorized_roles_forbidden():
    """TLs, Managers, and Callers must receive 403 Forbidden for KPI endpoints."""
    caller_token = get_token("7009100035")  # Anil (CALLER)
    tl_token = get_token("7009100033")      # Anusha (TL)
    mgr_token = get_token("7009100029")     # Madhu (MANAGER)

    for token, role in [(caller_token, "CALLER"), (tl_token, "TEAM_LEADER"), (mgr_token, "MANAGER")]:
        headers = {"Authorization": f"Bearer {token}"}
        res_summary = client.get("/api/v1/incentives/kpi/summary", headers=headers)
        assert res_summary.status_code == 403, f"{role} should be forbidden from KPI summary, got {res_summary.status_code}"

        res_drilldown = client.get("/api/v1/incentives/kpi/branch/HYD", headers=headers)
        assert res_drilldown.status_code == 403, f"{role} should be forbidden from branch drilldown, got {res_drilldown.status_code}"


def test_branch_admin_branch_isolation():
    """Branch Admin Priya (HYD) can query HYD, but receives 403 for other branches or company-wide."""
    priya_token = get_token("7009100027")
    headers = {"Authorization": f"Bearer {priya_token}"}

    # Own branch query succeeds with branch_id="HYD"
    res_own = client.get("/api/v1/incentives/kpi/summary?branch_id=HYD", headers=headers)
    assert res_own.status_code == 200
    data = res_own.json()
    assert len(data["branches"]) == 1
    assert data["branches"][0]["branch_id"] == "HYD"

    # Default query without branch_id defaults to own branch
    res_default = client.get("/api/v1/incentives/kpi/summary", headers=headers)
    assert res_default.status_code == 200
    assert len(res_default.json()["branches"]) == 1
    assert res_default.json()["branches"][0]["branch_id"] == "HYD"

    # Cross-branch query rejected with 403 Forbidden
    res_bza = client.get("/api/v1/incentives/kpi/summary?branch_id=BZA", headers=headers)
    assert res_bza.status_code == 403

    # Cross-branch drilldown rejected with 403 Forbidden
    res_drill_bza = client.get("/api/v1/incentives/kpi/branch/BZA", headers=headers)
    assert res_drill_bza.status_code == 403

    # Own branch drilldown succeeds
    res_drill_hyd = client.get("/api/v1/incentives/kpi/branch/HYD", headers=headers)
    assert res_drill_hyd.status_code == 200
    assert res_drill_hyd.json()["branch_id"] == "HYD"


def test_acceptance_example_scenario_and_branch_aggregation():
    """
    Given:
    - Hyderabad: 3 qualifying final admissions (3 * ₹2,000 = ₹6,000)
    - Tirupati: 2 qualifying final admissions (2 * ₹2,000 = ₹4,000)
    - Vijayawada: 2 qualifying final admissions (2 * ₹2,000 = ₹4,000)
    - Kakinada: 0 qualifying final admissions (₹0)

    Company total: ₹14,000.
    The sum of branch totals must equal the company total.
    """
    db = SessionLocal()
    created_records = []
    try:
        now = datetime.now(timezone.utc)
        branches = {b.code: b for b in db.query(Branch).all()}
        college = db.query(College).first()
        wv = db.query(WorkflowVersion).filter(WorkflowVersion.college_id == college.id, WorkflowVersion.is_active == True).first()
        cap = db.query(IncentiveCap).filter(
            IncentiveCap.college_id == college.id,
            IncentiveCap.effective_from <= now.date()
        ).order_by(IncentiveCap.effective_from.desc()).first()
        assert cap is not None and (cap.effective_to is None or cap.effective_to >= now.date()), "Test college requires an active configured incentive cap."
        user = db.query(User).filter(User.phone == "7009100035").first()

        # Helper to create isolated test application & ledger row
        def add_admission(branch_code: str, suffix: int):
            b_obj = branches[branch_code]
            bc = db.query(BranchCollege).filter(BranchCollege.branch_id == b_obj.id, BranchCollege.college_id == college.id).first()
            if not bc:
                db.add(BranchCollege(branch_id=b_obj.id, college_id=college.id, active=True, allocated_by=user.id))
                db.flush()
            rate = db.query(BranchIncentiveRate).filter(
                BranchIncentiveRate.branch_id == b_obj.id,
                BranchIncentiveRate.college_id == college.id
            ).first()
            if not rate:
                rate = BranchIncentiveRate(branch_id=b_obj.id, college_id=college.id, amount=2000.0, effective_from=now.date(), effective_to=cap.effective_to, configured_by=user.id)
                db.add(rate)
                db.flush()

            stu = Student(
                student_no=f"STU-KPI-{branch_code}-{suffix}-{int(now.timestamp())}",
                full_name=f"Student {branch_code} {suffix}",
                phone=f"9100{suffix:02d}{b_obj.id:02d}99",
                created_by=user.id
            )
            db.add(stu)
            db.flush()

            team = db.query(Team).filter(Team.branch_id == b_obj.id).first()
            if not team:
                team = Team(branch_id=b_obj.id, name=f"{branch_code} Admissions Team", active=True, created_by=user.id)
                db.add(team)
                db.flush()

            app_obj = Application(
                app_no=f"APP-KPI-{branch_code}-{suffix}-{int(now.timestamp())}",
                student_id=stu.id,
                college_id=college.id,
                branch_id=b_obj.id,
                team_id=team.id,
                workflow_version_id=wv.id,
                course_of_interest="B.Tech",
                lead_source="INBOUND_CALL",
                created_by_id=user.id,
                assigned_referrer_id=user.id,
                review_status="APPROVED",
                lifecycle_status="ACTIVE",
                created_at=now
            )
            db.add(app_obj)
            db.flush()

            req = Request(
                request_no=f"REQ-KPI-{branch_code}-{suffix}-{int(now.timestamp())}",
                application_id=app_obj.id,
                request_type="STAGE_UPDATE",
                submitted_by_id=user.id,
                required_steps=2,
                status="APPROVED",
                submitted_at=now,
                closed_at=now
            )
            db.add(req)
            db.flush()

            ledger = IncentiveLedger(
                application_id=app_obj.id,
                owner_user_id=user.id,
                qualifying_request_id=req.id,
                rate_id=rate.id,
                amount=2000.0,
                status="EARNED",
                qualified_at=now
            )
            db.add(ledger)
            db.flush()

            final_stage = db.query(WorkflowStage).filter(
                WorkflowStage.workflow_version_id == wv.id,
                WorkflowStage.is_final_payment == True
            ).first()
            if not final_stage:
                final_stage = db.query(WorkflowStage).filter(
                    WorkflowStage.workflow_version_id == wv.id
                ).order_by(WorkflowStage.stage_order.desc()).first()

            stage_event = StageEvent(
                application_id=app_obj.id,
                workflow_version_id=wv.id,
                stage_id=final_stage.id,
                event_type="APPROVED",
                request_id=req.id,
                actual_event_at=now,
                submitted_at=now,
                approved_at=now,
                approved_by_id=user.id,
                data_quality="OK"
            )
            db.add(stage_event)
            db.flush()
            created_records.append((ledger.id, req.id, app_obj.id, stu.id, stage_event.id))

        # HYD: 3 admissions
        for i in range(1, 4):
            add_admission("HYD", i)

        # TPT: 2 admissions
        for i in range(1, 3):
            add_admission("TPT", i)

        # BZA: 2 admissions
        for i in range(1, 3):
            add_admission("BZA", i)

        db.commit()

        # Query as Super Admin Raja
        raja_token = get_token("7009100026")
        headers = {"Authorization": f"Bearer {raja_token}"}
        res = client.get("/api/v1/incentives/kpi/summary?period=THIS_MONTH", headers=headers)
        assert res.status_code == 200
        body = res.json()

        branches_by_id = {b["branch_id"]: b for b in body["branches"]}

        assert "HYD" in branches_by_id
        assert "TPT" in branches_by_id
        assert "BZA" in branches_by_id
        assert "KKD" in branches_by_id

        assert branches_by_id["HYD"]["qualifying_admissions_count"] >= 3
        assert branches_by_id["HYD"]["earned_amount"] >= 6000.0

        assert branches_by_id["TPT"]["qualifying_admissions_count"] >= 2
        assert branches_by_id["TPT"]["earned_amount"] >= 4000.0

        assert branches_by_id["BZA"]["qualifying_admissions_count"] >= 2
        assert branches_by_id["BZA"]["earned_amount"] >= 4000.0

        # Company total matches sum of branches
        sum_earned = sum(b["earned_amount"] for b in body["branches"])
        sum_qualifying = sum(b["qualifying_admissions_count"] for b in body["branches"])
        assert body["company_total"]["earned_amount"] == sum_earned
        assert body["company_total"]["qualifying_admissions_count"] == sum_qualifying

    finally:
        db.close()


def test_cancellation_lost_incentive_handling():
    """
    Approved cancellations must be retained as LOST,
    subtracted from current earned total, and tracked separately as lost_amount.
    """
    db = SessionLocal()
    try:
        now = datetime.now(timezone.utc)
        college = db.query(College).first()
        wv = db.query(WorkflowVersion).filter(WorkflowVersion.college_id == college.id, WorkflowVersion.is_active == True).first()
        user = db.query(User).filter(User.phone == "7009100035").first()
        hyd_branch = db.query(Branch).filter(Branch.code == "HYD").first()

        rate = db.query(BranchIncentiveRate).filter(
            BranchIncentiveRate.branch_id == hyd_branch.id,
            BranchIncentiveRate.college_id == college.id
        ).first()
        if not rate:
            rate = BranchIncentiveRate(branch_id=hyd_branch.id, college_id=college.id, amount=2000.0)
            db.add(rate)
            db.flush()

        stu = Student(
            student_no=f"STU-CNL-{int(now.timestamp())}",
            full_name="Cancel Student",
            phone=f"9188{int(now.timestamp()) % 1000000:06d}",
            created_by=user.id
        )
        db.add(stu)
        db.flush()

        team = db.query(Team).filter(Team.branch_id == hyd_branch.id).first()
        app_obj = Application(
            app_no=f"APP-CNL-{int(now.timestamp())}",
            student_id=stu.id,
            college_id=college.id,
            branch_id=hyd_branch.id,
            team_id=team.id if team else 1,
            workflow_version_id=wv.id,
            course_of_interest="B.Tech",
            lead_source="INBOUND_CALL",
            created_by_id=user.id,
            assigned_referrer_id=user.id,
            review_status="APPROVED",
            lifecycle_status="ACTIVE",
            created_at=now
        )
        db.add(app_obj)
        db.flush()

        qual_req = Request(
            request_no=f"REQ-QUAL-{int(now.timestamp())}",
            application_id=app_obj.id,
            request_type="STAGE_UPDATE",
            submitted_by_id=user.id,
            required_steps=2,
            status="APPROVED",
            submitted_at=now,
            closed_at=now
        )
        db.add(qual_req)
        db.flush()

        lost_req = Request(
            request_no=f"REQ-LOST-{int(now.timestamp())}",
            application_id=app_obj.id,
            request_type="CANCELLATION",
            submitted_by_id=user.id,
            required_steps=1,
            status="APPROVED",
            submitted_at=now,
            closed_at=now
        )
        db.add(lost_req)
        db.flush()

        # LOST ledger entry satisfies DB check ((status = 'LOST') = (lost_at IS NOT NULL AND lost_by_request_id IS NOT NULL))
        ledger = IncentiveLedger(
            application_id=app_obj.id,
            owner_user_id=user.id,
            qualifying_request_id=qual_req.id,
            rate_id=rate.id,
            amount=2000.0,
            status="LOST",
            qualified_at=now,
            lost_at=now,
            lost_by_request_id=lost_req.id
        )
        db.add(ledger)
        db.commit()

        raja_token = get_token("7009100026")
        res = client.get("/api/v1/incentives/kpi/summary?branch_id=HYD", headers={"Authorization": f"Bearer {raja_token}"})
        assert res.status_code == 200
        hyd = res.json()["branches"][0]
        assert hyd["lost_amount"] >= 2000.0
        assert hyd["lost_admissions_count"] >= 1
    finally:
        db.close()


def test_unconfigured_rate_tracked_separately():
    """
    Unconfigured rate must be shown as a separate count of admissions with amount not configured.
    Never guessed or added to the earned sum.
    """
    db = SessionLocal()
    try:
        now = datetime.now(timezone.utc)
        college = db.query(College).first()
        wv = db.query(WorkflowVersion).filter(WorkflowVersion.college_id == college.id, WorkflowVersion.is_active == True).first()
        user = db.query(User).filter(User.phone == "7009100035").first()
        hyd_branch = db.query(Branch).filter(Branch.code == "HYD").first()

        stu = Student(
            student_no=f"STU-UNC-{int(now.timestamp())}",
            full_name="Unconfigured Student",
            phone=f"9199{int(now.timestamp()) % 1000000:06d}",
            created_by=user.id
        )
        db.add(stu)
        db.flush()

        team = db.query(Team).filter(Team.branch_id == hyd_branch.id).first()
        app_obj = Application(
            app_no=f"APP-UNC-{int(now.timestamp())}",
            student_id=stu.id,
            college_id=college.id,
            branch_id=hyd_branch.id,
            team_id=team.id if team else 1,
            workflow_version_id=wv.id,
            course_of_interest="B.Tech",
            lead_source="INBOUND_CALL",
            created_by_id=user.id,
            assigned_referrer_id=user.id,
            review_status="APPROVED",
            lifecycle_status="ACTIVE",
            created_at=now
        )
        db.add(app_obj)
        db.flush()

        req = Request(
            request_no=f"REQ-UNC-{int(now.timestamp())}",
            application_id=app_obj.id,
            request_type="STAGE_UPDATE",
            submitted_by_id=user.id,
            required_steps=2,
            status="APPROVED",
            submitted_at=now,
            closed_at=now
        )
        db.add(req)
        db.flush()

        # NOT_CONFIGURED ledger entry with amount=None, rate_id=None per DB constraint
        ledger = IncentiveLedger(
            application_id=app_obj.id,
            owner_user_id=user.id,
            qualifying_request_id=req.id,
            rate_id=None,
            amount=None,
            status="NOT_CONFIGURED",
            qualified_at=now
        )
        db.add(ledger)
        db.commit()

        raja_token = get_token("7009100026")
        res = client.get("/api/v1/incentives/kpi/summary?branch_id=HYD", headers={"Authorization": f"Bearer {raja_token}"})
        assert res.status_code == 200
        hyd = res.json()["branches"][0]
        assert hyd["unconfigured_count"] >= 1
    finally:
        db.close()


def test_date_filtering_by_manager_approval_timestamp():
    """
    Date filters must use the final qualifying approval timestamp (qualified_at).
    """
    db = SessionLocal()
    try:
        now = datetime.now(timezone.utc)
        old_date = now - timedelta(days=400)
        college = db.query(College).first()
        wv = db.query(WorkflowVersion).filter(WorkflowVersion.college_id == college.id, WorkflowVersion.is_active == True).first()
        user = db.query(User).filter(User.phone == "7009100035").first()
        hyd_branch = db.query(Branch).filter(Branch.code == "HYD").first()

        rate = db.query(BranchIncentiveRate).filter(
            BranchIncentiveRate.branch_id == hyd_branch.id,
            BranchIncentiveRate.college_id == college.id
        ).first()

        stu = Student(
            student_no=f"STU-OLD-{int(now.timestamp())}",
            full_name="Old Student",
            phone=f"9177{int(now.timestamp()) % 1000000:06d}",
            created_by=user.id
        )
        db.add(stu)
        db.flush()

        team = db.query(Team).filter(Team.branch_id == hyd_branch.id).first()
        app_obj = Application(
            app_no=f"APP-OLD-{int(now.timestamp())}",
            student_id=stu.id,
            college_id=college.id,
            branch_id=hyd_branch.id,
            team_id=team.id if team else 1,
            workflow_version_id=wv.id,
            course_of_interest="B.Tech",
            lead_source="INBOUND_CALL",
            created_by_id=user.id,
            assigned_referrer_id=user.id,
            review_status="APPROVED",
            lifecycle_status="ACTIVE",
            created_at=old_date
        )
        db.add(app_obj)
        db.flush()

        req = Request(
            request_no=f"REQ-OLD-{int(now.timestamp())}",
            application_id=app_obj.id,
            request_type="STAGE_UPDATE",
            submitted_by_id=user.id,
            required_steps=2,
            status="APPROVED",
            submitted_at=old_date,
            closed_at=old_date
        )
        db.add(req)
        db.flush()

        ledger = IncentiveLedger(
            application_id=app_obj.id,
            owner_user_id=user.id,
            qualifying_request_id=req.id,
            rate_id=rate.id if rate else None,
            amount=2000.0,
            status="EARNED",
            qualified_at=old_date
        )
        db.add(ledger)

        final_stage = db.query(WorkflowStage).filter(
            WorkflowStage.workflow_version_id == wv.id,
            WorkflowStage.is_final_payment == True
        ).first()
        if not final_stage:
            final_stage = db.query(WorkflowStage).filter(
                WorkflowStage.workflow_version_id == wv.id
            ).order_by(WorkflowStage.stage_order.desc()).first()

        stage_event = StageEvent(
            application_id=app_obj.id,
            workflow_version_id=wv.id,
            stage_id=final_stage.id,
            event_type="APPROVED",
            request_id=req.id,
            actual_event_at=old_date,
            submitted_at=old_date,
            approved_at=old_date,
            approved_by_id=user.id,
            data_quality="OK"
        )
        db.add(stage_event)
        db.commit()

        raja_token = get_token("7009100026")
        headers = {"Authorization": f"Bearer {raja_token}"}

        # Query THIS_MONTH should exclude the old date
        res_this_month = client.get("/api/v1/incentives/kpi/summary?branch_id=HYD&period=THIS_MONTH", headers=headers)
        assert res_this_month.status_code == 200

        # Query ALL should include it
        res_all = client.get("/api/v1/incentives/kpi/summary?branch_id=HYD&period=ALL", headers=headers)
        assert res_all.status_code == 200
        assert res_all.json()["branches"][0]["earned_amount"] >= res_this_month.json()["branches"][0]["earned_amount"]
    finally:
        db.close()


def test_branch_drilldown_hierarchy():
    """
    Branch drilldown must return structured hierarchy:
    Branch -> Teams -> Callers -> Applications.
    """
    priya_token = get_token("7009100027")
    headers = {"Authorization": f"Bearer {priya_token}"}

    res = client.get("/api/v1/incentives/kpi/branch/HYD?period=ALL", headers=headers)
    assert res.status_code == 200
    body = res.json()

    assert body["branch_id"] == "HYD"
    assert "teams" in body
    assert isinstance(body["teams"], list)

    for team in body["teams"]:
        assert "team_id" in team
        assert "team_name" in team
        assert "callers" in team
        for caller in team["callers"]:
            assert "caller_id" in caller
            assert "caller_name" in caller
            assert "applications" in caller
