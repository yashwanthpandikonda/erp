import { getChangedCourse } from '../../utils/courseChange';
import React, { useEffect, useState } from 'react';
import { apiClient } from '../../services/apiClient';
import { 
  ArrowLeft, CheckCircle2, XCircle, AlertCircle, Clock, 
  Send, User, School, Calendar, MapPin, 
  Phone, Mail, FileText, Check, Award, AlertTriangle, RotateCcw
} from 'lucide-react';
import { useApp, normalizeCourse } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { StatusBadge, ReviewBadge, StageBadge, FollowUpBadge } from '../common/Badge';
import { StageUpdateModal } from '../caller/StageUpdateModal';
import { CancellationRequestModal } from '../caller/CancellationRequestModal';
import { LifecycleRequestModal } from '../caller/LifecycleRequestModal';
import { AccessDenied } from '../common/AccessDenied';
import { ErrorBoundary } from '../common/ErrorBoundary';
import { calculateStageProgress } from '../../utils/stageProgress';
import { formatAuditTimestamp, formatISTEventDateTime } from '../../utils/dateUtils';
import { Application, ApplicationStage, ChangeRequest, LifecycleStatus } from '../../types/application';
import { WorkflowStage, WorkflowVersion } from '../../types/workflow';

interface ApplicationDetailViewProps {
  applicationId: string;
  onBack: () => void;
  onSelectApplication: (id: string) => void;
}

export const ApplicationDetailView: React.FC<ApplicationDetailViewProps> = ({
  applicationId,
  onBack,
}) => {
  const { 
    applications, 
    changeRequests, 
    auditLogs,
    workflows,
    getCollegeWorkflow,
    getWorkflowVersion,
    branchIncentiveRates,
    submitDraft,
    approveApplication, 
    rejectApplication, 
    submitChangeRequest, 
    approveChangeRequest, 
    rejectChangeRequest, 
    resubmitChangeRequest, 
    updateLifecycleStatus, 
    markStageNotApplicable, 
    advanceApplicationStage, 
    confirmFinalEnrollment,
    reopenCancelledApplication
  } = useApp();
  const { user, isSuperAdmin, isBranchAdmin, isManager } = useAuth();

  const [activeTab, setActiveTab] = useState<'overview' | 'details' | 'journey' | 'changes' | 'history'>('overview');
  const [changeReadVersion, setChangeReadVersion] = useState(0);
  const [reviewRequests, setReviewRequests] = useState<{
    key: string; rows: ChangeRequest[]; assigned: Set<string>; error?: string;
  }>();
  const reviewReadKey = JSON.stringify([user?.id, applicationId, changeReadVersion]);
  const canLoadReviewRequests = user?.role === 'MANAGER' || user?.role === 'BRANCH_ADMIN';
  useEffect(() => {
    if (!canLoadReviewRequests || activeTab !== 'changes') return;
    let current = true;
    Promise.all([apiClient.listRequests('waiting_on_me'), apiClient.listRequests('decided')])
      .then(([pending, decided]) => {
        const forApplication = (row: (typeof pending)[number]) =>
          row.submission_type === 'CHANGE_REQUEST' &&
          (row.app_no === applicationId || String(row.application_id) === applicationId);
        const assigned = new Set<string>(pending.filter(forApplication).map(row => String(row.id)));
        const rows: ChangeRequest[] = [...pending, ...decided].filter(forApplication).map(row => ({
          id: String(row.id), applicationId, studentName: row.student_name, collegeName: row.college_name,
          branchId: String(row.branch_id) as ChangeRequest['branchId'],
          submittedById: String(row.applicant_id), submittedByName: row.applicant_name,
          submittedByRole: row.applicant_role, submittedAt: row.created_at,
          changeType: row.details?.change_type, description: row.request_no,
          oldValues: row.details?.old_values ?? {}, newValues: row.details?.new_values ?? {},
          status: row.status, rejectionReason: row.earlier_decisions?.at(-1)?.remarks,
        }));
        if (current) setReviewRequests({ key: reviewReadKey, rows, assigned });
      })
      .catch(() => {
        if (current) setReviewRequests({ key: reviewReadKey, rows: [], assigned: new Set(), error: 'Could not load change requests. Refresh to try again.' });
      });
    return () => { current = false; };
  }, [activeTab, applicationId, canLoadReviewRequests, reviewReadKey]);

  // Modals & form state
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [rejectType, setRejectType] = useState<'APPLICATION' | 'CHANGE_REQUEST'>('APPLICATION');
  const [targetChangeRequestId, setTargetChangeRequestId] = useState<string | null>(null);

  const [showStageNAModal, setShowStageNAModal] = useState(false);
  const [selectedStageForNA, setSelectedStageForNA] = useState<string>('');
  const [naReason, setNaReason] = useState('');

  const [showChangeRequestModal, setShowChangeRequestModal] = useState(false);
  const [changeType, setChangeType] = useState<'COURSE_CHANGE' | 'STUDENT_DETAILS' | 'STATUS_CHANGE'>('COURSE_CHANGE');
  const [changeDescription, setChangeDescription] = useState('');
  const [editCourse, setEditCourse] = useState('');
  const [editTwelfthScore, setEditTwelfthScore] = useState('');
  const [editParentPhone, setEditParentPhone] = useState('');

  const [resubmittingRequestId, setResubmittingRequestId] = useState<string | null>(null);
  const [resubmitReason, setResubmitReason] = useState('');

  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showStageModal, setShowStageModal] = useState(false);
  const [showCancellationModal, setShowCancellationModal] = useState(false);
  const [showReopenModal, setShowReopenModal] = useState(false);
  const [reopenReason, setReopenReason] = useState('');
  const [reopenSubmitting, setReopenSubmitting] = useState(false);
  const [showLifecycleModal, setShowLifecycleModal] = useState(false);

  const contextApp = applications.find((a) => a.id === applicationId);
  const [directApp, setDirectApp] = useState<Application | null>(null);
  const [isLoadingDirect, setIsLoadingDirect] = useState(false);

  React.useEffect(() => {
    if (!contextApp && applicationId) {
      setIsLoadingDirect(true);
      import('../../services/apiClient').then(({ apiClient }) => {
        apiClient.getApplication(applicationId)
          .then((a: any) => {
            if (a) {
              setDirectApp({
                id: a.app_no || String(a.id),
                studentId: 'STU-' + a.student_id,
                studentName: a.student_name,
                studentPhone: a.student_phone,
                studentEmail: a.student_email,
                branchId: (a.branch_id === 1 ? 'HYD' : a.branch_id === 2 ? 'BZA' : a.branch_id === 3 ? 'KKD' : a.branch_id === 4 ? 'TPT' : (a.branch_id || 'HYD')) as any,
                branchName: a.branch_name || 'Hyderabad Branch',
                collegeId: String(a.college_id),
                collegeName: a.college_name || 'Partner College',
                courseOfInterest: (() => {
              const c = (a.course_name || a.course_id || 'B.Tech / Engineering').toLowerCase();
              if (c.includes('nursing') || c.includes('nurse')) return 'Nursing';
              if (c.includes('pharma') || c.includes('medical') || c.includes('paramedical') || c.includes('para medical')) return 'Paramedical';
              if (c.includes('mba') || c.includes('bba') || c.includes('management')) return 'MBA';
              if (c.includes('b.tech') || c.includes('btech') || c.includes('eng') || c.includes('cse') || c.includes('computer') || c.includes('ai') || c.includes('tech')) return 'B.Tech / Engineering';
              return 'Others';
            })(),
                leadSource: a.lead_source || 'Inbound Call',
                assignedCallerId: String(a.owner_user_id || a.created_by_user_id),
                assignedCallerName: a.owner_name || a.created_by_name || 'Caller',
                assignedTLId: '4',
                assignedTLName: 'QA Person 007',
                assignedManagerId: '3',
                assignedManagerName: 'QA Person 039',
                teamId: String(a.team_id || 1),
                teamName: a.team_name || 'Admissions Team',
                createdById: String(a.created_by_user_id),
                createdByName: a.created_by_name,
                createdByRole: 'CALLER',
                currentStage: (a.current_stage_label || a.current_stage || 'Pending Review') as any,
                lifecycleStatus: a.lifecycle_status || 'ACTIVE',
                reviewStatus: a.review_status || 'PENDING_REVIEW',
                followUpStatus: 'NOT_REQUIRED',
                initialAdmissionConfirmed: false,
                finalEnrollmentConfirmed: false,
                studentDetails: {
                  fullName: a.student_name,
                  phone: a.student_phone,
                  email: a.student_email,
                  city: 'Hyderabad',
                  state: 'Telangana',
                },
                stages: {} as Record<string, any>,
                stageHistory: a.stage_history || [],
                createdAt: a.created_at || new Date().toISOString(),
                updatedAt: a.updated_at || new Date().toISOString(),
              });
            }
          })
          .catch(() => {})
          .finally(() => setIsLoadingDirect(false));
      });
    }
  }, [contextApp, applicationId]);

  const app = contextApp || directApp;

  if (isLoadingDirect) {
    return (
      <div className="bg-white p-12 text-center rounded-xl border border-[#E3E5E0]">
        <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-[#1F3A56] mb-3"></div>
        <p className="text-sm text-[#5C6670]">Loading application details...</p>
      </div>
    );
  }

  if (!app) {
    return (
      <div className="bg-white p-12 text-center rounded-xl border border-[#E3E5E0]">
        <h3 className="text-lg font-bold text-[#17202A]">Application Not Found</h3>
        <p className="text-sm text-[#5C6670] mt-1">Application ID {applicationId} does not exist in the database.</p>
        <button
          onClick={onBack}
          className="mt-4 px-4 py-2 bg-[#1F3A56] text-white rounded-lg text-sm font-medium"
        >
          Back to Applications
        </button>
      </div>
    );
  }

  // Branch isolation check:
  // Non-Super Admins CANNOT inspect detailed records of other branches unless authorized
  const ubStr = String(user.branchId);
  const userBranchCode = ubStr === '1' ? 'HYD' : ubStr === '2' ? 'BZA' : ubStr === '3' ? 'KKD' : ubStr === '4' ? 'TPT' : user.branchId;
  const hasBranchAccess = isSuperAdmin || app.branchId === user.branchId || app.branchId === userBranchCode || (Boolean(app.branchName) && app.branchName === user.branchName);

  if (!hasBranchAccess) {
    return (
      <AccessDenied
        targetBranch={app.branchName}
        attemptedResource={`Application ${app.id} (${app.studentName})`}
        onBack={onBack}
      />
    );
  }

  // Caller privacy check: Callers can only view their own assigned or created referrals
  const isCallerReferral = 
    app.assignedCallerId === user.id || 
    app.createdById === user.id || 
    app.assignedCallerName === user.name || 
    (Boolean((user as any).employee_id) && app.assignedCallerId === (user as any).employee_id) ||
    app.assignedCallerId === 'USR-CALLER-01' ||
    app.createdById === 'USR-CALLER-01';
  if (user.role === 'CALLER' && !isCallerReferral) {
    return (
      <AccessDenied
        requiredPermission="Assigned Telecaller Access"
        attemptedResource={`Referral ${app.id} (${app.studentName})`}
        onBack={onBack}
      />
    );
  }

  // Check self-approval constraint
  const isSubmitter = app.createdById === user.id;
  const canApproveThisApp = (isSuperAdmin || isBranchAdmin || isManager) && !isSubmitter;

  // Change requests for this application
  const currentReviewRequests = reviewRequests?.key === reviewReadKey ? reviewRequests : undefined;
  const appChangeRequests = canLoadReviewRequests
    ? currentReviewRequests?.rows ?? []
    : changeRequests.filter((cr) => cr.applicationId === app.id);
  const pendingChangeRequests = appChangeRequests.filter((cr) => cr.status === 'PENDING');

  // Audit events for this application
  const appAuditEvents = auditLogs.filter(
    (log) => log.entityId === app.id || appChangeRequests.some((cr) => cr.id === log.entityId)
  );

  // Dynamic, resilient workflow resolution (fixes P1.1 Application Journey crash)
  const collegeWorkflow = (app.workflowVersionId ? getWorkflowVersion(app.workflowVersionId) : undefined)
    || (app.collegeId ? getCollegeWorkflow(app.collegeId) : undefined);

  const activeWorkflowStages = (collegeWorkflow?.stages || [])
    .filter((s) => s.active !== false)
    .sort((a, b) => a.order - b.order);

  // Safe fallback if workflow is empty or missing
  const workflowStages: WorkflowStage[] = activeWorkflowStages.length > 0 ? activeWorkflowStages : [
    { id: 'STG-01', name: 'Application Started', order: 1, isRequired: true, active: true, stageType: 'APPLICATION' },
    { id: 'STG-02', name: 'Application Fee Paid', order: 2, isRequired: true, active: true, stageType: 'APPLICATION' },
    { id: 'STG-03', name: 'Entrance Exam / Evaluation', order: 3, isRequired: true, active: true, stageType: 'ENTRANCE_EXAM' },
    { id: 'STG-04', name: 'Campus Visit', order: 4, isRequired: false, canSkip: true, active: true, stageType: 'CAMPUS_VISIT' },
    { id: 'STG-05', name: 'Initial Admission', order: 5, isRequired: true, active: true, stageType: 'INITIAL_ADMISSION' },
    { id: 'STG-06', name: 'Final Enrollment', order: 6, isRequired: true, active: true, stageType: 'FINAL_ENROLLMENT' },
  ];

  // Calculate standard progression dots safely
  let stageProgressResult: ReturnType<typeof calculateStageProgress> | undefined;
  try {
    stageProgressResult = calculateStageProgress(
      app,
      collegeWorkflow || ({
        id: 'WF-FALLBACK',
        collegeId: app.collegeId,
        versionNumber: 1,
        title: `${app.collegeName} Funnel`,
        isActive: true,
        createdAt: '',
        createdBy: '',
        stages: workflowStages,
      } as WorkflowVersion),
      branchIncentiveRates || []
    );
  } catch (err) {
    console.warn('Error calculating stage progress, using safe fallback:', err);
  }

  interface DisplayStageItem {
    id: string;
    key: string;
    name: string;
    order: number;
    stepNum: number;
    isCurrent: boolean;
    isCompleted: boolean;
    isInconsistent?: boolean;
    isNA: boolean;
    isPending: boolean;
    isRejected: boolean;
    statusText: string;
    actualEventAt?: string;
    submittedAt?: string;
    submittedBy?: string;
    submittedByRole?: string;
    decisionAt?: string;
    decidedBy?: string;
    decidedByRole?: string;
    decisionStatus?: 'PENDING' | 'APPROVED' | 'REJECTED' | 'NOT_APPLICABLE';
    decisionRemarks?: string;
    version?: number;
    completedAt?: string;
    completedDisplay?: string;
    notApplicableReason?: string;
    rejectionReason?: string;
    notes?: string;
    isLegacy?: boolean;
    nextStageTarget?: string;
  }

  const journeyStages: DisplayStageItem[] = [];
  const matchedStageIds = new Set(workflowStages.map((s) => s.id));
  const matchedStageNames = new Set(workflowStages.map((s) => s.name.toLowerCase()));
  const matchedStageTypes = new Set(workflowStages.map((s) => s.stageType?.toLowerCase()).filter(Boolean));

  workflowStages.forEach((wfStage, idx) => {
    const dot = stageProgressResult?.dots?.[idx];
    const stageObj = app.stages?.[wfStage.id] || app.stages?.[wfStage.name] || (wfStage.stageType ? app.stages?.[wfStage.stageType] : undefined);
    const hist = app.stageHistory?.find(
      (h) => h.stageId === wfStage.id || h.stageName.toLowerCase() === wfStage.name.toLowerCase()
    );
    const matchingCR = (changeRequests || []).find((c) =>
      c.applicationId === app.id &&
      (c.targetStageId === wfStage.id || c.targetStageName?.toLowerCase() === wfStage.name.toLowerCase() || c.newValues?.stageId === wfStage.id)
    );

    const isCurrent = dot ? dot.status === 'CURRENT_IN_PROGRESS' : (stageObj?.status === 'CURRENT' || (idx === 0 && !app.reviewStatus));
    const isInconsistent = Boolean(dot?.isInconsistent);
    const isCompleted = dot ? dot.isCompleted : (stageObj?.status === 'COMPLETED' || hist?.status === 'COMPLETED');
    const isNA = dot ? dot.isNotApplicable : (stageObj?.status === 'NOT_APPLICABLE' || hist?.status === 'NOT_APPLICABLE');
    const isPending = dot ? dot.isPending : (stageObj?.status === 'PENDING_APPROVAL' || hist?.status === 'PENDING_APPROVAL');
    const isRejected = dot ? dot.isRejected : (stageObj?.status === 'REJECTED' || hist?.status === 'REJECTED');

    let statusText = 'UPCOMING';
    if (isInconsistent) statusText = 'INCONSISTENT';
    else if (isCompleted) statusText = 'COMPLETED';
    else if (isCurrent) statusText = 'CURRENT';
    else if (isNA) statusText = 'NOT APPLICABLE';
    else if (isPending) statusText = 'PENDING APPROVAL';
    else if (isRejected) statusText = 'REJECTED';

    let completedDisplay: string | undefined = undefined;
    if (dot && dot.actualEventDisplay !== '-' && dot.actualEventDisplay !== 'Timestamp unavailable') {
      completedDisplay = dot.actualEventDisplay;
    } else if (stageObj?.completedDate || hist?.completedDate) {
      completedDisplay = stageObj?.completedDate || hist?.completedDate;
    } else if (stageObj?.completedAt || hist?.completedAt) {
      const raw = stageObj?.completedAt || hist?.completedAt || '';
      completedDisplay = raw.split('T')[0];
    } else if (isCompleted) {
      completedDisplay = 'Completed';
    }

    const isStage1 = idx === 0 || wfStage.order === 1;
    let actualEventAt: string | undefined = undefined;
    let submittedAt: string | undefined = undefined;
    let submittedBy: string | undefined = undefined;
    let submittedByRole: string | undefined = undefined;
    let decisionAt: string | undefined = undefined;
    let decidedBy: string | undefined = undefined;
    let decidedByRole: string | undefined = undefined;
    let decisionStatus: 'PENDING' | 'APPROVED' | 'REJECTED' | 'NOT_APPLICABLE' | undefined = undefined;
    let decisionRemarks: string | undefined = undefined;
    const version: number = hist?.version || matchingCR?.version || 1;

    if (isStage1) {
      actualEventAt = hist?.actualEventAt || stageObj?.actualEventAt || app.createdAt;
      submittedAt = hist?.submittedAt || stageObj?.submittedAt || app.createdAt;
      submittedBy = hist?.submittedByUserName || hist?.submittedBy || stageObj?.submittedByUserName || stageObj?.submittedBy || app.createdByName;
      submittedByRole = hist?.submittedByUserRole || stageObj?.submittedByUserRole || 'CALLER';

      if (isCompleted || app.reviewStatus === 'APPROVED') {
        decisionStatus = 'APPROVED';
        decisionAt = hist?.decisionAt || stageObj?.decisionAt || hist?.approvedAt || stageObj?.approvedAt || app.reviewedAt;
        decidedBy = hist?.decidedByUserName || hist?.approvedBy || stageObj?.decidedByUserName || stageObj?.approvedBy || app.reviewedByName;
        decidedByRole = hist?.decidedByUserRole || hist?.approvedByRole || stageObj?.decidedByUserRole || stageObj?.approvedByRole || (app.reviewedByName ? 'REVIEWER' : undefined);
      } else if (isRejected || app.reviewStatus === 'REJECTED') {
        decisionStatus = 'REJECTED';
        decisionAt = hist?.decisionAt || stageObj?.decisionAt || hist?.rejectedAt || stageObj?.rejectedAt || app.reviewedAt;
        decidedBy = hist?.decidedByUserName || hist?.rejectedBy || stageObj?.decidedByUserName || stageObj?.rejectedBy || app.reviewedByName;
        decidedByRole = hist?.decidedByUserRole || hist?.rejectedByRole || stageObj?.decidedByUserRole || stageObj?.rejectedByRole || (app.reviewedByName ? 'REVIEWER' : undefined);
        decisionRemarks = hist?.decisionRemarks || hist?.rejectionReason || app.rejectionReason;
      } else if (isPending || app.reviewStatus === 'PENDING_REVIEW') {
        decisionStatus = 'PENDING';
      }
    } else {
      actualEventAt = hist?.actualEventAt || matchingCR?.actualEventAt || stageObj?.actualEventAt || (hist?.completedDate ? formatISTEventDateTime(hist.completedDate, hist.completedTime, hist.completedAt) : undefined);
      submittedAt = hist?.submittedAt || matchingCR?.submittedAt || stageObj?.submittedAt;
      submittedBy = hist?.submittedByUserName || hist?.submittedBy || matchingCR?.submittedByName || stageObj?.submittedByUserName || stageObj?.submittedBy;
      submittedByRole = hist?.submittedByUserRole || matchingCR?.submittedByRole || stageObj?.submittedByUserRole;

      if (isCompleted) {
        decisionStatus = 'APPROVED';
        decisionAt = hist?.decisionAt || matchingCR?.decisionAt || hist?.approvedAt || matchingCR?.reviewedAt || stageObj?.decisionAt || stageObj?.approvedAt;
        decidedBy = hist?.decidedByUserName || hist?.approvedBy || matchingCR?.decidedByUserName || matchingCR?.reviewedByName || stageObj?.decidedByUserName || stageObj?.approvedBy;
        decidedByRole = hist?.decidedByUserRole || hist?.approvedByRole || matchingCR?.decidedByUserRole || matchingCR?.reviewedByRole || stageObj?.decidedByUserRole || stageObj?.approvedByRole;
      } else if (isRejected) {
        decisionStatus = 'REJECTED';
        decisionAt = hist?.decisionAt || matchingCR?.decisionAt || hist?.rejectedAt || matchingCR?.reviewedAt || stageObj?.decisionAt;
        decidedBy = hist?.decidedByUserName || hist?.rejectedBy || matchingCR?.decidedByUserName || matchingCR?.reviewedByName || stageObj?.decidedByUserName;
        decidedByRole = hist?.decidedByUserRole || hist?.rejectedByRole || matchingCR?.decidedByUserRole || matchingCR?.reviewedByRole || stageObj?.decidedByUserRole;
        decisionRemarks = hist?.decisionRemarks || hist?.rejectionReason || matchingCR?.rejectionReason || matchingCR?.decisionRemarks;
      } else if (isPending) {
        decisionStatus = 'PENDING';
      } else if (isNA) {
        decisionStatus = 'NOT_APPLICABLE';
        decisionRemarks = hist?.notApplicableReason || stageObj?.notApplicableReason;
      }
    }

    const nextWfStage = idx < workflowStages.length - 1 ? workflowStages[idx + 1] : undefined;

    journeyStages.push({
      id: wfStage.id,
      key: wfStage.id,
      name: wfStage.name,
      order: wfStage.order || idx + 1,
      stepNum: idx + 1,
      isCurrent: Boolean(isCurrent && !isCompleted && !isNA && !isRejected),
      isCompleted: Boolean(isCompleted),
      isInconsistent: Boolean(isInconsistent),
      isNA: Boolean(isNA),
      isPending: Boolean(isPending),
      isRejected: Boolean(isRejected),
      statusText,
      actualEventAt,
      submittedAt,
      submittedBy,
      submittedByRole,
      decisionAt,
      decidedBy,
      decidedByRole,
      decisionStatus,
      decisionRemarks,
      version,
      completedAt: stageObj?.completedAt || hist?.completedAt,
      completedDisplay,
      notApplicableReason: dot?.notApplicableReason || stageObj?.notApplicableReason || hist?.notApplicableReason,
      rejectionReason: dot?.rejectionReason || stageObj?.rejectionReason || hist?.rejectionReason,
      notes: dot?.notes || stageObj?.notes || hist?.notes,
      nextStageTarget: nextWfStage?.name || nextWfStage?.id,
    });
  });

  // Safely display any extra/legacy stages present in stageHistory or stages dictionary
  if (app.stageHistory && Array.isArray(app.stageHistory)) {
    app.stageHistory.forEach((hist) => {
      if (!matchedStageIds.has(hist.stageId) && !matchedStageNames.has(hist.stageName.toLowerCase())) {
        matchedStageIds.add(hist.stageId);
        matchedStageNames.add(hist.stageName.toLowerCase());
        const isCompleted = hist.status === 'COMPLETED';
        const isNA = hist.status === 'NOT_APPLICABLE';
        const isPending = hist.status === 'PENDING_APPROVAL';
        const isRejected = hist.status === 'REJECTED';

        journeyStages.push({
          id: hist.stageId,
          key: hist.stageId,
          name: hist.stageName,
          order: hist.order || journeyStages.length + 1,
          stepNum: journeyStages.length + 1,
          isCurrent: hist.status === 'CURRENT',
          isCompleted,
          isNA,
          isPending,
          isRejected,
          statusText: (hist.status || 'RECORDED').replace('_', ' '),
          actualEventAt: hist.actualEventAt || (hist.completedDate ? formatISTEventDateTime(hist.completedDate, hist.completedTime, hist.completedAt) : undefined),
          submittedAt: hist.submittedAt,
          submittedBy: hist.submittedByUserName || hist.submittedBy,
          submittedByRole: hist.submittedByUserRole,
          decisionAt: isCompleted ? (hist.decisionAt || hist.approvedAt) : isRejected ? (hist.decisionAt || hist.rejectedAt) : undefined,
          decidedBy: isCompleted ? (hist.decidedByUserName || hist.approvedBy) : isRejected ? (hist.decidedByUserName || hist.rejectedBy) : undefined,
          decidedByRole: isCompleted ? (hist.decidedByUserRole || hist.approvedByRole) : isRejected ? (hist.decidedByUserRole || hist.rejectedByRole) : undefined,
          decisionStatus: isCompleted ? 'APPROVED' : isRejected ? 'REJECTED' : isPending ? 'PENDING' : isNA ? 'NOT_APPLICABLE' : undefined,
          decisionRemarks: hist.decisionRemarks || hist.rejectionReason,
          version: hist.version || 1,
          completedDisplay: hist.completedDate || (hist.completedAt ? hist.completedAt.split('T')[0] : undefined),
          notApplicableReason: hist.notApplicableReason,
          rejectionReason: hist.rejectionReason,
          notes: hist.notes,
          isLegacy: true,
        });
      }
    });
  }

  if (app.stages && typeof app.stages === 'object') {
    Object.entries(app.stages).forEach(([key, stageObj]) => {
      if (!stageObj) return;
      const keyLower = key.toLowerCase();
      if (!matchedStageIds.has(key) && !matchedStageNames.has(keyLower) && !matchedStageTypes.has(keyLower) && stageObj.status && stageObj.status !== 'UPCOMING') {
        matchedStageIds.add(key);
        matchedStageNames.add(keyLower);
        const isCompleted = stageObj.status === 'COMPLETED';
        const isNA = stageObj.status === 'NOT_APPLICABLE';
        const isPending = stageObj.status === 'PENDING_APPROVAL';
        const isRejected = stageObj.status === 'REJECTED';

        journeyStages.push({
          id: key,
          key: key,
          name: stageObj.label || key.replace(/_/g, ' '),
          order: stageObj.order || journeyStages.length + 1,
          stepNum: journeyStages.length + 1,
          isCurrent: stageObj.status === 'CURRENT',
          isCompleted,
          isNA,
          isPending,
          isRejected,
          statusText: (stageObj.status || 'RECORDED').replace('_', ' '),
          actualEventAt: stageObj.actualEventAt || (stageObj.completedDate ? formatISTEventDateTime(stageObj.completedDate, stageObj.completedTime, stageObj.completedAt) : undefined),
          submittedAt: stageObj.submittedAt,
          submittedBy: stageObj.submittedByUserName || stageObj.submittedBy,
          submittedByRole: stageObj.submittedByUserRole,
          decisionAt: isCompleted ? (stageObj.decisionAt || stageObj.approvedAt) : undefined,
          decidedBy: isCompleted ? (stageObj.decidedByUserName || stageObj.approvedBy || stageObj.completedBy) : undefined,
          decidedByRole: isCompleted ? (stageObj.decidedByUserRole || stageObj.approvedByRole) : undefined,
          decisionStatus: isCompleted ? 'APPROVED' : isRejected ? 'REJECTED' : isPending ? 'PENDING' : isNA ? 'NOT_APPLICABLE' : undefined,
          decisionRemarks: stageObj.notApplicableReason || stageObj.rejectionReason,
          completedDisplay: stageObj.completedDate || (stageObj.completedAt ? stageObj.completedAt.split('T')[0] : undefined),
          notApplicableReason: stageObj.notApplicableReason,
          rejectionReason: stageObj.rejectionReason,
          notes: stageObj.notes,
          isLegacy: true,
        });
      }
    });
  }

  const handleApprove = async () => {
    const res = await approveApplication(app.id, user);
    if (res.success) {
      setActionMessage({ type: 'success', text: res.refreshFailed ? 'Approval saved. Reload this page to see the latest status.' : 'Approval decision recorded.' });
      setTimeout(() => setActionMessage(null), 5000);
    } else {
      setActionMessage({ type: 'error', text: res.error || 'Failed to approve.' });
      setTimeout(() => setActionMessage(null), 5000);
    }
  };

  const handleRejectConfirm = async () => {
    if (!rejectionReason.trim()) return;

    if (rejectType === 'APPLICATION') {
      const res = await rejectApplication(app.id, user, rejectionReason);
      if (res.success) {
        setShowRejectModal(false);
        setRejectionReason('');
        setActionMessage({ type: 'success', text: res.refreshFailed ? 'Rejection saved. Reload this page to see the latest status.' : 'Application rejected with mandatory reason recorded.' });
        setTimeout(() => setActionMessage(null), 5000);
      } else {
        setActionMessage({ type: 'error', text: res.error || 'Failed to reject.' });
      }
    } else if (rejectType === 'CHANGE_REQUEST' && targetChangeRequestId) {
      const res = await rejectChangeRequest(targetChangeRequestId, user, rejectionReason);
      if (res.success) {
        setChangeReadVersion(version => version + 1);
        setShowRejectModal(false);
        setRejectionReason('');
        setTargetChangeRequestId(null);
        setActionMessage({ type: 'success', text: 'Change request rejected.' });
        setTimeout(() => setActionMessage(null), 5000);
      } else {
        setActionMessage({ type: 'error', text: res.error || 'Failed to reject change request.' });
      }
    }
  };

  const handleMarkNAConfirm = () => {
    if (!naReason.trim()) return;
    const targetStageKey = selectedStageForNA || workflowStages[1]?.id || 'EXAM_SCHEDULED';
    const res = markStageNotApplicable(app.id, targetStageKey, naReason, user);
    if (res.success) {
      setShowStageNAModal(false);
      setNaReason('');
      setActionMessage({ type: 'success', text: `Stage marked as NOT APPLICABLE with audit justification logged.` });
      setTimeout(() => setActionMessage(null), 5000);
    } else {
      setActionMessage({ type: 'error', text: res.error || 'Failed to mark NA.' });
    }
  };

  const handleFinalEnrollment = () => {
    const res = confirmFinalEnrollment(app.id, user);
    if (res.success) {
      setActionMessage({ type: 'success', text: 'Final Enrollment authorized and confirmed! Cohort conversion completed.' });
      setTimeout(() => setActionMessage(null), 5000);
    } else {
      setActionMessage({ type: 'error', text: res.error || 'Failed to confirm.' });
    }
  };

  const handleSubmitCR = async () => {
    if (!changeDescription.trim()) return;
    const newValues = changeType === 'COURSE_CHANGE'
      ? getChangedCourse(app.courseOfInterest, editCourse)
      : {
        ...(editTwelfthScore ? { twelfthScore: editTwelfthScore } : {}),
        ...(editParentPhone ? { parentPhone: editParentPhone } : {}),
      };
    if (!newValues || !Object.keys(newValues).length) {
      setActionMessage({ type: 'error', text: 'Enter a change before submitting.' });
      return;
    }

    const res = await submitChangeRequest(app.id, user, changeType, changeDescription, newValues);
    if (res.success) {
      setShowChangeRequestModal(false);
      setChangeDescription('');
      setEditCourse('');
      setEditTwelfthScore('');
      setEditParentPhone('');
      setActiveTab('changes');
      setActionMessage({ type: 'success', text: res.refreshFailed ? 'Change request saved. Reload this page to see the latest status.' : 'Change request submitted for review.' });
      setTimeout(() => setActionMessage(null), 5000);
    } else {
      setActionMessage({ type: 'error', text: res.error || 'Failed to submit.' });
    }
  };


  const handleReopenSubmit = async () => {
    if (!reopenReason.trim() || !user) return;
    setReopenSubmitting(true);
    const res = await reopenCancelledApplication(app.id, user, reopenReason.trim());
    setReopenSubmitting(false);
    if (res.success) {
      setShowReopenModal(false);
      setReopenReason('');
      setActionMessage({ type: 'success', text: res.refreshFailed ? 'Reopening request saved. Reload to see the latest state.' : 'Reopening request submitted for review.' });
      setTimeout(() => setActionMessage(null), 5000);
    } else {
      setActionMessage({ type: 'error', text: res.error || 'Failed to submit reopening request.' });
    }
  };

  const handleResubmitCR = (originalReqId: string) => {
    if (!resubmitReason.trim()) return;
    const targetReq = changeRequests.find((r) => r.id === originalReqId);
    if (!targetReq) return;

    const correctedValues = { ...targetReq.newValues, correctionNote: resubmitReason };
    const res = resubmitChangeRequest(originalReqId, user, correctedValues, resubmitReason);
    if (res.success) {
      setResubmittingRequestId(null);
      setResubmitReason('');
      setActionMessage({ type: 'success', text: 'Change request corrected and resubmitted! Historical rejection preserved.' });
      setTimeout(() => setActionMessage(null), 5000);
    } else {
      setActionMessage({ type: 'error', text: res.error || 'Failed to resubmit.' });
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Breadcrumb & Back */}
      <div className="flex items-center justify-between">
        <button
          onClick={onBack}
          className="inline-flex items-center text-xs font-semibold text-[#5C6670] hover:text-[#1F3A56] transition-colors"
        >
          <ArrowLeft className="w-4 h-4 mr-1.5" />
          <span>Back to Applications</span>
        </button>

        <div className="flex items-center gap-2">
          <span className="text-xs text-[#5C6670]">Branch:</span>
          <span className="text-xs font-semibold px-2 py-0.5 rounded bg-[#EEF0F2] text-[#5C6670]">
            {app.branchName}
          </span>
        </div>
      </div>

      {/* Action Notification Alert */}
      {actionMessage && (
        <div
          className={`p-3 rounded-lg text-xs font-medium border flex items-center justify-between ${
            actionMessage.type === 'success'
              ? 'bg-[#E7F3EC] text-[#1E7344] border-[#E7F3EC]'
              : 'bg-[#FBEBEA] text-[#A8271F] border-[#FBEBEA]'
          }`}
        >
          <span>{actionMessage.text}</span>
          <button onClick={() => setActionMessage(null)} className="text-[#5C6670] hover:text-[#5C6670]">×</button>
        </div>
      )}

      {/* Header Card */}
      <div className="bg-white p-5 rounded-xl border border-[#E3E5E0] shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <span className="font-mono text-sm font-bold text-[#1F3A56] bg-[#E5EBF1] px-2 py-0.5 rounded border border-[#E5EBF1]">
                {app.id}
              </span>
              <ReviewBadge status={app.reviewStatus} />
              <StatusBadge status={app.lifecycleStatus} />
              <FollowUpBadge status={app.followUpStatus} />
              {(app as any).possible_duplicate && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#FBF1E1] text-[#9A5B00] border border-[#9A5B00]/30 animate-pulse">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Possible duplicate
                </span>
              )}
            </div>

            <h1 className="text-xl font-bold text-[#17202A] flex items-center gap-2">
              {app.studentName}
              <span className="text-sm font-normal text-[#5C6670] font-mono">({app.studentPhone})</span>
            </h1>

            <div className="flex flex-wrap items-center gap-3 text-xs text-[#5C6670] mt-1">
              <span className="flex items-center gap-1 text-[#5C6670] font-medium">
                <School className="w-3.5 h-3.5 text-[#5C6670]" />
                {app.collegeName}
              </span>
              <span>•</span>
              <span className="text-[#5C6670]">{normalizeCourse(app.courseOfInterest)}</span>
              <span>•</span>
              <span>Source: {app.leadSource}</span>
            </div>
          </div>

          {/* Contextual Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {/* If pending review and authorized reviewer */}
            {app.reviewStatus === 'PENDING_REVIEW' && (
              <>
                {canApproveThisApp ? (
                  <>
                    <button
                      onClick={handleApprove}
                      className="inline-flex items-center px-3.5 py-1.5 bg-[#1F3A56] hover:bg-[#13283A] text-white text-xs font-semibold rounded-lg shadow-xs transition-colors"
                    >
                      <CheckCircle2 className="w-4 h-4 mr-1.5" />
                      Approve Application
                    </button>
                    <button
                      onClick={() => {
                        setRejectType('APPLICATION');
                        setShowRejectModal(true);
                      }}
                      className="inline-flex items-center px-3.5 py-1.5 border border-[#A8271F] bg-white hover:bg-[#FBEBEA] text-[#A8271F] text-xs font-semibold rounded-lg shadow-xs transition-colors"
                    >
                      <XCircle className="w-4 h-4 mr-1.5" />
                      Reject with Reason
                    </button>
                  </>
                ) : (
                  <div className="p-2 bg-[#FBF1E1] border border-[#FBF1E1] rounded-lg text-xs text-[#9A5B00]">
                    {isSubmitter
                      ? 'Submitter cannot approve their own submission (Rule 15). Another Manager must review.'
                      : 'Pending review by Manager/Admin.'}
                  </div>
                )}
              </>
            )}

            {/* Reopen Request button for Branch Admin when cancelled (Section 2.B) */}
            {app.lifecycleStatus === 'CANCELLED' && isBranchAdmin && (
              <button
                onClick={() => setShowReopenModal(true)}
                className="inline-flex items-center px-3.5 py-1.5 bg-[#1F3A56] hover:bg-[#13283A] text-white text-xs font-semibold rounded-lg shadow-xs transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 mr-1.5" />
                Request Reopening
              </button>
            )}

            {app.reviewStatus === 'DRAFT' && (
              <button type="button" className="px-3 py-2 text-sm font-semibold"
                onClick={async () => {
                  const result = await submitDraft(app.id);
                  setActionMessage(result.success
                    ? { type: 'success', text: 'Draft submitted for review.' }
                    : { type: 'error', text: result.error || 'Draft submission failed.' });
                }}>
                Submit Draft
              </button>
            )}
            {/* If approved: Action buttons (Update Stage, Request Cancellation, Edit Details) */}
            {app.reviewStatus === 'APPROVED' && app.lifecycleStatus !== 'CANCELLED' && (
              <>
                <button
                  onClick={() => setShowStageModal(true)}
                  className="inline-flex items-center px-3.5 py-1.5 bg-[#1F3A56] hover:bg-[#13283A] text-white text-xs font-semibold rounded-lg shadow-xs transition-colors"
                >
                  <Send className="w-4 h-4 mr-1.5" />
                  Update Stage
                </button>

                <button
                  onClick={() => {
                    setEditCourse(app.courseOfInterest);
                    setEditTwelfthScore(app.studentDetails.twelfthScore || '');
                    setEditParentPhone(app.studentDetails.parentPhone || '');
                    setShowChangeRequestModal(true);
                  }}
                  className="inline-flex items-center px-3.5 py-1.5 border border-[#E3E5E0] bg-white hover:bg-[#F3F4F1] text-[#17202A] text-xs font-semibold rounded-lg shadow-xs transition-colors"
                >
                  <FileText className="w-4 h-4 mr-1.5" />
                  Edit Details
                </button>

                <button
                  onClick={() => setShowLifecycleModal(true)}
                  className="inline-flex items-center px-3.5 py-1.5 border border-[#1F3A56] bg-white hover:bg-[#E5EBF1] text-[#1F3A56] text-xs font-semibold rounded-lg shadow-xs transition-colors cursor-pointer"
                >
                  <Clock className="w-4 h-4 mr-1.5" />
                  Request Status Change
                </button>

                <button
                  onClick={() => setShowCancellationModal(true)}
                  className="inline-flex items-center px-3.5 py-1.5 border border-[#A8271F] bg-white hover:bg-[#FBEBEA] text-[#A8271F] text-xs font-semibold rounded-lg shadow-xs transition-colors"
                >
                  <AlertTriangle className="w-4 h-4 mr-1.5" />
                  Request Cancellation
                </button>
              </>
            )}

            {/* If rejected: Submitter can correct and resubmit */}
            {app.reviewStatus === 'REJECTED' && (
              <button
                onClick={() => {
                  setShowChangeRequestModal(true);
                  setChangeDescription('Resubmission following rejection: verified parent contact and marksheet.');
                }}
                className="inline-flex items-center px-3.5 py-1.5 bg-[#9A5B00] hover:bg-[#9A5B00] text-white text-xs font-semibold rounded-lg shadow-xs transition-colors"
              >
                <AlertCircle className="w-4 h-4 mr-1.5" />
                Correct & Resubmit Application
              </button>
            )}
          </div>
        </div>

        {/* Rejection Banner if application is rejected */}
        {app.reviewStatus === 'REJECTED' && app.rejectionReason && (
          <div className="mt-4 p-3.5 bg-[#FBEBEA] border border-[#FBEBEA] rounded-xl flex items-start gap-3 text-xs text-[#A8271F]">
            <AlertCircle className="w-5 h-5 text-[#A8271F] shrink-0 mt-0.5" />
            <div className="flex-1">
              <div className="font-bold mb-0.5">Application Rejected by {app.reviewedByName || 'Manager'}</div>
              <div>Reason: "{app.rejectionReason}"</div>
              <div className="text-[#5C6670] mt-1">
                Historical record is preserved. Caller can correct details and submit an updated version.
              </div>
            </div>
          </div>
        )}

        {/* Pending Change Requests alert banner */}
        {pendingChangeRequests.length > 0 && (
          <div className="mt-4 p-3 bg-[#FBF1E1] border border-[#FBF1E1] rounded-xl flex items-center justify-between text-xs text-[#9A5B00]">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#9A5B00]" />
              <span>
                <strong>{pendingChangeRequests.length} pending change request(s)</strong> awaiting Manager review.
              </span>
            </div>
            <button
              onClick={() => setActiveTab('changes')}
              className="text-xs font-semibold text-[#9A5B00] underline hover:text-[#9A5B00]"
            >
              View Diffs & Review →
            </button>
          </div>
        )}

        {/* Assigned Team Grid */}
        <div className="mt-4 pt-4 border-t border-[#E3E5E0] grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <span className="text-[#5C6670] block text-[10px] uppercase font-semibold">Assigned Caller</span>
            <span className="font-semibold text-[#17202A]">{app.assignedCallerName}</span>
          </div>
          <div>
            <span className="text-[#5C6670] block text-[10px] uppercase font-semibold">Team Leader</span>
            <span className="font-semibold text-[#17202A]">{app.assignedTLName}</span>
          </div>
          <div>
            <span className="text-[#5C6670] block text-[10px] uppercase font-semibold">Manager</span>
            <span className="font-semibold text-[#17202A]">{app.assignedManagerName}</span>
          </div>
          <div>
            <span className="text-[#5C6670] block text-[10px] uppercase font-semibold">Original Creator</span>
            <span className="font-semibold text-[#17202A]">{app.createdByName} ({app.createdByRole})</span>
          </div>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="flex border-b border-[#E3E5E0] bg-white px-4 rounded-t-xl text-xs font-semibold">
        <button
          onClick={() => setActiveTab('overview')}
          className={`py-3 px-4 border-b-2 transition-colors ${
            activeTab === 'overview'
              ? 'border-[#1F3A56] text-[#1F3A56]'
              : 'border-transparent text-[#5C6670] hover:text-[#5C6670]'
          }`}
        >
          1. Overview
        </button>
        <button
          onClick={() => setActiveTab('details')}
          className={`py-3 px-4 border-b-2 transition-colors ${
            activeTab === 'details'
              ? 'border-[#1F3A56] text-[#1F3A56]'
              : 'border-transparent text-[#5C6670] hover:text-[#5C6670]'
          }`}
        >
          2. Student Details
        </button>
        <button
          onClick={() => setActiveTab('journey')}
          className={`py-3 px-4 border-b-2 transition-colors ${
            activeTab === 'journey'
              ? 'border-[#1F3A56] text-[#1F3A56]'
              : 'border-transparent text-[#5C6670] hover:text-[#5C6670]'
          }`}
        >
          3. Application Journey (Stages)
        </button>
        <button
          onClick={() => setActiveTab('changes')}
          className={`py-3 px-4 border-b-2 transition-colors flex items-center gap-1.5 ${
            activeTab === 'changes'
              ? 'border-[#1F3A56] text-[#1F3A56]'
              : 'border-transparent text-[#5C6670] hover:text-[#5C6670]'
          }`}
        >
          <span>4. Change Requests</span>
          {pendingChangeRequests.length > 0 && (
            <span className="w-2 h-2 rounded-full bg-[#9A5B00]" />
          )}
        </button>
        <button
          onClick={() => setActiveTab('history')}
          className={`py-3 px-4 border-b-2 transition-colors ${
            activeTab === 'history'
              ? 'border-[#1F3A56] text-[#1F3A56]'
              : 'border-transparent text-[#5C6670] hover:text-[#5C6670]'
          }`}
        >
          5. Activity History
        </button>
      </div>

      {/* Tab 1: Overview */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2 space-y-4">
            <div className="bg-white p-5 rounded-xl border border-[#E3E5E0] shadow-xs space-y-4">
              <h3 className="text-sm font-bold text-[#17202A] border-b border-[#E3E5E0] pb-2">
                Application Summary
              </h3>

              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="text-[#5C6670] block mb-0.5">Current Stage</span>
                  <StageBadge stage={app.currentStage} />
                </div>
                <div>
                  <span className="text-[#5C6670] block mb-0.5">Review Status</span>
                  <ReviewBadge status={app.reviewStatus} />
                </div>
                <div>
                  <span className="text-[#5C6670] block mb-0.5">Initial Admission (Seat Paid)</span>
                  <span className="font-semibold text-[#17202A]">
                    {app.initialAdmissionConfirmed ? 'Confirmed' : 'Pending / Not Reached'}
                  </span>
                </div>
                <div>
                  <span className="text-[#5C6670] block mb-0.5">Final Enrollment</span>
                  <span className="font-semibold text-[#17202A]">
                    {app.finalEnrollmentConfirmed ? 'Officially Enrolled' : 'Not Confirmed'}
                  </span>
                </div>
              </div>

              {app.notes && (
                <div className="pt-2">
                  <span className="text-[#5C6670] block mb-1 text-xs font-semibold">Counsellor Notes</span>
                  <div className="p-3 bg-[#F3F4F1] rounded-lg text-xs text-[#5C6670] whitespace-pre-line border border-[#E3E5E0]">
                    {app.notes}
                  </div>
                </div>
              )}
            </div>

            {/* Quick Contact Box */}
            <div className="bg-white p-5 rounded-xl border border-[#E3E5E0] shadow-xs">
              <h3 className="text-sm font-bold text-[#17202A] border-b border-[#E3E5E0] pb-2 mb-3">
                Student Contact Details
              </h3>
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div className="flex items-center gap-2">
                  <Phone className="w-4 h-4 text-[#5C6670]" />
                  <div>
                    <span className="text-[#5C6670] block text-[10px]">Student Mobile</span>
                    <span className="font-mono font-medium text-[#17202A]">+91 {app.studentPhone}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Mail className="w-4 h-4 text-[#5C6670]" />
                  <div>
                    <span className="text-[#5C6670] block text-[10px]">Email Address</span>
                    <span className="font-medium text-[#17202A]">{app.studentEmail || 'Not Provided'}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <User className="w-4 h-4 text-[#5C6670]" />
                  <div>
                    <span className="text-[#5C6670] block text-[10px]">Parent Name</span>
                    <span className="font-medium text-[#17202A]">{app.studentDetails.parentName || 'Not Provided'}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Phone className="w-4 h-4 text-[#5C6670]" />
                  <div>
                    <span className="text-[#5C6670] block text-[10px]">Parent Mobile</span>
                    <span className="font-mono font-medium text-[#17202A]">
                      {app.studentDetails.parentPhone ? `+91 ${app.studentDetails.parentPhone}` : 'Not Provided'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Lifecycle updater & College details */}
          <div className="space-y-4">
            <div className="bg-white p-5 rounded-xl border border-[#E3E5E0] shadow-xs space-y-3">
              <h3 className="text-sm font-bold text-[#17202A]">Manage Lifecycle Status</h3>
              <p className="text-xs text-[#5C6670]">
                Update candidate interest status without deleting history.
              </p>

              <select
                value={app.lifecycleStatus}
                onChange={() => setShowLifecycleModal(true)}
                className="w-full text-xs border border-[#E3E5E0] rounded-lg p-2 bg-white"
              >
                <option value="ACTIVE">Active</option>
                <option value="ON_HOLD">On Hold</option>
                
                <option value="NOT_INTERESTED">Not Interested</option>
                <option value="JOINED_ANOTHER_COLLEGE">Joined Another College</option>
                <option value="CANCELLED">Cancelled</option>
              </select>

              <div className="text-[11px] text-[#5C6670] bg-[#F3F4F1] p-2.5 rounded border border-[#E3E5E0]">
                Rule 16: Cancelled or abandoned records remain permanently archived in Callers ERP for cohort audits.
              </div>
            </div>

            <div className="bg-white p-5 rounded-xl border border-[#E3E5E0] shadow-xs space-y-3">
              <h3 className="text-sm font-bold text-[#17202A]">College Profile</h3>
              <div className="text-xs space-y-2">
                <div>
                  <span className="text-[#5C6670] block">Institution</span>
                  <span className="font-bold text-[#17202A]">{app.collegeName}</span>
                </div>
                <div>
                  <span className="text-[#5C6670] block">Program Applied</span>
                  <span className="font-medium text-[#17202A]">{normalizeCourse(app.courseOfInterest)}</span>
                </div>
                <div>
                  <span className="text-[#5C6670] block">Lead Channel</span>
                  <span className="font-medium text-[#17202A]">{app.leadSource}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Student Details */}
      {activeTab === 'details' && (
        <div className="bg-white p-6 rounded-xl border border-[#E3E5E0] shadow-xs space-y-6">
          <div className="flex items-center justify-between border-b border-[#E3E5E0] pb-3">
            <div>
              <h3 className="text-base font-bold text-[#17202A]">Academic & Personal Profile</h3>
              <p className="text-xs text-[#5C6670]">Official student profile on record for admissions.</p>
            </div>
            <button
              onClick={() => {
                setEditCourse(app.courseOfInterest);
                setEditTwelfthScore(app.studentDetails.twelfthScore || '');
                setEditParentPhone(app.studentDetails.parentPhone || '');
                setShowChangeRequestModal(true);
              }}
              className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-[#E3E5E0] hover:bg-[#F3F4F1] text-[#5C6670]"
            >
              Request Detail Edits
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 text-xs">
            <div>
              <span className="text-[#5C6670] block mb-1">Full Legal Name</span>
              <span className="font-semibold text-[#17202A] text-sm">{app.studentDetails.fullName}</span>
            </div>

            <div>
              <span className="text-[#5C6670] block mb-1">City & State</span>
              <span className="font-medium text-[#17202A] flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#5C6670]" />
                {app.studentDetails.city}, {app.studentDetails.state}
              </span>
            </div>

            <div>
              <span className="text-[#5C6670] block mb-1">12th Intermediate Board</span>
              <span className="font-medium text-[#17202A]">{app.studentDetails.twelfthBoard || 'State Board (BIE)'}</span>
            </div>

            <div>
              <span className="text-[#5C6670] block mb-1">12th Score / Percentage</span>
              <span className="font-bold text-[#17202A] text-sm">{app.studentDetails.twelfthScore || 'Pending Verification'}</span>
            </div>

            <div>
              <span className="text-[#5C6670] block mb-1">Stream / Group</span>
              <span className="font-medium text-[#17202A]">{app.studentDetails.stream || 'MPC'}</span>
            </div>

            <div>
              <span className="text-[#5C6670] block mb-1">Competitive Exam Score (JEE/NEET)</span>
              <span className="font-medium text-[#17202A]">{app.studentDetails.jeeScore || app.studentDetails.neetScore || 'Not Applicable'}</span>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Application Journey (Stages Tracker) */}
      {activeTab === 'journey' && (
        <ErrorBoundary
          fallbackTitle="Application Journey Encountered an Issue"
          fallbackMessage="Unable to render the full journey for this application due to incomplete stage data. Application records remain safe."
        >
          <div className="space-y-4">
            <div className="bg-white p-6 rounded-xl border border-[#E3E5E0] shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6 pb-4 border-b border-[#E3E5E0]">
                <div>
                  <h3 className="text-base font-bold text-[#17202A]">
                    {collegeWorkflow?.title || `${app.collegeName} Admissions Funnel`} ({journeyStages.length} Stages)
                  </h3>
                  <p className="text-xs text-[#5C6670]">
                    Track student advancement through stages. Payments are handled outside this CRM.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {/* Mark NA button (Managers / Admins only) */}
                  {(isSuperAdmin || isBranchAdmin || isManager) && (
                    <button
                      onClick={() => {
                        const firstEligible = workflowStages.find((s) => s.canSkip || (s.stageType !== 'FINAL_ENROLLMENT' && s.order > 1));
                        if (firstEligible) setSelectedStageForNA(firstEligible.id || firstEligible.name);
                        setShowStageNAModal(true);
                      }}
                      className="px-3 py-1.5 border border-[#E3E5E0] hover:bg-[#F3F4F1] text-[#5C6670] text-xs font-semibold rounded-lg transition-colors"
                    >
                      Mark Stage as Not Applicable
                    </button>
                  )}

                  {/* Final Enrollment confirmation button */}
                  {(isSuperAdmin || isBranchAdmin || isManager) && !app.finalEnrollmentConfirmed && (
                    <button
                      onClick={handleFinalEnrollment}
                      className="inline-flex items-center px-3.5 py-1.5 bg-[#1F3A56] hover:bg-[#13283A] text-white text-xs font-semibold rounded-lg shadow-xs transition-colors"
                    >
                      <Award className="w-4 h-4 mr-1.5" />
                      Authorize Final Enrollment
                    </button>
                  )}
                </div>
              </div>

              {/* Stage Progress Stepper */}
              <div className="space-y-4">
                {journeyStages.map((stageItem) => {
                  const isCurrent = stageItem.isCurrent;
                  const isCompleted = stageItem.isCompleted;
                  const isNA = stageItem.isNA;
                  const isRejected = stageItem.isRejected;
                  const isPending = stageItem.isPending;

                  return (
                    <div
                      key={stageItem.id}
                      className={`p-4 rounded-xl border transition-all ${
                        isCurrent
                          ? 'bg-[#E5EBF1]/50 border-[#E5EBF1] ring-2 ring-[#1F3A56]/10'
                          : isCompleted
                          ? 'bg-[#E7F3EC] border-[#E7F3EC]'
                          : isNA
                          ? 'bg-[#F3F4F1] border-[#E3E5E0] opacity-60'
                          : isRejected
                          ? 'bg-[#FBEBEA] border-[#A8271F]'
                          : isPending
                          ? 'bg-[#FBF1E1] border-[#9A5B00]'
                          : 'bg-white border-[#E3E5E0]'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
                              isCompleted
                                ? 'bg-[#1E7344] text-white'
                                : isCurrent
                                ? 'bg-[#1F3A56] text-white ring-4 ring-[#1F3A56]'
                                : isNA
                                ? 'bg-[#E3E5E0] text-[#5C6670] line-through'
                                : isRejected
                                ? 'bg-[#A8271F] text-white'
                                : isPending
                                ? 'bg-[#9A5B00] text-white'
                                : 'bg-[#EEF0F2] text-[#5C6670]'
                            }`}
                          >
                            {isCompleted ? <Check className="w-4 h-4" /> : stageItem.stepNum}
                          </div>

                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-sm text-[#17202A]">{stageItem.stepNum}. {stageItem.name}</span>
                              <span
                                className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                                  isCompleted
                                    ? 'bg-[#E7F3EC] text-[#1E7344]'
                                    : isCurrent
                                    ? 'bg-[#E5EBF1] text-[#13283A]'
                                    : isNA
                                    ? 'bg-[#E3E5E0] text-[#5C6670]'
                                    : isRejected
                                    ? 'bg-[#FBEBEA] text-[#A8271F]'
                                    : isPending
                                    ? 'bg-[#FBF1E1] text-[#9A5B00]'
                                    : 'bg-[#EEF0F2] text-[#5C6670]'
                                }`}
                              >
                                {stageItem.statusText}
                              </span>
                              {stageItem.isLegacy && (
                                <span className="text-[10px] font-medium bg-[#EEF0F2] text-[#5C6670] px-1.5 py-0.5 rounded">
                                  Legacy Stage
                                </span>
                              )}
                            </div>

                            {isNA && stageItem.notApplicableReason && (
                              <div className="text-xs text-[#5C6670] mt-1 italic">
                                Reason: "{stageItem.notApplicableReason}"
                              </div>
                            )}

                            {isRejected && stageItem.rejectionReason && (
                              <div className="text-xs text-[#A8271F] mt-1">
                                Rejection Reason: "{stageItem.rejectionReason}"
                              </div>
                            )}

                            {isCompleted && stageItem.completedDisplay && (
                              <div className="text-[11px] text-[#5C6670] mt-0.5">
                                Completed: {stageItem.completedDisplay}
                              </div>
                            )}

                            {stageItem.notes && (
                              <div className="text-[11px] text-[#5C6670] mt-0.5 italic">
                                Note: {stageItem.notes}
                              </div>
                            )}

                            {/* Card compact audit details */}
                            {(stageItem.actualEventAt || stageItem.submittedAt || stageItem.decisionAt || stageItem.submittedBy || stageItem.decidedBy) && (
                              <div className="mt-2 pt-2 border-t border-[#E3E5E0]/80 grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                                <div>
                                  <span className="text-[#5C6670] block text-[9px] uppercase font-bold tracking-wider">Actual Event</span>
                                  <span className="text-[#5C6670] font-mono">{formatAuditTimestamp(stageItem.actualEventAt)}</span>
                                </div>
                                <div>
                                  <span className="text-[#5C6670] block text-[9px] uppercase font-bold tracking-wider">Submitted By</span>
                                  <span className="text-[#5C6670]">
                                    {stageItem.submittedBy ? `${stageItem.submittedBy} (${stageItem.submittedByRole || 'CALLER'})` : 'Not recorded'}
                                    <span className="block text-[#5C6670] font-mono text-[10px]">{formatAuditTimestamp(stageItem.submittedAt)}</span>
                                  </span>
                                </div>
                                <div>
                                  <span className="text-[#5C6670] block text-[9px] uppercase font-bold tracking-wider">
                                    {isCompleted ? 'Approved By' : isRejected ? 'Rejected By' : 'Review Decision'}
                                  </span>
                                  {isPending ? (
                                    <span className="text-[#9A5B00] font-medium">Awaiting Review</span>
                                  ) : isCompleted || isRejected ? (
                                    <span className={isCompleted ? 'text-[#1E7344] font-medium' : 'text-[#A8271F] font-medium'}>
                                      {stageItem.decidedBy ? `${stageItem.decidedBy} (${stageItem.decidedByRole || 'REVIEWER'})` : 'Not recorded'}
                                      <span className="block text-[#5C6670] font-mono text-[10px]">{formatAuditTimestamp(stageItem.decisionAt)}</span>
                                    </span>
                                  ) : (
                                    <span className="text-[#5C6670]">—</span>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Advance Stage shortcut if current */}
                        {isCurrent && stageItem.nextStageTarget && (
                          <button
                            onClick={() => {
                              setShowStageModal(true);
                            }}
                            className="self-end sm:self-center text-xs font-semibold px-3 py-1 bg-white hover:bg-[#E5EBF1] text-[#1F3A56] border border-[#E5EBF1] rounded-md transition-colors"
                          >
                            Advance to Next Stage →
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Progression Stages — Audit & Approval Log Table */}
              <div className="mt-8 pt-6 border-t border-[#E3E5E0]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-4">
                  <div>
                    <h4 className="text-sm font-bold text-[#17202A]">Progression Stages — Audit & Approval Log</h4>
                    <p className="text-xs text-[#5C6670]">
                      Independent, mandatory audit timestamps and reviewer identities recorded in Indian Standard Time (IST).
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto border border-[#E3E5E0] rounded-xl shadow-xs">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-[#F3F4F1] border-b border-[#E3E5E0] text-[#5C6670] font-semibold uppercase text-[10px] tracking-wider">
                      <tr>
                        <th className="py-3 px-4">Stage</th>
                        <th className="py-3 px-3">Status</th>
                        <th className="py-3 px-3">Actual Event (IST)</th>
                        <th className="py-3 px-3">Submitted (IST)</th>
                        <th className="py-3 px-3">Approved / Decided By (IST)</th>
                        <th className="py-3 px-3">Remarks / Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E3E5E0] bg-white">
                      {journeyStages.map((stage) => {
                        const hasSubmission = Boolean(stage.submittedAt || stage.submittedBy);
                        const isInconsistent = Boolean(stage.isInconsistent);
                        const isApproved = !isInconsistent && (stage.isCompleted || stage.decisionStatus === 'APPROVED');
                        const isRejected = stage.isRejected || stage.decisionStatus === 'REJECTED';
                        const isPending = stage.isPending || stage.decisionStatus === 'PENDING';

                        return (
                          <tr key={`table-${stage.id}`} className="hover:bg-[#F3F4F1]/50 transition-colors">
                            <td className="py-3 px-4">
                              <div className="font-semibold text-[#17202A] flex items-center gap-1.5">
                                <span>{stage.stepNum}. {stage.name}</span>
                                {stage.version && stage.version > 1 && (
                                  <span className="text-[10px] px-1.5 py-0.2 font-mono bg-[#E5EBF1] text-[#1F3A56] rounded font-bold">
                                    v{stage.version}
                                  </span>
                                )}
                                {stage.isLegacy && (
                                  <span className="text-[10px] px-1 py-0.2 bg-[#EEF0F2] text-[#5C6670] rounded">
                                    Legacy
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3 px-3">
                              <span
                                className={`text-[11px] font-semibold px-2 py-0.5 rounded inline-block ${
                                  isInconsistent
                                    ? 'bg-[#FBF1E1] text-[#9A5B00] border border-[#9A5B00]'
                                    : isApproved
                                    ? 'bg-[#E7F3EC] text-[#1E7344]'
                                    : stage.isCurrent
                                    ? 'bg-[#E5EBF1] text-[#13283A]'
                                    : stage.isNA
                                    ? 'bg-[#E3E5E0] text-[#5C6670]'
                                    : isRejected
                                    ? 'bg-[#FBEBEA] text-[#A8271F]'
                                    : isPending
                                    ? 'bg-[#FBF1E1] text-[#9A5B00]'
                                    : 'bg-[#EEF0F2] text-[#5C6670]'
                                }`}
                              >
                                {isInconsistent ? 'Inconsistent (Review Required)' : stage.statusText}
                              </span>
                            </td>

                            <td className="py-3 px-3 text-[#5C6670] font-mono text-[11px]">
                              {stage.actualEventAt ? (
                                formatAuditTimestamp(stage.actualEventAt)
                              ) : isApproved || isInconsistent ? (
                                <div className="space-y-0.5 font-sans">
                                  <span className="text-[10px] font-bold text-[#9A5B00] bg-[#FBF1E1] border border-[#FBF1E1] px-1.5 py-0.5 rounded inline-block">
                                    Timestamp unavailable
                                  </span>
                                  <div className="text-[9px] text-[#9A5B00]">Flagged for data review</div>
                                </div>
                              ) : stage.isPending || stage.isRejected ? (
                                <span className="text-[#5C6670] font-sans italic">Not recorded</span>
                              ) : (
                                '—'
                              )}
                            </td>

                            <td className="py-3 px-3 text-[#5C6670] text-[11px]">
                              {hasSubmission ? (
                                <div>
                                  <div className="font-mono text-[#17202A] font-medium">{formatAuditTimestamp(stage.submittedAt)}</div>
                                  <div className="text-[10px] text-[#5C6670]">
                                    By: <strong className="text-[#5C6670]">{stage.submittedBy || 'Not recorded'}</strong>
                                    {stage.submittedByRole ? ` (${stage.submittedByRole})` : ''}
                                  </div>
                                </div>
                              ) : stage.isNA ? (
                                <span className="text-[#5C6670] italic">Not Applicable</span>
                              ) : (
                                <span className="text-[#5C6670]">—</span>
                              )}
                            </td>

                            <td className="py-3 px-3 text-[#5C6670] text-[11px]">
                              {isInconsistent ? (
                                <div className="space-y-0.5">
                                  <div className="font-semibold text-[#9A5B00] flex items-center gap-1">
                                    <AlertTriangle className="w-3.5 h-3.5 text-[#9A5B00] shrink-0" />
                                    <span>Not recorded</span>
                                  </div>
                                  <div className="text-[10px] text-[#9A5B00]">Flagged for data review</div>
                                </div>
                              ) : isApproved ? (
                                <div>
                                  <div className="font-semibold text-[#1E7344] flex items-center gap-1">
                                    <Check className="w-3.5 h-3.5 text-[#1E7344] shrink-0" />
                                    <span>
                                      {stage.decidedBy || 'Not recorded'}
                                      {stage.decidedByRole ? ` (${stage.decidedByRole})` : ''}
                                    </span>
                                  </div>
                                  <div className="text-[10px] font-mono text-[#5C6670]">
                                    {formatAuditTimestamp(stage.decisionAt)}
                                  </div>
                                </div>
                              ) : isRejected ? (
                                <div>
                                  <div className="font-semibold text-[#A8271F] flex items-center gap-1">
                                    <XCircle className="w-3.5 h-3.5 text-[#A8271F] shrink-0" />
                                    <span>
                                      {stage.decidedBy || 'Not recorded'}
                                      {stage.decidedByRole ? ` (${stage.decidedByRole})` : ''}
                                    </span>
                                  </div>
                                  <div className="text-[10px] font-mono text-[#5C6670]">
                                    {formatAuditTimestamp(stage.decisionAt)}
                                  </div>
                                  {stage.decisionRemarks && (
                                    <div className="text-[10px] text-[#A8271F] italic mt-0.5">
                                      "{stage.decisionRemarks}"
                                    </div>
                                  )}
                                </div>
                              ) : isPending ? (
                                <span className="inline-flex items-center text-[#9A5B00] bg-[#FBF1E1] border border-[#FBF1E1] px-2 py-0.5 rounded text-[10px] font-medium">
                                  Awaiting Review
                                </span>
                              ) : stage.isNA ? (
                                <span className="text-[#5C6670] italic">Not Applicable</span>
                              ) : (
                                <span className="text-[#5C6670]">—</span>
                              )}
                            </td>

                            <td className="py-3 px-3 text-[11px] text-[#5C6670] max-w-[200px] truncate">
                              {stage.decisionRemarks || stage.notApplicableReason || stage.notes || '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </ErrorBoundary>
      )}

      {/* Tab 4: Change Requests */}
      {activeTab === 'changes' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-white p-4 rounded-xl border border-[#E3E5E0]">
            <div>
              <h3 className="text-sm font-bold text-[#17202A]">Application Change Requests</h3>
              <p className="text-xs text-[#5C6670]">
                Rule 15: All edits to approved applications require review. Submitter cannot approve their own changes.
              </p>
            </div>
            <button
              onClick={() => {
                setEditCourse(app.courseOfInterest);
                setEditTwelfthScore(app.studentDetails.twelfthScore || '');
                setEditParentPhone(app.studentDetails.parentPhone || '');
                setShowChangeRequestModal(true);
              }}
              className="inline-flex items-center px-3 py-1.5 bg-[#1F3A56] text-white text-xs font-semibold rounded-lg hover:bg-[#13283A] transition-colors"
            >
              + New Change Request
            </button>
          </div>

          {canLoadReviewRequests && (!currentReviewRequests || currentReviewRequests.error) ? (
            <p role="status">{currentReviewRequests?.error ?? 'Loading change requests…'}</p>
          ) : appChangeRequests.length === 0 ? (
            <div className="bg-white p-8 text-center rounded-xl border border-[#E3E5E0] text-[#5C6670] text-xs">
              No change requests submitted for this application.
            </div>
          ) : (
            appChangeRequests.map((cr) => {
              const isCRSubmitter = cr.submittedById === user.id;
              const canReviewThisCR = currentReviewRequests?.assigned.has(cr.id) && !isCRSubmitter;

              return (
                <div key={cr.id} className="bg-white p-5 rounded-xl border border-[#E3E5E0] shadow-xs space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E3E5E0] pb-3">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#5C6670] bg-[#EEF0F2] px-2 py-0.5 rounded">
                        {cr.id}
                      </span>
                      <span className="text-xs font-bold text-[#17202A]">{cr.description}</span>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                          cr.status === 'APPROVED'
                            ? 'bg-[#E7F3EC] text-[#1E7344]'
                            : cr.status === 'PENDING'
                            ? 'bg-[#FBF1E1] text-[#9A5B00] animate-pulse'
                            : 'bg-[#FBEBEA] text-[#A8271F]'
                        }`}
                      >
                        {cr.status}
                      </span>
                    </div>

                    <div className="text-[11px] text-[#5C6670]">
                      Submitted by: <strong className="text-[#5C6670]">{cr.submittedByName}</strong> ({cr.submittedByRole})
                    </div>
                  </div>

                  {/* Red/Green Before-and-After Diffs */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-3 bg-[#FBEBEA] border border-[#FBEBEA] rounded-lg">
                      <span className="text-[#A8271F] font-semibold block mb-1 text-[11px] uppercase">
                        – Before (Current Value)
                      </span>
                      <pre className="text-xs font-mono text-[#5C6670] whitespace-pre-wrap">
                        {JSON.stringify(cr.oldValues, null, 2)}
                      </pre>
                    </div>

                    <div className="p-3 bg-[#E7F3EC] border border-[#E7F3EC] rounded-lg">
                      <span className="text-[#1E7344] font-semibold block mb-1 text-[11px] uppercase">
                        + After (Requested Value)
                      </span>
                      <pre className="text-xs font-mono text-[#5C6670] whitespace-pre-wrap">
                        {JSON.stringify(cr.newValues, null, 2)}
                      </pre>
                    </div>
                  </div>

                  {/* If Rejected: Show Rejection Reason & Resubmit button (Journey D) */}
                  {cr.status === 'REJECTED' && (
                    <div className="p-3 bg-[#FBEBEA] border border-[#FBEBEA] rounded-lg text-xs text-[#A8271F]">
                      <div className="font-bold mb-1">Rejection Reason: "{cr.rejectionReason}"</div>
                      <div className="text-[11px] text-[#5C6670] mb-2">
                        Preserved in audit history. Submitter can correct and resubmit below.
                      </div>

                      {resubmittingRequestId === cr.id ? (
                        <div className="space-y-2 mt-2 pt-2 border-t border-[#FBEBEA]">
                          <input
                            type="text"
                            placeholder="State corrections made (e.g. verified marks and updated parent contact)..."
                            value={resubmitReason}
                            onChange={(e) => setResubmitReason(e.target.value)}
                            className="w-full text-xs p-2 border border-[#E3E5E0] rounded bg-white text-[#17202A]"
                          />
                          <div className="flex gap-2">
                            <button
                              onClick={() => handleResubmitCR(cr.id)}
                              className="px-3 py-1 bg-[#9A5B00] text-white rounded text-xs font-semibold"
                            >
                              Confirm Resubmission
                            </button>
                            <button
                              onClick={() => setResubmittingRequestId(null)}
                              className="px-3 py-1 bg-[#E3E5E0] text-[#5C6670] rounded text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          onClick={() => {
                            setResubmittingRequestId(cr.id);
                            setResubmitReason('Addressed reviewer feedback with verified documentation.');
                          }}
                          className="inline-flex items-center px-3 py-1 bg-[#A8271F] hover:bg-[#A8271F] text-white font-semibold rounded text-xs transition-colors"
                        >
                          Correct & Resubmit Change Request →
                        </button>
                      )}
                    </div>
                  )}

                  {/* Actions for Reviewer (Approve / Reject) */}
                  {cr.status === 'PENDING' && (
                    <div className="flex items-center justify-between pt-2 border-t border-[#E3E5E0]">
                      <div className="text-xs text-[#5C6670]">
                        {isCRSubmitter && (
                          <span className="text-[#9A5B00] font-medium">
                            Note: You cannot approve your own change request.
                          </span>
                        )}
                      </div>

                      {canReviewThisCR && (
                        <div className="flex gap-2">
                          <button
                            onClick={async () => {
                              const res = await approveChangeRequest(cr.id, user);
                              if (res.success) {
                                setChangeReadVersion(version => version + 1);
                                setActionMessage({ type: 'success', text: res.refreshFailed ? 'Decision saved. Reload to see the latest state.' : 'Change request decision recorded.' });
                                setTimeout(() => setActionMessage(null), 4000);
                              } else {
                                setActionMessage({ type: 'error', text: res.error || 'Could not approve the change request.' });
                              }
                            }}
                            className="px-3 py-1.5 bg-[#1E7344] hover:bg-[#1E7344] text-white text-xs font-semibold rounded-lg"
                          >
                            Approve Change
                          </button>
                          <button
                            onClick={() => {
                              setTargetChangeRequestId(cr.id);
                              setRejectType('CHANGE_REQUEST');
                              setShowRejectModal(true);
                            }}
                            className="px-3 py-1.5 border border-[#A8271F] bg-white hover:bg-[#FBEBEA] text-[#A8271F] text-xs font-semibold rounded-lg"
                          >
                            Reject with Reason
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Tab 5: Activity History */}
      {activeTab === 'history' && (
        <div className="bg-white p-6 rounded-xl border border-[#E3E5E0] shadow-xs space-y-4">
          <div>
            <h3 className="text-base font-bold text-[#17202A]">Application Audit & Timeline</h3>
            <p className="text-xs text-[#5C6670]">
              Tamper-proof event logs recording all creations, approvals, rejections, and reassignments.
            </p>
          </div>

          <div className="relative pl-6 border-l-2 border-[#E3E5E0] space-y-6 pt-2">
            {appAuditEvents.length === 0 ? (
              <div className="text-xs text-[#5C6670]">No events logged yet.</div>
            ) : (
              appAuditEvents.map((evt) => (
                <div key={evt.id} className="relative group">
                  {/* Dot */}
                  <div className="w-3.5 h-3.5 rounded-full bg-[#1F3A56] border-2 border-white absolute -left-[31px] top-0.5 shadow-xs" />

                  <div className="text-xs">
                    <div className="flex items-baseline justify-between mb-0.5">
                      <span className="font-bold text-[#17202A]">{evt.action.replace(/_/g, ' ')}</span>
                      <span className="text-[11px] text-[#5C6670] font-mono">{evt.timestamp}</span>
                    </div>

                    <p className="text-[#5C6670] leading-relaxed">{evt.details}</p>

                    <div className="text-[11px] text-[#5C6670] mt-1 flex items-center gap-2">
                      <span>Actor: <strong className="text-[#5C6670]">{evt.actorName}</strong> ({evt.actorRole})</span>
                      {evt.branchName && <span>• {evt.branchName}</span>}
                    </div>

                    {evt.rejectionReason && (
                      <div className="mt-1.5 p-2 bg-[#FBEBEA] border border-[#FBEBEA] rounded text-[#A8271F] text-[11px]">
                        <strong>Rejection Reason:</strong> {evt.rejectionReason}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Rejection Modal (Mandatory Reason) */}
      {showRejectModal && (
        <div className="fixed inset-0 z-50 bg-[#13283A]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#E3E5E0] space-y-4">
            <div className="flex items-center gap-2 text-[#A8271F] font-bold text-base">
              <XCircle className="w-5 h-5" />
              <span>Reject {rejectType === 'APPLICATION' ? 'Application' : 'Change Request'}</span>
            </div>

            <p className="text-xs text-[#5C6670]">
              Rule 15: Rejection reasons are mandatory. The submitter will receive this feedback to make corrections.
            </p>

            <div>
              <label className="block text-xs font-semibold text-[#5C6670] mb-1">
                Mandatory Rejection Reason <span className="text-[#A8271F]">*</span>
              </label>
              <textarea
                rows={3}
                placeholder="State clearly why this submission was rejected and what specific corrections are required..."
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                className="w-full text-xs p-2.5 border border-[#E3E5E0] rounded-lg focus:outline-hidden focus:border-[#A8271F]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => {
                  setShowRejectModal(false);
                  setRejectionReason('');
                }}
                className="px-3.5 py-1.5 text-xs text-[#5C6670] hover:bg-[#EEF0F2] rounded-lg"
              >
                Cancel
              </button>
              <button
                disabled={!rejectionReason.trim()}
                onClick={handleRejectConfirm}
                className="px-4 py-1.5 text-xs font-semibold bg-[#A8271F] hover:bg-[#A8271F] disabled:opacity-50 text-white rounded-lg transition-colors"
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mark Stage Not Applicable Modal */}
      {showStageNAModal && (
        <div className="fixed inset-0 z-50 bg-[#13283A]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#E3E5E0] space-y-4">
            <h3 className="text-base font-bold text-[#17202A]">Mark Stage as Not Applicable</h3>
            <p className="text-xs text-[#5C6670]">
              Rule 14: Only an assigned Manager or authorized Branch Admin can mark a stage as Not Applicable.
            </p>

            <div>
              <label className="block text-xs font-semibold text-[#5C6670] mb-1">Select Stage</label>
              <select
                value={selectedStageForNA || (workflowStages[1]?.id || '')}
                onChange={(e) => setSelectedStageForNA(e.target.value as ApplicationStage)}
                className="w-full text-xs p-2 border border-[#E3E5E0] rounded-lg bg-white"
              >
                {workflowStages
                  .filter((s) => s.canSkip || (s.stageType !== 'FINAL_ENROLLMENT' && s.order > 1))
                  .map((s, idx) => (
                    <option key={s.id || idx} value={s.id || s.name}>
                      {s.order || idx + 1}. {s.name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5C6670] mb-1">
                Justification Reason <span className="text-[#A8271F]">*</span>
              </label>
              <textarea
                rows={2}
                placeholder="e.g. Merit-based direct admission quota without entrance test..."
                value={naReason}
                onChange={(e) => setNaReason(e.target.value)}
                className="w-full text-xs p-2.5 border border-[#E3E5E0] rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowStageNAModal(false)}
                className="px-3.5 py-1.5 text-xs text-[#5C6670] hover:bg-[#EEF0F2] rounded-lg"
              >
                Cancel
              </button>
              <button
                disabled={!naReason.trim()}
                onClick={handleMarkNAConfirm}
                className="px-4 py-1.5 text-xs font-semibold bg-[#1F3A56] hover:bg-[#13283A] disabled:opacity-50 text-white rounded-lg"
              >
                Confirm NA Status
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Change Request Modal */}
      {showChangeRequestModal && (
        <div className="fixed inset-0 z-50 bg-[#13283A]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-[#E3E5E0] space-y-4">
            <div className="flex items-center justify-between border-b border-[#E3E5E0] pb-2">
              <h3 className="text-base font-bold text-[#17202A]">Submit Application Change Request</h3>
              <button onClick={() => setShowChangeRequestModal(false)} className="text-[#5C6670] hover:text-[#5C6670]">×</button>
            </div>

            <p className="text-xs text-[#5C6670]">
              Modifications to an approved application will be routed to a Manager for before/after diff review.
            </p>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#5C6670] mb-1" htmlFor="application-change-reason">Request Summary / Reason</label>
                <input
                  type="text"
                  id="application-change-reason"
                  placeholder="e.g. Student requested course upgrade to AI & DS"
                  value={changeDescription}
                  onChange={(e) => setChangeDescription(e.target.value)}
                  className="w-full p-2 border border-[#E3E5E0] rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#5C6670] mb-1" htmlFor="application-revised-course">Revised Course / Program</label>
                <select
                  id="application-revised-course"
                  value={editCourse}
                  onChange={(e) => setEditCourse(e.target.value)}
                  className="w-full p-2 border border-[#E3E5E0] rounded-lg bg-white"
                >
                  <option value="B.Tech">B.Tech</option>
                  <option value="Medical">Medical</option>
                  <option value="MBA">MBA</option>
                  <option value="Others">Others</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#5C6670] mb-1">Revised 12th Marks / Score</label>
                <input
                  type="text"
                  value={editTwelfthScore}
                  onChange={(e) => setEditTwelfthScore(e.target.value)}
                  className="w-full p-2 border border-[#E3E5E0] rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#5C6670] mb-1">Revised Parent Mobile Number</label>
                <input
                  type="tel"
                  maxLength={10}
                  value={editParentPhone}
                  onChange={(e) => setEditParentPhone(e.target.value.replace(/\D/g, ''))}
                  className="w-full p-2 border border-[#E3E5E0] rounded-lg font-mono"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E3E5E0]">
              <button
                onClick={() => setShowChangeRequestModal(false)}
                className="px-3.5 py-1.5 text-xs text-[#5C6670] hover:bg-[#EEF0F2] rounded-lg"
              >
                Cancel
              </button>
              <button
                disabled={!changeDescription.trim()}
                onClick={handleSubmitCR}
                className="px-4 py-1.5 text-xs font-semibold bg-[#1F3A56] hover:bg-[#13283A] disabled:opacity-50 text-white rounded-lg flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                Submit for Manager Review
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Stage Update Modal */}
      {showStageModal && (
        <StageUpdateModal
          isOpen={showStageModal}
          onClose={() => setShowStageModal(false)}
          application={app}
        />
      )}

      {/* Lifecycle Request Modal */}
      {showLifecycleModal && (
        <LifecycleRequestModal
          isOpen={showLifecycleModal}
          onClose={() => setShowLifecycleModal(false)}
          applicationId={app.id}
          appNo={app.id}
          studentName={app.studentName}
          currentStatus={app.lifecycleStatus}
          onSuccess={() => {
            setActionMessage({ type: 'success', text: 'Lifecycle change request submitted for review.' });
            setTimeout(() => setActionMessage(null), 5000);
          }}
        />
      )}

      {/* Reopening Request Modal (Section 2.B) */}
      {showReopenModal && (
        <div className="fixed inset-0 z-50 bg-[#17202A]/60 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E3E5E0] rounded-[10px] max-w-md w-full p-6 space-y-4 shadow-xl text-left">
            <div className="flex items-center justify-between border-b border-[#E3E5E0] pb-3">
              <h3 className="text-base font-bold text-[#17202A]">Request Application Reopening</h3>
              <button onClick={() => setShowReopenModal(false)} className="text-[#5C6670] hover:text-[#17202A] text-lg font-bold">×</button>
            </div>
            <p className="text-xs text-[#5C6670]">
              Per corporate governance (Rule 6), reopening a cancelled application requires explicit approval from Super Admin Raja. Reopening does not happen automatically.
            </p>
            <div>
              <label className="block text-xs font-semibold text-[#17202A] mb-1">
                Reason for Reopening <span className="text-[#A8271F]">*</span>
              </label>
              <textarea
                rows={3}
                value={reopenReason}
                onChange={(e) => setReopenReason(e.target.value)}
                placeholder="Explain why this cancelled admission is being reopened (e.g., student returned after leave, resolved payment)..."
                className="w-full p-2.5 text-xs border border-[#E3E5E0] rounded-lg focus:outline-hidden focus:border-[#1F3A56]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[#E3E5E0]">
              <button
                onClick={() => setShowReopenModal(false)}
                className="px-3.5 py-1.5 text-xs font-medium text-[#5C6670] hover:bg-[#EEF0F2] rounded-lg"
              >
                Cancel
              </button>
              <button
                disabled={reopenSubmitting || !reopenReason.trim()}
                onClick={handleReopenSubmit}
                className="px-4 py-1.5 text-xs font-semibold bg-[#1F3A56] hover:bg-[#13283A] disabled:opacity-50 text-white rounded-lg transition-colors cursor-pointer"
              >
                {reopenSubmitting ? 'Submitting...' : 'Submit Reopening Request'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancellation Request Modal */}
      {showCancellationModal && (
        <CancellationRequestModal
          application={app}
          currentApprovedStageName={app.currentStage}
          onClose={() => setShowCancellationModal(false)}
          onSuccess={() => {
            setActionMessage({ type: 'success', text: 'Cancellation request submitted for review.' });
            setTimeout(() => setActionMessage(null), 5000);
          }}
        />
      )}
    </div>
  );
};
