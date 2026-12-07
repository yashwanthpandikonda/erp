import { BranchId, Role } from './auth';

export type LifecycleStatus = 
  | 'ACTIVE' 
  | 'ON_HOLD' 
  | 'FOLLOW_UP_REQUIRED' 
  | 'NOT_INTERESTED' 
  | 'JOINED_ANOTHER_COLLEGE' 
  | 'CANCELLED';

export type ApplicationStage = 
  | 'APPLICATION_STARTED' 
  | 'APPLICATION_FEE_PAID' 
  | 'EXAM_SCHEDULED' 
  | 'CAMPUS_VISIT' 
  | 'INITIAL_ADMISSION' 
  | 'FINAL_ENROLLMENT'
  | string;

export type ReviewStatus = 
  | 'DRAFT' 
  | 'PENDING_REVIEW' 
  | 'APPROVED' 
  | 'REJECTED';

export type FollowUpStatus = 
  | 'NOT_REQUIRED' 
  | 'FOLLOW_UP_REQUIRED' 
  | 'OVERDUE';

export type StageProgressStatus = 
  | 'COMPLETED' 
  | 'CURRENT' 
  | 'UPCOMING' 
  | 'NOT_APPLICABLE'
  | 'PENDING_APPROVAL'
  | 'REJECTED';

export interface StageStepInfo {
  stage: ApplicationStage;
  label: string;
  order: number;
  status: StageProgressStatus;
  
  // Phase 2 Audit Fields
  actualEventAt?: string;
  submittedAt?: string;
  submittedBy?: string;
  submittedById?: string;
  submittedByUserId?: string;
  submittedByUserName?: string;
  submittedByUserRole?: Role;
  decisionAt?: string;
  decidedByUserId?: string;
  decidedByUserName?: string;
  decidedByUserRole?: Role;
  decisionStatus?: 'PENDING' | 'APPROVED' | 'REJECTED' | 'NOT_APPLICABLE';
  decisionRemarks?: string;
  
  // Historical / legacy aliases
  scheduledDate?: string;
  scheduledTime?: string;
  scheduledAt?: string;
  completedDate?: string;
  completedTime?: string;
  completedAt?: string;
  completedBy?: string;
  approvedAt?: string;
  approvedBy?: string;
  approvedById?: string;
  approvedByRole?: Role;
  rejectedAt?: string;
  rejectedBy?: string;
  rejectedById?: string;
  rejectedByRole?: Role;
  reviewStatus?: 'DRAFT' | 'APPROVED' | 'PENDING_APPROVAL' | 'REJECTED' | 'NOT_APPLICABLE';
  rejectionReason?: string;
  notes?: string;
  notApplicableReason?: string;
  customFieldData?: Record<string, any>;
  version?: number;
}

export interface ApplicationStageHistoryItem {
  stageId: string;
  stageName: string;
  stageType?: string;
  order: number;
  status: StageProgressStatus;
  
  // Phase 2 Audit Fields
  actualEventAt?: string;
  submittedAt?: string;
  submittedBy?: string;
  submittedById?: string;
  submittedByUserId?: string;
  submittedByUserName?: string;
  submittedByUserRole?: Role;
  decisionAt?: string;
  decidedByUserId?: string;
  decidedByUserName?: string;
  decidedByUserRole?: Role;
  decisionStatus?: 'PENDING' | 'APPROVED' | 'REJECTED' | 'NOT_APPLICABLE';
  decisionRemarks?: string;
  
  // Historical / legacy aliases
  scheduledDate?: string;
  scheduledTime?: string;
  scheduledAt?: string;
  completedDate?: string;
  completedTime?: string;
  completedAt?: string;
  completedBy?: string;
  approvedAt?: string;
  approvedBy?: string;
  approvedById?: string;
  approvedByRole?: Role;
  rejectedAt?: string;
  rejectedBy?: string;
  rejectedById?: string;
  rejectedByRole?: Role;
  reviewStatus?: 'DRAFT' | 'APPROVED' | 'PENDING_APPROVAL' | 'REJECTED' | 'NOT_APPLICABLE';
  rejectionReason?: string;
  customFieldData?: Record<string, any>;
  notApplicableReason?: string;
  notes?: string;
  version?: number;
}

export interface StudentDetails {
  fullName: string;
  phone: string;
  email?: string;
  parentName?: string;
  parentPhone?: string;
  city: string;
  state: string;
  twelfthBoard?: string;
  twelfthScore?: string;
  stream?: string;
  neetScore?: string;
  jeeScore?: string;
  notes?: string;
}

export interface Application {
  id: string;
  studentId: string;
  studentName: string;
  studentPhone: string;
  studentEmail?: string;
  
  branchId: BranchId;
  branchName: string;
  
  collegeId: string;
  collegeName: string;
  workflowVersionId?: string; // Exact workflow version this application was created under
  
  courseOfInterest: string;
  leadSource?: 'Walk-in' | 'Website' | 'Education Fair' | 'Referral' | 'Social Media' | 'Inbound Call';
  
  currentStageId?: string;
  currentStageName?: string;
  currentStage: ApplicationStage;
  lifecycleStatus: LifecycleStatus;
  reviewStatus: ReviewStatus;
  followUpStatus: FollowUpStatus;
  
  // Team Assignments
  assignedCallerId: string;
  assignedCallerName: string;
  assignedTLId: string;
  assignedTLName: string;
  assignedManagerId: string;
  assignedManagerName: string;
  teamId: string;
  teamName: string;
  
  // Historical creator
  createdById: string;
  createdByName: string;
  createdByRole: Role;
  
  createdAt: string; // ISO String (IST)
  updatedAt: string; // ISO String (IST)
  
  // Detailed student data
  studentDetails: StudentDetails;
  
  // Dynamic Stage tracking
  stages: Record<string, StageStepInfo>;
  stageHistory?: ApplicationStageHistoryItem[];
  
  // Awarded incentive rule tracking to prevent duplicate payouts
  awardedBranchIncentiveRateIds?: string[];
  
  // Rejection notes if reviewStatus is REJECTED
  rejectionReason?: string;
  reviewedById?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  decisionAt?: string;
  decidedByUserId?: string;
  decidedByUserName?: string;
  decidedByUserRole?: Role;
  decisionStatus?: 'PENDING' | 'APPROVED' | 'REJECTED' | 'NOT_APPLICABLE';
  decisionRemarks?: string;
  
  // Cancellation Tracking
  cancellationRequest?: {
    reason: string;
    notes?: string;
    cancellationDate: string;
    cancellationTime: string;
    requestedAt: string;
    requestedById: string;
    requestedByName: string;
    status: 'PENDING' | 'APPROVED' | 'REJECTED';
    rejectionReason?: string;
    reviewedById?: string;
    reviewedByName?: string;
    reviewedAt?: string;
  };
  cancelledAt?: string;
  cancelledDate?: string;
  cancelledTime?: string;
  cancellationReason?: string;
  cancellationNotes?: string;
  cancelledById?: string;
  cancelledByName?: string;
  cancellationHistory?: Array<{
    id?: string;
    reason: string;
    notes?: string;
    cancellationDate: string;
    cancellationTime: string;
    actualEventAt?: string;
    requestedAt: string;
    requestedById: string;
    requestedByName: string;
    status: 'PENDING' | 'APPROVED' | 'REJECTED';
    rejectionReason?: string;
    reviewedById?: string;
    reviewedByName?: string;
    reviewedByRole?: string;
    reviewedAt?: string;
    decisionAt?: string;
    decidedByUserId?: string;
    decidedByUserName?: string;
    decidedByUserRole?: string;
    decisionStatus?: 'PENDING' | 'APPROVED' | 'REJECTED';
    decisionRemarks?: string;
  }>;
  reopenedAt?: string;
  reopenedById?: string;
  reopenedByName?: string;
  reopenReason?: string;

  // Flags
  initialAdmissionConfirmed: boolean;
  finalEnrollmentConfirmed: boolean;
  notes?: string;
}

export interface ChangeRequest {
  id: string;
  applicationId: string;
  studentName: string;
  collegeName: string;
  branchId: BranchId;
  
  submittedById: string;
  submittedByName: string;
  submittedByRole: Role;
  submittedAt: string;
  
  changeType: 'STAGE_UPDATE' | 'STUDENT_DETAILS' | 'STATUS_CHANGE' | 'COURSE_CHANGE' | 'ADMISSION_CANCELLATION';
  description: string;
  
  oldValues: Record<string, any>;
  newValues: Record<string, any>;
  
  // Specific fields for STAGE_UPDATE & CANCELLATION
  targetStageId?: string;
  targetStageName?: string;
  actualEventDate?: string; // DD-MM-YYYY or ISO date
  actualEventTime?: string; // e.g. 12:15 PM
  scheduledDate?: string;
  scheduledTime?: string;
  stageCustomData?: Record<string, any>;
  stageRemarks?: string;
  cancellationReason?: string;
  cancellationNotes?: string;
  
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  rejectionReason?: string;
  reviewedById?: string;
  reviewedByName?: string;
  reviewedByRole?: Role;
  reviewedAt?: string;
  
  // Phase 2 Decision Audit
  actualEventAt?: string;
  decisionAt?: string;
  decidedByUserId?: string;
  decidedByUserName?: string;
  decidedByUserRole?: Role;
  decisionStatus?: 'PENDING' | 'APPROVED' | 'REJECTED';
  decisionRemarks?: string;
  version?: number;
  
  // Resubmission linkage
  resubmittedFromId?: string;
}

export interface SubmitCancellationInput {
  applicationId: string;
  cancellationReason: string;
  notes?: string;
  cancellationDate: string;
  cancellationTime: string;
}

export interface SubmitStageUpdateInput {
  applicationId: string;
  stageId: string;
  stageName: string;
  actualEventAt: string;
  actualEventDate: string;
  actualEventTime: string;
  scheduledDate?: string;
  scheduledTime?: string;
  customFieldData?: Record<string, any>;
  remarks?: string;
  isResubmission?: boolean;
  previousChangeRequestId?: string;
}

export interface ActivityEvent {
  id: string;
  applicationId: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRole: Role;
  eventType: 
    | 'CREATED' 
    | 'SUBMITTED_FOR_REVIEW' 
    | 'APPROVED' 
    | 'REJECTED' 
    | 'CHANGE_REQUESTED' 
    | 'CHANGE_APPROVED' 
    | 'CHANGE_REJECTED' 
    | 'STAGE_UPDATED' 
    | 'STAGE_MARKED_NA' 
    | 'FINAL_ENROLLMENT_CONFIRMED' 
    | 'EMPLOYEE_REASSIGNED'
    | 'NOTE_ADDED';
  title: string;
  description: string;
  metadata?: Record<string, any>;
}
