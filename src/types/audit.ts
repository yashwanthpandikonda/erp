import { BranchId, Role } from './auth';

export interface AuditLogEntry {
  id: string;
  timestamp: string; // IST formatted string e.g., "16 Oct 2026, 04:15 PM IST"
  isoTimestamp: string;
  actorId: string;
  actorName: string;
  actorRole: Role;
  branchId?: BranchId;
  branchName?: string;
  action: 
    | 'APPLICATION_CREATED'
    | 'APPLICATION_SUBMITTED'
    | 'APPLICATION_APPROVED'
    | 'APPLICATION_REJECTED'
    | 'CHANGE_REQUEST_SUBMITTED'
    | 'CHANGE_REQUEST_APPROVED'
    | 'CHANGE_REQUEST_REJECTED'
    | 'STAGE_STATUS_UPDATED'
    | 'STAGE_UPDATE_SUBMITTED'
    | 'STAGE_UPDATE_RESUBMITTED'
    | 'STAGE_UPDATE_APPROVED'
    | 'STAGE_UPDATE_REJECTED'
    | 'STAGE_NOT_APPLICABLE_MARKED'
    | 'APPLICATION_CANCELLATION_REQUESTED'
    | 'APPLICATION_CANCELLATION_APPROVED'
    | 'APPLICATION_CANCELLATION_REJECTED'
    | 'APPLICATION_REOPENED'
    | 'FINAL_ENROLLMENT_CONFIRMED'
    | 'EMPLOYEE_REASSIGNED'
    | 'EMPLOYEE_STATUS_CHANGED'
    | 'LOGIN_SUCCESS'
    | 'DATA_EXPORTED'
    | 'COLLEGE_CREATED'
    | 'COLLEGE_UPDATED'
    | 'COLLEGE_STATUS_TOGGLED'
    | 'WORKFLOW_STAGE_ADDED'
    | 'WORKFLOW_STAGE_UPDATED'
    | 'WORKFLOW_STAGE_REORDERED'
    | 'WORKFLOW_VERSION_ACTIVATED'
    | 'INCENTIVE_RULE_CREATED'
    | 'INCENTIVE_RULE_UPDATED'
    | 'INCENTIVE_RULE_STATUS_TOGGLED'
    | 'APPROVAL_POLICY_CREATED'
    | 'APPROVAL_POLICY_UPDATED'
    | 'APPROVAL_POLICY_TOGGLED';
  entityType: 'APPLICATION' | 'CHANGE_REQUEST' | 'EMPLOYEE' | 'TEAM' | 'BRANCH' | 'SYSTEM' | 'COLLEGE' | 'WORKFLOW' | 'INCENTIVE_RULE' | 'APPROVAL_POLICY';
  entityId: string;
  details: string;
  beforeValues?: Record<string, any>;
  afterValues?: Record<string, any>;
  approvalDecision?: 'APPROVED' | 'REJECTED';
  rejectionReason?: string;
}

export interface AuditFilter {
  actor?: string;
  branchId?: BranchId | 'ALL';
  action?: string;
  entityType?: string;
  startDate?: string;
  endDate?: string;
}
