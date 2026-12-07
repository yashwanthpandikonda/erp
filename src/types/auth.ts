export type Role = 
  | 'SUPER_ADMIN' 
  | 'BRANCH_ADMIN' 
  | 'MANAGER' 
  | 'ASSISTANT_MANAGER' 
  | 'TEAM_LEADER' 
  | 'CALLER' 
  | 'CAMPUS_COORDINATOR';

export type BranchId = 'HYD' | 'BZA' | 'KKD' | 'TPT' | (string & {});

export interface Branch {
  id: BranchId;
  name: string;
  city?: string;
  state?: string;
  code?: string;
  phone?: string;
  email?: string;
  address?: string;
  pin_code?: string;
  active: boolean;
  targetEnrollments?: number;
}

export interface User {
  id: string;
  name: string;
  phone: string;
  email?: string;
  role: Role;
  branchId: BranchId;
  branchName: string;
  teamId?: string;
  teamName?: string;
  tlId?: string;
  managerId?: string;
  branchAdminId?: string;
  authorizedTeamIds?: string[];
  avatar?: string;
  designation: string;
  active: boolean;
  mustChangePassword?: boolean;
  createdAt: string;
}

export interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  activeBranchFilter?: BranchId | 'ALL';
}
