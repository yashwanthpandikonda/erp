import { Role, BranchId } from './auth';

export type SubmissionType = 
  | 'NEW_APPLICATION'
  | 'STAGE_UPDATE'
  | 'CANCELLATION_REQUEST'
  | 'STUDENT_DETAILS_CHANGE'
  | 'COURSE_CHANGE'
  | 'STATUS_CHANGE';

export type ReviewerRole = 'TEAM_LEADER' | 'MANAGER' | 'BRANCH_ADMIN' | 'SUPER_ADMIN';

export interface ApprovalPolicy {
  id: string;
  name: string;
  submissionType: SubmissionType;
  branchId: BranchId | 'ALL';
  teamId?: string | 'ALL';
  collegeId?: string | 'ALL';
  reviewerRole: ReviewerRole;
  assignedReviewerId?: string; // Optional specific reviewer ID
  assignedReviewerName?: string;
  mandatory: boolean;
  escalationRole?: ReviewerRole;
  description: string;
  active: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface ReviewDecisionResult {
  success: boolean;
  error?: string;
}
