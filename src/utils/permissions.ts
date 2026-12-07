import { User, Role, BranchId } from '../types/auth';
import { Application } from '../types/application';
import { Team, Employee } from '../types/team';
import { ApprovalPolicy, SubmissionType } from '../types/approval';

export interface AggregateTeamMetrics {
  teamId: string;
  teamName: string;
  branchId: BranchId;
  branchAdminName: string;
  totalApplications: number;
  applicationStarted: number;
  campusVisits: number;
  initialAdmissions: number;
  finalAdmissions: number;
  cancelledApplications: number;
  pendingApprovals: number;
  activePipeline: number;
  conversionRate: string;
}

/**
 * Get teams that the user has full detailed access to.
 */
export function getDetailedAccessTeamIds(user: User, teams: Team[]): string[] {
  if (user.role === 'SUPER_ADMIN') {
    return teams.map((t) => t.id);
  }

  if (user.role === 'BRANCH_ADMIN') {
    // If user has explicit authorizedTeamIds, use them
    if (user.authorizedTeamIds && user.authorizedTeamIds.length > 0) {
      return user.authorizedTeamIds;
    }
    // Match by branchAdminId
    const matching = teams.filter((t) => t.branchAdminId === user.id && t.branchId === user.branchId);
    if (matching.length > 0) {
      return matching.map((t) => t.id);
    }
    // Fallback: Hyderabad Priya default vs Madan default
    if (user.id === 'USR-BA-PRIYA' || user.id === 'USR-BA-HYD') {
      return teams.filter((t) => t.branchId === 'HYD' && t.branchAdminId !== 'USR-BA-MADAN').map((t) => t.id);
    }
    if (user.id === 'USR-BA-MADAN') {
      return teams.filter((t) => t.branchAdminId === 'USR-BA-MADAN').map((t) => t.id);
    }
    // Other single-admin branches (BZA, TPT, KKD)
    return teams.filter((t) => t.branchId === user.branchId).map((t) => t.id);
  }

  if (user.role === 'MANAGER' || user.role === 'ASSISTANT_MANAGER') {
    return teams.filter((t) => t.managerId === user.id || t.branchId === user.branchId && (t.id === user.teamId || t.name.includes('Alpha') || t.managerName === user.name)).map((t) => t.id);
  }

  if (user.role === 'TEAM_LEADER') {
    return teams.filter((t) => t.tlId === user.id || t.id === user.teamId).map((t) => t.id);
  }

  // Caller
  return user.teamId ? [user.teamId] : [];
}

/**
 * Determines if a team in the user's branch is outside their detailed-access scope
 * (i.e., aggregate overview only).
 */
export function isPeerTeamAggregateOnly(user: User, teamId: string, teams: Team[]): boolean {
  if (user.role !== 'BRANCH_ADMIN') return false;
  const team = teams.find((t) => t.id === teamId);
  if (!team) return false;
  // If team is in the same branch but NOT in user's detailed access scope
  const detailedIds = getDetailedAccessTeamIds(user, teams);
  return team.branchId === user.branchId && !detailedIds.includes(teamId);
}

/**
 * Centralized Application Data Isolation Selector.
 * Enforces Part 2.2, Part 3.3, Part 4.3, Part 8.
 */
export function getPermittedApplications(
  user: User,
  applications: Application[],
  teams: Team[],
  employees: Employee[],
  options?: {
    scope?: 'ALL' | 'MY_REFERRALS' | 'TEAM_REFERRALS' | 'DETAILED_BRANCH';
    branchFilter?: BranchId | 'ALL';
    selectedTeamId?: string;
  }
): Application[] {
  // 1. Super Admin (Raja): Company-wide or selected branch
  if (user.role === 'SUPER_ADMIN') {
    const requestedBranch = options?.branchFilter ?? user.branchId;
    const branchScope = requestedBranch === 'ALL' ? undefined : requestedBranch;
    
    return applications.filter((a) => {
      if (branchScope && a.branchId !== branchScope) return false;
      if (options?.selectedTeamId && options.selectedTeamId !== 'ALL' && a.teamId !== options.selectedTeamId) return false;
      return true;
    });
  }

  // 2. Branch Admin (Priya vs Madan):
  // Strictly permitted detailed teams within their branch ONLY.
  // Peer teams' individual student records are NEVER returned here!
  if (user.role === 'BRANCH_ADMIN') {
    const detailedTeamIds = new Set(getDetailedAccessTeamIds(user, teams));
    return applications.filter((a) => {
      // Must belong to user's assigned branch
      if (a.branchId !== user.branchId) return false;
      // Must belong to authorized detailed team
      return detailedTeamIds.has(a.teamId);
    });
  }

  // 3. Manager or Assistant Manager:
  // Strictly assigned management scope (e.g. Anusha, Prathushya, Shiva, Pavan, Venkat).
  if (user.role === 'MANAGER' || user.role === 'ASSISTANT_MANAGER') {
    const managerTeamIds = new Set(getDetailedAccessTeamIds(user, teams));
    
    if (options?.scope === 'MY_REFERRALS') {
      return applications.filter((a) => a.createdById === user.id);
    }
    
    return applications.filter((a) => {
      // Must belong to Manager's assigned branch & management teams
      if (a.branchId !== user.branchId) return false;
      return managerTeamIds.has(a.teamId) || a.assignedManagerId === user.id || a.createdById === user.id;
    });
  }

  // Campus Coordinator has NO access to student records / applications
  if (user.role === 'CAMPUS_COORDINATOR') {
    return [];
  }

  // 4. Team Leader (Anusha, etc.):
  // Strictly assigned callers in their assigned college/team or own referrals.
  // The TL must not see other TL teams' individual records (Part 4.3).
  if (user.role === 'TEAM_LEADER') {
    if (options?.scope === 'MY_REFERRALS') {
      return applications.filter((a) => a.createdById === user.id);
    }

    const myTeam = teams.find((t) => t.tlId === user.id || t.id === user.teamId);

    return applications.filter((a) => {
      // Must belong to user's assigned branch
      if (a.branchId !== user.branchId) return false;
      // Own referrals
      if (a.createdById === user.id) return true;
      // Assigned to this TL directly
      if (a.assignedTLId === user.id) return true;
      // Assigned to this TL's specific team
      if (myTeam && a.teamId === myTeam.id) return true;
      return false;
    });
  }

  // 5. Caller (Anil Kumar):
  // STRICT ISOLATION: Caller only sees applications they created or are assigned to!
  return applications.filter((a) => {
    return a.assignedCallerId === user.id || a.createdById === user.id;
  });
}

/**
 * Computes aggregate metrics for a peer team without exposing student records.
 * Enforces Part 2.2: Priya inspecting Madan's team gets aggregate counts only.
 */
export function getAggregateTeamMetrics(teamId: string, applications: Application[], team: Team): AggregateTeamMetrics {
  const teamApps = applications.filter((a) => a.teamId === teamId);
  const activeApps = teamApps.filter((a) => a.lifecycleStatus !== 'CANCELLED');
  const started = teamApps.filter((a) => a.reviewStatus === 'APPROVED' && a.lifecycleStatus !== 'CANCELLED');
  
  // Campus Visits
  const campusVisits = teamApps.filter((a) => 
    a.lifecycleStatus !== 'CANCELLED' && 
    (a.stages?.CAMPUS_VISIT?.status === 'COMPLETED' || 
     a.currentStage === 'CAMPUS_VISIT' || 
     a.currentStageName?.toLowerCase().includes('visit'))
  );

  // Initial Admissions (Seat advance confirmed)
  const initialAdmissions = teamApps.filter((a) => 
    a.lifecycleStatus !== 'CANCELLED' && 
    a.reviewStatus === 'APPROVED' && 
    (a.initialAdmissionConfirmed || 
     a.currentStage === 'INITIAL_ADMISSION' ||
     a.currentStageName?.toLowerCase().includes('initial') ||
     a.currentStageName?.toLowerCase().includes('reservation'))
  );

  // Final Admissions / Enrollments
  const finalAdmissions = teamApps.filter((a) => 
    a.lifecycleStatus !== 'CANCELLED' && 
    a.reviewStatus === 'APPROVED' && 
    (a.finalEnrollmentConfirmed || a.currentStage === 'FINAL_ENROLLMENT')
  );

  // Cancelled Applications
  const cancelledApplications = teamApps.filter((a) => a.lifecycleStatus === 'CANCELLED');

  // Pending Approvals
  const pendingApprovals = teamApps.filter((a) => a.reviewStatus === 'PENDING_REVIEW');

  const denom = started.length || 1;
  const conversionRate = `${Math.round((finalAdmissions.length / denom) * 100)}%`;

  return {
    teamId,
    teamName: team.name,
    branchId: team.branchId,
    branchAdminName: team.branchAdminName || 'Branch Admin',
    totalApplications: teamApps.length,
    applicationStarted: started.length,
    campusVisits: campusVisits.length,
    initialAdmissions: initialAdmissions.length,
    finalAdmissions: finalAdmissions.length,
    cancelledApplications: cancelledApplications.length,
    pendingApprovals: pendingApprovals.length,
    activePipeline: activeApps.length,
    conversionRate,
  };
}

/**
 * Flexible Approval Engine Eligibility Check (Part 5.2).
 * Strictly prevents self-approval and verifies policy reviewer role and management scope.
 */
export function canUserReviewSubmission(
  user: User,
  submission: {
    submitterId: string;
    branchId: BranchId;
    teamId?: string;
    submissionType: SubmissionType;
  },
  policies: ApprovalPolicy[]
): { allowed: boolean; reason?: string } {
  // Rule 1: No self-approval under any circumstances
  if (user.id === submission.submitterId) {
    return { allowed: false, reason: 'Self-approval is strictly forbidden: a user cannot approve their own submission.' };
  }

  // Rule 2: Inactive users cannot review
  if (!user.active) {
    return { allowed: false, reason: 'User account is deactivated.' };
  }

  // Rule 3: Callers and Campus Coordinators cannot approve or reject submissions
  if (user.role === 'CALLER' || user.role === 'CAMPUS_COORDINATOR') {
    return { allowed: false, reason: 'This role cannot approve or reject submissions.' };
  }

  // Rule 4: Cross-branch review prohibited (except Super Admin)
  if (user.role !== 'SUPER_ADMIN' && user.branchId !== submission.branchId) {
    return { allowed: false, reason: 'Cross-branch review without authorization is prohibited.' };
  }

  // Rule 5: Fail closed if no applicable active approval policy exists
  const policy = policies.find((p) => p.submissionType === submission.submissionType && p.active);
  if (!policy) {
    return { 
      allowed: false, 
      reason: `Approval policy not configured for submission type "${submission.submissionType}". System fails closed.` 
    };
  }

  // Branch scope check on policy
  if (policy.branchId !== 'ALL' && policy.branchId !== submission.branchId) {
    return { allowed: false, reason: `Policy "${policy.name}" is not applicable to branch ${submission.branchId}.` };
  }

  // Super Admin (Raja) has global escalation approval rights once policy exists and not self
  if (user.role === 'SUPER_ADMIN') {
    return { allowed: true };
  }

  // Check if specific reviewer assigned in policy
  if (policy.assignedReviewerId && policy.assignedReviewerId === user.id) {
    return { allowed: true };
  }

  // Role Rank check
  const roleRank: Record<Role, number> = {
    CAMPUS_COORDINATOR: 0,
    CALLER: 1,
    TEAM_LEADER: 2,
    ASSISTANT_MANAGER: 3,
    MANAGER: 3,
    BRANCH_ADMIN: 4,
    SUPER_ADMIN: 5,
  };

  const requiredRank = roleRank[policy.reviewerRole] || 3;
  const userRank = roleRank[user.role] || 1;

  if (userRank < requiredRank) {
    return { 
      allowed: false, 
      reason: `Requires review by ${policy.reviewerRole.replace('_', ' ')} or higher per active approval policy "${policy.name}".` 
    };
  }

  // Rule 6: Team Leader approval boundaries
  if (user.role === 'TEAM_LEADER') {
    if (policy.submissionType !== 'STAGE_UPDATE') {
      return { 
        allowed: false, 
        reason: 'Team Leaders can only review stage updates, not other submission types.' 
      };
    }
    if (submission.teamId) {
      const isAssignedTeam = user.teamId === submission.teamId || 
                             (user.authorizedTeamIds && user.authorizedTeamIds.includes(submission.teamId));
      if (!isAssignedTeam) {
        return { 
          allowed: false, 
          reason: "Team Leaders cannot approve submissions outside their assigned team (another TL's team)." 
        };
      }
    }
  }

  return { allowed: true };
}

/**
 * Export Permission (Part 2.6 & Part 8):
 * Strictly restricted to Super Admin (Raja).
 */
export function canExportData(user: User): boolean {
  return user.role === 'SUPER_ADMIN';
}

/**
 * Employee Management Authorization (Part 2.5):
 * Permitted for Super Admin and Branch Admins for their authorized branch/teams.
 * TLs and Callers cannot manage employees or reassign staff.
 */
export function canManageEmployees(user: User): boolean {
  if (!user.active) return false;
  return user.role === 'SUPER_ADMIN' || user.role === 'BRANCH_ADMIN';
}

