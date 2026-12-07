import uuid

from fastapi.testclient import TestClient

from backend.app.core.database import SessionLocal
from backend.app.main import app
from backend.app.models.all_models import College, User, WorkflowStage
from backend.app.seed.seed_data import seed_database


client = TestClient(app)


def _super_admin_headers():
    login = client.post(
        "/api/v1/auth/login",
        json={"phone_or_email": "7009100026", "password": "Password@2026"},
    )
    assert login.status_code == 200
    payload = login.json()
    if payload.get("requires_otp"):
        verify = client.post(
            "/api/v1/auth/verify-otp",
            json={"challenge_id": payload["challenge_id"], "otp": payload["dev_otp"]},
        )
        assert verify.status_code == 200
        token = verify.cookies.get("callers_access_token") or verify.json().get("access_token")
    else:
        token = login.cookies.get("callers_access_token") or payload.get("access_token")
    assert token
    return {"Authorization": f"Bearer {token}"}


def test_workflow_publish_persists_existing_stage_description_fields():
    db = SessionLocal()
    try:
        seed_database(db)
        owner = db.query(User).filter(User.phone == "7009100026").one()
        suffix = uuid.uuid4().hex[:10].upper()
        college = College(
            code=f"QAWF{suffix}",
            name=f"QA Workflow {suffix}",
            location=None,
            state=None,
            active=True,
            approval_status="APPROVED",
            submitted_by_id=owner.id,
            reviewed_by_id=owner.id,
        )
        db.add(college)
        db.commit()
        db.refresh(college)
        college_id = college.id
    finally:
        db.close()

    stages = [
        {
            "name": "Application Intake",
            "description": "Review the synthetic application details.",
            "completion_requirements": "Required identity and contact details are present.",
            "stage_type": "APPLICATION",
            "is_required": True,
            "can_skip": False,
            "required_fields": [],
        },
        {
            "name": "Initial Admission",
            "description": "Confirm the synthetic seat reservation.",
            "completion_requirements": "Record the confirmed admission evidence.",
            "stage_type": "INITIAL_ADMISSION",
            "is_required": True,
            "can_skip": False,
            "required_fields": [],
        },
        {
            "name": "Final Enrollment",
            "description": "Complete the synthetic final enrollment.",
            "completion_requirements": "Record the final enrollment reference.",
            "stage_type": "FINAL_ENROLLMENT",
            "is_required": True,
            "can_skip": False,
            "required_fields": [],
        },
    ]
    headers = _super_admin_headers()
    published = client.post(
        f"/api/v1/colleges/{college_id}/workflows",
        headers=headers,
        json={"stages": stages, "change_notes": "Synthetic metadata persistence regression."},
    )
    assert published.status_code == 201, published.text
    response_stages = published.json()["stages"]
    assert [row["description"] for row in response_stages] == [row["description"] for row in stages]
    assert [row["completion_requirements"] for row in response_stages] == [row["completion_requirements"] for row in stages]

    verify = SessionLocal()
    try:
        rows = verify.query(WorkflowStage).filter(
            WorkflowStage.workflow_version_id == published.json()["id"]
        ).order_by(WorkflowStage.stage_order).all()
        assert [row.description for row in rows] == [row["description"] for row in stages]
        assert [row.completion_requirements for row in rows] == [row["completion_requirements"] for row in stages]
    finally:
        verify.close()

    listed = client.get(f"/api/v1/colleges/{college_id}/workflows", headers=headers)
    assert listed.status_code == 200
    assert listed.json()[0]["stages"] == response_stages
