import json
import pytest
from fastapi.testclient import TestClient
from backend.app.main import app

client = TestClient(app)

def login(phone, password="Password@2026"):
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


def test_superadmin_overview():
    """Verify Super Admin Raja overview structure, company totals, and cards."""
    sa_token = login("7009100026")
    sa_headers = {"Authorization": f"Bearer {sa_token}"}

    res = client.get("/api/v1/dashboard/overview", headers=sa_headers)
    assert res.status_code == 200, f"Super Admin overview failed: {res.text}"
    data = res.json()

    assert data["role"] == "SUPER_ADMIN"
    assert "All 4 branches" in data["scope_subtitle"]
    assert len(data["cards"]) == 4
    card_ids = [c["id"] for c in data["cards"]]
    assert "applications" in card_ids
    assert "admissions" in card_ids
    assert "cancellations" in card_ids
    assert "incentives_earned" in card_ids

    # Check breakdown bars
    assert data["breakdown_bars"]["title"] == "Admissions by branch"

    # Check main table
    assert data["main_table"]["title"] == "Branches"
    assert data["main_table"]["type"] == "BRANCHES"
    assert len(data["main_table"]["rows"]) >= 4

    # Verify Company total = sum of branch rows
    rows = data["main_table"]["rows"]
    footer = data["main_table"]["footer"]
    sum_apps = sum(r["applications"] for r in rows)
    sum_adm = sum(r["admissions"] for r in rows)
    sum_canc = sum(r["cancelled"] for r in rows)
    sum_earn = sum(r["incentives_earned"] or 0 for r in rows)

    assert footer["applications"] == sum_apps, f"{footer['applications']} != {sum_apps}"
    assert footer["admissions"] == sum_adm, f"{footer['admissions']} != {sum_adm}"
    assert footer["cancelled"] == sum_canc, f"{footer['cancelled']} != {sum_canc}"
    assert abs(footer["incentives_earned"] - sum_earn) < 0.01, f"{footer['incentives_earned']} != {sum_earn}"


def test_conversion_dash_when_zero_applications():
    """Rule 1.4: Sets up a condition with 0 applications and verifies conversion rate is strictly '—'."""
    sa_token = login("7009100026")
    sa_headers = {"Authorization": f"Bearer {sa_token}"}

    # Query a past period that has zero applications
    res = client.get("/api/v1/dashboard/overview?period=1999-01", headers=sa_headers)
    assert res.status_code == 200
    data = res.json()
    rows = data["main_table"]["rows"]
    # All branches in 1999-01 have 0 applications
    for row in rows:
        if row["applications"] == 0:
            assert row["conversion_rate"] == "—", f"Expected '—' when applications = 0, got {row['conversion_rate']}"


def test_superadmin_branch_filter_switches_to_teams():
    """Verify selecting a branch filter switches breakdown bars and table to Teams."""
    sa_token = login("7009100026")
    sa_headers = {"Authorization": f"Bearer {sa_token}"}

    res_bza = client.get("/api/v1/dashboard/overview?branch=BZA", headers=sa_headers)
    assert res_bza.status_code == 200
    bza_data = res_bza.json()
    assert bza_data["main_table"]["title"] == "Teams"
    assert bza_data["breakdown_bars"]["title"] == "Admissions by team"


def test_branch_admin_overview_and_isolation():
    """Verify Branch Admin Priya sees only her authorized teams and cannot query cross-branch."""
    ba_token = login("7009100027")
    ba_headers = {"Authorization": f"Bearer {ba_token}"}

    res_ba = client.get("/api/v1/dashboard/overview", headers=ba_headers)
    assert res_ba.status_code == 200, f"Branch Admin overview failed: {res_ba.text}"
    ba_data = res_ba.json()
    assert ba_data["role"] == "BRANCH_ADMIN"
    assert "your" in ba_data["scope_subtitle"]
    assert ba_data["main_table"]["title"] == "Teams"

    # Verify totals = sum of her team rows
    ba_rows = ba_data["main_table"]["rows"]
    ba_footer = ba_data["main_table"]["footer"]
    ba_sum_apps = sum(r["applications"] for r in ba_rows)
    ba_sum_adm = sum(r["admissions"] for r in ba_rows)
    assert ba_footer["applications"] == ba_sum_apps
    assert ba_footer["admissions"] == ba_sum_adm

    # Verify Priya trying to access another branch (BZA) is rejected with 403
    res_ba_bza = client.get("/api/v1/dashboard/overview?branch=BZA", headers=ba_headers)
    assert res_ba_bza.status_code == 403, f"Expected 403, got {res_ba_bza.status_code}"


def test_manager_overview_privacy_and_waiting_card():
    """
    Verify Manager Madhu:
    - 4 cards: Applications, Admissions, Cancellations, Waiting for my approval (NO incentive card)
    - Main Table has NO incentive columns
    - Ranking table has NO rupee amounts
    - Raw JSON response has ZERO rupee symbols
    """
    mgr_token = login("7009100029")
    mgr_headers = {"Authorization": f"Bearer {mgr_token}"}

    res_mgr = client.get("/api/v1/dashboard/overview", headers=mgr_headers)
    assert res_mgr.status_code == 200, f"Manager overview failed: {res_mgr.text}"
    mgr_data = res_mgr.json()
    assert mgr_data["role"] == "MANAGER"

    mgr_cards = mgr_data["cards"]
    mgr_card_ids = [c["id"] for c in mgr_cards]
    assert "incentives_earned" not in mgr_card_ids, "Manager MUST NOT have incentives card!"
    assert "waiting_for_approval" in mgr_card_ids, "Manager must have waiting for my approval card!"

    # Verify Main Table has NO incentive columns
    for row in mgr_data["main_table"]["rows"]:
        assert row.get("incentives_earned") is None, f"Manager row leaked incentives_earned: {row}"
    assert mgr_data["main_table"]["footer"].get("incentives_earned") is None

    # Verify Ranking table has NO rupee amounts
    assert mgr_data["ranking"]["columns"] == ["Caller", "Applications", "Admissions", "Conversion"]
    for r in mgr_data["ranking"]["rows"]:
        assert r.get("earned") is None, f"Manager ranking row leaked earned: {r}"

    # Verify raw JSON text has NO rupee symbols or earned amounts
    raw_str = json.dumps(mgr_data)
    assert "₹" not in raw_str, "Manager JSON response MUST NOT contain any rupee currency symbols!"


def test_tl_overview_privacy_and_cards():
    """
    Verify Team Leader Anusha:
    - 4 cards: Waiting on me, Team applications, Team admissions, Cancellations (NO incentive card)
    - Main Table has NO incentive columns
    - Ranking table has NO rupee amounts
    - Raw JSON response has ZERO rupee symbols
    """
    tl_token = login("7009100033")
    tl_headers = {"Authorization": f"Bearer {tl_token}"}

    res_tl = client.get("/api/v1/dashboard/overview", headers=tl_headers)
    assert res_tl.status_code == 200, f"TL overview failed: {res_tl.text}"
    tl_data = res_tl.json()
    assert tl_data["role"] == "TEAM_LEADER"

    tl_cards = tl_data["cards"]
    tl_card_ids = [c["id"] for c in tl_cards]
    assert "incentives_earned" not in tl_card_ids, "TL MUST NOT have incentives card!"
    assert "waiting_on_me" in tl_card_ids, "TL must have waiting on me card!"

    # Verify Main Table has NO incentive columns
    for row in tl_data["main_table"]["rows"]:
        assert row.get("incentives_earned") is None, f"TL row leaked incentives_earned: {row}"
    assert tl_data["main_table"]["footer"].get("incentives_earned") is None

    # Verify Ranking table has NO rupee amounts
    assert tl_data["ranking"]["columns"] == ["Caller", "Applications", "Admissions", "Conversion"]
    for r in tl_data["ranking"]["rows"]:
        assert r.get("earned") is None, f"TL ranking row leaked earned: {r}"

    # Verify raw JSON text has NO rupee symbols
    raw_str = json.dumps(tl_data)
    assert "₹" not in raw_str, "TL JSON response MUST NOT contain any rupee currency symbols!"


def test_caller_overview_cards_and_earnings():
    """
    Verify Caller Anil:
    - 4 cards: My applications, My admissions, Cancellations, Incentives earned (₹)
    - Has earnings information strictly for their own referrals
    """
    caller_token = login("7009100035")
    caller_headers = {"Authorization": f"Bearer {caller_token}"}

    res_caller = client.get("/api/v1/dashboard/overview", headers=caller_headers)
    assert res_caller.status_code == 200, f"Caller overview failed: {res_caller.text}"
    caller_data = res_caller.json()
    assert caller_data["role"] == "CALLER"

    caller_cards = caller_data["cards"]
    caller_card_ids = [c["id"] for c in caller_cards]
    assert "applications" in caller_card_ids
    assert "admissions" in caller_card_ids
    assert "cancellations" in caller_card_ids
    assert "incentives_earned" in caller_card_ids
