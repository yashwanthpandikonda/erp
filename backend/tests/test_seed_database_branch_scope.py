from sqlalchemy import and_

from backend.app.models.all_models import (
    AdminTeamAccess,
    Team,
    User,
)


def test_seeded_branch_admin_team_access_stays_in_home_branch(db_session):
    mismatches = (
        db_session.query(AdminTeamAccess.id)
        .join(User, User.id == AdminTeamAccess.admin_user_id)
        .join(Team, Team.id == AdminTeamAccess.team_id)
        .filter(
            AdminTeamAccess.revoked_at.is_(None),
            User.role_code == "BRANCH_ADMIN",
            and_(User.home_branch_id.is_not(None), User.home_branch_id != Team.branch_id),
        )
        .all()
    )

    assert mismatches == []
