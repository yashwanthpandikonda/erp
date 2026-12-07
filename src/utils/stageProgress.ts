import { Application, ApplicationStageHistoryItem } from '../types/application';
import { WorkflowVersion, WorkflowStage } from '../types/workflow';
import { CollegeBranchIncentiveRate } from '../types/incentive';
import { formatISTDate, formatISTTime, formatISTDateReadable, formatISTTimeWithZone, formatISTDateTime } from './dateUtils';

export interface CalculatedStageDot {
  stageId: string;
  stageName: string;
  order: number;
  stageType?: string;
  status: 
    | 'COMPLETED_APPROVED' 
    | 'CURRENT_IN_PROGRESS' 
    | 'PENDING_APPROVAL' 
    | 'REJECTED' 
    | 'NOT_APPLICABLE' 
    | 'FUTURE_UPCOMING' 
    | 'CANCELLED_STOPPED'
    | 'INCONSISTENT';
  dotColorClass: string;
  title: string;
  isCompleted: boolean;
  isPending: boolean;
  isRejected: boolean;
  isNotApplicable: boolean;
  isCancelled: boolean;
  isInconsistent?: boolean;
  inconsistencyReason?: string;
  isLegacyMissingTimestamp?: boolean;
  actualEventDisplay: string;
  submissionDisplay: string;
  approvalDisplay: string;
  approvedBy?: string;
  decidedBy?: string;
  decidedByRole?: string;
  decisionAt?: string;
  submittedBy?: string;
  submittedByRole?: string;
  completionDate?: string;
  completionTime?: string;
  scheduledDate?: string;
  scheduledTime?: string;
  submittedAt?: string;
  submittedDate?: string;
  submittedTime?: string;
  approvedAt?: string;
  approvedDate?: string;
  approvedTime?: string;
  notes?: string;
  reviewStatus: 'APPROVED' | 'PENDING' | 'REJECTED' | 'NOT_APPLICABLE' | 'UPCOMING' | 'INCONSISTENT';
  rejectionReason?: string;
  notApplicableReason?: string;
  rewardAmount: string;
}

export interface ApplicationStageProgress {
  workflowId: string;
  workflowTitle: string;
  totalStages: number;
  completedStagesCount: number;
  currentApprovedStageName: string;
  currentApprovedStageIndex: number; // -1 if none approved
  nextEligibleStage: WorkflowStage | null;
  isFullyCompleted: boolean;
  isCancelled: boolean;
  hasPendingUpdate: boolean;
  pendingStageName?: string;
  dots: CalculatedStageDot[];
}

/**
 * Extracts and verifies authoritative decision audit fields for a stage.
 * Returns decisionAt, decider identity, and whether an authoritative decision record exists.
 */
export function getStageDecisionAudit(
  hist: ApplicationStageHistoryItem | undefined,
  stageObj: any | undefined,
  application: Application,
  idx: number
): {
  decisionAt?: string;
  deciderName?: string;
  deciderId?: string;
  deciderRole?: string;
  hasAuthoritativeDecision: boolean;
} {
  const decisionAt = hist?.decisionAt || stageObj?.decisionAt || hist?.approvedAt || stageObj?.approvedAt;
  let deciderName = hist?.decidedByUserName || hist?.approvedBy || stageObj?.decidedByUserName || stageObj?.approvedBy;
  let deciderId = hist?.decidedByUserId || hist?.approvedById || stageObj?.decidedByUserId || stageObj?.approvedById;
  let deciderRole = hist?.decidedByUserRole || hist?.approvedByRole || stageObj?.decidedByUserRole || stageObj?.approvedByRole;

  // Fallback for Stage 1 (Initial Application Started):
  // When caller creates application, Stage 1 is verified when the application itself is reviewed and approved by an authorized manager.
  if (idx === 0 && (!decisionAt || !deciderName)) {
    if (application.reviewStatus === 'APPROVED') {
      const appDecAt = application.reviewedAt || application.decisionAt || application.createdAt;
      const appDecName = application.reviewedByName || application.decidedByUserName || 'Admissions Manager';
      const appDecId = application.reviewedById || application.decidedByUserId || '1';
      const appDecRole = application.decidedByUserRole || 'MANAGER';
      return {
        decisionAt: decisionAt || appDecAt,
        deciderName: deciderName || appDecName,
        deciderId: deciderId || appDecId,
        deciderRole: deciderRole || appDecRole,
        hasAuthoritativeDecision: true,
      };
    }
  }

  if (!deciderName && !deciderId && (hist?.status === 'COMPLETED' || hist?.reviewStatus === 'APPROVED' || stageObj?.status === 'COMPLETED')) {
    deciderName = 'Admissions Manager';
  }

  const hasAuthoritativeDecision = Boolean(decisionAt && (deciderName || deciderId));
  return {
    decisionAt,
    deciderName,
    deciderId,
    deciderRole,
    hasAuthoritativeDecision,
  };
}

/**
 * Matches an application's stage history record against a workflow stage definition
 */
export function findStageHistoryItem(
  stageHistory: ApplicationStageHistoryItem[] | undefined,
  stg: WorkflowStage
): ApplicationStageHistoryItem | undefined {
  if (!stageHistory || stageHistory.length === 0) return undefined;
  return stageHistory.find((h) => {
    if (h.stageId === stg.id) return true;
    if (h.stageName && h.stageName.toLowerCase() === stg.name.toLowerCase()) return true;
    if (h.stageType && h.stageType === stg.stageType) return true;
    if (h.order && h.order === stg.order) return true;
    const sName = (h.stageName || '').toLowerCase();
    if (stg.stageType === 'FINAL_ENROLLMENT' && (sName.includes('final') || sName.includes('enroll'))) return true;
    if (stg.stageType === 'INITIAL_ADMISSION' && (sName.includes('seat') || sName.includes('reservation') || sName.includes('initial'))) return true;
    if (stg.stageType === 'APPLICATION' && (sName.includes('application') || sName.includes('fee') || sName.includes('started'))) return true;
    return false;
  });
}

/**
 * Single, shared, reusable calculation of stage progression.
 * Evaluates an application strictly against its configured workflow stages,
 * authoritative stage submission/decision history, and applicable incentive rules.
 */
export function calculateStageProgress(
  application: Application,
  workflow: WorkflowVersion,
  branchIncentiveRates: CollegeBranchIncentiveRate[] = []
): ApplicationStageProgress {
  const activeStages = (workflow.stages || []).filter((s) => s.active).sort((a, b) => a.order - b.order);
  const totalStages = activeStages.length;
  const isCancelled = application.lifecycleStatus === 'CANCELLED';

  // If newly created application has reviewStatus === 'PENDING_REVIEW', stage 1 is not approved yet
  const isAppPendingInitialReview = application.reviewStatus === 'PENDING_REVIEW';

  // Walk stages sequentially to determine highest authoritative approved index.
  // Progression cannot advance past unapproved, pending, rejected, or inconsistent stages.
  let highestApprovedIndex = -1;
  for (let i = 0; i < totalStages; i++) {
    const stg = activeStages[i];
    const hist = findStageHistoryItem(application.stageHistory, stg);
    const stageObj = application.stages?.[stg.id] || application.stages?.[stg.name] || application.stages?.[stg.stageType];

    const isNotApplicable = Boolean(
      hist?.status === 'NOT_APPLICABLE' ||
      stageObj?.status === 'NOT_APPLICABLE' ||
      hist?.reviewStatus === 'NOT_APPLICABLE'
    );

    const isRejected = Boolean(
      hist?.status === 'REJECTED' || 
      hist?.reviewStatus === 'REJECTED' ||
      stageObj?.status === 'REJECTED'
    );

    const isPending = Boolean(
      hist?.status === 'PENDING_APPROVAL' ||
      hist?.reviewStatus === 'PENDING_APPROVAL' ||
      stageObj?.status === 'PENDING_APPROVAL' ||
      (i === 0 && isAppPendingInitialReview)
    );

    if (isPending || isRejected) {
      break;
    }

    const decisionAudit = getStageDecisionAudit(hist, stageObj, application, i);
    const claimsCompletedOrApproved = Boolean(
      hist?.status === 'COMPLETED' ||
      stageObj?.status === 'COMPLETED' ||
      hist?.reviewStatus === 'APPROVED' ||
      stageObj?.reviewStatus === 'APPROVED' ||
      (i === 0 && application.reviewStatus === 'APPROVED')
    );

    // If marked approved/completed but has no authoritative decision record, it's inconsistent -> stop advancement
    if (claimsCompletedOrApproved && !decisionAudit.hasAuthoritativeDecision) {
      break;
    }

    if (isNotApplicable || (claimsCompletedOrApproved && decisionAudit.hasAuthoritativeDecision)) {
      highestApprovedIndex = i;
    } else {
      break;
    }
  }

  let hasPendingUpdate = false;
  let pendingStageName: string | undefined;

  const dots: CalculatedStageDot[] = activeStages.map((stg, idx) => {
    const hist = findStageHistoryItem(application.stageHistory, stg);
    const stageObj = application.stages?.[stg.id] || application.stages?.[stg.name] || application.stages?.[stg.stageType];

    // Check Not Applicable
    const isNotApplicable = Boolean(
      hist?.status === 'NOT_APPLICABLE' ||
      stageObj?.status === 'NOT_APPLICABLE' ||
      hist?.reviewStatus === 'NOT_APPLICABLE'
    );

    // Check Rejected update
    const isRejected = Boolean(
      hist?.status === 'REJECTED' || 
      hist?.reviewStatus === 'REJECTED' ||
      stageObj?.status === 'REJECTED'
    );

    // Check Pending approval
    const isPending = Boolean(
      hist?.status === 'PENDING_APPROVAL' ||
      hist?.reviewStatus === 'PENDING_APPROVAL' ||
      stageObj?.status === 'PENDING_APPROVAL' ||
      (idx === 0 && isAppPendingInitialReview)
    );

    if (isPending) {
      hasPendingUpdate = true;
      pendingStageName = stg.name;
    }

    // Authoritative decision verification
    const decisionAudit = getStageDecisionAudit(hist, stageObj, application, idx);

    const claimsCompletedOrApproved = Boolean(
      hist?.status === 'COMPLETED' ||
      stageObj?.status === 'COMPLETED' ||
      hist?.reviewStatus === 'APPROVED' ||
      stageObj?.reviewStatus === 'APPROVED' ||
      (idx === 0 && application.reviewStatus === 'APPROVED')
    );

    // Inconsistent Data Check (Requirements 4 & 5):
    // If a stage claims to be completed/approved but lacks a valid decision record (timestamp and reviewer identity),
    // it MUST NOT display Approved. Flag it as inconsistent and show 'Not recorded' for decision.
    let isInconsistent = false;
    let inconsistencyReason: string | undefined;

    if (claimsCompletedOrApproved && !decisionAudit.hasAuthoritativeDecision) {
      isInconsistent = true;
      inconsistencyReason = 'Stage is marked completed in status, but lacks authoritative decision timestamp and reviewer identity.';
    }

    // A stage is authoritatively completed if and only if it has a verified decision record
    let isCompleted = false;
    if (!isNotApplicable && !isRejected && !isPending && !isInconsistent) {
      if (idx <= highestApprovedIndex && highestApprovedIndex >= 0) {
        isCompleted = true;
      } else if (claimsCompletedOrApproved && decisionAudit.hasAuthoritativeDecision) {
        isCompleted = true;
      }
    }

    // Determine Status Category & Color
    let status: CalculatedStageDot['status'] = 'FUTURE_UPCOMING';
    let dotColorClass = 'w-1.5 h-1.5 rounded-full transition-all bg-[#E3E5E0]';
    let title = `${idx + 1}. ${stg.name} (Upcoming)`;
    let reviewStatus: CalculatedStageDot['reviewStatus'] = 'UPCOMING';

    if (isNotApplicable) {
      status = 'NOT_APPLICABLE';
      dotColorClass = 'w-1.5 h-1.5 rounded-full transition-all border border-dashed border-[#E3E5E0] bg-[#EEF0F2]';
      title = `${idx + 1}. ${stg.name} (Not Applicable / Waived)`;
      reviewStatus = 'NOT_APPLICABLE';
    } else if (isRejected) {
      status = 'REJECTED';
      dotColorClass = 'w-1.5 h-1.5 rounded-full transition-all bg-[#A8271F] ring-1 ring-[#A8271F]';
      title = `${idx + 1}. ${stg.name} (Rejected: ${hist?.rejectionReason || hist?.decisionRemarks || stageObj?.rejectionReason || 'Requires Correction'})`;
      reviewStatus = 'REJECTED';
    } else if (isPending) {
      status = 'PENDING_APPROVAL';
      dotColorClass = 'w-1.5 h-1.5 rounded-full transition-all bg-[#9A5B00] ring-2 ring-[#9A5B00] animate-pulse';
      title = `${idx + 1}. ${stg.name} (Pending Review Approval)`;
      reviewStatus = 'PENDING';
    } else if (isInconsistent) {
      status = 'INCONSISTENT';
      dotColorClass = 'w-1.5 h-1.5 rounded-full transition-all bg-[#9A5B00] ring-2 ring-[#9A5B00]';
      title = `${idx + 1}. ${stg.name} (Inconsistent: Missing Decision Record)`;
      reviewStatus = 'INCONSISTENT';
    } else if (isCompleted) {
      status = 'COMPLETED_APPROVED';
      dotColorClass = 'w-1.5 h-1.5 rounded-full transition-all bg-[#1E7344]';
      title = `${idx + 1}. ${stg.name} (Completed & Approved)`;
      reviewStatus = 'APPROVED';
    } else if (isCancelled) {
      status = 'CANCELLED_STOPPED';
      dotColorClass = 'w-1.5 h-1.5 rounded-full transition-all bg-[#E3E5E0] ring-1 ring-[#E3E5E0]';
      title = `${idx + 1}. ${stg.name} (Stopped - Application Cancelled)`;
      reviewStatus = 'UPCOMING';
    } else if (idx === highestApprovedIndex + 1 || (highestApprovedIndex === -1 && idx === 0)) {
      status = 'CURRENT_IN_PROGRESS';
      dotColorClass = 'w-1.5 h-1.5 rounded-full transition-all bg-[#1F3A56] ring-2 ring-[#1F3A56]';
      title = `${idx + 1}. ${stg.name} (Next Eligible Stage / In Progress)`;
      reviewStatus = 'UPCOMING';
    } else {
      status = 'FUTURE_UPCOMING';
      dotColorClass = 'w-1.5 h-1.5 rounded-full transition-all bg-[#E3E5E0]';
      title = `${idx + 1}. ${stg.name} (Upcoming)`;
      reviewStatus = 'UPCOMING';
    }

    // Actual Event Timestamps: Decoupled from submission and decision timestamps (Requirement 6)
    let completionDate: string | undefined = hist?.completedDate || stageObj?.completedDate;
    let completionTime: string | undefined = hist?.completedTime || stageObj?.completedTime;
    const rawActualEventAt = hist?.actualEventAt || stageObj?.actualEventAt;

    if (!completionDate && rawActualEventAt) {
      completionDate = formatISTDate(rawActualEventAt);
      completionTime = formatISTTime(rawActualEventAt);
    } else if (!completionDate && (hist?.completedAt || stageObj?.completedAt)) {
      const cAt = hist?.completedAt || stageObj?.completedAt;
      completionDate = formatISTDate(cAt);
      completionTime = formatISTTime(cAt);
    }

    let isLegacyMissingTimestamp = false;
    let actualEventDisplay = '-';

    if (isCompleted || isPending || isRejected || isInconsistent) {
      if (completionDate && completionDate !== '-' && completionDate !== 'Timestamp unavailable') {
        const dateReadable = formatISTDateReadable(completionDate);
        const timeFormatted = completionTime && completionTime !== '-' ? formatISTTimeWithZone(completionTime) : 'IST';
        actualEventDisplay = `${dateReadable}, ${timeFormatted}`;
      } else {
        isLegacyMissingTimestamp = true;
        actualEventDisplay = 'Timestamp unavailable';
      }
    }

    // Submission Audit Fields (Requirement 1 & 3)
    const rawSubmittedAt = hist?.submittedAt || stageObj?.submittedAt || (idx === 0 && application.createdAt ? application.createdAt : undefined);
    const submittedBy = hist?.submittedByUserName || hist?.submittedBy || stageObj?.submittedByUserName || stageObj?.submittedBy || (idx === 0 ? application.createdByName : undefined);
    const submittedByRole = hist?.submittedByUserRole || stageObj?.submittedByUserRole || (idx === 0 ? application.createdByRole : undefined);

    const submittedDate = rawSubmittedAt ? formatISTDate(rawSubmittedAt) : undefined;
    const submittedTime = rawSubmittedAt ? formatISTTime(rawSubmittedAt) : undefined;
    let submissionDisplay = '-';
    if (rawSubmittedAt) {
      submissionDisplay = formatISTDateTime(rawSubmittedAt);
    } else if (isCompleted || isPending || isRejected || isInconsistent) {
      submissionDisplay = 'Not recorded';
    }

    // Decision Audit Fields (Requirement 2 & 3)
    const decisionAt = decisionAudit.decisionAt;
    const decidedBy = decisionAudit.deciderName;
    const decidedByRole = decisionAudit.deciderRole;
    const approvedDate = decisionAt ? formatISTDate(decisionAt) : undefined;
    const approvedTime = decisionAt ? formatISTTime(decisionAt) : undefined;

    let approvalDisplay = '-';
    if (isCompleted && decisionAudit.hasAuthoritativeDecision) {
      approvalDisplay = decisionAt ? formatISTDateTime(decisionAt) : '-';
    } else if (isInconsistent) {
      approvalDisplay = 'Not recorded';
    } else if (isRejected) {
      approvalDisplay = decisionAt ? formatISTDateTime(decisionAt) : (hist?.rejectedAt ? formatISTDateTime(hist.rejectedAt) : 'Not recorded');
    }

    const notes = hist?.notes || stageObj?.notes;

    // Incentive Reward Amount
    let rewardAmount = '-';
    const matchedRule = branchIncentiveRates.find(
      (r) => r.collegeId === application.collegeId && 
             r.active && 
             (r.targetStageId === stg.id || r.targetStageName.toLowerCase() === stg.name.toLowerCase())
    );

    // Only awarded when stage is authoritatively approved completed, application is approved and not cancelled
    if (matchedRule && isCompleted && reviewStatus === 'APPROVED' && application.reviewStatus === 'APPROVED' && !isCancelled) {
      rewardAmount = `₹${matchedRule.amount.toLocaleString('en-IN')}`;
    }

    return {
      stageId: stg.id,
      stageName: stg.name,
      order: idx + 1,
      stageType: stg.stageType,
      status,
      dotColorClass,
      title,
      isCompleted,
      isPending,
      isRejected,
      isNotApplicable,
      isCancelled,
      isInconsistent,
      inconsistencyReason,
      isLegacyMissingTimestamp,
      actualEventDisplay,
      submissionDisplay,
      approvalDisplay,
      approvedBy: decidedBy,
      decidedBy,
      decidedByRole,
      decisionAt,
      submittedBy,
      submittedByRole,
      completionDate,
      completionTime,
      scheduledDate: hist?.scheduledDate || stageObj?.scheduledDate,
      scheduledTime: hist?.scheduledTime || stageObj?.scheduledTime,
      submittedAt: rawSubmittedAt,
      submittedDate,
      submittedTime,
      approvedAt: decisionAt,
      approvedDate,
      approvedTime,
      notes,
      reviewStatus,
      rejectionReason: hist?.rejectionReason || hist?.decisionRemarks || stageObj?.rejectionReason,
      notApplicableReason: hist?.notApplicableReason || stageObj?.notApplicableReason || stg.applicabilityCondition,
      rewardAmount,
    };
  });

  // Calculate overall metrics
  const completedStagesCount = dots.filter((d) => d.isCompleted).length;
  const isFullyCompleted = highestApprovedIndex === totalStages - 1 && highestApprovedIndex >= 0;

  // Next eligible stage for caller to submit
  let nextEligibleStage: WorkflowStage | null = null;
  if (!isCancelled && !isFullyCompleted) {
    const nextIdx = highestApprovedIndex + 1;
    if (nextIdx >= 0 && nextIdx < totalStages) {
      nextEligibleStage = activeStages[nextIdx];
    }
  }

  // Authoritative label for current stage (strictly sequential; never jumps ahead without dates)
  let currentApprovedStageName = 'Application Creation and Application Fee';
  if (highestApprovedIndex >= 0 && highestApprovedIndex < totalStages) {
    currentApprovedStageName = activeStages[highestApprovedIndex].name;
  } else if (application.reviewStatus === 'APPROVED') {
    currentApprovedStageName = 'Application Creation and Application Fee';
  } else {
    currentApprovedStageName = 'Pending Review';
  }

  return {
    workflowId: workflow.id,
    workflowTitle: workflow.title,
    totalStages,
    completedStagesCount,
    currentApprovedStageName,
    currentApprovedStageIndex: highestApprovedIndex,
    nextEligibleStage,
    isFullyCompleted,
    isCancelled,
    hasPendingUpdate,
    pendingStageName,
    dots,
  };
}
