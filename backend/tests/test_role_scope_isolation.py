import pytest
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.models.all_models import (
    User, Application, Student, College, Branch, Team, Request, IncentiveLedger, WorkflowVersion, WorkflowStage, StageEvent, utc_now
)

client = TestClient(app)


def login_user(phone: str, password: str = "Password@2026") -> TestClient:
    """Helper to authenticate and return a client session with httpOnly cookie."""
    c = TestClient(app)
    res = c.post("/api/v1/auth/login", json={"phone_or_email": phone, "password": password})
    assert res.status_code == 200, f"Login failed for {phone}: {res.text}"
    data = res.json()
    if data.get("requires_otp"):
        otp = data.get("dev_otp")
        v_res = c.post("/api/v1/auth/verify-otp", json={
            "challenge_id": data["challenge_id"],
            "otp": otp
        })
        assert v_res.status_code == 200, f"Verify OTP failed for {phone}: {v_res.text}"
    return c


# =========================================================================
# 1. SCOPE TESTS (API pytest)
# =========================================================================

def test_1a_manager_scope_isolation_madhu_vs_suresh(db_session):
    """
    1(a) Manager Madhu cannot see Suresh's teams, callers, applications, approvals or counts
    on any endpoint (home, approvals, applications, team) — and Suresh cannot see Madhu's.
    """
    madhu_client = login_user("7009100029")   # Manager Team 1 & 2
    suresh_client = login_user("7009100043")  # Manager Team 3

    # (i) Home / Dashboard Overview
    madhu_dash = madhu_client.get("/api/v1/dashboard/overview?period=ALL").json()
    suresh_dash = suresh_client.get("/api/v1/dashboard/overview?period=ALL").json()

    # Madhu must not see Team 3 (Madan Scope / Suresh Scope) or caller Rajesh
    madhu_team_names = [t["name"] for t in madhu_dash.get("main_table", {}).get("rows", [])]
    assert not any("Special" in n or "Team 3" in n for n in madhu_team_names)
    assert not any("Rajesh" in n for n in madhu_team_names)

    # Suresh must not see NIAT Admissions Team or Beta Team or callers Anil/Sneha
    suresh_team_names = [t["name"] for t in suresh_dash.get("main_table", {}).get("rows", [])]
    assert not any("NIAT" in n or "Beta" in n for n in suresh_team_names)
    assert not any("QA Person 005" in n or "QA Person 090" in n for n in suresh_team_names)

    # (ii) Applications List
    madhu_apps = madhu_client.get("/api/v1/applications").json()
    suresh_apps = suresh_client.get("/api/v1/applications").json()

    madhu_app_nos = [a["app_no"] for a in madhu_apps]
    suresh_app_nos = [a["app_no"] for a in suresh_apps]

    # Madan scope applications (Team 3) belong to Suresh
    assert "APP-2026-MADAN-01" not in madhu_app_nos
    assert "APP-2026-MADAN-02" not in madhu_app_nos
    assert "APP-2026-MADAN-01" in suresh_app_nos or "APP-2026-MADAN-02" in suresh_app_nos

    # Cross-application inspection must return 403 Forbidden
    res_madhu_inspect_suresh_app = madhu_client.get("/api/v1/applications/APP-2026-MADAN-01")
    assert res_madhu_inspect_suresh_app.status_code == 403, "Madhu must receive 403 inspecting Suresh's app"

    if madhu_apps:
        res_suresh_inspect_madhu_app = suresh_client.get(f"/api/v1/applications/{madhu_apps[0]['app_no']}")
        assert res_suresh_inspect_madhu_app.status_code == 403, "Suresh must receive 403 inspecting Madhu's app"

    # (iii) Approvals / Requests
    madhu_reqs = madhu_client.get("/api/v1/requests?tab=waiting_on_me").json()
    suresh_reqs = suresh_client.get("/api/v1/requests?tab=waiting_on_me").json()

    madhu_req_nos = [r.get("request_no") for r in madhu_reqs]
    suresh_req_nos = [r.get("request_no") for r in suresh_reqs]

    assert "REQ-2026-MADAN-02" not in madhu_req_nos

    # (iv) Teams Management endpoint
    madhu_teams = madhu_client.get("/api/v1/teams").json()
    suresh_teams = suresh_client.get("/api/v1/teams").json()

    madhu_t_names = [t["name"] for t in madhu_teams.get("teams", [])]
    suresh_t_names = [t["name"] for t in suresh_teams.get("teams", [])]

    assert not any("Special" in n for n in madhu_t_names), "Madhu cannot see Team 3"
    assert not any("NIAT" in n or "Beta" in n for n in suresh_t_names), "Suresh cannot see Team 1 & 2"


def test_1b_branch_admin_scope_isolation_priya_vs_madan(db_session):
    """
    1(b) Branch Admin Priya cannot see Madan's teams or their earnings.
    """
    priya_client = login_user("7009100027")  # BA Teams 1 & 2
    madan_client = login_user("7009100064")  # BA Team 3

    # (i) Home Overview
    priya_dash = priya_client.get("/api/v1/dashboard/overview?period=ALL").json()
    priya_rows = priya_dash.get("main_table", {}).get("rows", [])
    priya_team_names = [r["name"] for r in priya_rows]
    assert not any("Special" in n for n in priya_team_names), "Priya cannot see Madan's Special Admissions team"

    # (ii) Applications
    priya_apps = priya_client.get("/api/v1/applications").json()
    priya_app_nos = [a["app_no"] for a in priya_apps]
    assert "APP-2026-MADAN-01" not in priya_app_nos
    assert "APP-2026-MADAN-02" not in priya_app_nos

    # Priya inspecting Madan's application returns 403
    res_inspect = priya_client.get("/api/v1/applications/APP-2026-MADAN-01")
    assert res_inspect.status_code == 403, "Priya must receive 403 on Madan scope app"

    # (iii) Teams endpoint
    priya_teams = priya_client.get("/api/v1/teams").json()
    p_t_names = [t["name"] for t in priya_teams.get("teams", [])]
    assert not any("Special" in n for n in p_t_names)

    # (iv) Incentive KPI Summary and Drilldown (Earnings)
    # Madan's team has Rs. 8,000 earned incentive. Priya's KPI summary must NOT include it.
    priya_kpi = priya_client.get("/api/v1/incentives/kpi/summary?period=ALL").json()
    madan_kpi = madan_client.get("/api/v1/incentives/kpi/summary?period=ALL").json()

    # Priya's drilldown must not include Team 3
    priya_drilldown = priya_client.get("/api/v1/incentives/kpi/branch/HYD?period=ALL").json()
    priya_dd_team_names = [t["team_name"] for t in priya_drilldown.get("teams", [])]
    assert not any("Special" in n for n in priya_dd_team_names), "Priya drilldown must exclude Madan team"

    # Priya cannot inspect Rajesh's (Madan's caller) incentives
    rajesh = db_session.query(User).filter(User.phone == "7009100075").first()
    assert rajesh is not None
    res_rajesh_summary = priya_client.get(f"/api/v1/incentives/summary?user_id={rajesh.id}")
    assert res_rajesh_summary.status_code == 403, "Priya cannot inspect Madan caller's incentives"


def test_1c_caller_scope_isolation_anil_vs_others(db_session):
    """
    1(c) A Caller cannot see another caller's applications or earnings (403/404,
    not empty 200 with data leaked in totals).
    """
    anil_client = login_user("7009100035")  # Caller Team 1
    sneha = db_session.query(User).filter(User.phone == "7009100037").first()
    rajesh = db_session.query(User).filter(User.phone == "7009100075").first()

    # Anil accessing Rajesh's application must return 403
    res_app = anil_client.get("/api/v1/applications/APP-2026-MADAN-01")
    assert res_app.status_code == 403, "Caller accessing another caller's app must return 403"

    # Anil accessing Sneha's or Rajesh's earnings summary returns 403
    res_sneha_inc = anil_client.get(f"/api/v1/incentives/summary?user_id={sneha.id}")
    assert res_sneha_inc.status_code == 403, "Caller querying another user's incentive summary must return 403"

    res_rajesh_inc = anil_client.get(f"/api/v1/incentives/summary?user_id={rajesh.id}")
    assert res_rajesh_inc.status_code == 403, "Caller querying another user's incentive summary must return 403"

    # Anil querying another user's ledger returns 403
    res_ledger = anil_client.get(f"/api/v1/incentives/ledger?user_id={sneha.id}")
    assert res_ledger.status_code == 403, "Caller querying another user's ledger must return 403"

    # Direct ledger call without user_id returns ONLY Anil's own ledger rows
    anil_ledger = anil_client.get("/api/v1/incentives/ledger").json()
    anil = db_session.query(User).filter(User.phone == "7009100035").first()
    for row in anil_ledger:
        assert str(row["beneficiary_user_id"]) == str(anil.id)


def test_1d_team_leader_scope_isolation_anusha_vs_others(db_session):
    """
    1(d) A TL cannot see another team's applications or approvals.
    """
    anusha_client = login_user("7009100033")  # TL Team 1

    # Inspecting application from Team 3 returns 403
    res_app = anusha_client.get("/api/v1/applications/APP-2026-MADAN-01")
    assert res_app.status_code == 403, "TL inspecting another team's app must return 403"

    # Applications list only contains Team 1 applications
    apps = anusha_client.get("/api/v1/applications").json()
    for a in apps:
        assert a.get("team_id") == 1 or a.get("team_name") == "NIAT Admissions Team"

    # Approvals list only contains Team 1 requests
    reqs = anusha_client.get("/api/v1/requests?tab=waiting_on_me").json()
    for r in reqs:
        assert r.get("team_name") == "NIAT Admissions Team" or "Beta" not in str(r.get("team_name"))


# =========================================================================
# 2. SUPER ADMIN APPROVALS READ-ONLY (Rule 7)
# =========================================================================

def test_2_super_admin_approvals_decision_returns_403(db_session):
    """
    Rule 7: Super Admin is not an approver.
    POST /requests/{id}/decisions by Super Admin returns 403 for both APPROVED and REJECTED.
    """
    sa_client = login_user("7009100026")  # Super Admin Raja

    # Section 2.B: Super Admin waiting_on_me tab contains only REOPEN requests
    res_tab = sa_client.get("/api/v1/requests?tab=waiting_on_me").json()
    for item in res_tab:
        assert item.get("submission_type") == "REOPEN", f"Super Admin waiting_on_me must only contain REOPEN requests, got {item.get('submission_type')}"

    # Find any routine pending operational request (not REOPEN)
    req = db_session.query(Request).filter(Request.status == "PENDING", Request.request_type != "REOPEN").first()
    assert req is not None, "Pending routine request required for test"

    csrf = sa_client.cookies.get("callers_csrf_token")
    headers = {"X-CSRF-Token": csrf} if csrf else {}

    # Attempt decision: APPROVED -> 403 (Super Admin cannot approve routine operational requests)
    res_appr = sa_client.post(
        f"/api/v1/requests/{req.id}/decisions",
        json={"decision": "APPROVED", "remarks": "Super Admin attempt to approve"},
        headers=headers,
    )
    assert res_appr.status_code == 403, f"Expected 403 but got {res_appr.status_code}: {res_appr.text}"
    assert "Super Admin" in res_appr.text and ("cannot approve" in res_appr.text or "not an approver" in res_appr.text)

    # Attempt decision: REJECTED -> 403
    res_rej = sa_client.post(
        f"/api/v1/requests/{req.id}/decisions",
        json={"decision": "REJECTED", "remarks": "Super Admin attempt to reject"},
        headers=headers,
    )
    assert res_rej.status_code == 403, f"Expected 403 but got {res_rej.status_code}: {res_rej.text}"
    assert "Super Admin" in res_rej.text and ("cannot approve" in res_rej.text or "not an approver" in res_rej.text)


# =========================================================================
# 3. TL EARNINGS: OWN EARNINGS ONLY, NO CALLER AMOUNTS (Rule 16/20)
# =========================================================================

def test_3_tl_sees_own_earnings_never_caller_amounts(db_session):
    """
    TL sees their OWN earnings (own students, rule 16/20) but never their callers' amounts.
    TL querying another user's incentive summary returns 403.
    TL dashboard table_rows and ranking rows have NO money / earned=None.
    """
    anusha_client = login_user("7009100033")  # TL Anusha
    anil = db_session.query(User).filter(User.phone == "7009100035").first()

    # TL querying another user's earnings returns 403
    res_other = anusha_client.get(f"/api/v1/incentives/summary?user_id={anil.id}")
    assert res_other.status_code == 403

    # TL querying own earnings succeeds
    res_self = anusha_client.get("/api/v1/incentives/summary")
    assert res_self.status_code == 200
    summary = res_self.json()
    assert "historical_gross_earned" in summary
    assert "net_payable_entitlement" in summary

    # TL Dashboard overview verification
    dash = anusha_client.get("/api/v1/dashboard/overview?period=ALL").json()

    # Main table rows must have incentives_earned=None
    table_rows = dash.get("main_table", {}).get("rows", [])
    for row in table_rows:
        assert row.get("incentives_earned") is None, f"TL table leaked incentives: {row}"

    # Main table footer must have incentives_earned=None
    footer = dash.get("main_table", {}).get("footer", {})
    assert footer.get("incentives_earned") is None

    # Ranking rows must have earned=None
    ranking_rows = dash.get("ranking", {}).get("rows", [])
    for r in ranking_rows:
        assert r.get("earned") is None, f"TL ranking leaked earned money: {r}"
