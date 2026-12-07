export type StandardStageType = 
  | 'APPLICATION' 
  | 'DOCUMENTATION'
  | 'ENTRANCE_EXAM' 
  | 'CAMPUS_VISIT' 
  | 'COUNSELLING'
  | 'INITIAL_ADMISSION' // Seat reservation / token fee
  | 'FINAL_ENROLLMENT'  // Institutional enrollment
  | 'OTHER';

export interface WorkflowStageField {
  id: string;
  label: string;
  type: 'text' | 'number' | 'date' | 'time' | 'datetime' | 'select';
  required?: boolean;
  options?: string[];
  placeholder?: string;
  defaultValue?: string;
}

export interface WorkflowStage {
  id: string; // e.g. "STG-NIAT-01" or "STG-KAV-01"
  name: string; // e.g. "NAT Exam Booked"
  description?: string;
  order: number; // 1, 2, 3...
  isRequired: boolean;
  isConditional?: boolean;
  applicabilityCondition?: string; // e.g. "Waived for direct merit category"
  canSkip?: boolean; // can be marked as NOT_APPLICABLE
  completionRequirements?: string; // e.g. "Hall ticket number or scorecard"
  active: boolean;
  stageType: StandardStageType;
  requiredFields?: WorkflowStageField[];
}

export interface WorkflowVersion {
  id: string; // e.g. "WF-NIAT-V1", "WF-KAV-V1"
  collegeId: string; // "COL-NIAT", "COL-KAVERI"
  versionNumber: number;
  title: string;
  stages: WorkflowStage[];
  isActive: boolean;
  createdAt: string;
  createdBy: string;
  activatedAt?: string;
  activatedBy?: string;
  changeNotes?: string;
}

export interface CollegeWorkflowConfig {
  collegeId: string;
  collegeName: string;
  activeVersionId: string;
  versions: WorkflowVersion[];
}
