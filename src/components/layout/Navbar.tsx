import React, { useState } from 'react';
import { 
  Menu, Search, Bell, Plus, User, 
  ChevronRight, Building2, ChevronDown, LogOut 
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import { NotificationsPopover } from '../common/NotificationsPopover';
import { GlobalSearchModal } from '../common/GlobalSearchModal';
import { BRANCHES } from '../../data/branches';
import { BranchId } from '../../types/auth';

interface NavbarProps {
  currentRoute: string;
  onNavigate: (route: string) => void;
  onToggleSidebar?: () => void;
  onToggleMobileSidebar: () => void;
  onOpenQuickAdd: () => void;
  onSelectApplication: (id: string) => void;
  onLogout?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentRoute,
  onNavigate,
  onToggleSidebar,
  onToggleMobileSidebar,
  onOpenQuickAdd,
  onSelectApplication,
  onLogout,
}) => {
  const { user, isSuperAdmin, activeBranchFilter, setActiveBranchFilter } = useAuth();
  const { notifications, branches } = useApp();

  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);

  const unreadCount = notifications.filter((n) => {
    if (n.read) return false;
    if (n.recipientUserId && n.recipientUserId === user.id) return true;
    if (n.recipientRoles && n.recipientRoles.includes(user.role)) return true;
    return false;
  }).length;

  const getBreadcrumb = () => {
    if (currentRoute === '/overview' || currentRoute === '/caller/home' || currentRoute === '/tl/home') {
      return user.role === 'CALLER' ? 'Caller Home' : user.role === 'TEAM_LEADER' ? 'Team Leader Home' : user.role === 'MANAGER' ? 'Manager Home' : 'Dashboard Overview';
    }
    if (currentRoute === '/caller/earnings' || currentRoute === '/tl/earnings') return 'Incentives & Earnings Eligibility';
    if (currentRoute === '/caller/referrals' || currentRoute === '/applications/my-referrals') return 'My Referrals Portfolio';
    if (currentRoute === '/applications/entire-branch') return 'Applications Management / Entire Branch';
    if (currentRoute === '/applications') return user.role === 'TEAM_LEADER' ? 'Team Applications Management' : user.role === 'MANAGER' ? 'Applications Management / My Referrals' : 'Student Applications Directory';
    if (currentRoute.startsWith('/applications/')) {
      const id = currentRoute.replace('/applications/', '');
      return `Applications / ${id}`;
    }
    if (currentRoute === '/approvals') return 'Approval Centre';
    if (currentRoute === '/tl/my-team') return 'Team Callers & Supervisors';
    if (currentRoute === '/teams') return user.role === 'MANAGER' ? 'Team Performance' : 'Team & Staff Management';
    if (currentRoute === '/reports') return 'Reports & Analytics';
    if (currentRoute === '/audit') return 'Compliance Audit Log';
    if (currentRoute === '/colleges') return 'College Management';
    if (currentRoute === '/settings') return 'Settings & Master Data';
    return 'Callers ERP';
  };

  return (
    <>
      <header className="h-16 bg-white border-b border-[#E3E5E0] px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0 shadow-xs z-20">
        {/* Left: Mobile & Desktop Menu Toggle at Top-Left & Breadcrumbs */}
        <div className="flex items-center gap-2 sm:gap-3">
          <button
            onClick={onToggleMobileSidebar}
            className="lg:hidden p-2 text-[#5C6670] hover:text-[#17202A] rounded-lg hover:bg-[#EEF0F2] cursor-pointer transition-colors"
            title="Open navigation menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            onClick={onToggleSidebar}
            className="hidden lg:flex p-2 text-[#5C6670] hover:text-[#17202A] rounded-lg hover:bg-[#EEF0F2] cursor-pointer transition-colors"
            title="Toggle sidebar collapse"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="hidden sm:flex items-center gap-1.5 text-xs text-[#5C6670] font-medium">
            <span>Callers ERP</span>
            <ChevronRight className="w-3.5 h-3.5 text-[#5C6670]" />
            <span className="text-[#17202A] font-bold">{getBreadcrumb()}</span>
          </div>
        </div>

        {/* Center: Global Search Bar trigger */}
        <div className="flex-1 max-w-md hidden md:block">
          <button
            onClick={() => setSearchModalOpen(true)}
            className="w-full flex items-center justify-between px-3.5 py-1.5 bg-[#EEF0F2] hover:bg-[#E3E5E0]/70 border border-[#E3E5E0] rounded-xl text-xs text-[#5C6670] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Search className="w-4 h-4 text-[#5C6670]" />
              <span>Search students, phone numbers, colleges...</span>
            </div>
            <kbd className="px-1.5 py-0.5 text-[10px] bg-white text-[#5C6670] border border-[#E3E5E0] rounded font-mono shadow-2xs">
              Ctrl K
            </kbd>
          </button>
        </div>

        {/* Right Action Icons & Profile */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Mobile search trigger */}
          <button
            onClick={() => setSearchModalOpen(true)}
            className="md:hidden p-2 text-[#5C6670] hover:text-[#5C6670] hover:bg-[#EEF0F2] rounded-lg"
          >
            <Search className="w-5 h-5" />
          </button>

          {/* Notifications Bell */}
          <div className="relative">
            <button
              onClick={() => setNotificationsOpen(!notificationsOpen)}
              className="p-2 text-[#5C6670] hover:text-[#17202A] hover:bg-[#EEF0F2] rounded-xl transition-colors relative cursor-pointer"
              title="Notifications"
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#1F3A56] ring-2 ring-white" />
              )}
            </button>

            <NotificationsPopover
              isOpen={notificationsOpen}
              onClose={() => setNotificationsOpen(false)}
              onNavigate={onNavigate}
            />
          </div>

          {/* Super Admin Global Branch Scope Selector */}
          {isSuperAdmin && (
            <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 bg-[#EEF0F2] hover:bg-[#E3E5E0]/70 border border-[#E3E5E0] rounded-lg text-xs transition-colors">
              <Building2 className="w-3.5 h-3.5 text-[#5C6670]" />
              <span className="text-[#5C6670] font-medium">Scope:</span>
              <select
                value={activeBranchFilter}
                onChange={(e) => setActiveBranchFilter(e.target.value as BranchId | 'ALL')}
                aria-label="Super Admin Branch Scope"
                className="bg-transparent text-[#17202A] font-bold focus:outline-hidden cursor-pointer text-xs"
              >
                <option value="ALL">All Branches</option>
                {(branches && branches.length > 0 ? branches : BRANCHES).map((b) => (
                  <option key={b.id || b.code} value={b.code || b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Quick Add Application button visible for branch staff (not Super Admin) */}
          {user.role !== 'SUPER_ADMIN' && (
            <button
              id="navbar-add-application-btn"
              onClick={onOpenQuickAdd}
              aria-label="Add Application"
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-[#1F3A56] hover:bg-[#13283A] text-white text-xs font-semibold rounded-md shadow-xs transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Add Application</span>
            </button>
          )}

          {/* Branch & User Badge */}
          <div className="flex items-center gap-2 pl-2 border-l border-[#E3E5E0]">
            <div className="text-right hidden sm:block">
              <div className="text-xs font-bold text-[#17202A] leading-tight">{user.name}</div>
              <div className="text-[10px] text-[#5C6670] font-medium">
                {user.branchId} • {user.role.replace('_', ' ')}
              </div>
            </div>

            <div className="w-8 h-8 rounded-full bg-[#13283A] text-white flex items-center justify-center font-bold text-xs ring-2 ring-[#E3E5E0]">
              {user.name.charAt(0)}
            </div>

            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                title="Log out"
                className="p-1.5 text-[#5C6670] hover:text-[#A8271F] hover:bg-[#EEF0F2] rounded-md transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Global Search Modal */}
      <GlobalSearchModal
        isOpen={searchModalOpen}
        onClose={() => setSearchModalOpen(false)}
        onSelectApplication={onSelectApplication}
      />
    </>
  );
};
