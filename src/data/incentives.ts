import { Application, ApplicationStage } from '../types/application';
import { CollegeBranchIncentiveRate, ReferralIncentiveItem, IncentiveEligibilityStatus } from '../types/incentive';
import { WorkflowVersion } from '../types/workflow';
import { INITIAL_WORKFLOWS } from './workflows';

export const INITIAL_BRANCH_INCENTIVE_RATES: CollegeBranchIncentiveRate[] = [
  // 1. Kaveri University (Configured for its 3-stage workflow)
  {
    id: 'INC-KAV-01',
    collegeId: 'COL-KAVERI',
    collegeName: 'Kaveri University',
    ruleName: 'Kaveri Seat Reservation Milestone (Demo)',
    targetStageId: 'STG-KAV-02',
    targetStageName: '2. Seat Reservation Amount',
    amount: 5000,
    active: true,
    ruleType: 'STAGE_BASED',
    effectiveDate: '2026-09-01',
    applicableConditions: 'Candidate deposited token seat amount for engineering or MBA stream',
    notes: 'Demo incentive awarded upon stage 2 approval in Kaveri 3-stage workflow.',
    createdAt: '2026-09-01T10:00:00Z',
    createdBy: 'Rajesh Varma (Super Admin)',
    description: 'Incentive unlocked once seat token advance is approved by Manager.',
    milestoneStage: 'INITIAL_ADMISSION',
    milestoneStageLabel: 'Seat Reservation Amount',
  },
  {
    id: 'INC-KAV-02',
    collegeId: 'COL-KAVERI',
    collegeName: 'Kaveri University',
    ruleName: 'Kaveri Final Fee Clearance Reward (Demo)',
    targetStageId: 'STG-KAV-03',
    targetStageName: '3. Final Amount',
    amount: 7500,
    active: true,
    ruleType: 'FINAL_ADMISSION',
    effectiveDate: '2026-09-01',
    applicableConditions: 'Candidate cleared full first semester tuition fee',
    notes: 'Demo final milestone reward for Kaveri University.',
    createdAt: '2026-09-01T10:00:00Z',
    createdBy: 'Rajesh Varma (Super Admin)',
    description: 'Final admission clearance incentive.',
    milestoneStage: 'FINAL_ENROLLMENT',
    milestoneStageLabel: 'Final Amount',
  },

  // 2. NIAT (Configured for standard 3-stage workflow)
  {
    id: 'INC-NIAT-01',
    collegeId: 'COL-NIAT',
    collegeName: 'National Institute of Advanced Technologies (NIAT)',
    ruleName: 'NIAT Seat Reservation Milestone (Demo)',
    targetStageId: 'STG-NIAT-02',
    targetStageName: '2. Seat Reservation Amount',
    amount: 6000,
    active: true,
    ruleType: 'STAGE_BASED',
    effectiveDate: '2026-08-15',
    applicableConditions: 'Provisional counselling seat advance cleared',
    notes: 'Demo reward for candidate freezing allotted seat in NIAT counselling.',
    createdAt: '2026-08-15T09:30:00Z',
    createdBy: 'Rajesh Varma (Super Admin)',
    description: 'Incentive unlocked upon candidate seat reservation advance payment.',
    milestoneStage: 'INITIAL_ADMISSION',
    milestoneStageLabel: 'Seat Reservation Amount',
  },
  {
    id: 'INC-NIAT-02',
    collegeId: 'COL-NIAT',
    collegeName: 'National Institute of Advanced Technologies (NIAT)',
    ruleName: 'NIAT Final Amount Clearance Reward (Demo)',
    targetStageId: 'STG-NIAT-03',
    targetStageName: '3. Final Amount',
    amount: 9000,
    active: true,
    ruleType: 'FINAL_ADMISSION',
    effectiveDate: '2026-08-15',
    notes: 'Demo incentive on full document verification and permanent student ID card.',
    createdAt: '2026-08-15T09:30:00Z',
    createdBy: 'Rajesh Varma (Super Admin)',
    description: 'Full incentive unlocked after student final enrollment clearance.',
    milestoneStage: 'FINAL_ENROLLMENT',
    milestoneStageLabel: 'Final Amount',
  },

  // 3. GITAM Deemed to be University
  {
    id: 'INC-GITAM-01',
    collegeId: 'COL-GITAM',
    collegeName: 'GITAM Deemed to be University',
    ruleName: 'GITAM Seat Reservation Milestone (Demo)',
    targetStageId: 'STG-GITAM-02',
    targetStageName: '2. Seat Reservation Amount',
    amount: 8000,
    active: true,
    ruleType: 'STAGE_BASED',
    effectiveDate: '2026-08-01',
    createdAt: '2026-08-01T10:00:00Z',
    createdBy: 'Rajesh Varma (Super Admin)',
    description: 'Incentive awarded early upon seat deposit confirmation.',
    milestoneStage: 'INITIAL_ADMISSION',
    milestoneStageLabel: 'Seat Reservation Amount',
  },
  {
    id: 'INC-GITAM-02',
    collegeId: 'COL-GITAM',
    collegeName: 'GITAM Deemed to be University',
    ruleName: 'GITAM Final Amount Reward (Demo)',
    targetStageId: 'STG-GITAM-03',
    targetStageName: '3. Final Amount',
    amount: 10000,
    active: true,
    ruleType: 'FINAL_ADMISSION',
    effectiveDate: '2026-08-01',
    createdAt: '2026-08-01T10:00:00Z',
    createdBy: 'Rajesh Varma (Super Admin)',
    description: 'Full incentive unlocked strictly after final enrollment payment.',
    milestoneStage: 'FINAL_ENROLLMENT',
    milestoneStageLabel: 'Final Amount',
  },

  // 4. K L University (KLEF)
  {
    id: 'INC-KLU-01',
    collegeId: 'COL-KLU',
    collegeName: 'K L Deemed to be University (KLEF)',
    ruleName: 'KLU Seat Reservation Milestone (Demo)',
    targetStageId: 'STG-KLU-02',
    targetStageName: '2. Seat Reservation Amount',
    amount: 5000,
    active: true,
    ruleType: 'STAGE_BASED',
    effectiveDate: '2026-08-01',
    createdAt: '2026-08-01T10:00:00Z',
    createdBy: 'Rajesh Varma (Super Admin)',
    description: 'Incentive unlocked once student completes seat reservation advance.',
    milestoneStage: 'INITIAL_ADMISSION',
    milestoneStageLabel: 'Seat Reservation Amount',
  },
  {
    id: 'INC-KLU-02',
    collegeId: 'COL-KLU',
    collegeName: 'K L Deemed to be University (KLEF)',
    ruleName: 'KLU Final Amount Reward (Demo)',
    targetStageId: 'STG-KLU-03',
    targetStageName: '3. Final Amount',
    amount: 8000,
    active: true,
    ruleType: 'FINAL_ADMISSION',
    effectiveDate: '2026-08-01',
    createdAt: '2026-08-01T10:00:00Z',
    createdBy: 'Rajesh Varma (Super Admin)',
    description: 'Full incentive unlocked strictly after final fee clearance.',
    milestoneStage: 'FINAL_ENROLLMENT',
    milestoneStageLabel: 'Final Amount',
  },

  // 5. Anurag University
  {
    id: 'INC-ANURAG-01',
    collegeId: 'COL-ANURAG',
    collegeName: 'Anurag University',
    ruleName: 'Anurag Final Amount Milestone (Demo)',
    targetStageId: 'STG-ANURAG-03',
    targetStageName: '3. Final Amount',
    amount: 10000,
    active: true,
    ruleType: 'FINAL_ADMISSION',
    effectiveDate: '2026-08-01',
    createdAt: '2026-08-01T10:00:00Z',
    createdBy: 'Rajesh Varma (Super Admin)',
    description: 'Full incentive unlocked strictly after final institutional enrollment.',
    milestoneStage: 'FINAL_ENROLLMENT',
    milestoneStageLabel: 'Final Amount',
  },

  // 6. SRM University AP
  {
    id: 'INC-SRMAP-01',
    collegeId: 'COL-SRMAP',
    collegeName: 'SRM University - AP',
    ruleName: 'SRM AP Seat Reservation Milestone (Demo)',
    targetStageId: 'STG-SRM-02',
    targetStageName: '2. Seat Reservation Amount',
    amount: 8500,
    active: true,
    ruleType: 'STAGE_BASED',
    effectiveDate: '2026-08-01',
    createdAt: '2026-08-01T10:00:00Z',
    createdBy: 'Rajesh Varma (Super Admin)',
    description: 'Incentive awarded when candidate confirms seat reservation under counselling.',
    milestoneStage: 'INITIAL_ADMISSION',
    milestoneStageLabel: 'Seat Reservation Amount',
  },

  // 7. Chaitanya University
  {
    id: 'INC-CDU-01',
    collegeId: 'COL-CHAITANYA',
    collegeName: 'Chaitanya Deemed to be University',
    ruleName: 'Chaitanya Seat Reservation Milestone (Demo)',
    targetStageId: 'STG-CDU-02',
    targetStageName: '2. Seat Reservation Amount',
    amount: 4000,
    active: true,
    ruleType: 'STAGE_BASED',
    effectiveDate: '2026-08-01',
    createdAt: '2026-08-01T10:00:00Z',
    createdBy: 'Rajesh Varma (Super Admin)',
    description: 'Fast-track application incentive unlocked immediately when reservation fee is cleared.',
    milestoneStage: 'INITIAL_ADMISSION',
    milestoneStageLabel: 'Seat Reservation Amount',
  },

  // 8. Malla Reddy University (MRU)
  {
    id: 'INC-MRU-01',
    collegeId: 'COL-MRU',
    collegeName: 'Malla Reddy University (MRU)',
    ruleName: 'MRU Seat Reservation Milestone (Demo)',
    targetStageId: 'STG-MRU-02',
    targetStageName: '2. Seat Reservation Amount',
    amount: 6000,
    active: true,
    ruleType: 'STAGE_BASED',
    effectiveDate: '2026-08-01',
    createdAt: '2026-08-01T10:00:00Z',
    createdBy: 'Rajesh Varma (Super Admin)',
    description: 'Incentive unlocked once seat token advance is approved by Manager.',
    milestoneStage: 'INITIAL_ADMISSION',
    milestoneStageLabel: 'Seat Reservation Amount',
  },
  {
    id: 'INC-MRU-02',
    collegeId: 'COL-MRU',
    collegeName: 'Malla Reddy University (MRU)',
    ruleName: 'MRU Final Amount Clearance (Demo)',
    targetStageId: 'STG-MRU-03',
    targetStageName: '3. Final Amount',
    amount: 8000,
    active: true,
    ruleType: 'FINAL_ADMISSION',
    effectiveDate: '2026-08-01',
    createdAt: '2026-08-01T10:00:00Z',
    createdBy: 'Rajesh Varma (Super Admin)',
    description: 'Full incentive unlocked strictly after final institutional enrollment.',
    milestoneStage: 'FINAL_ENROLLMENT',
    milestoneStageLabel: 'Final Amount',
  }];

/**
 * Finds the relevant workflow version for an application
 */
export function getApplicationWorkflow(
  app: Application,
  workflows: WorkflowVersion[] = INITIAL_WORKFLOWS
): WorkflowVersion {
  if (app.workflowVersionId) {
    const matched = workflows.find((w) => w.id === app.workflowVersionId);
    if (matched) return matched;
  }
  // Fallback to active workflow for the college
  const collegeWf = workflows.find((w) => w.collegeId === app.collegeId && w.isActive);
  if (collegeWf) return collegeWf;
  // Generic fallback to first match or first workflow
  return (
    workflows.find((w) => w.collegeId === app.collegeId) ||
    workflows[0]
  );
}

/**
 * Checks if a specific stage ID has been reached/completed in an application's workflow.
 */
export function isStageReached(
  app: Application,
  targetStageId: string,
  workflow: WorkflowVersion
): boolean {
  if (app.reviewStatus === 'PENDING_REVIEW' || app.reviewStatus === 'REJECTED' || app.reviewStatus === 'DRAFT') {
    return false;
  }

  const stages = workflow.stages.filter((s) => s.active).sort((a, b) => a.order - b.order);
  const targetStage = stages.find((s) => s.id === targetStageId);
  if (!targetStage) return false;

  // 1. Direct check in stageHistory (Source of truth)
  if (app.stageHistory && app.stageHistory.length > 0) {
    const histItem = app.stageHistory.find((h) => h.stageId === targetStageId);
    if (histItem) {
      if (histItem.status === 'COMPLETED' && histItem.reviewStatus === 'APPROVED') {
        return true;
      }
      if (histItem.status === 'COMPLETED' && !histItem.reviewStatus && app.reviewStatus === 'APPROVED') {
        return true;
      }
      return false;
    }
  }

  // 2. Check in app.stages Record by stage ID or key
  if (app.stages && app.stages[targetStageId]) {
    const stageObj = app.stages[targetStageId];
    if (stageObj.status === 'COMPLETED' && stageObj.reviewStatus !== 'PENDING_APPROVAL' && stageObj.reviewStatus !== 'REJECTED') {
      return true;
    }
  }

  // 3. Fallback based on stage order comparison only if stageHistory is not tracked
  let currentOrder = 1;
  const currentStageInWf = stages.find(
    (s) => s.id === app.currentStageId || s.name.toLowerCase() === (app.currentStageName || '').toLowerCase()
  );
  if (currentStageInWf) {
    currentOrder = currentStageInWf.order;
  } else {
    if (app.currentStage === 'FINAL_ENROLLMENT') currentOrder = stages.length;
    else if (app.currentStage === 'INITIAL_ADMISSION') currentOrder = Math.max(1, stages.length - 1);
    else if (app.currentStage === 'CAMPUS_VISIT') currentOrder = Math.min(stages.length, 4);
    else if (app.currentStage === 'EXAM_SCHEDULED') currentOrder = Math.min(stages.length, 3);
    else if (app.currentStage === 'APPLICATION_FEE_PAID') currentOrder = Math.min(stages.length, 2);
    else currentOrder = 1;
  }

  return currentOrder >= targetStage.order;
}

/**
 * Dynamic incentive evaluator based on dynamic workflow stage IDs and college rules.
 * Prevents duplicate awards, respects approval status, preserves history on cancellation.
 */
export function evaluateReferralIncentive(
  app: Application,
  rules: CollegeBranchIncentiveRate[] = INITIAL_BRANCH_INCENTIVE_RATES,
  workflows: WorkflowVersion[] = INITIAL_WORKFLOWS
): ReferralIncentiveItem {
  const collegeRules = rules.filter((r) => r.collegeId === app.collegeId && r.active);
  const workflow = getApplicationWorkflow(app, workflows);

  // Default fallback rule if none configured
  const primaryRule: CollegeBranchIncentiveRate = collegeRules[0] || {
    id: `DEF-INC-${app.collegeId}`,
    collegeId: app.collegeId,
    collegeName: app.collegeName,
    ruleName: 'Standard College Admission Milestone',
    targetStageId: workflow.stages[workflow.stages.length - 1]?.id || 'STG-DEF',
    targetStageName: workflow.stages[workflow.stages.length - 1]?.name || 'Enrollment',
    amount: 5000,
    active: true,
    ruleType: 'FINAL_ADMISSION',
    effectiveDate: '2026-08-01',
    createdAt: '2026-08-01T00:00:00Z',
    createdBy: 'System Default',
  };

  const targetStageName = primaryRule.targetStageName || primaryRule.milestoneStageLabel || 'Configured Milestone Stage';

  // 1. Pending Review: Milestones never count until approved by Manager
  if (app.reviewStatus === 'PENDING_REVIEW') {
    return {
      applicationId: app.id,
      studentName: app.studentName,
      studentPhone: app.studentPhone,
      collegeId: app.collegeId,
      collegeName: app.collegeName,
      ruleId: primaryRule.id,
      ruleName: primaryRule.ruleName,
      targetStageId: primaryRule.targetStageId,
      targetStageName,
      currentStageName: app.currentStageName || app.currentStage,
      status: 'PENDING_REVIEW',
      amount: primaryRule.amount,
      notes: 'Pending Manager review and approval. Milestones only qualify once approved.',
      // Backward compatibility
      currentStage: app.currentStage,
      milestoneStage: primaryRule.milestoneStage,
      milestoneStageLabel: targetStageName,
    };
  }

  // 2. Rejected or Draft: Not eligible
  if (app.reviewStatus === 'REJECTED' || app.reviewStatus === 'DRAFT') {
    return {
      applicationId: app.id,
      studentName: app.studentName,
      studentPhone: app.studentPhone,
      collegeId: app.collegeId,
      collegeName: app.collegeName,
      ruleId: primaryRule.id,
      ruleName: primaryRule.ruleName,
      targetStageId: primaryRule.targetStageId,
      targetStageName,
      currentStageName: app.currentStageName || app.currentStage,
      status: 'NOT_ELIGIBLE',
      amount: primaryRule.amount,
      notes: app.reviewStatus === 'REJECTED'
        ? `Application rejected: ${app.rejectionReason || 'Requires correction'}`
        : 'Draft application',
      currentStage: app.currentStage,
      milestoneStage: primaryRule.milestoneStage,
      milestoneStageLabel: targetStageName,
    };
  }

  // 3. Cancelled or Not Interested: Preserve history, mark Not Eligible
  if (app.lifecycleStatus === 'CANCELLED' || app.lifecycleStatus === 'NOT_INTERESTED') {
    return {
      applicationId: app.id,
      studentName: app.studentName,
      studentPhone: app.studentPhone,
      collegeId: app.collegeId,
      collegeName: app.collegeName,
      ruleId: primaryRule.id,
      ruleName: primaryRule.ruleName,
      targetStageId: primaryRule.targetStageId,
      targetStageName,
      currentStageName: app.currentStageName || app.currentStage,
      status: 'NOT_ELIGIBLE',
      amount: primaryRule.amount,
      notes: `Referral inactive (${app.lifecycleStatus.replace(/_/g, ' ')}). Historical record preserved.`,
      currentStage: app.currentStage,
      milestoneStage: primaryRule.milestoneStage,
      milestoneStageLabel: targetStageName,
    };
  }

  // 4. Evaluate highest reached rule among college rules
  // If multiple rules exist, pick the highest reached rule or the next upcoming target rule
  let bestEligibleRule: CollegeBranchIncentiveRate | null = null;
  let nextUpcomingRule: CollegeBranchIncentiveRate = primaryRule;

  for (const rule of collegeRules) {
    const reached = isStageReached(app, rule.targetStageId, workflow);
    if (reached) {
      if (!bestEligibleRule || rule.amount > bestEligibleRule.amount) {
        bestEligibleRule = rule;
      }
    } else {
      nextUpcomingRule = rule;
    }
  }

  if (bestEligibleRule) {
    const stageObj = app.stages?.[bestEligibleRule.targetStageId] || (app.stageHistory?.find(s => s.stageId === bestEligibleRule!.targetStageId));
    const eligibleDate = stageObj?.completedAt
      ? new Date(stageObj.completedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
      : new Date(app.updatedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

    return {
      applicationId: app.id,
      studentName: app.studentName,
      studentPhone: app.studentPhone,
      collegeId: app.collegeId,
      collegeName: app.collegeName,
      ruleId: bestEligibleRule.id,
      ruleName: bestEligibleRule.ruleName,
      targetStageId: bestEligibleRule.targetStageId,
      targetStageName: bestEligibleRule.targetStageName,
      currentStageName: app.currentStageName || app.currentStage,
      status: 'ELIGIBLE',
      amount: bestEligibleRule.amount,
      eligibleDate,
      notes: `Milestone "${bestEligibleRule.targetStageName}" achieved! Eligible for demo incentive of ₹${bestEligibleRule.amount.toLocaleString('en-IN')}.`,
      currentStage: app.currentStage,
      milestoneStage: bestEligibleRule.milestoneStage,
      milestoneStageLabel: bestEligibleRule.targetStageName,
    };
  }

  // 5. In Progress towards the next milestone
  return {
    applicationId: app.id,
    studentName: app.studentName,
    studentPhone: app.studentPhone,
    collegeId: app.collegeId,
    collegeName: app.collegeName,
    ruleId: nextUpcomingRule.id,
    ruleName: nextUpcomingRule.ruleName,
    targetStageId: nextUpcomingRule.targetStageId,
    targetStageName: nextUpcomingRule.targetStageName,
    currentStageName: app.currentStageName || app.currentStage,
    status: 'IN_PROGRESS',
    amount: nextUpcomingRule.amount,
    notes: `In progress. Target milestone: "${nextUpcomingRule.targetStageName}".`,
    currentStage: app.currentStage,
    milestoneStage: nextUpcomingRule.milestoneStage,
    milestoneStageLabel: nextUpcomingRule.targetStageName,
  };
}
