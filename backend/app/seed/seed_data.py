import os
from secrets import token_urlsafe
from datetime import datetime, date, timezone
from sqlalchemy.orm import Session
from sqlalchemy import text
from backend.app.core.security import hash_password
from backend.app.models.all_models import (
    Role,
    Branch,
    User,
    College,
    BranchCollege,
    Team,
    AdminTeamAccess,
    TeamLeadership,
    TeamMembership,
    WorkflowVersion,
    WorkflowStage,
    IncentiveCap,
    BranchIncentiveRate,
    Student,
    Application,
    Request,
    utc_now,
)

LOCAL_DEV_PASSWORD = os.environ.get("ERP_SYNTHETIC_SEED_PASSWORD") or token_urlsafe(24)


def seed_database(db: Session):
    """
    Populates the PostgreSQL database with seed roles, branches, colleges,
    workflows, teams, and initial enterprise personas for local development and testing.
    Idempotent: guarantees canonical org structure on every run.
    """
    from backend.app.core.config import settings

    if settings.normalized_environment not in {"development", "test"}:
        raise RuntimeError("Demo seeding is unavailable outside development and test.")
    dev_pw_hash = hash_password(LOCAL_DEV_PASSWORD)
    now = datetime.now(timezone.utc)

    # 1. Seed Roles
    roles_data = [
        ("SUPER_ADMIN", "Super Admin", 1),
        ("BRANCH_ADMIN", "Branch Admin", 2),
        ("MANAGER", "Manager", 3),
        ("TEAM_LEADER", "Team Leader", 4),
        ("CALLER", "Caller", 5),
    ]
    for code, name, rank in roles_data:
        if not db.query(Role).filter(Role.code == code).first():
            db.add(Role(code=code, name=name, rank=rank))
    db.commit()

    # 2. Seed Branches
    branches_data = [
        ("HYD", "Hyderabad Branch (HQ)", "Hyderabad", "Telangana"),
        ("BZA", "Vijayawada Branch", "Vijayawada", "Andhra Pradesh"),
        ("KKD", "Kakinada Branch", "Kakinada", "Andhra Pradesh"),
        ("TPT", "Tirupati Branch", "Tirupati", "Andhra Pradesh"),
    ]
    for code, name, city, state in branches_data:
        if not db.query(Branch).filter(Branch.code == code).first():
            db.add(Branch(code=code, name=name, city=city, state=state, active=True))
    db.commit()

    hyd_branch = db.query(Branch).filter(Branch.code == "HYD").first()
    bza_branch = db.query(Branch).filter(Branch.code == "BZA").first()

    # 3. Seed Colleges
    colleges_data = [
        ("MRU", "Malla Reddy University", "Hyderabad", "Telangana"),
        ("NIAT", "National Institute of Applied Technology", "Hyderabad", "Telangana"),
        ("KL", "KL University", "Vijayawada", "Andhra Pradesh"),
        ("GITAM", "GITAM University", "Visakhapatnam", "Andhra Pradesh"),
    ]
    for code, name, loc, state in colleges_data:
        if not db.query(College).filter(College.code == code).first():
            db.add(College(code=code, name=name, location=loc, state=state, active=True))
    db.commit()

    mru_college = db.query(College).filter(College.code == "MRU").first()
    niat_college = db.query(College).filter(College.code == "NIAT").first()

    # 4. Canonical Personas
    # (a) Super Admin (Raja)
    raja = db.query(User).filter(User.phone == "7009100026").first()
    if not raja:
        raja = User(
            employee_code="EMP-SA-001",
            full_name="QA Person 066",
            phone="7009100026",
            email="qa-contact-060@example.invalid",
            password_hash=dev_pw_hash,
            role_code="SUPER_ADMIN",
            home_branch_id=None,
            designation="Founder & Super Admin",
            active=True,
            must_change_password=False,
        )
        db.add(raja)
        db.commit()

    # (b) Branch Admins: Priya (Team 1 & 2) and Madan (Team 3)
    priya = db.query(User).filter(User.phone == "7009100027").first()
    if not priya:
        priya = User(
            employee_code="EMP-BA-001",
            full_name="QA Person 062",
            phone="7009100027",
            email="qa-contact-058@example.invalid",
            password_hash=dev_pw_hash,
            role_code="BRANCH_ADMIN",
            home_branch_id=hyd_branch.id,
            designation="Branch Administrator - Hyderabad",
            active=True,
            must_change_password=False,
        )
        db.add(priya)
        db.commit()

    madan = db.query(User).filter(User.phone == "7009100064").first()
    if not madan:
        madan = User(
            employee_code="EMP-BA-002",
            full_name="QA Person 038",
            phone="7009100064",
            email="qa-contact-038@example.invalid",
            password_hash=dev_pw_hash,
            role_code="BRANCH_ADMIN",
            home_branch_id=hyd_branch.id,
            designation="Branch Administrator - Hyderabad (Madan Scope)",
            active=True,
            must_change_password=False,
        )
        db.add(madan)
        db.commit()

    # (c) Managers: Madhu (Priya's teams) and Suresh (Madan's team)
    madhu = db.query(User).filter(User.phone == "7009100029").first()
    if not madhu:
        madhu = User(
            employee_code="EMP-MGR-001",
            full_name="QA Person 039",
            phone="7009100029",
            email="qa-contact-039@example.invalid",
            password_hash=dev_pw_hash,
            role_code="MANAGER",
            home_branch_id=hyd_branch.id,
            designation="Senior Admissions Manager",
            active=True,
            must_change_password=False,
        )
        db.add(madhu)
        db.commit()

    suresh = db.query(User).filter(User.phone == "7009100043").first()
    if not suresh:
        suresh = User(
            employee_code="EMP-MGR-002",
            full_name="QA Person 095",
            phone="7009100043",
            email="qa-contact-082@example.invalid",
            password_hash=dev_pw_hash,
            role_code="MANAGER",
            home_branch_id=hyd_branch.id,
            designation="Admissions Manager - Madan Scope",
            active=True,
            must_change_password=False,
        )
        db.add(suresh)
        db.commit()

    # (d) Team Leaders: Anusha (Team 1), Shiva Prasad (Team 2), Kiran (Team 3)
    anusha = db.query(User).filter(User.phone == "7009100033").first()
    if not anusha:
        anusha = User(
            employee_code="EMP-TL-001",
            full_name="QA Person 007",
            phone="7009100033",
            email="qa-contact-008@example.invalid",
            password_hash=dev_pw_hash,
            role_code="TEAM_LEADER",
            home_branch_id=hyd_branch.id,
            designation="Team Leader - Engineering",
            active=True,
            must_change_password=False,
        )
        db.add(anusha)
        db.commit()

    shiva = db.query(User).filter(User.phone == "7009100036").first()
    if not shiva:
        shiva = User(
            employee_code="EMP-TL-002",
            full_name="QA Person 089",
            phone="7009100036",
            email="qa-contact-074@example.invalid",
            password_hash=dev_pw_hash,
            role_code="TEAM_LEADER",
            home_branch_id=hyd_branch.id,
            designation="Team Leader - MRU",
            active=True,
            must_change_password=False,
        )
        db.add(shiva)
        db.commit()

    kiran = db.query(User).filter(User.phone == "7009100074").first()
    if not kiran:
        kiran = User(
            employee_code="EMP-TL-KIRAN",
            full_name="QA Person 034",
            phone="7009100074",
            email="qa-contact-036@example.invalid",
            password_hash=dev_pw_hash,
            role_code="TEAM_LEADER",
            home_branch_id=hyd_branch.id,
            designation="Team Leader - Special Admissions",
            active=True,
            must_change_password=False,
        )
        db.add(kiran)
        db.commit()

    # (e) Callers: Anil & Sneha (Team 1), Rajesh (Team 3)
    anil = db.query(User).filter(User.phone == "7009100035").first()
    if not anil:
        anil = User(
            employee_code="EMP-C-001",
            full_name="QA Person 005",
            phone="7009100035",
            email="qa-contact-006@example.invalid",
            password_hash=dev_pw_hash,
            role_code="CALLER",
            home_branch_id=hyd_branch.id,
            designation="Senior Admissions Caller",
            active=True,
            must_change_password=False,
        )
        db.add(anil)
        db.commit()

    sneha = db.query(User).filter(User.phone == "7009100037").first()
    if not sneha:
        sneha = User(
            employee_code="EMP-C-002",
            full_name="QA Person 090",
            phone="7009100037",
            email="qa-contact-076@example.invalid",
            password_hash=dev_pw_hash,
            role_code="CALLER",
            home_branch_id=hyd_branch.id,
            designation="Admissions Caller",
            active=True,
            must_change_password=False,
        )
        db.add(sneha)
        db.commit()

    rajesh = db.query(User).filter(User.phone == "7009100075").first()
    if not rajesh:
        rajesh = User(
            employee_code="EMP-CLR-RAJESH",
            full_name="QA Person 070",
            phone="7009100075",
            email="qa-contact-064@example.invalid",
            password_hash=dev_pw_hash,
            role_code="CALLER",
            home_branch_id=hyd_branch.id,
            designation="Admissions Caller - Madan Team",
            active=True,
            must_change_password=False,
        )
        db.add(rajesh)
        db.commit()

    # 5. Seed Branch Colleges
    if not db.query(BranchCollege).filter(BranchCollege.branch_id == hyd_branch.id, BranchCollege.college_id == niat_college.id).first():
        db.add(BranchCollege(branch_id=hyd_branch.id, college_id=niat_college.id, active=True, allocated_by=raja.id))
    if not db.query(BranchCollege).filter(BranchCollege.branch_id == hyd_branch.id, BranchCollege.college_id == mru_college.id).first():
        db.add(BranchCollege(branch_id=hyd_branch.id, college_id=mru_college.id, active=True, allocated_by=raja.id))
    db.commit()

    # 6. Seed Workflow Versions & Stages for Colleges
    for col in [mru_college, niat_college]:
        if not col:
            continue
        col_wf = db.query(WorkflowVersion).filter(WorkflowVersion.college_id == col.id, WorkflowVersion.is_active.is_(True)).first()
        if not col_wf:
            col_wf = WorkflowVersion(college_id=col.id, version_no=1, is_active=True, created_by=raja.id)
            db.add(col_wf)
            db.commit()

            stages = [
                (1, "Application Creation and Application Fee", "APPLICATION", False),
                (2, "Seat Reservation Amount", "INITIAL_ADMISSION", False),
                (3, "Final Amount", "FINAL_ENROLLMENT", True),
            ]
            for order, name, stype, is_final in stages:
                db.add(WorkflowStage(
                    workflow_version_id=col_wf.id,
                    stage_order=order,
                    name=name,
                    stage_type=stype,
                    is_final_payment=is_final,
                    is_mandatory=True,
                ))
            db.commit()

    # 7. Seed Teams
    # Team 1: NIAT Admissions Team (Priya / Madhu / Anusha)
    t1 = db.query(Team).filter(Team.branch_id == hyd_branch.id, Team.name == "NIAT Admissions Team").first()
    if not t1:
        t1 = Team(branch_id=hyd_branch.id, name="NIAT Admissions Team", active=True, created_by=priya.id)
        db.add(t1)
        db.commit()

    # Team 2: Beta Team (Priya / Madhu / Shiva Prasad)
    t2 = db.query(Team).filter(Team.branch_id == hyd_branch.id, Team.name == "Beta Team").first()
    if not t2:
        t2 = Team(branch_id=hyd_branch.id, name="Beta Team", active=True, created_by=priya.id)
        db.add(t2)
        db.commit()

    # Team 3 is a Hyderabad team; Madan is scoped to this branch but receives
    # access only to Team 3, preserving isolation from Priya's teams.
    t3 = db.query(Team).filter(Team.branch_id == hyd_branch.id, Team.name == "HYD Madan Special Admissions Team").first()
    if not t3:
        t3 = Team(branch_id=hyd_branch.id, name="HYD Madan Special Admissions Team", active=True, created_by=madan.id)
        db.add(t3)
        db.commit()

    # 8. Seed Admin Team Access (Rule 25 / Scope Isolation)
    # Priya manages Team 1 and Team 2
    for team_obj in [t1, t2]:
        acc = db.query(AdminTeamAccess).filter(
            AdminTeamAccess.admin_user_id == priya.id,
            AdminTeamAccess.team_id == team_obj.id,
            AdminTeamAccess.revoked_at.is_(None)
        ).first()
        if not acc:
            db.add(AdminTeamAccess(admin_user_id=priya.id, team_id=team_obj.id, granted_by=raja.id, granted_at=now))

    # Madan manages Team 3 ONLY
    acc_m = db.query(AdminTeamAccess).filter(
        AdminTeamAccess.admin_user_id == madan.id,
        AdminTeamAccess.team_id == t3.id,
        AdminTeamAccess.revoked_at.is_(None)
    ).first()
    if not acc_m:
        db.add(AdminTeamAccess(admin_user_id=madan.id, team_id=t3.id, granted_by=raja.id, granted_at=now))

    # Cleanly isolate Priya and Madan's scopes:
    db.query(AdminTeamAccess).filter(
        AdminTeamAccess.admin_user_id == priya.id,
        AdminTeamAccess.team_id == t3.id
    ).delete(synchronize_session=False)
    db.query(AdminTeamAccess).filter(
        AdminTeamAccess.admin_user_id == madan.id,
        AdminTeamAccess.team_id.in_([t1.id, t2.id])
    ).delete(synchronize_session=False)
    db.commit()

    # 9. Helper functions enforcing Rule 22 constraints
    def assign_leader(team_id, user_id, role_name, assigned_by_id):
        if role_name == "TEAM_LEADER":
            db.query(TeamLeadership).filter(
                TeamLeadership.user_id == user_id,
                TeamLeadership.leadership_role == "TEAM_LEADER",
                TeamLeadership.ended_at.is_(None)
            ).update({"ended_at": now})
        db.query(TeamLeadership).filter(
            TeamLeadership.team_id == team_id,
            TeamLeadership.leadership_role == role_name,
            TeamLeadership.ended_at.is_(None)
        ).update({"ended_at": now})
        db.flush()
        db.add(TeamLeadership(
            team_id=team_id,
            user_id=user_id,
            leadership_role=role_name,
            assigned_by=assigned_by_id,
            started_at=now
        ))
        db.flush()

    def assign_member(team_id, user_id, assigned_by_id):
        db.query(TeamMembership).filter(
            TeamMembership.user_id == user_id,
            TeamMembership.ended_at.is_(None)
        ).update({"ended_at": now})
        db.flush()
        db.add(TeamMembership(
            team_id=team_id,
            user_id=user_id,
            assigned_by=assigned_by_id,
            started_at=now
        ))
        db.flush()

    # Team 1: Anusha (TL), Madhu (Manager)
    assign_leader(t1.id, anusha.id, "TEAM_LEADER", priya.id)
    assign_leader(t1.id, madhu.id, "MANAGER", priya.id)

    # Team 2: Shiva Prasad (TL), Madhu (Manager)
    assign_leader(t2.id, shiva.id, "TEAM_LEADER", priya.id)
    assign_leader(t2.id, madhu.id, "MANAGER", priya.id)

    # Team 3: Kiran (TL), Suresh (Manager)
    assign_leader(t3.id, kiran.id, "TEAM_LEADER", madan.id)
    assign_leader(t3.id, suresh.id, "MANAGER", madan.id)
    db.commit()

    # 10. Seed Team Memberships
    # Team 1: Anil, Sneha
    assign_member(t1.id, anil.id, priya.id)
    assign_member(t1.id, sneha.id, priya.id)

    # Team 3: Rajesh
    assign_member(t3.id, rajesh.id, madan.id)
    db.commit()

    # 11. Seed Incentive Caps & Branch Rates
    for col in [mru_college, niat_college]:
        if not col:
            continue
        if not db.query(IncentiveCap).filter(IncentiveCap.college_id == col.id).first():
            db.add(IncentiveCap(
                college_id=col.id,
                max_amount=10000.00,
                effective_from=date(2026, 1, 1),
                effective_to=date(2026, 12, 31),
                set_by=raja.id,
            ))
            db.commit()

        if not db.query(BranchIncentiveRate).filter(BranchIncentiveRate.branch_id == hyd_branch.id, BranchIncentiveRate.college_id == col.id).first():
            db.add(BranchIncentiveRate(
                branch_id=hyd_branch.id,
                college_id=col.id,
                amount=8000.00,
                effective_from=date(2026, 1, 1),
                effective_to=date(2026, 12, 31),
                # Approved policy: only Super Admin configures branch rates.
                configured_by=raja.id,
            ))
            db.commit()

    # 12. Seed Peer Scope Applications for Madan/Suresh/Rajesh (Team 3)
    wf_niat = db.query(WorkflowVersion).filter(WorkflowVersion.college_id == niat_college.id, WorkflowVersion.is_active == True).first()
    final_stg = db.query(WorkflowStage).filter(WorkflowStage.workflow_version_id == wf_niat.id, WorkflowStage.is_final_payment == True).first() if wf_niat else None

    stu_m1 = db.query(Student).filter(Student.phone == "7009100093").first()
    if not stu_m1:
        stu_m1 = Student(
            student_no="STU-2026-MADAN-01",
            full_name="QA Person 111",
            phone="7009100093",
            email="vijay.bhaskar@example.com",
            parent_name="QA Person 073",
            parent_phone="7009100094",
            city="Hyderabad",
            state="Telangana",
            created_by=rajesh.id,
        )
        db.add(stu_m1)
        db.commit()

    app_m1 = db.query(Application).filter(Application.app_no == "APP-2026-MADAN-01").first()
    if not app_m1:
        app_m1 = Application(
            app_no="APP-2026-MADAN-01",
            student_id=stu_m1.id,
            college_id=niat_college.id,
            branch_id=hyd_branch.id,
            team_id=t3.id,
            workflow_version_id=wf_niat.id if wf_niat else 1,
            course_of_interest="Computer Science and Engineering",
            lead_source="WALK_IN",
            created_by_id=rajesh.id,
            assigned_referrer_id=rajesh.id,
            review_status="APPROVED",
            lifecycle_status="ACTIVE",
            furthest_approved_stage_id=final_stg.id if final_stg else None,
            notes="Madan peer scope application",
        )
        db.add(app_m1)
        db.commit()


    # Create the synthetic final-payment workflow through the same approval service
    # used by the application so the event and earned ledger retain request provenance.
    app_final_stg = db.query(WorkflowStage).filter(WorkflowStage.workflow_version_id == app_m1.workflow_version_id, WorkflowStage.is_final_payment == True).first()
    if app_final_stg:
        from backend.app.models.all_models import Request, StageUpdateDetail, StageEvent, IncentiveLedger
        from backend.app.schemas.all_schemas import ApprovalDecisionRequest
        from backend.app.api.v1.requests import decide_request

        request_no = "REQ-2026-MADAN-01"
        final_request = db.query(Request).filter(Request.request_no == request_no).first()
        if not final_request:
            final_request = Request(
                request_no=request_no,
                application_id=app_m1.id,
                request_type="STAGE_UPDATE",
                submitted_by_id=rajesh.id,
                required_steps=2,
                submitted_at=now,
            )
            db.add(final_request)
            db.flush()
            db.add(StageUpdateDetail(
                request_id=final_request.id,
                application_id=app_m1.id,
                workflow_version_id=app_m1.workflow_version_id,
                target_stage_id=app_final_stg.id,
                actual_event_at=now,
                remarks="Synthetic final-payment seed workflow",
            ))
            db.commit()
        elif not db.query(StageUpdateDetail).filter(StageUpdateDetail.request_id == final_request.id).first():
            raise RuntimeError("Existing synthetic final-payment request is missing stage details.")

        if final_request.status == "PENDING":
            decide_request(
                str(final_request.id),
                ApprovalDecisionRequest(decision="APPROVED", remarks="Synthetic approval step 1"),
                db=db,
                current_user=kiran,
            )
            db.refresh(final_request)
        if final_request.status == "PARTIALLY_APPROVED":
            decide_request(
                str(final_request.id),
                ApprovalDecisionRequest(decision="APPROVED", remarks="Synthetic approval step 2"),
                db=db,
                current_user=suresh,
            )
            db.refresh(final_request)
        if final_request.status != "APPROVED":
            raise RuntimeError("Synthetic final-payment request did not reach approved status.")
        if not db.query(StageEvent).filter(
            StageEvent.application_id == app_m1.id,
            StageEvent.stage_id == app_final_stg.id,
            StageEvent.request_id == final_request.id,
        ).first():
            raise RuntimeError("Approved synthetic final-payment request did not create its stage event.")
        if not db.query(IncentiveLedger).filter(
            IncentiveLedger.application_id == app_m1.id,
            IncentiveLedger.qualifying_request_id == final_request.id,
        ).first():
            raise RuntimeError("Approved synthetic final-payment request did not create its incentive ledger row.")
    # Second application in Madan's team (Pending review)
    stu_m2 = db.query(Student).filter(Student.phone == "7009100095").first()
    if not stu_m2:
        stu_m2 = Student(
            student_no="STU-2026-MADAN-02",
            full_name="QA Person 084",
            phone="7009100095",
            email="sandhya.rani@example.com",
            parent_name="QA Person 049",
            parent_phone="7009100096",
            city="Hyderabad",
            state="Telangana",
            created_by=rajesh.id,
        )
        db.add(stu_m2)
        db.commit()

    app_m2 = db.query(Application).filter(Application.app_no == "APP-2026-MADAN-02").first()
    if not app_m2:
        app_m2 = Application(
            app_no="APP-2026-MADAN-02",
            student_id=stu_m2.id,
            college_id=niat_college.id,
            branch_id=hyd_branch.id,
            team_id=t3.id,
            workflow_version_id=wf_niat.id if wf_niat else 1,
            course_of_interest="Artificial Intelligence",
            lead_source="REFERRAL",
            created_by_id=rajesh.id,
            assigned_referrer_id=rajesh.id,
            review_status="PENDING_REVIEW",
            lifecycle_status="ACTIVE",
            notes="Pending review in Madan peer team",
        )
        db.add(app_m2)
        db.commit()

        req_m2 = Request(
            request_no="REQ-2026-MADAN-02",
            application_id=app_m2.id,
            request_type="NEW_APPLICATION",
            submitted_by_id=rajesh.id,
            status="PENDING",
            required_steps=1,
            submitted_at=now,
        )
        db.add(req_m2)
        db.commit()
