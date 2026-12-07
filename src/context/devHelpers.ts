import { DEMO_USERS } from '../data/users';
import { BranchId, Role, User } from '../types/auth';

export function getDevHelpers(
  setUser: (u: User) => void,
  setActiveBranchFilterState: (b: BranchId | 'ALL') => void
) {
  return {
    switchUser: (userId: string) => {
      const found = DEMO_USERS.find((u) => u.id === userId);
      if (found) {
        setUser(found);
        if (found.role !== 'SUPER_ADMIN') {
          setActiveBranchFilterState(found.branchId);
        } else {
          setActiveBranchFilterState('ALL');
        }
      }
    },
    switchRole: (role: Role, branchId: BranchId = 'HYD') => {
      const found = DEMO_USERS.find((u) => u.role === role && (role === 'SUPER_ADMIN' || u.branchId === branchId)) 
        || DEMO_USERS.find((u) => u.role === role);
      if (found) {
        setUser(found);
        if (found.role !== 'SUPER_ADMIN') {
          setActiveBranchFilterState(found.branchId);
        } else {
          setActiveBranchFilterState('ALL');
        }
      }
    },
    login: (phone: string): boolean => {
      const cleanPhone = phone.replace(/\D/g, '');
      const found = DEMO_USERS.find((u) => u.phone === cleanPhone);
      if (found) {
        setUser(found);
        if (found.role !== 'SUPER_ADMIN') {
          setActiveBranchFilterState(found.branchId);
        } else {
          setActiveBranchFilterState('ALL');
        }
        return true;
      }
      return false;
    },
  };
}
