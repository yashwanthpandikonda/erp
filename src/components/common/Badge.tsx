import React from 'react';
import { ApplicationStage, FollowUpStatus, LifecycleStatus, ReviewStatus } from '../../types/application';
import { Role } from '../../types/auth';

interface BadgeProps {
  children?: React.ReactNode;
  className?: string;
}

export const StatusBadge: React.FC<{ status: LifecycleStatus }> = ({ status }) => {
  const styles: Record<LifecycleStatus, { bg: string; text: string; border: string; label: string }> = {
    ACTIVE: { bg: 'bg-[#E7F3EC]', text: 'text-[#1E7344]', border: 'border-[#E7F3EC]', label: 'Active' },
    ON_HOLD: { bg: 'bg-[#FBF1E1]', text: 'text-[#9A5B00]', border: 'border-[#FBF1E1]', label: 'On Hold' },
    FOLLOW_UP_REQUIRED: { bg: 'bg-[#E5EBF1]', text: 'text-[#1F3A56]', border: 'border-[#E5EBF1]', label: 'Follow-up Req.' },
    NOT_INTERESTED: { bg: 'bg-[#EEF0F2]', text: 'text-[#5C6670]', border: 'border-[#E3E5E0]', label: 'Not Interested' },
    JOINED_ANOTHER_COLLEGE: { bg: 'bg-[#FBEBEA]', text: 'text-[#A8271F]', border: 'border-[#FBEBEA]', label: 'Joined Other College' },
    CANCELLED: { bg: 'bg-[#FBEBEA]', text: 'text-[#A8271F]', border: 'border-[#FBEBEA]', label: 'Cancelled' },
  };

  const current = styles[status] || styles.ACTIVE;

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${current.bg} ${current.text} ${current.border}`}>
      <span className="w-1.5 h-1.5 mr-1.5 rounded-full bg-current opacity-70"></span>
      {current.label}
    </span>
  );
};

export const ReviewBadge: React.FC<{ status: ReviewStatus }> = ({ status }) => {
  const styles: Record<ReviewStatus, { bg: string; text: string; border: string; label: string; dot?: boolean }> = {
    DRAFT: { bg: 'bg-[#EEF0F2]', text: 'text-[#5C6670]', border: 'border-[#E3E5E0]', label: 'Draft' },
    PENDING_REVIEW: { bg: 'bg-[#FBF1E1]', text: 'text-[#9A5B00]', border: 'border-[#9A5B00]', label: 'Pending Review', dot: true },
    APPROVED: { bg: 'bg-[#E7F3EC]', text: 'text-[#1E7344]', border: 'border-[#E7F3EC]', label: 'Approved' },
    REJECTED: { bg: 'bg-[#FBEBEA]', text: 'text-[#A8271F]', border: 'border-[#FBEBEA]', label: 'Rejected' },
  };

  const current = styles[status] || styles.DRAFT;

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold border ${current.bg} ${current.text} ${current.border}`}>
      {current.dot && <span className="w-2 h-2 mr-1.5 rounded-full bg-[#9A5B00] animate-pulse"></span>}
      {current.label}
    </span>
  );
};

export const StageBadge: React.FC<{ stage: string; stageName?: string }> = ({ stage, stageName }) => {
  const styles: Record<string, { bg: string; text: string; border: string; label: string }> = {
    APPLICATION_STARTED: { bg: 'bg-[#E5EBF1]', text: 'text-[#1F3A56]', border: 'border-[#E5EBF1]', label: '1. App Started' },
    APPLICATION_FEE_PAID: { bg: 'bg-[#E5EBF1]', text: 'text-[#1F3A56]', border: 'border-[#E5EBF1]', label: '2. Fee Paid' },
    EXAM_SCHEDULED: { bg: 'bg-[#E5EBF1]', text: 'text-[#1F3A56]', border: 'border-[#E5EBF1]', label: '3. Exam Stage' },
    CAMPUS_VISIT: { bg: 'bg-[#E7F3EC]', text: 'text-[#1E7344]', border: 'border-[#E7F3EC]', label: '4. Campus Visit' },
    INITIAL_ADMISSION: { bg: 'bg-[#E7F3EC]', text: 'text-[#1E7344]', border: 'border-[#E7F3EC]', label: '5. Initial Admission' },
    FINAL_ENROLLMENT: { bg: 'bg-[#E7F3EC]', text: 'text-[#1E7344]', border: 'border-[#1E7344]', label: '6. Final Enrollment' },
  };

  const current = styles[stage] || {
    bg: 'bg-[#EEF0F2]',
    text: 'text-[#17202A]',
    border: 'border-[#E3E5E0]',
    label: stage.replace(/_/g, ' ')
  };

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium border ${current.bg} ${current.text} ${current.border}`}>
      {stageName || current.label}
    </span>
  );
};

export const FollowUpBadge: React.FC<{ status: FollowUpStatus }> = ({ status }) => {
  if (status === 'NOT_REQUIRED') return null;

  const isOverdue = status === 'OVERDUE';
  return (
    <span
      className={`inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-medium border ${
        isOverdue ? 'bg-[#FBEBEA] text-[#A8271F] border-[#FBEBEA] animate-pulse' : 'bg-[#FBF1E1] text-[#9A5B00] border-[#FBF1E1]'
      }`}
    >
      {isOverdue ? 'Overdue Call' : 'Follow-up Due'}
    </span>
  );
};

export const RoleBadge: React.FC<{ role: Role }> = ({ role }) => {
  const styles: Record<Role, { bg: string; text: string; label: string }> = {
    SUPER_ADMIN: { bg: 'bg-[#E5EBF1] text-[#1F3A56] border-[#E5EBF1]', text: '', label: 'Super Admin' },
    BRANCH_ADMIN: { bg: 'bg-[#E5EBF1] text-[#1F3A56] border-[#E5EBF1]', text: '', label: 'Branch Admin' },
    MANAGER: { bg: 'bg-[#E5EBF1] text-[#13283A] border-[#E5EBF1]', text: '', label: 'Manager' },
    ASSISTANT_MANAGER: { bg: 'bg-[#E5EBF1] text-[#13283A] border-[#E5EBF1]', text: '', label: 'Assistant Manager' },
    TEAM_LEADER: { bg: 'bg-[#E7F3EC] text-[#1E7344] border-[#E7F3EC]', text: '', label: 'Team Leader' },
    CALLER: { bg: 'bg-[#EEF0F2] text-[#17202A] border-[#E3E5E0]', text: '', label: 'Telecaller' },
    CAMPUS_COORDINATOR: { bg: 'bg-[#FBF1E1] text-[#9A5B00] border-[#9A5B00]', text: '', label: 'Campus Coordinator' },
  };

  const current = styles[role];

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold border ${current.bg}`}>
      {current.label}
    </span>
  );
};

export const IncentiveBadge: React.FC<{ status: 'ELIGIBLE' | 'IN_PROGRESS' | 'PENDING_REVIEW' | 'NOT_ELIGIBLE' }> = ({ status }) => {
  const styles: Record<string, { bg: string; text: string; border: string; label: string; dot?: boolean; icon?: string }> = {
    ELIGIBLE: { bg: 'bg-[#E7F3EC]', text: 'text-[#1E7344]', border: 'border-[#1E7344]', label: 'Eligible', icon: '✓' },
    IN_PROGRESS: { bg: 'bg-[#E5EBF1]', text: 'text-[#1F3A56]', border: 'border-[#E5EBF1]', label: 'In Progress' },
    PENDING_REVIEW: { bg: 'bg-[#FBF1E1]', text: 'text-[#9A5B00]', border: 'border-[#9A5B00]', label: 'Pending Review', dot: true },
    NOT_ELIGIBLE: { bg: 'bg-[#EEF0F2]', text: 'text-[#5C6670]', border: 'border-[#E3E5E0]', label: 'Not Eligible' },
  };

  const current = styles[status] || styles.NOT_ELIGIBLE;

  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${current.bg} ${current.text} ${current.border}`}>
      {current.dot && <span className="w-1.5 h-1.5 mr-1.5 rounded-full bg-[#9A5B00] animate-pulse"></span>}
      {current.icon && <span className="mr-1 text-[11px] font-black">{current.icon}</span>}
      {current.label}
    </span>
  );
};

