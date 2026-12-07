export function normalizeCourse(raw?: string): string {
  if (!raw) return 'B.Tech / Engineering';
  const c = raw.trim().toLowerCase();
  if (c.includes('nursing') || c.includes('nurse')) return 'Nursing';
  if (c.includes('paramedical') || c.includes('para medical') || c.includes('pharma') || c.includes('medical') || c.includes('health')) return 'Paramedical';
  if (c.includes('mba') || c.includes('management') || c.includes('business') || c.includes('bba')) return 'MBA';
  if (c.includes('b.tech') || c.includes('btech') || c.includes('eng') || c.includes('cse') || c.includes('computer') || c.includes('ai') || c.includes('tech')) return 'B.Tech / Engineering';
  return 'Others';
}
import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { loadSharedApplications } from '../utils/sharedApplications';
import { saveReferral } from '../utils/saveReferral';
import { persistCancellation } from '../utils/persistCancellation';
import { refreshAfterCommit } from '../utils/refreshAfterCommit';
import { serializeCsv } from '../utils/csv';
import { findAssignedChangeRequest } from '../utils/assignedChangeRequest';
import { 
  Application, 
  ApplicationStage, 
  ChangeRequest, 
  LifecycleStatus, 
  StageStepInfo,
  SubmitStageUpdateInput,
  SubmitCancellationInput,
  ApplicationStageHistoryItem
} from '../types/application';
import { Employee, Team } from '../types/team';
import { AuditLogEntry } from '../types/audit';
import { AppNotification } from '../types/notification';
import { BranchId, Branch, User } from '../types/auth';
import { useAuth } from './AuthContext';
import { formatISTDate, formatISTTime, formatISTEventDateTime, formatAuditTimestamp } from '../utils/dateUtils';

import { INITIAL_APPLICATIONS } from '../data/initialApplications';
import { INITIAL_CHANGE_REQUESTS } from '../data/initialChangeRequests';
import { INITIAL_EMPLOYEES } from '../data/employees';
import { TEAMS } from '../data/teams';
import { INITIAL_AUDIT_LOGS } from '../data/initialAuditLogs';
import { INITIAL_NOTIFICATIONS } from '../data/initialNotifications';
import { College, COLLEGES } from '../data/colleges';
import { BRANCHES } from '../data/branches';
import { WorkflowVersion, WorkflowStage } from '../types/workflow';
import { INITIAL_WORKFLOWS, DEFAULT_WORKFLOW_TEMPLATE, createDefaultWorkflowForCollege } from '../data/workflows';
import { CollegeBranchIncentiveRate, ReferralIncentiveItem } from '../types/incentive';
import { INITIAL_BRANCH_INCENTIVE_RATES, evaluateReferralIncentive } from '../data/incentives';
import { ApprovalPolicy, SubmissionType } from '../types/approval';
import { INITIAL_APPROVAL_POLICIES } from '../data/approvalPolicies';
import { canUserReviewSubmission, canExportData } from '../utils/permissions';
import { generateApplicationId, generateStudentId, generateChangeRequestId } from '../utils/idGenerator';
import { apiClient } from '../services/apiClient';

interface DuplicateCheckResult {
  isDuplicate: boolean;
  message?: string;
  existingAppId?: string;
  existingStudentApps?: Application[];
}

interface CreateAppInput {
  studentName: string;
  studentPhone: string;
  studentEmail?: string;
  branchId: BranchId;
  collegeId: string;
  courseOfInterest: string;
  leadSource?: 'Walk-in' | 'Website' | 'Education Fair' | 'Referral' | 'Social Media' | 'Inbound Call';
  notes?: string;
  parentName?: string;
  parentPhone?: string;
  city?: string;
  state?: string;
  twelfthScore?: string;
  asDraft?: boolean;
}

interface AppContextType {
  applications: Application[];
  changeRequests: ChangeRequest[];
  employees: Employee[];
  teams: Team[];
  auditLogs: AuditLogEntry[];
  notifications: AppNotification[];
  
  // Actions
  checkDuplicate: (phone: string, collegeId: string, studentName?: string, studentEmail?: string) => DuplicateCheckResult;
  createApplication: (input: CreateAppInput) => Promise<{ success: boolean; appId?: string; error?: string; refreshFailed?: boolean }>;
  submitDraft: (appId: string) => Promise<{ success: boolean; error?: string; refreshFailed?: boolean }>;
  approveApplication: (appId: string, reviewer: User) => Promise<{ success: boolean; error?: string; refreshFailed?: boolean }>;
  rejectApplication: (appId: string, reviewer: User, reason: string) => Promise<{ success: boolean; error?: string; refreshFailed?: boolean }>;
  
  submitChangeRequest: (
    appId: string, 
    user: User, 
    changeType: 'STAGE_UPDATE' | 'STUDENT_DETAILS' | 'STATUS_CHANGE' | 'COURSE_CHANGE',
    description: string,
    newValues: Record<string, any>
  ) => Promise<{ success: boolean; requestId?: string; error?: string; refreshFailed?: boolean }>;
  
  approveChangeRequest: (requestId: string, reviewer: User) => Promise<{ success: boolean; error?: string; refreshFailed?: boolean }>;
  rejectChangeRequest: (requestId: string, reviewer: User, reason: string) => Promise<{ success: boolean; error?: string; refreshFailed?: boolean }>;
  resubmitChangeRequest: (
    requestId: string, 
    user: User, 
    correctedValues: Record<string, any>, 
    description: string
  ) => { success: boolean; error?: string };
  
  submitStageUpdate: (input: SubmitStageUpdateInput, user: User) => Promise<{ success: boolean; requestId?: string; error?: string; refreshFailed?: boolean }>;
  submitCancellationRequest: (appId: string, input: Pick<SubmitCancellationInput, 'applicationId' | 'cancellationReason' | 'notes'>) => Promise<{ success: boolean; requestId?: string; error?: string; refreshFailed?: boolean }>;
  reopenCancelledApplication: (appId: string, adminUser: User, reason: string) => Promise<{ success: boolean; error?: string; refreshFailed?: boolean }>;
  
  updateLifecycleStatus: (appId: string, status: LifecycleStatus, user: User, notes?: string) => void;
  markStageNotApplicable: (appId: string, stage: ApplicationStage, reason: string, user: User) => { success: boolean; error?: string };
  advanceApplicationStage: (appId: string, nextStage: ApplicationStage, user: User) => { success: boolean; error?: string };
  confirmFinalEnrollment: (appId: string, user: User) => { success: boolean; error?: string };
  
  exportCSV: (dataToExport: Application[], user: User) => { success: boolean; error?: string };
  markNotificationAsRead: (id: string) => void;
  clearAllNotifications: () => void;

  // Caller Incentive System
  branchIncentiveRates: CollegeBranchIncentiveRate[];
  getReferralIncentive: (app: Application) => ReferralIncentiveItem;
  createBranchIncentiveRate: (
    ruleData: Omit<CollegeBranchIncentiveRate, 'id' | 'createdAt' | 'createdBy'>, 
    user?: User
  ) => { success: boolean; ruleId?: string; error?: string };
  updateBranchIncentiveRate: (rule: CollegeBranchIncentiveRate, user?: User) => { success: boolean; error?: string };
  toggleBranchIncentiveRateActive: (ruleId: string, user?: User) => { success: boolean; error?: string };

  // College & Dynamic Workflow System
  colleges: College[];
  workflows: WorkflowVersion[];
  getCollegeWorkflow: (collegeId: string) => WorkflowVersion;
  getWorkflowVersion: (versionId: string) => WorkflowVersion | undefined;
  createCollege: (
    collegeData: Omit<College, 'id' | 'updatedAt' | 'updatedBy'>, 
    initialStages?: WorkflowStage[], 
    user?: User
  ) => Promise<{ success: boolean; collegeId?: string; error?: string }>;
  updateCollege: (
    collegeId: string, 
    updates: Partial<College>, 
    user?: User
  ) => Promise<{ success: boolean; error?: string }>;
  toggleCollegeActive: (collegeId: string, user?: User) => Promise<{ success: boolean; error?: string }>;
  saveWorkflowVersion: (
    collegeId: string, 
    stages: WorkflowStage[], 
    changeNotes: string, 
    user?: User
  ) => Promise<{ success: boolean; versionId?: string; error?: string }>;

  // Flexible Approval Engine Configuration
  approvalPolicies: ApprovalPolicy[];
  updateApprovalPolicy: (policy: ApprovalPolicy, user?: User) => { success: boolean; error?: string };
  createApprovalPolicy: (
    policyData: Omit<ApprovalPolicy, 'id' | 'updatedAt' | 'updatedBy'>, 
    user?: User
  ) => { success: boolean; policyId?: string; error?: string };
  toggleApprovalPolicyActive: (policyId: string, user?: User) => { success: boolean; error?: string };

  // Branches
  branches: Branch[];
  refreshBranches: () => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const mapApiApplication = (a: any): Application & { currentStageOrder?: number } => ({
  id: a.app_no || String(a.id),
  studentId: `STU-${a.student_id}`,
  studentName: a.student_name,
  studentPhone: a.student_phone,
  studentEmail: a.student_email,
    branchId: (a.branch_code ?? String(a.branch_id ?? '')) as BranchId,
    branchName: a.branch_name ?? '',
  collegeId: String(a.college_id),
  collegeName: a.college_name || 'Partner College',
  courseOfInterest: normalizeCourse(a.course_name || a.course_id || a.course_of_interest),
  leadSource: a.lead_source ?? '',
  assignedCallerId: String(a.owner_user_id || a.created_by_user_id),
  assignedCallerName: a.owner_name || a.created_by_name || 'Caller',
  assignedTLId: String(a.assigned_team_leader_id ?? ''),
  assignedTLName: a.assigned_team_leader_name ?? '',
  assignedManagerId: String(a.assigned_manager_id ?? ''),
  assignedManagerName: a.assigned_manager_name ?? '',
  teamId: String(a.team_id || 1),
  teamName: a.team_name || 'Admissions Team',
  createdById: String(a.created_by_user_id),
  createdByName: a.created_by_name,
  createdByRole: 'CALLER',
  currentStage: (
    a.current_stage === 'Final Enrollment & Fee Clearance' ? 'Final Amount' :
    a.current_stage === 'Seat Allocation & Token Advance' ? 'Seat Reservation Amount' :
    (a.current_stage_label || a.current_stage || 'Pending Review')
  ) as any,
  currentStageOrder: (
    a.current_stage === 'Final Amount' || a.current_stage === 'Final Enrollment & Fee Clearance' ? 3 :
    a.current_stage === 'Seat Reservation Amount' || a.current_stage === 'Seat Allocation & Token Advance' ? 2 : 1
  ),
  lifecycleStatus: a.lifecycle_status || 'ACTIVE',
  reviewStatus: a.review_status || 'PENDING_REVIEW',
  followUpStatus: 'NOT_REQUIRED',
  initialAdmissionConfirmed: Boolean(
    a.current_stage === 'Seat Reservation Amount' ||
    a.current_stage === 'Final Amount' ||
    a.current_stage === 'Final Enrollment & Fee Clearance'
  ),
  finalEnrollmentConfirmed: Boolean(
    a.current_stage === 'Final Amount' ||
    a.current_stage === 'Final Enrollment & Fee Clearance'
  ),
  studentDetails: {
    fullName: a.student_name,
    phone: a.student_phone,
    email: a.student_email,
    city: 'Hyderabad',
    state: 'Telangana',
  },
  stages: {},
  stageHistory: (Array.isArray(a.stage_history) ? a.stage_history : []).map((h: any) => ({
    stageId: String(h.stage_id || h.stageId || `STG-${h.order || 1}`),
    stageName: (
      h.stage_name === 'Final Enrollment & Fee Clearance' ? 'Final Amount' :
      h.stage_name === 'Seat Allocation & Token Advance' ? 'Seat Reservation Amount' :
      h.stage_name || h.stageName
    ),
    stageType: h.stage_type || h.stageType,
    order: h.stage_order || h.order || 1,
    status: h.status || 'COMPLETED',
    reviewStatus: h.review_status || h.reviewStatus || 'APPROVED',
    actualEventAt: h.actual_event_at || h.actualEventAt || h.completed_at || h.approved_at,
    submittedAt: h.submitted_at || h.submittedAt || a.created_at,
    decisionAt: h.decision_at || h.decisionAt || h.approved_at || h.approvedAt,
    approvedAt: h.approved_at || h.approvedAt,
    approvedBy: h.approved_by_name || h.approvedBy,
    decidedByUserName: h.approved_by_name || h.decidedByUserName,
    decidedByUserRole: h.approved_by_role || h.decidedByUserRole || 'MANAGER',
    completedDate: h.completed_date || h.completedDate,
    completedTime: h.completed_time || h.completedTime,
    notes: h.notes || '',
  })),
  createdAt: a.created_at || new Date().toISOString(),
  updatedAt: a.updated_at || new Date().toISOString(),
});

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [branches, setBranches] = useState<Branch[]>(BRANCHES);
  const [colleges, setColleges] = useState<College[]>(import.meta.env.DEV ? COLLEGES : []);
  const [workflows, setWorkflows] = useState<WorkflowVersion[]>(import.meta.env.DEV ? INITIAL_WORKFLOWS : []);
  const [applications, setApplications] = useState<Application[]>(import.meta.env.DEV ? INITIAL_APPLICATIONS : []);
  const [changeRequests, setChangeRequests] = useState<ChangeRequest[]>(import.meta.env.DEV ? INITIAL_CHANGE_REQUESTS : []);
  const [employees, setEmployees] = useState<Employee[]>(import.meta.env.DEV ? INITIAL_EMPLOYEES : []);
  const [teams, setTeams] = useState<Team[]>(import.meta.env.DEV ? TEAMS : []);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(import.meta.env.DEV ? INITIAL_AUDIT_LOGS : []);
  const [notifications, setNotifications] = useState<AppNotification[]>(import.meta.env.DEV ? INITIAL_NOTIFICATIONS : []);
  const [branchIncentiveRates, setBranchIncentiveRates] = useState<CollegeBranchIncentiveRate[]>(import.meta.env.DEV ? INITIAL_BRANCH_INCENTIVE_RATES : []);
  const [approvalPolicies, setApprovalPolicies] = useState<ApprovalPolicy[]>(import.meta.env.DEV ? INITIAL_APPROVAL_POLICIES : []);

  const refreshBranches = async () => {
    try {
      const data = await apiClient.listBranches();
      if (data && data.length > 0) {
        const mapped: Branch[] = data.map((b: any) => ({
          id: (b.code || String(b.id)) as BranchId,
          name: b.name,
          city: b.city || '',
          state: b.state || '',
          code: b.code || String(b.id),
          phone: b.phone || '',
          email: b.email || '',
          address: b.address || '',
          pin_code: b.pin_code || '',
          active: b.active ?? true,
          targetEnrollments: b.target_enrollments ?? 100,
        }));
        setBranches(mapped);
      }
    } catch (err) {
      console.error('Failed to load branches from API', err);
    }
  };

  useEffect(() => {
    let mounted = true;
    async function loadApiData() {
      if (!user?.id) return;
      try {
        await refreshBranches();
        try {
          const serverColleges = await apiClient.listColleges(user.role === 'SUPER_ADMIN');
          if (mounted && Array.isArray(serverColleges)) {
            setColleges(serverColleges.map((college: any): College => ({
              id: String(college.id),
              name: college.name,
              code: college.code,
              location: college.location ?? '',
              state: college.state ?? '',
              type: college.institution_type ?? '',
              popularCourses: typeof college.popular_programs === 'string'
                ? college.popular_programs.split(',').map((value: string) => value.trim()).filter(Boolean)
                : [],
              intakeSeats: college.estimated_annual_intake ?? 0,
              active: Boolean(college.active),
              approval_status: college.approval_status,
              rejection_reason: college.rejection_reason,
              activeWorkflowVersionId: '',
              updatedAt: college.reviewed_at ?? '',
              updatedBy: college.reviewed_by_id ? String(college.reviewed_by_id) : '',
            })));
          }
        } catch (err) {
          console.error('Failed to load colleges from API');
        }
        const apps = await loadSharedApplications(user.role, () => apiClient.listApplications());
        if (mounted && Array.isArray(apps)) {
          const mapped = apps.map(mapApiApplication);
          setApplications(mapped);
        }
      } catch (err) {
        // Unauthenticated or network error
      }
    }
    loadApiData();
    return () => { mounted = false; };
  }, [user?.id, user?.role]);

  const getCollegeWorkflow = (collegeId: string): WorkflowVersion => {
    const college = colleges.find((c) => c.id === collegeId);
    if (college?.activeWorkflowVersionId) {
      const wf = workflows.find((w) => w.id === college.activeWorkflowVersionId);
      if (wf) return wf;
    }
    const activeWf = workflows.find((w) => w.collegeId === collegeId && w.isActive);
    if (activeWf) return activeWf;
    const existing = workflows.find((w) => w.collegeId === collegeId);
    if (existing) return existing;

    // Automatic system default 3-stage workflow template for any college without one
    return createDefaultWorkflowForCollege(
      collegeId,
      college?.name || 'College',
      college?.code || collegeId.replace('COL-', '')
    );
  };

  const getWorkflowVersion = (versionId: string): WorkflowVersion | undefined => {
    return workflows.find((w) => w.id === versionId);
  };

  const getReferralIncentive = (app: Application): ReferralIncentiveItem => {
    return evaluateReferralIncentive(app, branchIncentiveRates, workflows);
  };

  const createCollege = async (
    collegeData: Omit<College, 'id' | 'updatedAt' | 'updatedBy'>,
    initialStages?: WorkflowStage[],
    _user?: User,
  ) => {
    if (initialStages?.length) return { success: false, error: 'The college API does not save custom workflow stages.' };
    try {
      const created = await apiClient.createCollege({
        code: collegeData.code,
        name: collegeData.name,
        location: collegeData.location,
        state: collegeData.state,
        institution_type: collegeData.type,
        popular_programs: collegeData.popularCourses.join(', '),
        estimated_annual_intake: collegeData.intakeSeats,
      });
      if (!created?.id) return { success: false, error: 'The server did not return a college ID. Refresh before retrying.' };
      const id = String(created.id);
      if (created.approval_status === 'APPROVED') {
        setColleges(previous => [{
          ...collegeData,
          id,
          code: created.code,
          name: created.name,
          location: created.location ?? '',
          state: created.state ?? '',
          active: created.active,
          activeWorkflowVersionId: '',
          updatedAt: '',
          updatedBy: '',
        }, ...previous.filter(item => item.id !== id)]);
      }
      return { success: true, collegeId: id };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'The college could not be saved.' };
    }
  };

  const collegeWrites = useRef(new Set<string>());
  const commitCollegeChange = async (id: string, save: (serverId: number, current: College) => Promise<any>) => {
    if (collegeWrites.current.has(id)) return { success: false, error: 'A college change is already in progress.' };
    const current = colleges.find(item => item.id === id);
    if (!current) return { success: false, error: 'College not found. Refresh before editing.' };
    collegeWrites.current.add(id);
    try {
      const rows = await apiClient.listColleges(true);
      const matches = rows.filter(row => /^\d+$/.test(id) ? String(row.id) === id : row.code === current.code);
      if (matches.length !== 1) return { success: false, error: 'This college could not be matched to a server record.' };
      const saved = await save(matches[0].id, current);
      if (saved?.id !== matches[0].id) return { success: false, error: 'The server did not confirm the college change.' };
      setColleges(previous => previous.map(item => item.id === id ? {
        ...item,
        code: saved.code, name: saved.name, location: saved.location ?? '', state: saved.state ?? '',
        active: saved.active, approval_status: saved.approval_status,
        type: saved.institution_type ?? item.type,
        popularCourses: saved.popular_programs?.split(',').map((value: string) => value.trim()).filter(Boolean) ?? [],
        intakeSeats: saved.estimated_annual_intake ?? 0,
      } : item));
      return { success: true };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'College change could not be saved.' };
    } finally {
      collegeWrites.current.delete(id);
    }
  };

  const updateCollege = (id: string, updates: Partial<College>, _user?: User) =>
    commitCollegeChange(id, (serverId, college) => {
      const value = { ...college, ...updates };
      return apiClient.updateCollegeDetails(serverId, {
        code: value.code, name: value.name, location: value.location, state: value.state,
        institution_type: value.type, popular_programs: value.popularCourses.join(', '),
        estimated_annual_intake: value.intakeSeats,
      });
    });

  const toggleCollegeActive = (id: string, _user?: User) =>
    commitCollegeChange(id, (serverId, college) => apiClient.setCollegeActive(serverId, !college.active));

  const saveWorkflowVersion = async (id: string, stages: WorkflowStage[], notes: string, user?: User) => {
    if (collegeWrites.current.has(id)) return { success: false, error: 'A college change is already in progress.' };
    const college = colleges.find(item => item.id === id);
    if (!college) return { success: false, error: 'College not found.' };
    if (stages.some(stage => !stage.active || stage.isConditional || stage.applicabilityCondition)) {
      return { success: false, error: 'Remove inactive or conditional stages before publishing this workflow.' };
    }
    collegeWrites.current.add(id);
    try {
      const matches = (await apiClient.listColleges()).filter(row => /^\d+$/.test(id) ? String(row.id) === id : row.code === college.code);
      if (matches.length !== 1) return { success: false, error: 'College could not be matched to a server record.' };
      const saved = await apiClient.publishCollegeWorkflow(matches[0].id, {
        stages: stages.map(stage => ({
          name: stage.name, description: stage.description, completion_requirements: stage.completionRequirements,
          stage_type: stage.stageType, is_required: stage.isRequired,
          can_skip: stage.canSkip ?? false, required_fields: stage.requiredFields ?? [],
        })),
        change_notes: notes.trim() || undefined,
      });
      if (!saved?.id || !Array.isArray(saved.stages)) throw new Error('Server did not confirm the workflow version.');
      const versionId = String(saved.id);
      const record: WorkflowVersion = {
        id: versionId, collegeId: id, versionNumber: saved.version_no, title: college.name + ' workflow',
        isActive: true, createdAt: saved.created_at, activatedAt: saved.activated_at,
        createdBy: user?.name ?? '', changeNotes: saved.change_notes ?? undefined,
        stages: saved.stages.map((stage: { id: number; name: string; stage_order: number; description?: string | null; completion_requirements?: string | null; stage_type: WorkflowStage['stageType']; is_required: boolean; can_skip: boolean; required_fields: WorkflowStage['requiredFields'] }) => ({
          id: String(stage.id), name: stage.name, order: stage.stage_order, stageType: stage.stage_type,
          description: stage.description ?? undefined, completionRequirements: stage.completion_requirements ?? undefined,
          isRequired: stage.is_required, canSkip: stage.can_skip, requiredFields: stage.required_fields, active: true,
        })),
      };
      setWorkflows(previous => [...previous.map(item => item.collegeId === id ? { ...item, isActive: false } : item), record]);
      setColleges(previous => previous.map(item => item.id === id ? { ...item, activeWorkflowVersionId: versionId } : item));
      return { success: true, versionId };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Workflow could not be published.' };
    } finally {
      collegeWrites.current.delete(id);
    }
  };

  const createBranchIncentiveRate = (
    ruleData: Omit<CollegeBranchIncentiveRate, 'id' | 'createdAt' | 'createdBy'>,
    user?: User
  ) => ({ success: false, error: 'Incentive rate changes are unavailable in this screen.' });

  const updateBranchIncentiveRate = (rule: CollegeBranchIncentiveRate, user?: User) => ({ success: false, error: 'Incentive rate changes are unavailable in this screen.' });

  const toggleBranchIncentiveRateActive = (ruleId: string, user?: User) => ({ success: false, error: 'Incentive rate changes are unavailable in this screen.' });

  const updateApprovalPolicy = (policy: ApprovalPolicy, user?: User) => ({ success: false, error: 'Approval policy changes have no supported server action.' });

  const createApprovalPolicy = (
    policyData: Omit<ApprovalPolicy, 'id' | 'updatedAt' | 'updatedBy'>,
    user?: User
  ) => ({ success: false, error: 'Approval policy changes have no supported server action.' });

  const toggleApprovalPolicyActive = (policyId: string, user?: User) => ({ success: false, error: 'Approval policy changes have no supported server action.' });

  const getISTString = (): string => {
    const now = new Date();
    return now.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }) + ' IST';
  };

  const addAuditEntry = (entry: Omit<AuditLogEntry, 'id' | 'timestamp' | 'isoTimestamp'>) => {
    const newEntry: AuditLogEntry = {
      ...entry,
      id: `AUD-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: getISTString(),
      isoTimestamp: new Date().toISOString(),
    };
    setAuditLogs((prev) => [newEntry, ...prev]);
  };

  const addNotification = (notif: Omit<AppNotification, 'id' | 'timestamp' | 'read'>) => {
    const newNotif: AppNotification = {
      ...notif,
      id: `NOTIF-${Date.now()}`,
      timestamp: getISTString(),
      read: false,
    };
    setNotifications((prev) => [newNotif, ...prev]);
  };

  // Duplicate check logic
  // Confirmed Business Decisions:
  // - Block duplicate active applications for the same student and college.
  // - Allow a new application for the same student and college after the previous application is officially cancelled or rejected.
  // - A pending cancellation or pending rejection must not make an application eligible for a duplicate.
  // - A new application must receive a unique application ID and retain its own history.
  // - Do not delete or overwrite the historical application.
  // - Use the strongest available student identity mechanism in the current project (phone, email, name).
  const checkDuplicate = (
    phone: string, 
    collegeId: string, 
    studentName?: string, 
    studentEmail?: string
  ): DuplicateCheckResult => {
    const cleanPhone = phone.replace(/\D/g, '');
    if (!cleanPhone || cleanPhone.length < 10) {
      return { isDuplicate: false };
    }

    const cleanInputEmail = studentEmail?.trim().toLowerCase();
    const cleanInputName = studentName?.trim().toLowerCase();

    // Match candidate applications for this student using available identity attributes
    const studentApps = applications.filter((app) => {
      const appPhone = app.studentPhone.replace(/\D/g, '');
      if (appPhone !== cleanPhone) return false;

      // If email is present on both records, require email match
      if (cleanInputEmail && app.studentEmail) {
        if (cleanInputEmail === app.studentEmail.trim().toLowerCase()) {
          return true;
        }
      }

      // If names are present on both, compare them
      if (cleanInputName && app.studentName) {
        const appName = app.studentName.trim().toLowerCase();
        if (cleanInputName === appName || cleanInputName.includes(appName) || appName.includes(cleanInputName)) {
          return true;
        }
      }

      // Default: phone number matches
      return true;
    });

    // Check for an active (blocking) application for the target college
    // An application is considered active unless it is officially cancelled (lifecycleStatus === 'CANCELLED')
    // or officially rejected (reviewStatus === 'REJECTED').
    // Pending cancellations (cancellationRequest?.status === 'PENDING') or pending reviews are NOT officially cancelled/rejected.
    const activeSameCollegeApp = studentApps.find((app) => {
      if (app.collegeId !== collegeId) return false;
      const isCancelled = app.lifecycleStatus === 'CANCELLED';
      const isRejected = app.reviewStatus === 'REJECTED';
      return !isCancelled && !isRejected;
    });

    if (activeSameCollegeApp) {
      return {
        isDuplicate: true,
        message: `An active application already exists for this student at ${activeSameCollegeApp.collegeName} (ID: ${activeSameCollegeApp.id}, Stage: ${activeSameCollegeApp.currentStage}, Status: ${activeSameCollegeApp.lifecycleStatus}). A student cannot have duplicate active applications for the same college.`,
        existingAppId: activeSameCollegeApp.id,
      };
    }

    // A student can apply to different colleges, or re-apply after official cancellation / rejection
    const otherCollegeApps = studentApps.filter((app) => app.collegeId !== collegeId);

    return {
      isDuplicate: false,
      existingStudentApps: otherCollegeApps,
    };
  };

  // Create Application
  const createApplication = async (input: CreateAppInput) => {
    try {
      const created = await saveReferral(() => apiClient.createApplication({
        review_status: input.asDraft ? 'DRAFT' : 'PENDING_REVIEW',
        student_name: input.studentName.trim(),
        student_phone: input.studentPhone.replace(/\D/g, ''),
        student_email: input.studentEmail?.trim() || undefined,
        student_city: input.city?.trim() || undefined,
        college_id: input.collegeId,
        course_name: input.courseOfInterest,
        lead_source: (input.leadSource || 'Inbound Call').toUpperCase().replaceAll('-', '_').replaceAll(' ', '_'),
        notes: input.notes?.trim() || undefined,
      }));
      const application = mapApiApplication(created);
      setApplications((previous) => [application, ...previous.filter((item) => item.id !== application.id)]);
      return { success: true, appId: application.id };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Failed to save referral.' };
    }
  };

  const applicationMutations = useRef(new Set<string>());
  const runApplicationMutation = async (appId: string, submit: () => Promise<{ success?: boolean; request_id?: number }>) => {
    if (applicationMutations.current.has(appId)) return { success: false, error: 'A request is already in progress.' };
    applicationMutations.current.add(appId);
    try {
      const result = await submit();
      if (!result?.success) return { success: false, error: 'The server did not confirm the operation.' };
      const refreshFailed = !await refreshAfterCommit(async () => {
        const record = mapApiApplication(await apiClient.getApplication(appId));
        setApplications(previous => previous.map(item => item.id === appId ? record : item));
      });
      return { success: true, refreshFailed, requestId: result.request_id == null ? undefined : String(result.request_id) };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'The application operation failed.' };
    } finally {
      applicationMutations.current.delete(appId);
    }
  };

  const submitDraft = (appId: string) => runApplicationMutation(appId, async () => {
    const saved = await apiClient.submitApplicationDraft(appId);
    if (saved?.app_no !== appId || saved.review_status !== 'PENDING_REVIEW') {
      throw new Error('The server did not confirm draft submission.');
    }
    const record = mapApiApplication(saved);
    setApplications(previous => previous.map(item => item.id === appId ? record : item));
    return { success: true };
  });

  const decideApplication = (appId: string, decision: 'APPROVED' | 'REJECTED', reason?: string) =>
    runApplicationMutation(appId, async () => {
      const requests = await apiClient.listRequests('waiting_on_me');
      const request = requests.find((item: { app_no: string; submission_type: string; status: string }) =>
        item.app_no === appId && item.submission_type === 'NEW_APPLICATION' &&
        ['PENDING', 'PARTIALLY_APPROVED'].includes(item.status));
      if (!request) throw new Error('There is no pending application decision assigned to you.');
      return apiClient.decideRequest(request.id, decision, reason);
    });

  const approveApplication = (appId: string, _reviewer: User) => decideApplication(appId, 'APPROVED');
  const rejectApplication = (appId: string, _reviewer: User, reason: string) =>
    decideApplication(appId, 'REJECTED', reason.trim());

  const submitChangeRequest = async (
    appId: string, _user: User, changeType: string, _description: string, newValues: Record<string, unknown>,
  ) => {
    const application = applications.find(item => item.id === appId);
    if (!application) return { success: false, error: 'Application not found.' };
    if (changeType !== 'STUDENT_DETAILS' && changeType !== 'COURSE_CHANGE') {
      return { success: false, error: 'Use the dedicated stage or lifecycle request for this change.' };
    }
    const fields = changeType === 'COURSE_CHANGE'
      ? { courseOfInterest: 'course_of_interest' }
      : { twelfthScore: 'twelfth_score', parentPhone: 'parent_phone' };
    const entries = Object.entries(fields).filter(([key]) => newValues[key] !== undefined);
    if (!entries.length || entries.length !== Object.keys(newValues).length) {
      return { success: false, error: 'Enter values for the selected change type.' };
    }
    const oldValues: Record<string, unknown> = {
      courseOfInterest: application.courseOfInterest,
      twelfthScore: application.studentDetails?.twelfthScore,
      parentPhone: application.studentDetails?.parentPhone,
    };
    return runApplicationMutation(appId, () => apiClient.createApplicationChangeRequest(appId, {
      change_type: changeType,
      old_values: Object.fromEntries(entries.map(([key, field]) => [field, oldValues[key] ?? null])),
      new_values: Object.fromEntries(entries.map(([key, field]) => [field, newValues[key]])),
    }));
  };

  const submitStageUpdate = async (input: SubmitStageUpdateInput, _user: User) => {
    if (input.isResubmission || input.scheduledDate || input.scheduledTime ||
        Object.values(input.customFieldData ?? {}).some(value => value !== '' && value != null)) {
      return { success: false, error: 'This stage request contains details the server cannot currently save.' };
    }
    return runApplicationMutation(input.applicationId, () => apiClient.updateStage(input.applicationId, {
      stage: input.stageName,
      stage_label: input.stageName,
      stage_id: /^\d+$/.test(input.stageId) ? input.stageId : undefined,
      actual_event_at: input.actualEventAt,
      notes: input.remarks,
    }));
  };

  const submitCancellationRequest = async (appId: string, input: Pick<SubmitCancellationInput, 'applicationId' | 'cancellationReason' | 'notes'>) => {
    const reasonCodes: Record<string, string> = {
      'Student withdrew': 'STUDENT_WITHDREW',
      'Joined another college': 'JOINED_ANOTHER_COLLEGE',
      'Admission cancelled by college': 'CANCELLED_BY_COLLEGE',
      'Student not interested': 'NOT_INTERESTED',
      Other: 'OTHER',
    };
    const reasonCode = reasonCodes[input.cancellationReason];
    if (!reasonCode) return { success: false, error: 'Select a supported cancellation reason.' };
    try {
      const requestId = await persistCancellation(() => apiClient.cancelApplication(appId, {
        reason: input.cancellationReason,
        reason_code: reasonCode,
        notes: input.notes,
      }));
      const refreshFailed = !await refreshAfterCommit(async () => {
        const application = mapApiApplication(await apiClient.getApplication(appId));
        setApplications(previous => previous.map(item => item.id === appId ? application : item));
      });
      return { success: true, requestId, refreshFailed };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Cancellation could not be submitted.' };
    }
  };

  const decideChangeRequest = async (requestId: string, decision: 'APPROVED' | 'REJECTED', reason?: string) => {
    try {
      const requests = await apiClient.listRequests('waiting_on_me');
      const request = findAssignedChangeRequest(requests, requestId);
      if (!request) return { success: false, error: 'No matching change request is assigned to you. Use Approval Centre to refresh the queue.' };
      return runApplicationMutation(request.app_no, () => apiClient.decideRequest(request.id, decision, reason));
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'The decision could not be submitted.' };
    }
  };

  const approveChangeRequest = (requestId: string, _reviewer: User) =>
    decideChangeRequest(requestId, 'APPROVED');
  const rejectChangeRequest = (requestId: string, _reviewer: User, reason: string) =>
    decideChangeRequest(requestId, 'REJECTED', reason.trim());
  const reopenCancelledApplication = (appId: string, _user: User, reason: string) =>
    runApplicationMutation(appId, () => apiClient.reopenApplication(appId, reason.trim()));

  const resubmitChangeRequest = (
    _requestId: string, _user: User, _correctedValues: Record<string, unknown>, _description: string,
  ) => ({ success: false, error: 'Resubmission is unavailable. The server cannot link a correction to the rejected request.' });

  const updateLifecycleStatus = (_appId: string, _status: LifecycleStatus, _user: User, _notes?: string) => undefined;
  const markStageNotApplicable = (_appId: string, _stage: ApplicationStage, _reason: string, _user: User) =>
    ({ success: false, error: 'This shortcut has no verified server workflow. Use Update Stage where applicable.' });
  const advanceApplicationStage = (_appId: string, _stage: ApplicationStage, _user: User) =>
    ({ success: false, error: 'Stage progression requires a server review request.' });
  const confirmFinalEnrollment = (_appId: string, _user: User) =>
    ({ success: false, error: 'Final enrollment requires the applicable stage approval workflow.' });

  const exportCSV = (dataToExport: Application[], user: User) => {
    if (user.role !== 'SUPER_ADMIN') {
      return {
        success: false,
        error: 'Security Policy: Export is strictly restricted to Super Administrators only.',
      };
    }

    const submitted = dataToExport.filter(app => app.reviewStatus !== 'DRAFT');
    if (submitted.length === 0) {
      return { success: false, error: 'No records available to export with current filters.' };
    }

    const headers = [
      'Application ID',
      'Student Name',
      'Phone Number',
      'Email',
      'Branch',
      'College',
      'Course',
      'Lead Source',
      'Current Stage',
      'Lifecycle Status',
      'Review Status',
      'Follow-up Status',
      'Assigned Caller',
      'Assigned TL',
      'Assigned Manager',
      'Created Date',
      'Initial Admission',
      'Final Enrollment',
    ];

    const rows = submitted.map((app) => [
      app.id,
      app.studentName,
      app.studentPhone,
      app.studentEmail || '',
      app.branchName,
      app.collegeName,
      app.courseOfInterest,
      app.leadSource,
      app.currentStage,
      app.lifecycleStatus,
      app.reviewStatus,
      app.followUpStatus,
      app.assignedCallerName,
      app.assignedTLName,
      app.assignedManagerName,
      app.createdAt.split('T')[0],
      app.initialAdmissionConfirmed ? 'YES' : 'NO',
      app.finalEnrollmentConfirmed ? 'YES' : 'NO',
    ]);

    const encodedUri = 'data:text/csv;charset=utf-8,' + encodeURIComponent(serializeCsv(headers, rows));
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Callers_ERP_Export_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    addAuditEntry({
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      action: 'DATA_EXPORTED',
      entityType: 'SYSTEM',
      entityId: `EXPORT-${Date.now()}`,
      details: `Exported ${submitted.length} application records to CSV.`,
    });

    return { success: true };
  };

  const markNotificationAsRead = (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  const clearAllNotifications = () => {
    setNotifications([]);
  };

  return (
    <AppContext.Provider
      value={{
        applications,
        changeRequests,
        employees,
        teams,
        auditLogs,
        notifications,
        checkDuplicate,
        createApplication,
        submitDraft,
        approveApplication,
        rejectApplication,
        submitChangeRequest,
        approveChangeRequest,
        rejectChangeRequest,
        resubmitChangeRequest,
        submitStageUpdate,
        submitCancellationRequest,
        reopenCancelledApplication,
        updateLifecycleStatus,
        markStageNotApplicable,
        advanceApplicationStage,
        confirmFinalEnrollment,
        exportCSV,
        markNotificationAsRead,
        clearAllNotifications,
        branchIncentiveRates,
        getReferralIncentive,
        createBranchIncentiveRate,
        updateBranchIncentiveRate,
        toggleBranchIncentiveRateActive,
        colleges,
        workflows,
        getCollegeWorkflow,
        getWorkflowVersion,
        createCollege,
        updateCollege,
        toggleCollegeActive,
        saveWorkflowVersion,
        approvalPolicies,
        updateApprovalPolicy,
        createApprovalPolicy,
        toggleApprovalPolicyActive,
        branches,
        refreshBranches,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
