import { BranchId, Role } from './auth';

export interface Employee {
  id: string;
  name: string;
  phone: string;
  email?: string;
  role: Role;
  branchId: BranchId;
  branchName: string;
  teamId?: string;
  teamName?: string;
  managerId?: string;
  managerName?: string;
  tlId?: string;
  tlName?: string;
  branchAdminId?: string;
  branchAdminName?: string;
  collegeId?: string;
  collegeName?: string;
  designation: string;
  active: boolean;
  mustChangePassword?: boolean;
  joinedDate: string;
  activeApplicationsCount: number;
  totalConversions: number;
}

export interface Team {
  id: string;
  name: string;
  branchId: BranchId;
  branchName: string;
  branchAdminId?: string;
  branchAdminName?: string;
  managerId: string;
  managerName: string;
  tlId?: string;
  tlName?: string;
  tlPhone?: string;
  collegeId?: string;
  collegeName?: string;
  callerIds: string[];
  active: boolean;
  createdAt: string;
  targetApplications: number;
}
