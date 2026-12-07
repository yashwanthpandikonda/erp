import uuid
from sqlalchemy.schema import FetchedValue
from datetime import datetime, date, timezone
from typing import Optional, List
from sqlalchemy import (
    Column,
    Integer,
    BigInteger,
    SmallInteger,
    String,
    Text,
    Boolean,
    DateTime,
    Date,
    Numeric,
    ForeignKey,
    Index,
    CheckConstraint,
    UniqueConstraint,
    ForeignKeyConstraint,
    Identity,
    Table,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, INET, UUID, ARRAY
from sqlalchemy.orm import relationship
from backend.app.core.database import Base

def utc_now():
    return datetime.now(timezone.utc)


# 1. Roles
class Role(Base):
    __tablename__ = "roles"

    code = Column(Text, primary_key=True)
    name = Column(Text, nullable=False)
    rank = Column(SmallInteger, nullable=False, unique=True)


# 2. Branches
class Branch(Base):
    __tablename__ = "branches"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    code = Column(Text, nullable=False, unique=True)
    name = Column(Text, nullable=False)
    address = Column(Text, nullable=True)
    city = Column(Text, nullable=False)
    state = Column(Text, nullable=False)
    pin_code = Column(Text, nullable=True)
    phone = Column(Text, nullable=True)
    email = Column(Text, nullable=True)
    active = Column(Boolean, nullable=False, default=True)
    target_enrollments = Column(Integer, nullable=False, default=100)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    # Relationships
    teams = relationship("Team", back_populates="branch")

    @property
    def is_active(self) -> bool:
        return self.active

    @is_active.setter
    def is_active(self, val: bool):
        self.active = val




# 3. Users
class User(Base):
    __tablename__ = "users"

    __table_args__ = (
        Index("uq_users_email", text("lower(email)"), unique=True, postgresql_where=text("email IS NOT NULL")),
    )

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    employee_code = Column(Text, nullable=False, unique=True)
    full_name = Column(Text, nullable=False)
    phone = Column(Text, nullable=False, unique=True)
    email = Column(Text, nullable=True)
    password_hash = Column(Text, nullable=False)
    role_code = Column(Text, ForeignKey("roles.code"), nullable=False)
    home_branch_id = Column(BigInteger, ForeignKey("branches.id"), nullable=True)
    designation = Column(Text, nullable=True)
    active = Column(Boolean, nullable=False, default=True)
    must_change_password = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    # Relationships
    branch = relationship("Branch", foreign_keys=[home_branch_id])

    # Compatibility properties
    @property
    def name(self) -> str:
        return self.full_name

    @name.setter
    def name(self, val: str):
        self.full_name = val

    @property
    def role(self) -> str:
        return self.role_code

    @role.setter
    def role(self, val: str):
        self.role_code = val

    @property
    def branch_id(self) -> Optional[str]:
        return str(self.home_branch_id) if self.home_branch_id is not None else None

    @branch_id.setter
    def branch_id(self, val):
        if val is None:
            self.home_branch_id = None
        elif isinstance(val, int) or (isinstance(val, str) and val.isdigit()):
            self.home_branch_id = int(val)
        else:
            raise ValueError("branch_id must be a numeric database ID; resolve branch codes through the Branch table.")

    @property
    def branch_name(self) -> str:
        if self.branch:
            return self.branch.name
        if self.role_code == "SUPER_ADMIN":
            return "All Branches (Enterprise HQ)"
        return ""

    @property
    def hashed_password(self) -> str:
        return self.password_hash

    @hashed_password.setter
    def hashed_password(self, val: str):
        self.password_hash = val

    @property
    def is_active(self) -> bool:
        return self.active

    @is_active.setter
    def is_active(self, val: bool):
        self.active = val

    @property
    def target_enrollments(self) -> int:
        return getattr(self, "_target_enrollments", 0)

    @target_enrollments.setter
    def target_enrollments(self, val: int):
        self._target_enrollments = val

    @property
    def is_active(self) -> bool:
        return self.active

    @is_active.setter
    def is_active(self, val: bool):
        self.active = val

    # Non-column attributes with default fallbacks
    @property
    def home_team_id(self) -> Optional[int]:
        if hasattr(self, "_home_team_id") and self._home_team_id is not None:
            return int(self._home_team_id)
        if hasattr(self, "_team_id") and self._team_id is not None:
            return int(self._team_id)
        return None

    @home_team_id.setter
    def home_team_id(self, val):
        self._home_team_id = int(val) if val is not None else None

    @property
    def team_id(self) -> Optional[str]:
        return getattr(self, "_team_id", None)

    @team_id.setter
    def team_id(self, val):
        self._team_id = str(val) if val is not None else None

    @property
    def team_name(self) -> Optional[str]:
        return getattr(self, "_team_name", None)

    @team_name.setter
    def team_name(self, val):
        self._team_name = val

    @property
    def tl_id(self) -> Optional[str]:
        return getattr(self, "_tl_id", None)

    @tl_id.setter
    def tl_id(self, val):
        self._tl_id = str(val) if val is not None else None

    @property
    def manager_id(self) -> Optional[str]:
        return getattr(self, "_manager_id", None)

    @manager_id.setter
    def manager_id(self, val):
        self._manager_id = str(val) if val is not None else None

    @property
    def branch_admin_id(self) -> Optional[str]:
        return getattr(self, "_branch_admin_id", None)

    @branch_admin_id.setter
    def branch_admin_id(self, val):
        self._branch_admin_id = str(val) if val is not None else None

    @property
    def authorized_team_ids(self) -> List[str]:
        return getattr(self, "_authorized_team_ids", [])

    @authorized_team_ids.setter
    def authorized_team_ids(self, val):
        self._authorized_team_ids = [str(x) for x in val] if val else []

    @property
    def avatar(self) -> Optional[str]:
        return getattr(self, "_avatar", None)

    @avatar.setter
    def avatar(self, val):
        self._avatar = val

    @property
    def locked_until(self):
        return getattr(self, "_locked_until", None)

    @locked_until.setter
    def locked_until(self, val):
        self._locked_until = val

    @property
    def failed_login_attempts(self) -> int:
        return getattr(self, "_failed_login_attempts", 0)

    @failed_login_attempts.setter
    def failed_login_attempts(self, val: int):
        self._failed_login_attempts = val


# 4. Auth Sessions
class AuthSession(Base):
    __tablename__ = "auth_sessions"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(BigInteger, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    refresh_token_hash = Column(Text, nullable=False, unique=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    last_used_at = Column(DateTime(timezone=True), nullable=True, default=utc_now)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    absolute_expires_at = Column(DateTime(timezone=True), nullable=True)
    ip_address = Column(INET, nullable=True)
    user_agent = Column(Text, nullable=True)
    revoked_at = Column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        Index("ix_sessions_user", user_id, postgresql_where=revoked_at.is_(None)),
    )


# 5. Login Attempts
class LoginAttempt(Base):
    __tablename__ = "login_attempts"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    phone = Column(Text, nullable=False)
    ip_address = Column(INET, nullable=True)
    @property
    def previous_value(self):
        return self.before_values

    @property
    def new_value(self):
        return self.after_values

    @property
    def reason(self):
        if self.after_values and isinstance(self.after_values, dict):
            return self.after_values.get("reason")
        return None

    succeeded = Column(Boolean, nullable=False)
    attempted_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    __table_args__ = (Index("ix_login_attempts_phone_time", "phone", attempted_at.desc()),)


# 6. Teams
class Team(Base):
    __tablename__ = "teams"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    branch_id = Column(BigInteger, ForeignKey("branches.id"), nullable=False)
    name = Column(Text, nullable=False)
    active = Column(Boolean, nullable=False, default=True)
    created_by = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    __table_args__ = (
        UniqueConstraint("branch_id", "name", name="teams_branch_id_name_key"),
        UniqueConstraint("id", "branch_id", name="teams_id_branch_id_key"),
    )

    # Relationships
    branch = relationship("Branch", back_populates="teams")
    leadership = relationship("TeamLeadership", back_populates="team")
    memberships = relationship("TeamMembership", back_populates="team")

    @property
    def is_active(self) -> bool:
        return self.active

    @is_active.setter
    def is_active(self, val: bool):
        self.active = val

    @property
    def target_enrollments(self) -> int:
        return getattr(self, "_target_enrollments", 0)

    @target_enrollments.setter
    def target_enrollments(self, val: int):
        self._target_enrollments = val

    @property
    def is_active(self) -> bool:
        return self.active

    @is_active.setter
    def is_active(self, val: bool):
        self.active = val

    @property
    def target_applications(self) -> int:
        return getattr(self, "_target_applications", 0)

    @target_applications.setter
    def target_applications(self, val: int):
        self._target_applications = val

    @property
    def tl_id(self) -> Optional[str]:
        if hasattr(self, "_tl_id") and self._tl_id:
            return str(self._tl_id)
        for lead in (self.leadership or []):
            if lead.leadership_role in ("TEAM_LEADER", "TEAM_LEAD") and lead.ended_at is None:
                return str(lead.user_id)
        return None

    @tl_id.setter
    def tl_id(self, val):
        self._tl_id = str(val) if val is not None else None

    @property
    def tl_name(self) -> Optional[str]:
        if hasattr(self, "_tl_name") and self._tl_name:
            return self._tl_name
        for lead in (self.leadership or []):
            if lead.leadership_role in ("TEAM_LEADER", "TEAM_LEAD") and lead.ended_at is None:
                if getattr(lead, "user", None):
                    return lead.user.full_name
        return None

    @tl_name.setter
    def tl_name(self, val: str):
        self._tl_name = val

    @property
    def branch_name(self) -> str:
        if self.branch:
            return self.branch.name
        return ""

    @property
    def description(self) -> Optional[str]:
        return getattr(self, "_description", None)

    @description.setter
    def description(self, val):
        self._description = val

    @property
    def manager_id(self) -> Optional[str]:
        return getattr(self, "_manager_id", None)

    @manager_id.setter
    def manager_id(self, val):
        self._manager_id = str(val) if val is not None else None

    @property
    def manager_name(self) -> Optional[str]:
        return getattr(self, "_manager_name", None)

    @manager_name.setter
    def manager_name(self, val):
        self._manager_name = val

    @property
    def college_id(self) -> Optional[str]:
        return getattr(self, "_college_id", None)

    @college_id.setter
    def college_id(self, val):
        self._college_id = str(val) if val is not None else None

    @property
    def college_name(self) -> Optional[str]:
        return getattr(self, "_college_name", None)

    @college_name.setter
    def college_name(self, val):
        self._college_name = val

    @property
    def updated_at(self):
        return getattr(self, "_updated_at", self.created_at)

    @updated_at.setter
    def updated_at(self, val):
        self._updated_at = val


# 7. Team Leadership (one active TL per team enforced in DB)
class TeamLeadership(Base):
    __tablename__ = "team_leadership"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    team_id = Column(BigInteger, ForeignKey("teams.id"), nullable=False)
    user_id = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    leadership_role = Column(Text, nullable=False)
    started_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    ended_at = Column(DateTime(timezone=True), nullable=True)
    assigned_by = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    __table_args__ = (
        Index("uq_team_active_leader", "team_id", "leadership_role", unique=True, postgresql_where=text("ended_at IS NULL")),
        Index("uq_tl_one_team", "user_id", unique=True, postgresql_where=text("ended_at IS NULL AND leadership_role = 'TEAM_LEADER'")),
    )

    team = relationship("Team", back_populates="leadership")
    user = relationship("User", foreign_keys=[user_id])


# 8. Team Memberships
class TeamMembership(Base):
    __tablename__ = "team_memberships"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    team_id = Column(BigInteger, ForeignKey("teams.id"), nullable=False)
    user_id = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    started_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    ended_at = Column(DateTime(timezone=True), nullable=True)
    assigned_by = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    __table_args__ = (
        Index("uq_member_one_active_team", "user_id", unique=True, postgresql_where=text("ended_at IS NULL")),
    )

    team = relationship("Team", back_populates="memberships")
    user = relationship("User", foreign_keys=[user_id])


# 9. Admin Team Access
class AdminTeamAccess(Base):
    __tablename__ = "admin_team_access"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    admin_user_id = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    team_id = Column(BigInteger, ForeignKey("teams.id"), nullable=False)
    granted_by = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    granted_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    revoked_at = Column(DateTime(timezone=True), nullable=True)
    __table_args__ = (
        Index("uq_admin_team_active", "admin_user_id", "team_id", unique=True, postgresql_where=text("revoked_at IS NULL")),
    )


# 10. Colleges
class College(Base):
    __tablename__ = "colleges"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    code = Column(Text, nullable=False, unique=True)
    name = Column(Text, nullable=False)
    location = Column(Text, nullable=True)
    state = Column(Text, nullable=True)
    active = Column(Boolean, nullable=False, default=True)
    approval_status = Column(Text, nullable=False, default="APPROVED")
    institution_type = Column(Text, nullable=True)
    popular_programs = Column(Text, nullable=True)
    estimated_annual_intake = Column(Integer, nullable=True)
    submitted_by_id = Column(BigInteger, ForeignKey("users.id"), nullable=True)
    submitted_branch_id = Column(BigInteger, ForeignKey("branches.id"), nullable=True)
    reviewed_by_id = Column(BigInteger, ForeignKey("users.id"), nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    rejection_reason = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)


# 11. Branch Colleges
class BranchCollege(Base):
    __tablename__ = "branch_colleges"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    branch_id = Column(BigInteger, ForeignKey("branches.id"), nullable=False)
    college_id = Column(BigInteger, ForeignKey("colleges.id"), nullable=False)
    active = Column(Boolean, nullable=False, default=True)
    allocated_by = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    allocated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    __table_args__ = (
        UniqueConstraint("branch_id", "college_id", name="branch_colleges_branch_id_college_id_key"),
    )


# 12. Team Colleges
class TeamCollege(Base):
    __tablename__ = "team_colleges"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    team_id = Column(BigInteger, ForeignKey("teams.id"), nullable=False)
    college_id = Column(BigInteger, ForeignKey("colleges.id"), nullable=False)
    active = Column(Boolean, nullable=False, default=True)
    assigned_by = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    assigned_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    __table_args__ = (
        UniqueConstraint("team_id", "college_id", name="team_colleges_team_id_college_id_key"),
    )


# 13. Workflow Versions
class WorkflowVersion(Base):
    __tablename__ = "workflow_versions"

    __table_args__ = (
        UniqueConstraint("college_id", "version_no", name="workflow_versions_college_id_version_no_key"),
        UniqueConstraint("id", "college_id", name="workflow_versions_id_college_id_key"),
        Index("uq_one_active_workflow", "college_id", unique=True, postgresql_where=text("is_active")),
    )

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    college_id = Column(BigInteger, ForeignKey("colleges.id", ondelete="RESTRICT"), nullable=False)
    version_no = Column(Integer, nullable=False)
    is_active = Column(Boolean, nullable=False, default=False)
    change_notes = Column(Text, nullable=True)
    created_by = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    activated_at = Column(DateTime(timezone=True), nullable=True)

    stages = relationship("WorkflowStage", back_populates="version")


# 14. Workflow Stages
class WorkflowStage(Base):
    __tablename__ = "workflow_stages"

    __table_args__ = (
        UniqueConstraint("workflow_version_id", "stage_order", name="workflow_stages_workflow_version_id_stage_order_key"),
        UniqueConstraint("id", "workflow_version_id", name="workflow_stages_id_workflow_version_id_key"),
        Index("uq_one_final_payment_stage", "workflow_version_id", unique=True, postgresql_where=text("is_final_payment")),
    )

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    workflow_version_id = Column(BigInteger, ForeignKey("workflow_versions.id", ondelete="RESTRICT"), nullable=False)
    stage_order = Column(Integer, nullable=False)
    name = Column(Text, nullable=False)
    description = Column(Text, nullable=True)
    completion_requirements = Column(Text, nullable=True)
    stage_type = Column(Text, nullable=False)
    is_required = Column(Boolean, nullable=False, default=True)
    can_skip = Column(Boolean, nullable=False, default=False)
    is_final_payment = Column(Boolean, nullable=False, default=False)
    required_fields = Column(JSONB, nullable=False, default=list)

    version = relationship("WorkflowVersion", back_populates="stages")

    @property
    def is_mandatory(self) -> bool:
        return self.is_required

    @is_mandatory.setter
    def is_mandatory(self, val: bool):
        self.is_required = val


# 15. Students
class Student(Base):
    __tablename__ = "students"

    __table_args__ = (
        Index("ix_students_phone", "phone"),
        Index("ix_students_parent_phone", "parent_phone", postgresql_where=text("parent_phone IS NOT NULL")),
    )

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    student_no = Column(Text, nullable=False, unique=True, server_default=FetchedValue())
    full_name = Column(Text, nullable=False)
    phone = Column(Text, nullable=False)
    email = Column(Text, nullable=True)
    parent_name = Column(Text, nullable=True)
    parent_phone = Column(Text, nullable=True)
    city = Column(Text, nullable=True)
    state = Column(Text, nullable=True)
    twelfth_score = Column(Text, nullable=True)
    created_by = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    @property
    def name(self) -> str:
        return self.full_name

    @name.setter
    def name(self, val: str):
        self.full_name = val

    @property
    def created_by_id(self) -> int:
        return self.created_by

    @created_by_id.setter
    def created_by_id(self, val):
        self.created_by = int(val) if val is not None else None


# 16. Student Match Reviews
class StudentMatchReview(Base):
    __tablename__ = "student_match_reviews"

    __table_args__ = (
        UniqueConstraint("student_id", "matched_student_id", name="student_match_reviews_student_id_matched_student_id_key"),
    )

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    student_id = Column(BigInteger, ForeignKey("students.id"), nullable=False)
    matched_student_id = Column(BigInteger, ForeignKey("students.id"), nullable=False)
    match_reason = Column(Text, nullable=False)
    status = Column(Text, nullable=False, default="OPEN")
    flagged_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    reviewed_by = Column(BigInteger, ForeignKey("users.id"), nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)

    @property
    def resolved_by_id(self):
        return self.reviewed_by

    @resolved_by_id.setter
    def resolved_by_id(self, val):
        self.reviewed_by = val

    @property
    def resolved_at(self):
        return self.reviewed_at

    @resolved_at.setter
    def resolved_at(self, val):
        self.reviewed_at = val


# 17. Applications
class Application(Base):
    __tablename__ = "applications"

    __table_args__ = (
        UniqueConstraint("id", "workflow_version_id", name="applications_id_workflow_version_id_key"),
        UniqueConstraint("id", "branch_id", name="applications_id_branch_id_key"),
        ForeignKeyConstraint(["team_id", "branch_id"], ["teams.id", "teams.branch_id"]),
        ForeignKeyConstraint(["workflow_version_id", "college_id"], ["workflow_versions.id", "workflow_versions.college_id"]),
        ForeignKeyConstraint(["branch_id", "college_id"], ["branch_colleges.branch_id", "branch_colleges.college_id"]),
        ForeignKeyConstraint(["furthest_approved_stage_id", "workflow_version_id"], ["workflow_stages.id", "workflow_stages.workflow_version_id"]),
        Index("uq_active_application_per_student_college", "student_id", "college_id", unique=True, postgresql_where=text("lifecycle_status <> 'CANCELLED' AND review_status <> 'REJECTED'")),
        Index("ix_apps_branch_team_status", "branch_id", "team_id", "review_status", "lifecycle_status"),
        Index("ix_apps_referrer", "assigned_referrer_id"),
        Index("ix_apps_college", "college_id"),
        Index("ix_apps_created_at", "created_at"),
    )

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    app_no = Column(Text, nullable=False, unique=True, server_default=FetchedValue())
    student_id = Column(BigInteger, ForeignKey("students.id"), nullable=False)
    college_id = Column(BigInteger, ForeignKey("colleges.id"), nullable=False)
    branch_id = Column(BigInteger, ForeignKey("branches.id"), nullable=False)
    team_id = Column(BigInteger, nullable=False)
    workflow_version_id = Column(BigInteger, nullable=False)
    course_of_interest = Column(Text, nullable=False)
    lead_source = Column(Text, nullable=False)
    created_by_id = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    assigned_referrer_id = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    review_status = Column(Text, nullable=False, default="PENDING_REVIEW")
    lifecycle_status = Column(Text, nullable=False, default="ACTIVE")
    furthest_approved_stage_id = Column(BigInteger, nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    lock_version = Column(Integer, nullable=False, default=1)

    student = relationship("Student")
    college = relationship("College")
    branch = relationship("Branch", foreign_keys=[branch_id])
    team = relationship("Team", primaryjoin="foreign(Application.team_id) == Team.id")
    created_by = relationship("User", foreign_keys=[created_by_id])
    referrer = relationship("User", foreign_keys=[assigned_referrer_id])
    furthest_approved_stage = relationship("WorkflowStage", primaryjoin="foreign(Application.furthest_approved_stage_id) == WorkflowStage.id")

    @property
    def application_no(self) -> str:
        return self.app_no

    @application_no.setter
    def application_no(self, val: str):
        self.app_no = val

    @property
    def course(self) -> str:
        return self.course_of_interest

    @course.setter
    def course(self, val: str):
        self.course_of_interest = val

    @property
    def course_id(self) -> str:
        return self.course_of_interest

    @property
    def course_name(self) -> str:
        return self.course_of_interest

    @property
    def referrer_id(self) -> str:
        return str(self.assigned_referrer_id)

    @referrer_id.setter
    def referrer_id(self, val):
        self.assigned_referrer_id = int(val) if val is not None else None

    @property
    def owner_user_id(self):
        return self.assigned_referrer_id

    @property
    def created_by_user_id(self):
        return self.created_by_id

    @property
    def student_name(self) -> str:
        return self.student.full_name if self.student else ""

    @property
    def student_phone(self) -> str:
        return self.student.phone if self.student else ""

    @property
    def student_email(self):
        return self.student.email if self.student else None

    @property
    def college_name(self) -> str:
        return self.college.name if self.college else ""

    @property
    def branch_name(self) -> str:
        return self.branch.name if self.branch else ""

    @property
    def branch_code(self) -> Optional[str]:
        return self.branch.code if self.branch else None

    @property
    def team_name(self) -> str:
        return self.team.name if self.team else ""

    @property
    def created_by_name(self) -> str:
        return self.created_by.full_name if self.created_by else ""

    @property
    def owner_name(self) -> str:
        return self.referrer.full_name if self.referrer else ""

    @property
    def referral_type(self) -> str:
        if self.referrer and self.referrer.role_code == "TEAM_LEADER":
            return "TL_SELF_CALL"
        return "NORMAL"

    @property
    def current_stage(self) -> str:
        if self.furthest_approved_stage:
            stype = getattr(self.furthest_approved_stage, "stage_type", "")
            sname = getattr(self.furthest_approved_stage, "name", "")
            if stype == "FINAL_ENROLLMENT" or "final" in sname.lower() or "enroll" in sname.lower():
                return "Final Amount"
            if stype == "INITIAL_ADMISSION" or "seat" in sname.lower() or "reservation" in sname.lower():
                return "Seat Reservation Amount"
            return "Application Creation and Application Fee"
        if self.review_status == "APPROVED":
            return "Application Creation and Application Fee"
        return "Pending Review"

    @property
    def current_stage_label(self) -> str:
        return self.current_stage

    @property
    def is_cancelled(self) -> bool:
        return self.lifecycle_status == "CANCELLED"

    @property
    def cancellation_reason(self):
        return self.notes if self.lifecycle_status == "CANCELLED" else None

    @property
    def stage_history(self):
        return getattr(self, "_stage_history", [])

    @stage_history.setter
    def stage_history(self, val):
        self._stage_history = val


# 18. Requests (unified table for all workflows)
class ApprovalPolicyVersion(Base):
    __tablename__ = "approval_policy_versions"
    __table_args__ = (
        UniqueConstraint("request_type", "version_no", name="uq_approval_policy_type_version"),
        CheckConstraint(
            "request_type IN ('NEW_APPLICATION','CHANGE_REQUEST','LIFECYCLE_CHANGE','CANCELLATION')",
            name="ck_approval_policy_supported_type",
        ),
        CheckConstraint(
            "version_no > 0 AND cardinality(reviewer_roles) > 0 AND "
            "reviewer_roles <@ ARRAY['TEAM_LEADER','MANAGER','ASSISTANT_MANAGER','BRANCH_ADMIN']::text[] "
            "AND (request_type = 'CANCELLATION' OR NOT ('BRANCH_ADMIN' = ANY(reviewer_roles)))",
            name="ck_approval_policy_supported_roles",
        ),
    )

    id = Column(BigInteger, primary_key=True)
    request_type = Column(Text, nullable=False)
    version_no = Column(Integer, nullable=False)
    reviewer_roles = Column(ARRAY(Text), nullable=False)
    published_by_id = Column(BigInteger, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    published_at = Column(DateTime(timezone=True), nullable=False, server_default=FetchedValue())


class Request(Base):
    __tablename__ = "requests"

    __table_args__ = (
        UniqueConstraint("id", "application_id", name="requests_id_application_id_key"),
        Index("uq_one_open_request_per_type", "application_id", "request_type", unique=True, postgresql_where=text("status IN ('PENDING','PARTIALLY_APPROVED')")),
        Index("ix_requests_open", "status", "submitted_at", postgresql_where=text("status IN ('PENDING','PARTIALLY_APPROVED')")),
        ForeignKeyConstraint(["resubmitted_from_id", "application_id"], ["requests.id", "requests.application_id"]),
    )

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    request_no = Column(Text, nullable=False, unique=True, server_default=FetchedValue())
    application_id = Column(BigInteger, ForeignKey("applications.id"), nullable=False)
    request_type = Column(Text, nullable=False)
    submitted_by_id = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    submitted_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    required_steps = Column(SmallInteger, nullable=False, default=1)
    status = Column(Text, nullable=False, default="PENDING")
    closed_at = Column(DateTime(timezone=True), nullable=True)
    resubmitted_from_id = Column(BigInteger, nullable=True)

    approval_policy_version_id = Column(
        BigInteger, ForeignKey("approval_policy_versions.id", name="fk_request_approval_policy_version", ondelete="RESTRICT"),
        nullable=True, server_default=FetchedValue(),
    )
    approval_policy_version = relationship("ApprovalPolicyVersion")

    decisions = relationship("RequestDecision", back_populates="request")
    application = relationship("Application", foreign_keys=[application_id])
    submitted_by = relationship("User", foreign_keys=[submitted_by_id])

    # Compatibility properties for transitional API calls
    @property
    def branch_id(self):
        return self.application.branch_id if self.application else None

    @property
    def team_id(self):
        return self.application.team_id if self.application else None

    @property
    def applicant_id(self):
        return self.submitted_by_id

    @applicant_id.setter
    def applicant_id(self, val):
        self.submitted_by_id = int(val) if val is not None else None

    @property
    def applicant_name(self) -> str:
        return self.submitted_by.full_name if self.submitted_by else ""

    @property
    def applicant_role(self) -> str:
        return self.submitted_by.role_code if self.submitted_by else ""

    @property
    def app_no(self) -> str:
        return self.application.app_no if self.application else ""

    @property
    def student_name(self) -> str:
        return self.application.student_name if self.application else ""

    @property
    def college_name(self) -> str:
        return self.application.college_name if self.application else ""

    @property
    def current_step(self) -> int:
        return 2 if self.status == "PARTIALLY_APPROVED" else 1

    @property
    def target_reviewer_role(self) -> str:
        if self.status == "PARTIALLY_APPROVED":
            return "MANAGER"
        if self.request_type == "NEW_APPLICATION":
            return "TEAM_LEADER"
        if self.request_type == "STAGE_UPDATE":
            if self.required_steps == 1 and self.application and self.application.referral_type == "TL_SELF_CALL":
                return "MANAGER"
            return "TEAM_LEADER"
        if self.request_type == "CANCELLATION":
            return "MANAGER"
        if self.request_type == "REOPEN":
            return "SUPER_ADMIN"
        return "TEAM_LEADER"

    @property
    def notes(self):
        return getattr(self, "_notes", None)

    @notes.setter
    def notes(self, val):
        self._notes = val

    @property
    def rejection_reason(self):
        for d in self.decisions:
            if d.decision == "REJECTED":
                return d.reason
        return None

    @property
    def created_at(self):
        return self.submitted_at

    @property
    def submission_type(self):
        return self.request_type

    @submission_type.setter
    def submission_type(self, val):
        self.request_type = val

    @property
    def stage_target(self):
        return getattr(self, "_stage_target", None)

    @stage_target.setter
    def stage_target(self, val):
        self._stage_target = val

    @property
    def stage_target_label(self):
        return getattr(self, "_stage_target_label", self.stage_target or self.request_type)

    @stage_target_label.setter
    def stage_target_label(self, val):
        self._stage_target_label = val


# 19. Stage Update Details
class StageUpdateDetail(Base):
    __tablename__ = "stage_update_details"

    __table_args__ = (
        ForeignKeyConstraint(["request_id", "application_id"], ["requests.id", "requests.application_id"]),
        ForeignKeyConstraint(["application_id", "workflow_version_id"], ["applications.id", "applications.workflow_version_id"]),
        ForeignKeyConstraint(["target_stage_id", "workflow_version_id"], ["workflow_stages.id", "workflow_stages.workflow_version_id"]),
    )

    request_id = Column(BigInteger, primary_key=True)
    application_id = Column(BigInteger, nullable=False)
    workflow_version_id = Column(BigInteger, nullable=False)
    target_stage_id = Column(BigInteger, nullable=False)
    marks_not_applicable = Column(Boolean, nullable=False, default=False)
    actual_event_at = Column(DateTime(timezone=True), nullable=True)
    evidence_reference = Column(Text, nullable=True)
    field_values = Column(JSONB, nullable=False, default=dict)
    remarks = Column(Text, nullable=True)

    @property
    def notes(self):
        return self.remarks

    @notes.setter
    def notes(self, val):
        self.remarks = val


# 20. Change Request Details
class ChangeRequestDetail(Base):
    __tablename__ = "change_request_details"

    __table_args__ = (
        ForeignKeyConstraint(["request_id", "application_id"], ["requests.id", "requests.application_id"]),
    )

    request_id = Column(BigInteger, primary_key=True)
    application_id = Column(BigInteger, nullable=False)
    change_type = Column(Text, nullable=False)
    old_values = Column(JSONB, nullable=False)
    new_values = Column(JSONB, nullable=False)


# 21. Cancellation Details
class CancellationDetail(Base):
    __tablename__ = "cancellation_details"

    __table_args__ = (
        ForeignKeyConstraint(["request_id", "application_id"], ["requests.id", "requests.application_id"]),
        ForeignKeyConstraint(["application_id", "workflow_version_id"], ["applications.id", "applications.workflow_version_id"]),
        ForeignKeyConstraint(["furthest_stage_at_request_id", "workflow_version_id"], ["workflow_stages.id", "workflow_stages.workflow_version_id"]),
    )

    request_id = Column(BigInteger, primary_key=True)
    application_id = Column(BigInteger, nullable=False)
    workflow_version_id = Column(BigInteger, nullable=False)
    reason_code = Column(Text, nullable=False)
    notes = Column(Text, nullable=True)
    actual_cancellation_date = Column(Date, nullable=True)
    furthest_stage_at_request_id = Column(BigInteger, nullable=True)


# 22. Lifecycle Change Details
class LifecycleChangeDetail(Base):
    __tablename__ = "lifecycle_change_details"

    __table_args__ = (
        ForeignKeyConstraint(["request_id", "application_id"], ["requests.id", "requests.application_id"]),
    )

    request_id = Column(BigInteger, primary_key=True)
    application_id = Column(BigInteger, nullable=False)
    requested_status = Column(Text, nullable=False)
    reason = Column(Text, nullable=False)


# 23. Request Decisions
class RequestDecision(Base):
    __tablename__ = "request_decisions"

    __table_args__ = (
        UniqueConstraint("request_id", "step_no", name="request_decisions_request_id_step_no_key"),
        UniqueConstraint("request_id", "decided_by_id", name="request_decisions_request_id_decided_by_id_key"),
    )

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    request_id = Column(BigInteger, ForeignKey("requests.id"), nullable=False)
    step_no = Column(SmallInteger, nullable=False)
    acting_capacity = Column(Text, nullable=False)
    decided_by_id = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    decision = Column(Text, nullable=False)
    reason = Column(Text, nullable=True)
    decided_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    request = relationship("Request", back_populates="decisions")


# 24. Stage Events (immutable history)
class StageEvent(Base):
    __tablename__ = "stage_events"

    __table_args__ = (
        UniqueConstraint("application_id", "stage_id", name="stage_events_application_id_stage_id_key"),
        ForeignKeyConstraint(["application_id", "workflow_version_id"], ["applications.id", "applications.workflow_version_id"]),
        ForeignKeyConstraint(["stage_id", "workflow_version_id"], ["workflow_stages.id", "workflow_stages.workflow_version_id"]),
    )

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    application_id = Column(BigInteger, nullable=False)
    workflow_version_id = Column(BigInteger, nullable=False)
    stage_id = Column(BigInteger, nullable=False)
    event_type = Column(Text, nullable=False)
    request_id = Column(BigInteger, ForeignKey("requests.id"), nullable=True)
    actual_event_at = Column(DateTime(timezone=True), nullable=True)
    submitted_at = Column(DateTime(timezone=True), nullable=True)
    approved_at = Column(DateTime(timezone=True), nullable=True)
    approved_by_id = Column(BigInteger, ForeignKey("users.id"), nullable=True)
    data_quality = Column(Text, nullable=False, default="OK")
    quality_note = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)


# 25. Incentive Caps
class IncentiveCap(Base):
    __tablename__ = "incentive_caps"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    college_id = Column(BigInteger, ForeignKey("colleges.id"), nullable=False)
    max_amount = Column(Numeric(12, 2), nullable=False)
    effective_from = Column(Date, nullable=False)
    effective_to = Column(Date, nullable=True)
    set_by = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)


# 26. Branch Incentive Rates
class BranchIncentiveRate(Base):
    __tablename__ = "branch_incentive_rates"

    __table_args__ = (
        ForeignKeyConstraint(["branch_id", "college_id"], ["branch_colleges.branch_id", "branch_colleges.college_id"]),
    )

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    branch_id = Column(BigInteger, nullable=False)
    college_id = Column(BigInteger, nullable=False)
    amount = Column(Numeric(12, 2), nullable=False)
    effective_from = Column(Date, nullable=False)
    effective_to = Column(Date, nullable=True)
    configured_by = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)


# 27. Incentive Ledger (Section 3.3 Rule 17, 18, 19)
class IncentiveLedger(Base):
    __tablename__ = "incentive_ledger"
    __table_args__ = (
        CheckConstraint(
            "amount IS NULL OR branch_rate_amount IS NULL OR cap_amount IS NULL "
            "OR amount = LEAST(branch_rate_amount, cap_amount)",
            name="ck_incentive_ledger_rule17_amount_matches_rate_cap",
        ),
        UniqueConstraint("application_id", name="incentive_ledger_application_id_key"),
        UniqueConstraint("id", "application_id", name="incentive_ledger_id_application_id_key"),
        Index("ix_ledger_owner_status", "owner_user_id", "status"),
        ForeignKeyConstraint(["lost_by_request_id", "application_id"], ["requests.id", "requests.application_id"]),
    )

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    application_id = Column(BigInteger, ForeignKey("applications.id"), nullable=False)
    owner_user_id = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    qualifying_request_id = Column(BigInteger, ForeignKey("requests.id"), nullable=False, unique=True)
    rate_id = Column(BigInteger, ForeignKey("branch_incentive_rates.id"), nullable=True)
    cap_id = Column(BigInteger, ForeignKey("incentive_caps.id"), nullable=True)
    branch_rate_amount = Column(Numeric(12, 2), nullable=True)
    cap_amount = Column(Numeric(12, 2), nullable=True)
    amount = Column(Numeric(12, 2), nullable=True)
    status = Column(Text, nullable=False)
    qualified_at = Column(DateTime(timezone=True), nullable=False)
    lost_at = Column(DateTime(timezone=True), nullable=True)
    lost_by_request_id = Column(BigInteger, nullable=True)
    resolved_at = Column(DateTime(timezone=True), nullable=True)
    resolved_by_id = Column(BigInteger, ForeignKey("users.id"), nullable=True)

    @property
    def beneficiary_user_id(self):
        return self.owner_user_id

    @beneficiary_user_id.setter
    def beneficiary_user_id(self, val):
        self.owner_user_id = val

    @property
    def created_at(self):
        return self.qualified_at


# 28. Branch Targets
class BranchTarget(Base):
    __tablename__ = "branch_targets"

    __table_args__ = (UniqueConstraint("branch_id", "period_month", name="branch_targets_branch_id_period_month_key"),)

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    branch_id = Column(BigInteger, ForeignKey("branches.id"), nullable=False)
    period_month = Column(Date, nullable=False)
    target_applications = Column(Integer, nullable=True, default=0)
    target_campus_visits = Column(Integer, nullable=True, default=0)
    target_initial_admissions = Column(Integer, nullable=True, default=0)
    target_final_enrollments = Column(Integer, nullable=True, default=0)
    set_by = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)


# 29. Team Targets
class TeamTarget(Base):
    __tablename__ = "team_targets"

    __table_args__ = (UniqueConstraint("team_id", "period_month", name="team_targets_team_id_period_month_key"),)

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    team_id = Column(BigInteger, ForeignKey("teams.id"), nullable=False)
    period_month = Column(Date, nullable=False)
    target_applications = Column(Integer, nullable=True, default=0)
    target_final_enrollments = Column(Integer, nullable=True, default=0)
    set_by = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)


# 30. Notifications
class Notification(Base):
    __tablename__ = "notifications"

    __table_args__ = (
        Index("uq_notification_dedupe", "recipient_user_id", "request_id", "notification_type", unique=True, postgresql_where=text("request_id IS NOT NULL")),
        Index("ix_notifications_unread", "recipient_user_id", text("created_at DESC"), postgresql_where=text("read_at IS NULL")),
    )

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    recipient_user_id = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    notification_type = Column(Text, nullable=False)
    title = Column(Text, nullable=False)
    body = Column(Text, nullable=False)
    application_id = Column(BigInteger, ForeignKey("applications.id"), nullable=True)
    request_id = Column(BigInteger, ForeignKey("requests.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    read_at = Column(DateTime(timezone=True), nullable=True)

    @property
    def is_read(self) -> bool:
        return self.read_at is not None

    @is_read.setter
    def is_read(self, val: bool):
        self.read_at = utc_now() if val else None


# 31. Audit Logs (immutable event log)
class AuditLog(Base):
    __tablename__ = "audit_logs"

    __table_args__ = (
        Index("ix_audit_entity", "entity_type", "entity_id"),
        Index("ix_audit_branch_time", "branch_id", text("occurred_at DESC")),
        Index("ix_audit_actor", "actor_user_id"),
    )

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    occurred_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    actor_user_id = Column(BigInteger, ForeignKey("users.id"), nullable=True)
    actor_role = Column(Text, nullable=False)
    branch_id = Column(BigInteger, ForeignKey("branches.id"), nullable=True)
    action = Column(Text, nullable=False)
    entity_type = Column(Text, nullable=False)
    entity_id = Column(Text, nullable=False)
    request_id = Column(BigInteger, ForeignKey("requests.id"), nullable=True)
    before_values = Column(JSONB, nullable=True)
    after_values = Column(JSONB, nullable=True)
    ip_address = Column(INET, nullable=True)

    actor = relationship("User", foreign_keys=[actor_user_id])

    @property
    def team_id(self):
        if self.after_values and isinstance(self.after_values, dict):
            v = self.after_values.get("team_id")
            return str(v) if v is not None else None
        return None

    @property
    def team_name(self):
        if self.after_values and isinstance(self.after_values, dict):
            return self.after_values.get("team_name")
        return None

    @property
    def employee_id(self):
        if self.after_values and isinstance(self.after_values, dict):
            v = self.after_values.get("employee_id")
            return str(v) if v is not None else None
        return None

    @property
    def employee_name(self):
        if self.after_values and isinstance(self.after_values, dict):
            return self.after_values.get("employee_name")
        return None

    @property
    def actor_name(self):
        if self.after_values and isinstance(self.after_values, dict) and "actor_name" in self.after_values:
            return self.after_values.get("actor_name")
        if self.actor:
            return self.actor.full_name
        return "System"

    @property
    def previous_value(self):
        if self.before_values and isinstance(self.before_values, dict) and "text" in self.before_values:
            return self.before_values.get("text")
        return None

    @property
    def new_value(self):
        if self.after_values and isinstance(self.after_values, dict) and "text" in self.after_values:
            return self.after_values.get("text")
        return None

    @property
    def reason(self):
        if self.after_values and isinstance(self.after_values, dict):
            return self.after_values.get("reason")
        return None


    def __init__(self, **kwargs):
        if "id" in kwargs and isinstance(kwargs["id"], str):
            kwargs.pop("id")
        actor_id = kwargs.pop("actor_id", None)
        if actor_id and "actor_user_id" not in kwargs:
            kwargs["actor_user_id"] = int(actor_id) if str(actor_id).isdigit() else None

        legacy_meta = {}
        for key in ["team_id", "team_name", "employee_id", "employee_name", "actor_name", "reason"]:
            if key in kwargs:
                legacy_meta[key] = kwargs.pop(key)

        if "previous_value" in kwargs:
            pv = kwargs.pop("previous_value")
            if pv is not None:
                if kwargs.get("before_values") is None:
                    kwargs["before_values"] = {}
                if isinstance(kwargs["before_values"], dict):
                    kwargs["before_values"]["text"] = str(pv)

        if "new_value" in kwargs:
            nv = kwargs.pop("new_value")
            if nv is not None:
                if kwargs.get("after_values") is None:
                    kwargs["after_values"] = {}
                if isinstance(kwargs["after_values"], dict):
                    kwargs["after_values"]["text"] = str(nv)

        if legacy_meta:
            if kwargs.get("after_values") is None:
                kwargs["after_values"] = {}
            if isinstance(kwargs["after_values"], dict):
                kwargs["after_values"].update(legacy_meta)

        if "actor_role" not in kwargs:
            kwargs["actor_role"] = "SYSTEM"

        super().__init__(**kwargs)

    @property
    def created_at(self):
        return self.occurred_at

    @created_at.setter
    def created_at(self, val):
        self.occurred_at = val


# Aliases mapping retired parallel models to approved 31 tables
Request = Request
BranchIncentiveRate = BranchIncentiveRate
IncentiveLedger = IncentiveLedger
AuditLog = AuditLog

# 32. Admission Targets
class AdmissionTarget(Base):
    __tablename__ = "admission_targets"

    __table_args__ = (
        UniqueConstraint("target_type", "team_id", "period_type", name="uq_target_team_period"),
        UniqueConstraint("target_type", "user_id", "period_type", name="uq_target_user_period"),
    )

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    target_type = Column(Text, nullable=False)  # 'TEAM' or 'INDIVIDUAL'
    team_id = Column(BigInteger, ForeignKey("teams.id"), nullable=True)
    user_id = Column(BigInteger, ForeignKey("users.id"), nullable=True)
    branch_id = Column(BigInteger, ForeignKey("branches.id"), nullable=False)
    period_type = Column(Text, nullable=False)  # 'DAILY', 'WEEKLY', 'MONTHLY'
    target_admissions = Column(Integer, nullable=False)
    set_by = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)


# 33. Target History
class TargetHistory(Base):
    __tablename__ = "target_history"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    target_id = Column(BigInteger, nullable=False)
    target_type = Column(Text, nullable=False)
    entity_id = Column(BigInteger, nullable=False)
    period_type = Column(Text, nullable=False)
    old_target = Column(Integer, nullable=True)
    new_target = Column(Integer, nullable=False)
    changed_by = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    change_reason = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)


# 34. Campus Daily Updates
class CampusDailyUpdate(Base):
    __tablename__ = "campus_daily_updates"

    __table_args__ = (
        UniqueConstraint("branch_id", "date", name="uq_campus_branch_date"),
    )

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    date = Column(Date, nullable=False)
    coordinator_user_id = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    branch_id = Column(BigInteger, ForeignKey("branches.id"), nullable=False)
    expected_visitors = Column(Integer, nullable=False, default=0)
    morning_submitted_at = Column(DateTime(timezone=True), nullable=True)
    actual_visitors = Column(Integer, nullable=True)
    converted_admissions = Column(Integer, nullable=True)
    evening_submitted_at = Column(DateTime(timezone=True), nullable=True)
    submission_status = Column(Text, nullable=False, default="PENDING_MORNING")
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)


# 35. Scheduled Reports Log
class ScheduledReportsLog(Base):
    __tablename__ = "scheduled_reports_log"

    __table_args__ = (
        UniqueConstraint("report_type", "period_start", "period_end", "recipient_user_id", name="uq_report_delivery"),
    )

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    report_type = Column(Text, nullable=False)  # 'WEEKLY', 'MONTHLY'
    period_start = Column(Date, nullable=False)
    period_end = Column(Date, nullable=False)
    recipient_user_id = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    recipient_email = Column(Text, nullable=False)
    branch_id = Column(BigInteger, ForeignKey("branches.id"), nullable=True)
    status = Column(Text, nullable=False)  # 'SENT', 'FAILED', 'RETRYING'
    error_message = Column(Text, nullable=True)
    metrics_snapshot = Column(JSONB, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)


# This financial table is created and protected by the approved root SQL
# migration. It intentionally has no ORM class or adjustment execution path;
# mirroring its declaration in metadata prevents Alembic autogenerate from
# proposing that the protected table be dropped.
SQL_OWNED_INCENTIVE_ADJUSTMENTS = Table(
    "incentive_adjustments",
    Base.metadata,
    Column("id", BigInteger, Identity(always=True), primary_key=True),
    Column("adjustment_no", Text, nullable=False, unique=True, server_default=FetchedValue()),
    Column("ledger_id", BigInteger, nullable=False),
    Column("application_id", BigInteger, nullable=False),
    Column("adjustment_type", Text, nullable=False),
    Column("decision", Text, nullable=False),
    Column("adjusted_amount", Numeric(12, 2), nullable=True),
    Column("rate_id", BigInteger, ForeignKey("branch_incentive_rates.id"), nullable=True),
    Column("cap_id", BigInteger, ForeignKey("incentive_caps.id"), nullable=True),
    Column("reopened_request_id", BigInteger, nullable=True),
    Column("decided_by_id", BigInteger, ForeignKey("users.id"), nullable=False),
    Column("justification", Text, nullable=False),
    Column("decided_at", DateTime(timezone=True), nullable=False, server_default=FetchedValue()),
    Column("created_at", DateTime(timezone=True), nullable=False, server_default=FetchedValue()),
    ForeignKeyConstraint(["ledger_id", "application_id"], ["incentive_ledger.id", "incentive_ledger.application_id"]),
    ForeignKeyConstraint(["reopened_request_id", "application_id"], ["requests.id", "requests.application_id"]),
    CheckConstraint("adjusted_amount >= 0"),
    CheckConstraint("adjustment_type IN ('NOT_CONFIGURED_SETTLEMENT','REOPENED_REINSTATEMENT','DISCRETIONARY_OVERRIDE')"),
    CheckConstraint("decision IN ('APPROVED','REJECTED')"),
    CheckConstraint("length(trim(justification)) >= 10"),
    CheckConstraint("(decision = 'APPROVED' AND adjusted_amount IS NOT NULL) OR (decision = 'REJECTED' AND adjusted_amount IS NULL)"),
    UniqueConstraint("ledger_id", "adjustment_type"),
)


# 36. Login OTP Challenges
class LoginOtpChallenge(Base):
    __tablename__ = "login_otp_challenges"
    __table_args__ = (
        Index("ix_login_otp_challenges_user_created", "user_id", "created_at"),
        Index("ix_login_otp_challenges_ip_created", "client_ip", "created_at"),
        Index("idx_otp_challenge_lookup", "challenge_id"),
    )

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    challenge_id = Column(Text, nullable=False, unique=True)
    user_id = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    phone = Column(Text, nullable=False)
    client_ip = Column(INET, nullable=True)
    otp_hash = Column(Text, nullable=False)
    salt = Column(Text, nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    attempts = Column(Integer, nullable=False, default=0)
    is_used = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)


# 37. Challenges
class Challenge(Base):
    __tablename__ = "challenges"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    scope_type = Column(String, nullable=False)  # 'COMPANY', 'BRANCH'
    branch_id = Column(BigInteger, ForeignKey("branches.id"), nullable=True)
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    required_admissions = Column(Integer, nullable=False)
    reward_amount = Column(Numeric(12, 2), nullable=False)
    start_time = Column(DateTime(timezone=True), nullable=False)
    duration_hours = Column(Integer, nullable=False, default=24)
    end_time = Column(DateTime(timezone=True), nullable=False)
    eligibility_criteria = Column(String, nullable=False, default="ALL_CALLERS")
    status = Column(String, nullable=False, default="PUBLISHED")  # 'DRAFT', 'PUBLISHED', 'COMPLETED', 'EXPIRED', 'CANCELLED'
    created_by = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    branch = relationship("Branch", foreign_keys=[branch_id])
    creator = relationship("User", foreign_keys=[created_by])
    participants = relationship("ChallengeParticipant", back_populates="challenge", cascade="all, delete-orphan")


# 38. Challenge Participants
class ChallengeParticipant(Base):
    __tablename__ = "challenge_participants"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    challenge_id = Column(BigInteger, ForeignKey("challenges.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    response_status = Column(String, nullable=False)  # 'ACCEPTED', 'DECLINED', 'PENDING'
    responded_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    completed_admissions = Column(Integer, nullable=False, default=0)
    is_completed = Column(Boolean, nullable=False, default=False)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    reward_status = Column(String, nullable=False, default="PENDING_APPROVAL")  # 'PENDING_APPROVAL', 'APPROVED', 'PAID', 'REJECTED'
    reward_approved_by = Column(BigInteger, ForeignKey("users.id"), nullable=True)
    reward_approved_at = Column(DateTime(timezone=True), nullable=True)
    reward_notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    challenge = relationship("Challenge", back_populates="participants")
    user = relationship("User", foreign_keys=[user_id])
    approver = relationship("User", foreign_keys=[reward_approved_by])


# 39. Challenge Admission Logs
class ChallengeAdmissionLog(Base):
    __tablename__ = "challenge_admission_logs"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    challenge_id = Column(BigInteger, ForeignKey("challenges.id", ondelete="CASCADE"), nullable=False)
    participant_id = Column(BigInteger, ForeignKey("challenge_participants.id", ondelete="CASCADE"), nullable=False)
    application_id = Column(BigInteger, ForeignKey("applications.id"), nullable=False)
    counted_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)


def utc_now():
    return datetime.now(timezone.utc)
