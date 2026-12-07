import React, { createContext, useContext, useState, useEffect } from 'react';
import { BranchId, Role, User } from '../types/auth';
import { apiClient } from '../services/apiClient';

interface AuthContextType {
  user: User;
  isLoggedIn: boolean;
  loadingAuth: boolean;
  activeBranchFilter: BranchId | 'ALL';
  setActiveBranchFilter: (branch: BranchId | 'ALL') => void;
  loginWithCredentials: (phoneOrEmail: string, password: string) => Promise<{
    success: boolean;
    requires_otp?: boolean;
    challenge_id?: string;
    masked_phone?: string;
    dev_otp?: string;
    user?: User;
    error?: string;
  }>;
  verifyOtp: (challengeId: string, otp: string) => Promise<{ success: boolean; user?: User; error?: string }>;
  updatePasswordCompleted: (updatedUser: User) => void;
  logout: () => void;
  // Dev-only demo helpers (only present when import.meta.env.DEV is true)
  switchUser?: (userId: string) => void;
  switchRole?: (role: Role, branchId?: BranchId) => void;
  login?: (phone: string) => boolean;
  // Role & permission helpers
  isSuperAdmin: boolean;
  isBranchAdmin: boolean;
  isManager: boolean;
  isTL: boolean;
  isCaller: boolean;
  canExport: boolean;
  canApprove: boolean;
  canManageTeams: boolean;
  canMarkStageNA: boolean;
  canConfirmFinalEnrollment: boolean;
}

const EMPTY_USER: User = {
  id: '',
  name: '',
  phone: '',
  email: '',
  role: 'CALLER',
  branchId: 'HYD',
  branchName: '',
  designation: '',
  active: false,
  createdAt: '',
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loadingAuth, setLoadingAuth] = useState<boolean>(true);
  const [activeBranchFilter, setActiveBranchFilterState] = useState<BranchId | 'ALL'>('ALL');
  const [devHelpers, setDevHelpers] = useState<Record<string, any>>({});

  // Strictly check logged-in state via GET /api/v1/auth/me using HttpOnly cookies
  useEffect(() => {
    let mounted = true;
    apiClient.getMe()
      .then((res) => {
        if (!mounted) return;
        if (res && res.id) {
          const backendUser: User = {
            id: res.id,
            name: res.name,
            phone: res.phone,
            email: res.email,
            role: res.role,
            branchId: res.branchId as BranchId,
            branchName: res.branchName,
            teamId: res.teamId,
            teamName: res.teamName,
            tlId: res.tlId,
            managerId: res.managerId,
            branchAdminId: res.branchAdminId,
            authorizedTeamIds: res.authorizedTeamIds,
            avatar: res.avatar,
            designation: res.designation,
            active: res.active,
            mustChangePassword: res.mustChangePassword ?? res.must_change_password ?? false,
            createdAt: res.createdAt || new Date().toISOString(),
          };
          setUser(backendUser);
          if (backendUser.role !== 'SUPER_ADMIN') {
            setActiveBranchFilterState(backendUser.branchId);
          } else {
            setActiveBranchFilterState('ALL');
          }
        } else {
          setUser(null);
        }
      })
      .catch(() => {
        if (mounted) {
          setUser(null);
        }
      })
      .finally(() => {
        if (mounted) {
          setLoadingAuth(false);
        }
      });

    return () => {
      mounted = false;
    };
  }, []);

  // Dynamically load development demo helpers exclusively in DEV mode
  useEffect(() => {
    if (import.meta.env.DEV) {
      import('./devHelpers').then((m) => {
        setDevHelpers(m.getDevHelpers(setUser, setActiveBranchFilterState));
      });
    }
  }, []);

  const setActiveBranchFilter = (branch: BranchId | 'ALL') => {
    if (!user || user.role !== 'SUPER_ADMIN') {
      if (user) setActiveBranchFilterState(user.branchId);
      return;
    }
    setActiveBranchFilterState(branch);
  };

  const loginWithCredentials = async (phoneOrEmail: string, password: string): Promise<{
    success: boolean;
    requires_otp?: boolean;
    challenge_id?: string;
    masked_phone?: string;
    dev_otp?: string;
    user?: User;
    error?: string;
  }> => {
    try {
      const loginRes: any = await apiClient.login(phoneOrEmail, password);
      if (loginRes?.requires_otp) {
        return {
          success: false,
          requires_otp: true,
          challenge_id: loginRes.challenge_id,
          masked_phone: loginRes.masked_phone,
          dev_otp: loginRes.dev_otp,
        };
      }
      let res = loginRes?.user;
      if (!res || !res.id) {
        res = await apiClient.getMe();
      }
      if (res && res.id) {
        const backendUser: User = {
          id: res.id,
          name: res.name,
          phone: res.phone,
          email: res.email,
          role: res.role,
          branchId: res.branchId as BranchId,
          branchName: res.branchName,
          teamId: res.teamId,
          teamName: res.teamName,
          tlId: res.tlId,
          managerId: res.managerId,
          branchAdminId: res.branchAdminId,
          authorizedTeamIds: res.authorizedTeamIds,
          avatar: res.avatar,
          designation: res.designation,
          active: res.active,
          mustChangePassword: res.mustChangePassword ?? res.must_change_password ?? false,
          createdAt: res.createdAt || new Date().toISOString(),
        };
        setUser(backendUser);
        if (backendUser.role !== 'SUPER_ADMIN') {
          setActiveBranchFilterState(backendUser.branchId);
        } else {
          setActiveBranchFilterState('ALL');
        }
        return { success: true, user: backendUser };
      }
      return { success: false, error: 'Login failed: no user returned.' };
    } catch (err: any) {
      return { success: false, error: err.message || 'Invalid credentials' };
    }
  };

  const verifyOtp = async (challengeId: string, otp: string): Promise<{ success: boolean; user?: User; error?: string }> => {
    try {
      const verifyRes: any = await apiClient.verifyOtp(challengeId, otp);
      let res = verifyRes?.user;
      if (!res || !res.id) {
        res = await apiClient.getMe();
      }
      if (res && res.id) {
        const backendUser: User = {
          id: res.id,
          name: res.name,
          phone: res.phone,
          email: res.email,
          role: res.role,
          branchId: res.branchId as BranchId,
          branchName: res.branchName,
          teamId: res.teamId,
          teamName: res.teamName,
          tlId: res.tlId,
          managerId: res.managerId,
          branchAdminId: res.branchAdminId,
          authorizedTeamIds: res.authorizedTeamIds,
          avatar: res.avatar,
          designation: res.designation,
          active: res.active,
          mustChangePassword: res.mustChangePassword ?? res.must_change_password ?? false,
          createdAt: res.createdAt || new Date().toISOString(),
        };
        setUser(backendUser);
        if (backendUser.role !== 'SUPER_ADMIN') {
          setActiveBranchFilterState(backendUser.branchId);
        } else {
          setActiveBranchFilterState('ALL');
        }
        return { success: true, user: backendUser };
      }
      return { success: false, error: 'Verification failed: no user returned.' };
    } catch (err: any) {
      return { success: false, error: err.message || 'Incorrect verification code.' };
    }
  };

  const updatePasswordCompleted = (updatedUser: User) => {
    const updated = {
      ...updatedUser,
      mustChangePassword: false,
    };
    setUser(updated);
  };

  const logout = async () => {
    try {
      await apiClient.logout();
    } finally {
      setUser(null);
    }
  };

  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const isBranchAdmin = user?.role === 'BRANCH_ADMIN';
  const isManager = user?.role === 'MANAGER' || user?.role === 'ASSISTANT_MANAGER';
  const isAssistantManager = user?.role === 'ASSISTANT_MANAGER';
  const isCampusCoordinator = user?.role === 'CAMPUS_COORDINATOR';
  const isTL = user?.role === 'TEAM_LEADER';
  const isCaller = user?.role === 'CALLER';

  // Strict enterprise rules
  const canExport = isSuperAdmin; // Only Super Admin has export permission!
  const canApprove = isSuperAdmin || isBranchAdmin || isManager;
  const canManageTeams = isSuperAdmin || isBranchAdmin;
  const canMarkStageNA = isSuperAdmin || isBranchAdmin || isManager;
  const canConfirmFinalEnrollment = isSuperAdmin || isBranchAdmin || isManager;

  return (
    <AuthContext.Provider
      value={{
        user: (user || EMPTY_USER),
        isLoggedIn: Boolean(user),
        loadingAuth,
        activeBranchFilter,
        setActiveBranchFilter,
        loginWithCredentials,
        verifyOtp,
        updatePasswordCompleted,
        logout,
        isSuperAdmin,
        isBranchAdmin,
        isManager,
        isTL,
        isCaller,
        canExport,
        canApprove,
        canManageTeams,
        canMarkStageNA,
        canConfirmFinalEnrollment,
        ...devHelpers,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
