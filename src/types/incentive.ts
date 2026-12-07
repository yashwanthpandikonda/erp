export type BranchIncentiveRateType = 'STAGE_BASED' | 'FINAL_ADMISSION';

export type IncentiveEligibilityStatus = 
  | 'ELIGIBLE' 
  | 'IN_PROGRESS' 
  | 'PENDING_REVIEW' 
  | 'NOT_ELIGIBLE';

export interface CollegeBranchIncentiveRate {
  id: string; // Unique rule ID e.g. "INC-NIAT-01"
  collegeId: string; // References college.id
  collegeName: string;
  ruleName: string; // e.g. "NIAT Campus Visit Verification Reward"
  targetStageId: string; // References WorkflowStage.id
  targetStageName: string; // Cached display name of milestone stage
  amount: number; // in Indian Rupees (₹)
  active: boolean;
  ruleType: BranchIncentiveRateType;
  effectiveDate: string; // ISO date
  applicableConditions?: string; // e.g. "Physical or virtual verified tour"
  notes?: string;
  createdAt: string;
  createdBy: string;
  description?: string;
  
  // Backward compatibility fields
  milestoneStage?: string;
  milestoneStageLabel?: string;
}

export interface ReferralIncentiveItem {
  applicationId: string;
  studentName: string;
  studentPhone: string;
  collegeId: string;
  collegeName: string;
  ruleId?: string;
  ruleName?: string;
  targetStageId: string;
  targetStageName: string;
  currentStageId?: string;
  currentStageName: string;
  status: IncentiveEligibilityStatus;
  amount: number;
  eligibleDate?: string;
  notes?: string;
  
  // Backward compatibility
  currentStage?: any;
  milestoneStage?: any;
  milestoneStageLabel?: string;
}
