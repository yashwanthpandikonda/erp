import { User } from '../types/auth';

function getCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'));
  return match ? decodeURIComponent(match[2]) : null;
}

/**
 * Callers ERP — Centralized API Client
 * Connects the React frontend to the FastAPI local backend.
 * Uses secure HttpOnly SameSite cookies exclusively.
 * Tokens are never accessed, stored or readable by JavaScript.
 */
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1';

class ApiClient {
  private refreshPromise: Promise<boolean> | null = null;
  private onSessionExpiredCallback: (() => void) | null = null;

  constructor() {}

  setOnSessionExpired(cb: (() => void) | null) {
    this.onSessionExpiredCallback = cb;
  }

  /**
   * Refreshes the session token via HttpOnly cookie with a single-flight mutex.
   * Concurrent 401s share this single promise to prevent token rotation collisions.
   */
  async refreshSession(): Promise<boolean> {
    if (this.refreshPromise) {
      return this.refreshPromise;
    }

    this.refreshPromise = (async () => {
      try {
        const url = `${API_BASE_URL}/auth/refresh`;
        const res = await fetch(url, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
        });

        if (!res.ok) {
          if (this.onSessionExpiredCallback) {
            this.onSessionExpiredCallback();
          }
          return false;
        }

        return true;
      } catch (_) {
        if (this.onSessionExpiredCallback) {
          this.onSessionExpiredCallback();
        }
        return false;
      } finally {
        this.refreshPromise = null;
      }
    })();

    return this.refreshPromise;
  }

  private async request<T>(endpoint: string, options: RequestInit = {}, isRetry = false): Promise<T> {
    const url = `${API_BASE_URL}${endpoint}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string> || {}),
    };
    const csrfToken = getCookie('callers_csrf_token');
    if (csrfToken) {
      headers['X-CSRF-Token'] = csrfToken;
    }

    try {
      const response = await fetch(url, {
        ...options,
        credentials: 'include',
        headers,
      });

      // Intercept 401: attempt cookie refresh exactly once (except on auth/login or auth/refresh)
      if (response.status === 401 && !isRetry && !endpoint.includes('/auth/login') && !endpoint.includes('/auth/refresh')) {
        const refreshed = await this.refreshSession();
        if (refreshed) {
          // Retry original request once after cookie refresh
          return this.request<T>(endpoint, options, true);
        }
      }

      if (!response.ok) {
        let errorDetail = `HTTP Error ${response.status}: ${response.statusText}`;
        try {
          const errJson = await response.json();
          if (errJson.detail) {
            errorDetail = typeof errJson.detail === 'string' ? errJson.detail : JSON.stringify(errJson.detail);
          }
        } catch (_) {
          // Response was not JSON
        }
        throw new Error(errorDetail);
      }

      return (await response.json()) as T;
    } catch (err: any) {
      throw err;
    }
  }

  // --- Auth Endpoints ---
  async login(phoneOrEmail: string, password: string) {
    return this.request<{
      success?: boolean;
      user?: any;
      requires_otp?: boolean;
      challenge_id?: string;
      masked_phone?: string;
      dev_otp?: string;
      message?: string;
    }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ phone_or_email: phoneOrEmail, password }),
    });
  }

  async verifyOtp(challengeId: string, otp: string) {
    return this.request<{ success?: boolean; user?: any; requires_otp?: boolean }>('/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ challenge_id: challengeId, otp }),
    });
  }

  async resendOtp(challengeId: string) {
    return this.request<{ success: boolean; challenge_id: string; masked_phone: string; dev_otp?: string; message: string }>('/auth/resend-otp', {
      method: 'POST',
      body: JSON.stringify({ challenge_id: challengeId }),
    });
  }

  // --- Target Management Endpoints ---
  async getTargetSummary(periodType: string = 'MONTHLY') {
    return this.request<{
      todays_earnings: { amount: number; currency: string; qualifying_admissions: number; label: string };
      admission_target: { target: number; configured: boolean; completed: number; remaining: number; percentage: number; period_type: string; label: string };
    }>(`/targets/summary?period_type=${encodeURIComponent(periodType)}`);
  }

  async setTeamTarget(teamId: number, periodType: string, targetAdmissions: number, changeReason?: string) {
    return this.request<any>('/targets/team', {
      method: 'POST',
      body: JSON.stringify({
        team_id: teamId,
        period_type: periodType,
        target_admissions: targetAdmissions,
        change_reason: changeReason,
      }),
    });
  }

  async setIndividualTarget(
    userIdOrData: number | { user_id: number; period_type: string; target_admissions: number; change_reason?: string },
    periodType?: string,
    targetAdmissions?: number,
    changeReason?: string
  ) {
    let payload: any;
    if (typeof userIdOrData === 'object' && userIdOrData !== null) {
      payload = userIdOrData;
    } else {
      payload = {
        user_id: userIdOrData,
        period_type: periodType,
        target_admissions: targetAdmissions,
        change_reason: changeReason,
      };
    }
    return this.request<any>('/targets/individual', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async getTargetHistory(
    entityIdOrParams?: number | { entity_id?: number; target_type?: string },
    targetType?: string
  ) {
    const query = new URLSearchParams();
    if (typeof entityIdOrParams === 'object' && entityIdOrParams !== null) {
      if (entityIdOrParams.entity_id) query.append('entity_id', String(entityIdOrParams.entity_id));
      if (entityIdOrParams.target_type) query.append('target_type', entityIdOrParams.target_type);
    } else {
      if (entityIdOrParams) query.append('entity_id', String(entityIdOrParams));
      if (targetType) query.append('target_type', targetType);
    }
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<any[]>(`/targets/history${qs}`);
  }

  // --- College Approval Workflow Endpoints ---
  async listColleges(includePending: boolean = false, statusFilter?: string) {
    const query = new URLSearchParams();
    if (includePending) query.append('include_pending', 'true');
    if (statusFilter) query.append('status_filter', statusFilter);
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<any[]>(`/colleges${qs}`);
  }

  async createCollege(data: {
    code: string;
    name: string;
    location: string;
    state: string;
    institution_type?: string;
    popular_programs?: string;
    estimated_annual_intake?: number;
  }) {
    return this.request<any>('/colleges', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async listCollegeWorkflows(id: number) {
    return this.request<Array<{
      id: number; version_no: number; is_active: boolean;
      stages: Array<{ id: number; name: string; stage_order: number; description?: string | null; completion_requirements?: string | null; stage_type: string; is_required: boolean; can_skip: boolean; required_fields: unknown[] }>;
    }>>(`/colleges/${id}/workflows`);
  }

  async publishCollegeWorkflow(id: number, data: {
    stages: Array<{ name: string; description?: string; completion_requirements?: string; stage_type: string; is_required: boolean; can_skip: boolean; required_fields: unknown[] }>;
    change_notes?: string;
  }) {
    return this.request<any>(`/colleges/${id}/workflows`, { method: 'POST', body: JSON.stringify(data) });
  }

  async updateCollegeDetails(id: number, data: Parameters<ApiClient['createCollege']>[0]) {
    return this.request<any>(`/colleges/${id}`, { method: 'PUT', body: JSON.stringify(data) });
  }

  async setCollegeActive(id: number, active: boolean) {
    return this.request<any>(`/colleges/${id}/status`, { method: 'PATCH', body: JSON.stringify({ active }) });
  }

  async approveCollege(collegeId: number, reason?: string) {
    return this.request<any>(`/colleges/${collegeId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  async rejectCollege(collegeId: number, reason: string) {
    return this.request<any>(`/colleges/${collegeId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  // --- Campus Coordinator Endpoints ---
  async getTodayCampusUpdate() {
    return this.request<any>('/campus/today');
  }

  async submitCampusMorning(expectedVisitors: number) {
    return this.request<any>('/campus/morning', {
      method: 'POST',
      body: JSON.stringify({ expected_visitors: expectedVisitors }),
    });
  }

  async submitCampusEvening(actualVisitors: number, convertedAdmissions: number) {
    return this.request<any>('/campus/evening', {
      method: 'POST',
      body: JSON.stringify({ actual_visitors: actualVisitors, converted_admissions: convertedAdmissions }),
    });
  }

  async getCampusHistory() {
    return this.request<any[]>('/campus/history');
  }

  async getCampusMetrics() {
    return this.request<any>('/campus/metrics');
  }

  // --- Scheduled Reports Endpoints ---
  async testGenerateReport(reportType: 'WEEKLY' | 'MONTHLY', customStart?: string, customEnd?: string) {
    return this.request<any>('/reports/test-generate', {
      method: 'POST',
      body: JSON.stringify({ report_type: reportType, custom_start: customStart, custom_end: customEnd }),
    });
  }

  async getScheduledReportLogs() {
    return this.request<any[]>('/reports/scheduled-logs');
  }

  async changePassword(oldPassword: string, newPassword: string, confirmPassword?: string) {
    return this.request<{
      status: string;
      message: string;
      user?: any;
    }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({
        old_password: oldPassword,
        new_password: newPassword,
        confirm_password: confirmPassword || newPassword,
      }),
    });
  }

  async getMe() {
    return this.request<any>('/auth/me');
  }

  async listUsers() {
    return this.request<any[]>('/auth/users');
  }

  async logout() {
    try {
      await this.request('/auth/logout', { method: 'POST', body: JSON.stringify({}) });
    } catch (_) {
      // Ignore network errors on logout
    }
  }

  // --- Employee Management Endpoints ---
  async createEmployee(data: {
    name: string;
    email?: string;
    phone: string;
    role: string;
    branch_id: string;
    employee_id?: string;
    team_id?: string;
    designation?: string;
    generate_temporary_password?: boolean;
    daily_admission_target?: number;
    weekly_admission_target?: number;
    monthly_admission_target?: number;
  }) {
    return this.request<{
      user: any;
      temporary_password?: string;
      must_change_password: boolean;
      message: string;
    }>('/users', {
      method: 'POST',
      body: JSON.stringify({
        ...data,
        generate_temporary_password: true,
      }),
    });
  }

  async reissueTemporaryPassword(userId: string, reason?: string) {
    return this.request<{
      user_id: string;
      employee_name: string;
      temporary_password: string;
      must_change_password: boolean;
      message: string;
    }>(`/users/${encodeURIComponent(userId)}/reissue-password`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  // --- Applications Endpoints ---
  async listApplications(params?: { branchId?: string; collegeId?: string; stage?: string }) {
    const query = new URLSearchParams();
    if (params?.branchId) query.append('branch_id', params.branchId);
    if (params?.collegeId) query.append('college_id', params.collegeId);
    if (params?.stage) query.append('stage', params.stage);
    const queryString = query.toString() ? `?${query.toString()}` : '';
    return this.request<any[]>(`/applications${queryString}`);
  }

  async getApplication(id: string) {
    return this.request<any>(`/applications/${id}`);
  }

  async checkDuplicate(studentPhone: string, collegeId: string) {
    return this.request<{ is_duplicate: boolean; existing_application_id?: string; message: string }>(
      '/applications/check-duplicate',
      {
        method: 'POST',
        body: JSON.stringify({ student_phone: studentPhone, college_id: collegeId }),
      }
    );
  }

  async createApplication(data: {
    student_name: string;
    student_phone: string;
    student_email?: string;
    student_city?: string;
    college_id: string;
    course_id?: string;
    course_name?: string;
    review_status?: 'DRAFT' | 'PENDING_REVIEW';
    referral_type?: string;
    lead_source?: string;
    notes?: string;
  }) {
    return this.request<any>('/applications', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async submitApplicationDraft(id: string) {
    return this.request<any>(`/applications/${encodeURIComponent(id)}/submit`, { method: 'POST' });
  }

  async createApplicationChangeRequest(id: string, data: {
    change_type: 'STUDENT_DETAILS' | 'COURSE_CHANGE';
    old_values: Record<string, unknown>;
    new_values: Record<string, unknown>;
  }) {
    return this.request<{ success: boolean; request_id: number }>(`/applications/${id}/change-request`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateStage(applicationId: string, data: { stage: string; stage_label: string; stage_id?: string; actual_event_at?: string; notes?: string }) {
    return this.request<any>(`/applications/${applicationId}/stage-update`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async cancelApplication(applicationId: string, reason: string | { reason: string; reason_code: string; notes?: string }) {
    return this.request<{ success: boolean; request_id: number }>(`/applications/${applicationId}/cancel`, {
      method: 'POST',
      body: JSON.stringify(typeof reason === 'string' ? { reason } : reason),
    });
  }

  async reopenApplication(applicationId: string | number, reason: string) {
    return this.request<any>(`/applications/${applicationId}/reopen`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  async submitLifecycleRequest(applicationId: string | number, data: {
    requested_status: string;
    reason: string;
    notes?: string;
  }) {
    return this.request<any>(`/applications/${applicationId}/lifecycle-request`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  // --- Requests & Approvals Endpoints ---
  async listApprovalPolicies() {
    return this.request<{
      supported: Record<string, string[]>;
      versions: Array<{ id: number; request_type: string; version_no: number; reviewer_roles: string[]; published_at: string }>;
    }>('/requests/approval-policies');
  }

  async publishApprovalPolicy(data: { request_type: string; reviewer_roles: string[] }) {
    return this.request<{ id: number; request_type: string; version_no: number; reviewer_roles: string[]; published_at: string }>(
      '/requests/approval-policies', { method: 'POST', body: JSON.stringify(data) },
    );
  }

  async listRequests(tab: string = 'waiting_on_me') {
    return this.request<any[]>(`/requests?tab=${encodeURIComponent(tab)}`);
  }

  async listPendingRequests(tab: string = 'waiting_on_me') {
    return this.listRequests(tab);
  }

  async decideRequest(requestId: string | number, decision: 'APPROVED' | 'REJECTED', remarks?: string) {
    return this.request<any>(`/requests/${requestId}/decisions`, {
      method: 'POST',
      body: JSON.stringify({ decision, remarks }),
    });
  }

  async getBranchRateConfiguration(collegeId: number) {
    return this.request<{
      branches: Array<{ id: number; name: string }>;
      rates: Array<{ id: number; branch_id: number; amount: string; effective_from: string; effective_to: string | null }>;
    }>(`/incentives/branch-rates?college_id=${collegeId}`);
  }

  async configureBranchRate(data: {
    college_id: number; branch_id: number; amount: string;
    effective_from: string; effective_to?: string; supersedes_id?: number;
  }) {
    return this.request<{ id: number }>('/incentives/branch-rates', {
      method: 'POST', body: JSON.stringify(data),
    });
  }

  // --- Incentives Endpoints ---
  async getIncentiveSummary(userId?: string) {
    const query = userId ? `?user_id=${encodeURIComponent(userId)}` : '';
    return this.request<any>(`/incentives/summary${query}`);
  }

  async listIncentiveLedger(userId?: string) {
    const query = userId ? `?user_id=${encodeURIComponent(userId)}` : '';
    return this.request<any[]>(`/incentives/ledger${query}`);
  }

  async getIncentiveBreakdown(userId?: string) {
    const query = userId ? `?user_id=${encodeURIComponent(userId)}` : '';
    return this.request<any[]>(`/incentives/breakdown${query}`);
  }

  // --- Team Management Endpoints ---
  async getTeamManagementData(branchId?: string) {
    const query = branchId ? `?branch_id=${encodeURIComponent(branchId)}` : '';
    return this.request<{
      branchId: string;
      branchName: string;
      summary: {
        totalTeams: number;
        activeTeamLeaders: number;
        totalCallers: number;
        unassignedCallers: number;
      };
      teams: any[];
      unassignedCallers: any[];
      eligibleTeamLeaders: any[];
      conflicts?: any[];
    }>(`/teams${query}`);
  }

  async createTeam(data: {
    name: string;
    description?: string;
    branch_id?: string;
    tl_id?: string;
    initial_caller_ids?: string[];
    college_id?: string;
  }) {
    return this.request<any>('/teams', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateTeam(id: string, data: { name?: string; description?: string; is_active?: boolean }) {
    return this.request<any>(`/teams/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async getEligibleTeamLeaders(teamId: string) {
    return this.request<{
      team_id: string;
      team_name: string;
      branch_id: string;
      branch_name: string;
      leaders: Array<{
        id: string;
        name: string;
        phone?: string | null;
        email?: string | null;
        role: string;
        designation?: string | null;
        branch_id: string;
        branch_name: string;
        current_team_id?: string | null;
        current_team_name?: string | null;
        is_eligible: boolean;
        is_current_leader: boolean;
        eligibility_status: 'AVAILABLE' | 'CURRENT_LEADER' | 'ASSIGNED_OTHER_TEAM' | 'INELIGIBLE';
        eligibility_message: string;
      }>;
    }>(`/teams/${teamId}/eligible-leaders`);
  }

  async assignTeamLeader(teamId: string, tlId: string, reason?: string, confirmReassignment?: boolean) {
    return this.request<any>(`/teams/${teamId}/assign-leader`, {
      method: 'POST',
      body: JSON.stringify({ team_id: teamId, tl_id: tlId, reason, confirm_reassignment: confirmReassignment }),
    });
  }

  async resolveTeamConflict(data: { tl_id: string; keep_team_id?: string; reason?: string }) {
    return this.request<any>('/teams/resolve-conflict', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getTeamConflicts(branchId?: string) {
    const query = branchId ? `?branch_id=${encodeURIComponent(branchId)}` : '';
    return this.request<any[]>(`/teams/conflicts${query}`);
  }

  async promoteCaller(callerId: string, reason: string, assignTeamId?: string) {
    return this.request<any>('/teams/promote-caller', {
      method: 'POST',
      body: JSON.stringify({ caller_id: callerId, reason, assign_team_id: assignTeamId }),
    });
  }

  async manageTeamCallers(teamId: string, data: {
    caller_ids_to_add?: string[];
    caller_ids_to_remove?: string[];
    reason?: string;
  }) {
    return this.request<any>(`/teams/${teamId}/manage-callers`, {
      method: 'POST',
      body: JSON.stringify({
        team_id: teamId,
        caller_ids_to_add: data.caller_ids_to_add || [],
        caller_ids_to_remove: data.caller_ids_to_remove || [],
        reason: data.reason,
      }),
    });
  }

  async getAuditLogs(branchId?: string) {
    const query = branchId ? `?branch_id=${encodeURIComponent(branchId)}` : '';
    return this.request<any[]>(`/teams/audit-logs${query}`);
  }

  async getDashboardOverview(params?: {
    period?: string;
    branch?: string;
    branch_id?: string;
    team?: string;
    team_id?: string;
  }): Promise<DashboardOverviewResponse> {
    const q = new URLSearchParams();
    if (params?.period) q.set('period', params.period);
    if (params?.branch || params?.branch_id) q.set('branch', params.branch || params.branch_id!);
    if (params?.team || params?.team_id) q.set('team', params.team || params.team_id!);
    const qs = q.toString() ? `?${q.toString()}` : '';
    return this.request<DashboardOverviewResponse>(`/dashboard/overview${qs}`);
  }

  async getIncentiveKpiSummary(params?: {
    branch_id?: string;
    period?: string;
    start_date?: string;
    end_date?: string;
  }): Promise<IncentiveKpiSummaryResponse> {
    const q = new URLSearchParams();
    if (params?.branch_id) q.set('branch_id', params.branch_id);
    if (params?.period) q.set('period', params.period);
    if (params?.start_date) q.set('start_date', params.start_date);
    if (params?.end_date) q.set('end_date', params.end_date);
    const qs = q.toString() ? `?${q.toString()}` : '';
    return this.request<IncentiveKpiSummaryResponse>(`/incentives/kpi/summary${qs}`);
  }

  async getIncentiveBranchDrilldown(
    branchId: string,
    params?: {
      period?: string;
      start_date?: string;
      end_date?: string;
    }
  ): Promise<IncentiveBranchDrilldownResponse> {
    const q = new URLSearchParams();
    if (params?.period) q.set('period', params.period);
    if (params?.start_date) q.set('start_date', params.start_date);
    if (params?.end_date) q.set('end_date', params.end_date);
    const qs = q.toString() ? `?${q.toString()}` : '';
    return this.request<IncentiveBranchDrilldownResponse>(`/incentives/kpi/branch/${encodeURIComponent(branchId)}${qs}`);
  }

  // --- Branch Management Endpoints (Super Admin Only) ---
  async listBranches(params?: { search?: string; active?: boolean }) {
    const q = new URLSearchParams();
    if (params?.search) q.set('search', params.search);
    if (params?.active !== undefined) q.set('active', String(params.active));
    const qs = q.toString() ? `?${q.toString()}` : '';
    return this.request<BranchItemResponse[]>(`/branches${qs}`);
  }

  async createBranch(data: {
    name: string;
    code: string;
    address: string;
    city: string;
    state: string;
    pin_code: string;
    phone: string;
    target_enrollments: number;
    email?: string;
    active?: boolean;
  }) {
    return this.request<BranchItemResponse>('/branches', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateBranch(branchId: string, data: {
    name?: string;
    address?: string;
    city?: string;
    state?: string;
    pin_code?: string;
    phone?: string;
    target_enrollments?: number;
    email?: string;
    active?: boolean;
  }) {
    return this.request<BranchItemResponse>(`/branches/${encodeURIComponent(branchId)}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async getBranchDependencies(branchId: string) {
    return this.request<BranchDependencyCheckResponse>(`/branches/${encodeURIComponent(branchId)}/dependencies`);
  }

  async deactivateBranch(branchId: string, reason: string) {
    return this.request<BranchItemResponse>(`/branches/${encodeURIComponent(branchId)}/deactivate`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  async reactivateBranch(branchId: string) {
    return this.request<BranchItemResponse>(`/branches/${encodeURIComponent(branchId)}/reactivate`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  async getTeams(branchId?: string) {
    try {
      const data = await this.getTeamManagementData(branchId);
      return data?.teams || [];
    } catch (_) {
      return [];
    }
  }

  // --- Target Management ---
  async getUserAdmissionTargets(userId: string | number) {
    return this.request<{
      user_id: number;
      user_name: string;
      employee_code: string;
      branch_id?: number;
      daily_target: number;
      weekly_target: number;
      monthly_target: number;
    }>(`/targets/user/${userId}`);
  }

  async updateUserAdmissionTargets(userId: string | number, data: {
    daily_target?: number;
    weekly_target?: number;
    monthly_target?: number;
    change_reason?: string;
  }) {
    return this.request<{
      user_id: number;
      user_name: string;
      employee_code: string;
      branch_id?: number;
      daily_target: number;
      weekly_target: number;
      monthly_target: number;
    }>(`/targets/user/${userId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  // --- Centralized Employee Directory & Details ---
  async getEmployeeDirectory(params?: {
    branch_id?: string;
    role?: string;
    team_id?: number;
    status?: string;
    search?: string;
  }) {
    const q = new URLSearchParams();
    if (params?.branch_id) q.append('branch_id', params.branch_id);
    if (params?.role) q.append('role', params.role);
    if (params?.team_id !== undefined && params.team_id !== null) q.append('team_id', String(params.team_id));
    if (params?.status) q.append('status', params.status);
    if (params?.search) q.append('search', params.search);
    const qs = q.toString() ? `?${q.toString()}` : '';
    return this.request<any[]>(`/users/directory${qs}`);
  }

  async getEmployeeDetails(userId: string | number) {
    return this.request<any>(`/users/${userId}/details`);
  }

  async updateEmployeeTeam(userId: string | number, teamId: number | null, reason?: string) {
    return this.request<any>(`/users/${userId}/team`, {
      method: 'PATCH',
      body: JSON.stringify({ team_id: teamId, reason }),
    });
  }

  async updateEmployeeStatus(userId: string | number, active: boolean, reason?: string) {
    return this.request<any>(`/users/${userId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ active, reason }),
    });
  }

  async updateEmployeeDetails(userId: string | number, data: {
    full_name?: string;
    designation?: string;
    phone?: string;
    email?: string;
    reason?: string;
  }) {
    return this.request<any>(`/users/${userId}/details`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  // --- Campus Coordinator Management (Super Admin) ---
  async getCampusCoordinators() {
    return this.request<any[]>('/campus/coordinators');
  }

  async createCampusCoordinator(data: {
    full_name: string;
    phone: string;
    email?: string;
    password: string;
    campus_name: string;
    branch_id: number;
  }) {
    return this.request<any>('/campus/coordinators', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateCampusCoordinator(id: number | string, data: {
    full_name?: string;
    email?: string;
    campus_name?: string;
    branch_id?: number;
  }) {
    return this.request<any>(`/campus/coordinators/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async toggleCampusCoordinatorStatus(id: number | string, active: boolean) {
    return this.request<any>(`/campus/coordinators/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ active }),
    });
  }

  async getAllCampusSubmissions(params?: { branch_id?: number; status_filter?: string; limit?: number }) {
    const q = new URLSearchParams();
    if (params?.branch_id) q.set('branch_id', String(params.branch_id));
    if (params?.status_filter) q.set('status_filter', params.status_filter);
    if (params?.limit) q.set('limit', String(params.limit));
    return this.request<any[]>(`/campus/submissions${q.toString() ? `?${q.toString()}` : ''}`);
  }

  // --- Challenge Mode ---
  async getChallenges(scope?: string, statusFilter?: string) {
    const q = new URLSearchParams();
    if (scope) q.set('scope', scope);
    if (statusFilter) q.set('status_filter', statusFilter);
    return this.request<any[]>(`/challenges${q.toString() ? `?${q.toString()}` : ''}`);
  }

  async createChallenge(data: {
    title: string;
    description?: string;
    required_admissions: number;
    reward_amount: number;
    start_time?: string;
    duration_hours?: number;
    end_time?: string;
    scope_type?: string;
    branch_id?: number;
    eligibility_criteria?: string;
    status?: string;
  }) {
    return this.request<any>('/challenges', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async respondToChallenge(challengeId: number | string, action: 'ACCEPT' | 'DECLINE') {
    return this.request<any>(`/challenges/${challengeId}/respond`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
  }

  async getActiveMyChallenge() {
    return this.request<{
      has_active_challenge: boolean;
      challenge: any;
      active_challenges?: any[];
    }>('/challenges/active-my-challenge');
  }

  async getChallengeParticipants(challengeId: number | string) {
    return this.request<any[]>(`/challenges/${challengeId}/participants`);
  }

  async approveChallengeReward(participantId: number | string, action: 'APPROVE' | 'REJECT', notes?: string) {
    return this.request<any>(`/challenges/participants/${participantId}/reward`, {
      method: 'POST',
      body: JSON.stringify({ action, notes }),
    });
  }
}

export interface BranchItemResponse {
  id: string;
  name: string;
  code: string;
  address: string;
  city: string;
  state: string;
  pin_code: string;
  phone: string;
  email?: string;
  active: boolean;
  target_enrollments: number;
  deactivation_reason?: string;
  created_at: string;
  updated_at?: string;
}

export interface BranchDependencyCheckResponse {
  branch_id: string;
  branch_name: string;
  active_employees: number;
  managers: number;
  team_leaders: number;
  callers: number;
  applications: number;
  pending_approvals: number;
  incentive_ledger_entries: number;
  can_deactivate: boolean;
  warning_message?: string;
}

export interface IncentiveBranchKpiItem {
  branch_id: string;
  branch_name: string;
  city: string;
  earned_amount: number;
  qualifying_admissions_count: number;
  lost_amount: number;
  lost_admissions_count: number;
  unconfigured_count: number;
}

export interface IncentiveKpiCompanyTotal {
  earned_amount: number;
  qualifying_admissions_count: number;
  lost_amount: number;
  lost_admissions_count: number;
  unconfigured_count: number;
}

export interface IncentiveKpiSummaryResponse {
  period: string;
  start_date?: string;
  end_date?: string;
  company_total: IncentiveKpiCompanyTotal;
  branches: IncentiveBranchKpiItem[];
}

export interface IncentiveDrilldownApplicationItem {
  application_id: string;
  student_name: string;
  student_phone?: string;
  student_city?: string;
  college_id: string;
  college_name: string;
  course_name?: string;
  branch_id: string;
  branch_name?: string;
  team_id?: string;
  team_name?: string;
  caller_id: string;
  caller_name: string;
  milestone_stage: string;
  amount?: number;
  status: string;
  approval_date?: string;
  approved_by_manager_name?: string;
  lost_at?: string;
  notes?: string;
}

export interface IncentiveCallerDrilldownItem {
  caller_id: string;
  caller_name: string;
  team_id?: string;
  team_name?: string;
  branch_id: string;
  earned_amount: number;
  qualifying_admissions_count: number;
  lost_amount: number;
  unconfigured_count: number;
  applications: IncentiveDrilldownApplicationItem[];
}

export interface IncentiveTeamDrilldownItem {
  team_id: string;
  team_name: string;
  branch_id: string;
  manager_name?: string;
  tl_name?: string;
  earned_amount: number;
  qualifying_admissions_count: number;
  lost_amount: number;
  unconfigured_count: number;
  callers: IncentiveCallerDrilldownItem[];
}

export interface IncentiveBranchDrilldownResponse {
  branch_id: string;
  branch_name: string;
  city: string;
  earned_amount: number;
  qualifying_admissions_count: number;
  lost_amount: number;
  unconfigured_count: number;
  teams: IncentiveTeamDrilldownItem[];
}

export interface DashboardScopeOption {
  id: string;
  name: string;
}

export interface DashboardStatCard {
  id: string;
  label: string;
  value: any;
  change_vs_last_month: string;
  change_type: string;
  note: string;
}

export interface DashboardMonthlyTrendItem {
  month: string;
  month_key: string;
  applications: number;
  admissions: number;
}

export interface DashboardBreakdownBarItem {
  id: string;
  name: string;
  count: number;
  percentage: number;
}

export interface DashboardBreakdownBarsData {
  title: string;
  items: DashboardBreakdownBarItem[];
  best_conversion?: { name: string; rate: string };
  most_waiting_approvals?: { name: string; count: number };
}

export interface DashboardTableRow {
  id: string;
  name: string;
  code?: string;
  tl_name?: string;
  caller_count?: number;
  applications: number;
  admissions: number;
  conversion_rate?: string;
  cancelled: number;
  waiting: number;
  incentives_earned?: number;
  target_text?: string;
  target_current?: number;
  target_total?: number;
}

export interface DashboardTableFooter {
  label: string;
  applications: number;
  admissions: number;
  conversion_rate?: string;
  cancelled: number;
  waiting: number;
  incentives_earned?: number;
  target_text?: string;
}

export interface DashboardMainTableData {
  title: string;
  type: string;
  rows: DashboardTableRow[];
  footer: DashboardTableFooter;
  manage_teams_link?: string;
}

export interface DashboardNeedsAttentionItem {
  id: string;
  status_badge: string;
  status_type: string;
  what: string;
  detail: string;
  action_label: string;
  action_route: string;
}

export interface DashboardRankingRow {
  id: string;
  title: string;
  subtitle?: string;
  applications: number;
  admissions: number;
  conversion?: string;
  earned?: string;
}

export interface DashboardRankingData {
  title: string;
  type: string;
  columns: string[];
  rows: DashboardRankingRow[];
}

export interface DashboardOverviewResponse {
  role: string;
  scope_title: string;
  scope_subtitle: string;
  updated_at: string;
  period: string;
  periods_available: string[];
  scope_options: DashboardScopeOption[];
  selected_scope: string;
  cards: DashboardStatCard[];
  monthly_trend: DashboardMonthlyTrendItem[];
  breakdown_bars: DashboardBreakdownBarsData;
  main_table: DashboardMainTableData;
  needs_attention: DashboardNeedsAttentionItem[];
  ranking: DashboardRankingData;
}

export const apiClient = new ApiClient();

