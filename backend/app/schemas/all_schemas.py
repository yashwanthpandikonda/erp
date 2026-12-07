from typing import Optional, List, Any, Dict, Union
from pydantic import BaseModel, Field, field_validator
from datetime import datetime


# Auth Schemas
class LoginRequest(BaseModel):
    model_config = {"extra": "forbid"}
    phone_or_email: str
    password: str


class VerifyOtpRequest(BaseModel):
    challenge_id: str
    otp: str


class ResendOtpRequest(BaseModel):
    challenge_id: str


class LoginOtpChallengeResponse(BaseModel):
    requires_otp: bool = True
    challenge_id: str
    masked_phone: str
    dev_otp: Optional[str] = None
    message: str = "6-digit OTP code sent via SMS."


class UserProfile(BaseModel):
    id: str
    name: str
    phone: str
    email: Optional[str] = None
    role: str
    branchId: str
    branchName: str
    teamId: Optional[str] = None
    teamName: Optional[str] = None
    tlId: Optional[str] = None
    managerId: Optional[str] = None
    branchAdminId: Optional[str] = None
    authorizedTeamIds: List[str] = []
    avatar: Optional[str] = None
    designation: str
    active: bool = True
    mustChangePassword: bool = False
    must_change_password: Optional[bool] = None
    employee_id: Optional[str] = None
    createdAt: Optional[str] = None


class TokenResponse(BaseModel):
    access_token: Optional[str] = None
    token_type: str = "bearer"
    refresh_token: Optional[str] = None
    expires_in: Optional[int] = 3600
    user: Optional[UserProfile] = None
    requires_otp: Optional[bool] = False
    challenge_id: Optional[str] = None
    masked_phone: Optional[str] = None
    dev_otp: Optional[str] = None
    message: Optional[str] = None


class CreateEmployeeRequest(BaseModel):
    name: str
    phone: str
    role: str
    branch_id: str
    email: Optional[str] = None
    employee_id: Optional[str] = None
    team_id: Optional[str] = None
    designation: Optional[str] = None
    generate_temporary_password: bool = True
    temporary_password: Optional[str] = None
    daily_admission_target: Optional[int] = None
    weekly_admission_target: Optional[int] = None
    monthly_admission_target: Optional[int] = None

    @field_validator("phone")
    def validate_employee_phone(cls, v: str) -> str:
        clean = "".join(filter(str.isdigit, v))
        if len(clean) > 10 and clean.startswith("91"):
            clean = clean[2:]
        if len(clean) != 10 or clean[0] not in ["6", "7", "8", "9"]:
            raise ValueError("Phone number must be a valid 10-digit Indian number starting with 6, 7, 8, or 9.")
        return clean


class CreateEmployeeResponse(BaseModel):
    user: UserProfile
    temporary_password: Optional[str] = None
    must_change_password: bool = True
    message: str


class ChangePasswordRequest(BaseModel):
    old_password: Optional[str] = None
    current_password: Optional[str] = None
    new_password: str
    confirm_password: Optional[str] = None


class ChangePasswordResponse(BaseModel):
    status: str = "success"
    success: bool = True
    message: str
    must_change_password: Optional[bool] = False
    user: Optional[UserProfile] = None


class ReissuePasswordRequest(BaseModel):
    reason: Optional[str] = None


class ReissuePasswordResponse(BaseModel):
    user_id: str
    employee_name: str
    temporary_password: str
    must_change_password: bool = True
    message: str


class RefreshTokenRequest(BaseModel):
    refresh_token: Optional[str] = None


class LogoutRequest(BaseModel):
    refresh_token: Optional[str] = None


class SessionItemResponse(BaseModel):
    id: str
    created_at: str
    expires_at: str
    last_used_at: Optional[str] = None
    is_active: bool
    ip_address: Optional[str] = None
    user_agent: Optional[str] = None



# Application Schemas
class ApplicationDuplicateCheck(BaseModel):
    student_phone: str
    college_id: Union[str, int]


class ApplicationDuplicateCheckResponse(BaseModel):
    is_duplicate: bool
    existing_application_id: Optional[Union[str, int]] = None
    status: Optional[str] = None
    message: str


class ApplicationCreate(BaseModel):
    student_name: str
    student_phone: str
    student_email: Optional[str] = None
    student_city: Optional[str] = None
    college_id: Union[str, int]
    course_id: Optional[str] = None
    course_name: Optional[str] = None
    branch_id: Optional[Union[str, int]] = None
    referral_type: Optional[str] = "NORMAL"
    lead_source: Optional[str] = "Direct / Telecalling"
    notes: Optional[str] = None
    review_status: Optional[str] = None

    @field_validator("student_phone")
    @classmethod
    def validate_student_phone(cls, v: str) -> str:
        clean = "".join(filter(str.isdigit, v))[-10:]
        if len(clean) != 10:
            raise ValueError("Student phone must be a valid 10-digit number.")
        if clean[0] not in ("6", "7", "8", "9"):
            raise ValueError("Student phone must start with 9, 8, 7, or 6.")
        return clean

    @field_validator("review_status", mode="before")
    @classmethod
    def check_review_status(cls, v):
        if v is not None and v not in {"DRAFT", "PENDING_REVIEW"}:
            raise ValueError('Applications may only be created as drafts or submitted for review.')
        return v


class StageUpdateRequest(BaseModel):
    stage: str
    stage_label: Optional[str] = None
    stage_id: Optional[Union[str, int]] = None
    actual_event_at: Optional[Union[str, datetime]] = None
    marks_not_applicable: Optional[bool] = False
    evidence_reference: Optional[str] = None
    notes: Optional[str] = None


class CancellationRequestSchema(BaseModel):
    reason: str
    reason_code: Optional[str] = None
    notes: Optional[str] = None
    actual_cancellation_date: Optional[str] = None


class ChangeRequestSchema(BaseModel):
    change_type: str  # 'STUDENT_DETAILS' or 'COURSE_CHANGE'
    old_values: Dict[str, Any]
    new_values: Dict[str, Any]


class ReopenRequestSchema(BaseModel):
    reason: str


class ApplicationResponse(BaseModel):
    id: Union[str, int]
    app_no: Optional[str] = None
    student_id: Union[str, int]
    student_name: str
    student_phone: str
    student_email: Optional[str] = None
    college_id: Union[str, int]
    college_name: str
    course_id: Optional[str] = None
    course_name: Optional[str] = None
    branch_id: Union[str, int]
    lead_source: Optional[str] = None
    branch_name: Optional[str] = None
    branch_code: Optional[str] = None
    team_id: Optional[Union[str, int]] = None
    team_name: Optional[str] = None
    created_by_user_id: Union[str, int]
    created_by_name: Optional[str] = None
    owner_user_id: Union[str, int]
    owner_name: Optional[str] = None
    assigned_team_leader_name: Optional[str] = None
    assigned_team_leader_id: Optional[int] = None
    assigned_manager_name: Optional[str] = None
    assigned_manager_id: Optional[int] = None
    referral_type: str = "NORMAL"
    current_stage: str
    current_stage_label: Optional[str] = None
    review_status: str
    lifecycle_status: str
    is_cancelled: bool = False
    cancellation_reason: Optional[str] = None
    workflow_version_id: Optional[Union[str, int]] = "1"
    possible_duplicate: bool = False
    duplicate_flag_reason: Optional[str] = None
    stage_history: List[Dict[str, Any]] = []
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class LifecycleChangeRequestSchema(BaseModel):
    requested_status: str
    reason: str
    notes: Optional[str] = None


# Approval Schemas
class ApprovalDecisionRequest(BaseModel):
    decision: str  # APPROVED or REJECTED
    remarks: Optional[str] = None


class RequestResponse(BaseModel):
    id: Union[str, int]
    request_no: Optional[str] = None
    application_id: Union[str, int]
    app_no: Optional[str] = None
    student_name: Optional[str] = None
    college_name: Optional[str] = None
    branch_id: Optional[Union[str, int]] = None
    branch_name: Optional[str] = None
    team_id: Optional[Union[str, int]] = None
    team_name: Optional[str] = None
    course_name: Optional[str] = None
    submission_type: str
    stage_target: Optional[str] = None
    stage_target_label: Optional[str] = None
    status: str
    applicant_id: Union[str, int]
    applicant_name: str
    applicant_role: str
    current_step: int = 1
    required_steps: int = 1
    target_reviewer_role: Optional[str] = None
    target_reviewer_id: Optional[Union[str, int]] = None
    rejection_reason: Optional[str] = None
    notes: Optional[str] = None
    created_at: Optional[datetime] = None
    days_waiting: Optional[int] = 0
    details: Optional[Dict[str, Any]] = None
    earlier_decisions: Optional[List[Dict[str, Any]]] = None
    decided_at: Optional[datetime] = None
    decided_by_name: Optional[str] = None
    decision_remarks: Optional[str] = None


class NotificationResponse(BaseModel):
    id: Union[str, int]
    recipient_user_id: Union[str, int]
    notification_type: str
    title: str
    body: str
    application_id: Optional[Union[str, int]] = None
    request_id: Optional[Union[str, int]] = None
    created_at: datetime
    read_at: Optional[datetime] = None


# Incentive Schemas
class IncentiveSummaryResponse(BaseModel):
    beneficiary_user_id: str
    historical_gross_earned: float
    currently_eligible_earned: float
    approved_credits_deductions: float
    net_payable_entitlement: float
    gross_successful_disbursements: float
    reversed_disbursements: float
    net_cash_paid_and_retained: float
    remaining_payable_amount: float  # Enforces Rule 10: MAX(0, net_payable_entitlement - net_cash_paid)
    gross_recoverable_deficit: float
    remaining_recoverable_debt: float


class IncentiveLedgerItemResponse(BaseModel):
    id: str
    application_id: str
    app_no: Optional[str] = None
    student_name: Optional[str] = None
    college_name: Optional[str] = None
    beneficiary_user_id: str
    beneficiary_name: str
    college_id: str
    milestone_stage: str
    amount: Optional[float] = None
    status: str
    notes: Optional[str] = None
    created_at: Optional[datetime] = None
    lost_at: Optional[datetime] = None


class IncentiveMilestoneBreakdownResponse(BaseModel):
    college_id: str
    college_name: str
    milestone_stage: str
    qualifying_count: int
    total_amount: float


class IncentiveBranchKpiItem(BaseModel):
    branch_id: str
    branch_name: str
    city: str
    earned_amount: float
    qualifying_admissions_count: int
    lost_amount: float
    lost_admissions_count: int
    unconfigured_count: int


class IncentiveKpiCompanyTotal(BaseModel):
    earned_amount: float
    qualifying_admissions_count: int
    lost_amount: float
    lost_admissions_count: int
    unconfigured_count: int


class IncentiveKpiSummaryResponse(BaseModel):
    period: str
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    company_total: IncentiveKpiCompanyTotal
    branches: List[IncentiveBranchKpiItem]


class IncentiveDrilldownApplicationItem(BaseModel):
    application_id: str
    student_name: str
    student_phone: Optional[str] = None
    student_city: Optional[str] = None
    college_id: str
    college_name: str
    course_name: Optional[str] = None
    branch_id: str
    branch_name: Optional[str] = None
    team_id: Optional[str] = None
    team_name: Optional[str] = None
    caller_id: str
    caller_name: str
    milestone_stage: str
    amount: Optional[float] = None
    status: str
    approval_date: Optional[str] = None
    approved_by_manager_name: Optional[str] = None
    lost_at: Optional[str] = None
    notes: Optional[str] = None


class IncentiveCallerDrilldownItem(BaseModel):
    caller_id: str
    caller_name: str
    team_id: Optional[str] = None
    team_name: Optional[str] = None
    branch_id: str
    earned_amount: float
    qualifying_admissions_count: int
    lost_amount: float
    unconfigured_count: int
    applications: List[IncentiveDrilldownApplicationItem] = []


class IncentiveTeamDrilldownItem(BaseModel):
    team_id: str
    team_name: str
    branch_id: str
    manager_name: Optional[str] = None
    tl_name: Optional[str] = None
    earned_amount: float
    qualifying_admissions_count: int
    lost_amount: float
    unconfigured_count: int
    callers: List[IncentiveCallerDrilldownItem] = []


class IncentiveBranchDrilldownResponse(BaseModel):
    branch_id: str
    branch_name: str
    city: str
    earned_amount: float
    qualifying_admissions_count: int
    lost_amount: float
    unconfigured_count: int
    teams: List[IncentiveTeamDrilldownItem] = []


# Team Management Schemas
class TeamMemberInfo(BaseModel):
    id: str
    name: str
    phone: Optional[str] = None
    email: Optional[str] = None
    role: str
    designation: Optional[str] = None
    active: bool = True
    isActive: bool = True
    teamId: Optional[str] = None
    teamName: Optional[str] = None
    branchId: Optional[str] = None
    branchName: Optional[str] = None


class EligibleLeaderInfo(BaseModel):
    id: str
    name: str
    phone: Optional[str] = None
    email: Optional[str] = None
    role: str
    designation: Optional[str] = None
    branch_id: str
    branch_name: str
    current_team_id: Optional[str] = None
    current_team_name: Optional[str] = None
    is_eligible: bool
    is_current_leader: bool
    eligibility_status: str  # "AVAILABLE", "CURRENT_LEADER", "ASSIGNED_OTHER_TEAM", "INELIGIBLE"
    eligibility_message: str


class EligibleLeadersResponse(BaseModel):
    team_id: str
    team_name: str
    branch_id: str
    branch_name: str
    leaders: List[EligibleLeaderInfo]


class TeamDetailResponse(BaseModel):
    id: str
    name: str
    description: Optional[str] = None
    branchId: str
    branchName: str
    managerId: Optional[str] = None
    managerName: Optional[str] = None
    tlId: Optional[str] = None
    tlName: Optional[str] = None
    tlPhone: Optional[str] = None
    collegeId: Optional[str] = None
    collegeName: Optional[str] = None
    callersCount: int
    callers: List[TeamMemberInfo] = []
    status: str  # ACTIVE or INACTIVE
    active: bool
    targetApplications: int = 100
    createdAt: Optional[str] = None
    updatedAt: Optional[str] = None


class TeamSummaryMetrics(BaseModel):
    totalTeams: int
    activeTeamLeaders: int
    totalCallers: int
    unassignedCallers: int


class ConflictedTeamInfo(BaseModel):
    id: str
    name: str
    branch_id: str
    branch_name: str
    is_active: bool
    created_at: Optional[str] = None
    callers_count: int = 0


class AssignmentConflict(BaseModel):
    tl_id: str
    tl_name: str
    tl_phone: Optional[str] = None
    branch_id: str
    teams: List[ConflictedTeamInfo] = []


class ResolveConflictRequest(BaseModel):
    tl_id: str
    keep_team_id: Optional[str] = None
    reason: Optional[str] = None


class TeamManagementResponse(BaseModel):
    branchId: str
    branchName: str
    summary: TeamSummaryMetrics
    teams: List[TeamDetailResponse]
    unassignedCallers: List[TeamMemberInfo]
    eligibleTeamLeaders: List[TeamMemberInfo]
    conflicts: List[AssignmentConflict] = []


class CreateTeamRequest(BaseModel):
    name: str
    description: Optional[str] = None
    branch_id: Optional[str] = None
    tl_id: Optional[str] = None
    initial_caller_ids: List[str] = []
    college_id: Optional[str] = None


class UpdateTeamRequest(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    is_active: Optional[bool] = None


class AssignLeaderRequest(BaseModel):
    team_id: str
    tl_id: str
    reason: Optional[str] = None
    confirm_reassignment: Optional[bool] = False


class PromoteCallerRequest(BaseModel):
    caller_id: str
    reason: str
    assign_team_id: Optional[str] = None


class ManageCallersRequest(BaseModel):
    team_id: str
    caller_ids_to_add: List[str] = []
    caller_ids_to_remove: List[str] = []
    reason: Optional[str] = None


class AuditLogResponse(BaseModel):
    id: str
    action: str
    entity_type: str
    entity_id: str
    team_id: Optional[str] = None
    team_name: Optional[str] = None
    employee_id: Optional[str] = None
    employee_name: Optional[str] = None
    previous_value: Optional[str] = None
    new_value: Optional[str] = None
    reason: Optional[str] = None
    actor_name: str
    actor_role: str
    created_at: Optional[str] = None


AuditLogResponse = AuditLogResponse


# Branch Management Schemas
class BranchCreateRequest(BaseModel):
    name: str
    code: str
    address: Optional[str] = ""
    city: str = ""
    state: str = ""
    pin_code: Optional[str] = ""
    phone: Optional[str] = ""
    target_enrollments: int = 100
    email: Optional[str] = None
    active: bool = True


class BranchUpdateRequest(BaseModel):
    name: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pin_code: Optional[str] = None
    phone: Optional[str] = None
    target_enrollments: Optional[int] = None
    email: Optional[str] = None
    active: Optional[bool] = None


class BranchDeactivateRequest(BaseModel):
    reason: str


class BranchItemResponse(BaseModel):
    id: str
    name: str
    code: str
    address: str
    city: str
    state: str
    pin_code: str
    phone: str
    email: Optional[str] = None
    active: bool
    target_enrollments: int
    deactivation_reason: Optional[str] = None
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class BranchDependencyCheckResponse(BaseModel):
    branch_id: str
    branch_name: str
    active_employees: int
    managers: int
    team_leaders: int
    callers: int
    applications: int
    pending_approvals: int
    incentive_ledger_entries: int
    can_deactivate: bool
    warning_message: Optional[str] = None



class UserDeactivateRequest(BaseModel):
    reason: Optional[str] = 'Employee departure / deactivation'

class ApplicationHandoverRequest(BaseModel):
    from_user_id: int
    to_user_id: int
    application_ids: Optional[List[int]] = None
    reason: Optional[str] = 'Application handover / employee reassignment'
