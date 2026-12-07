import React from 'react';
import { 
  LayoutDashboard, FileText, CheckCircle2, 
  Users, BarChart3, ShieldCheck, Settings, 
  ChevronLeft, ChevronRight, LogOut, GitFork,
  Home, Award, TrendingUp, Building2, Clock, Flame
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { RoleBadge } from '../common/Badge';

interface SidebarProps {
  currentRoute: string;
  onNavigate: (route: string) => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  onLogout: () => void;
}

interface SidebarNavSubItem {
  id: string;
  label: string;
  route: string;
  matchRoutes?: string[];
}

interface SidebarNavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  route: string;
  visible: boolean;
  badge?: string;
  matchRoutes?: string[];
  subItems?: SidebarNavSubItem[];
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentRoute,
  onNavigate,
  isCollapsed,
  onToggleCollapse,
  onLogout,
}) => {
  const { user, isSuperAdmin, isBranchAdmin, isManager, isTL, isCaller } = useAuth();

  // Role-aware navigation definitions
  // 1. Caller navigation: Home, Earnings, My Referrals (Requirement 1)
  const callerNavItems: SidebarNavItem[] = [
    {
      id: 'caller-home',
      label: 'Home',
      icon: <Home className="w-5 h-5 shrink-0" />,
      route: '/caller/home',
      visible: true,
      matchRoutes: ['/caller/home', '/overview'],
    },
    {
      id: 'caller-earnings',
      label: 'Earnings',
      icon: <Award className="w-5 h-5 shrink-0" />,
      route: '/caller/earnings',
      visible: true,
      matchRoutes: ['/caller/earnings'],
    },
    {
      id: 'caller-referrals',
      label: 'My Referrals',
      icon: <GitFork className="w-5 h-5 shrink-0" />,
      route: '/caller/referrals',
      visible: true,
      matchRoutes: ['/caller/referrals'],
    },
    {
      id: 'caller-challenges',
      label: 'Challenge Mode',
      icon: <Flame className="w-5 h-5 shrink-0" />,
      route: '/challenges',
      visible: true,
      matchRoutes: ['/challenges'],
    },
  ];

  // 2. Manager Navigation: Home, Approval Centre, Applications Management (My Referrals / Entire Branch), Team Performance (Strict Requirement 7)
  const managerNavItems: SidebarNavItem[] = [
    {
      id: 'manager-home',
      label: 'Home',
      icon: <Home className="w-5 h-5 shrink-0" />,
      route: '/overview',
      visible: true,
      matchRoutes: ['/overview', '/manager/home'],
    },
    {
      id: 'manager-approvals',
      label: 'Approval Centre',
      icon: <CheckCircle2 className="w-5 h-5 shrink-0" />,
      route: '/approvals',
      visible: true,
      badge: 'Queue',
      matchRoutes: ['/approvals'],
    },
    {
      id: 'manager-applications',
      label: 'Applications Management',
      icon: <FileText className="w-5 h-5 shrink-0" />,
      route: '/applications',
      visible: true,
      matchRoutes: ['/applications', '/applications/my-referrals', '/applications/entire-branch'],
      subItems: [
        {
          id: 'mgr-sub-referrals',
          label: 'My Referrals',
          route: '/applications/my-referrals',
          matchRoutes: ['/applications/my-referrals'],
        },
        {
          id: 'mgr-sub-branch',
          label: 'Entire Branch',
          route: '/applications/entire-branch',
          matchRoutes: ['/applications/entire-branch'],
        },
      ],
    },
    {
      id: 'manager-teams',
      label: 'Team Performance',
      icon: <Users className="w-5 h-5 shrink-0" />,
      route: '/teams',
      visible: true,
      matchRoutes: ['/teams'],
    },
    {
      id: 'manager-challenges',
      label: 'Challenge Mode',
      icon: <Flame className="w-5 h-5 shrink-0" />,
      route: '/challenges',
      visible: true,
      matchRoutes: ['/challenges'],
    },
  ];

  // 3. Team Leader Navigation (Part 4.6): Home, Earnings, My Team, Applications, Review Queue, Team Performance
  const tlNavItems: SidebarNavItem[] = [
    {
      id: 'tl-home',
      label: 'Home',
      icon: <Home className="w-5 h-5 shrink-0" />,
      route: '/overview',
      visible: true,
      matchRoutes: ['/overview', '/tl/home', '/caller/home'],
    },
    {
      id: 'tl-earnings',
      label: 'Earnings',
      icon: <Award className="w-5 h-5 shrink-0" />,
      route: '/caller/earnings',
      visible: true,
      matchRoutes: ['/caller/earnings', '/tl/earnings'],
    },
    {
      id: 'tl-team',
      label: 'My Team',
      icon: <Users className="w-5 h-5 shrink-0" />,
      route: '/tl/my-team',
      visible: true,
      matchRoutes: ['/tl/my-team'],
    },
    {
      id: 'tl-applications',
      label: 'Applications',
      icon: <FileText className="w-5 h-5 shrink-0" />,
      route: '/applications',
      visible: true,
      matchRoutes: ['/applications'],
    },
    {
      id: 'tl-approvals',
      label: 'Review Queue',
      icon: <CheckCircle2 className="w-5 h-5 shrink-0" />,
      route: '/approvals',
      visible: true,
      badge: 'Queue',
      matchRoutes: ['/approvals'],
    },
    {
      id: 'tl-performance',
      label: 'Team Performance',
      icon: <TrendingUp className="w-5 h-5 shrink-0" />,
      route: '/tl/performance',
      visible: true,
      matchRoutes: ['/tl/performance'],
    },
    {
      id: 'tl-challenges',
      label: 'Challenge Mode',
      icon: <Flame className="w-5 h-5 shrink-0" />,
      route: '/challenges',
      visible: true,
      matchRoutes: ['/challenges'],
    },
  ];

  // 4. Standard Enterprise Navigation for Super Admins & Branch Admins
  const standardNavItems: SidebarNavItem[] = [
    {
      id: 'overview',
      label: 'Overview',
      icon: <LayoutDashboard className="w-5 h-5 shrink-0" />,
      route: '/overview',
      visible: true,
      matchRoutes: ['/overview'],
    },
    {
      id: 'applications',
      label: 'Applications',
      icon: <FileText className="w-5 h-5 shrink-0" />,
      route: '/applications',
      visible: true,
      matchRoutes: ['/applications'],
    },
    {
      id: 'approvals',
      label: 'Review & Approvals',
      icon: <CheckCircle2 className="w-5 h-5 shrink-0" />,
      route: '/approvals',
      visible: isSuperAdmin || isBranchAdmin,
      badge: 'Queue',
      matchRoutes: ['/approvals'],
    },
    {
      id: 'teams',
      label: 'Team Management',
      icon: <Users className="w-5 h-5 shrink-0" />,
      route: '/teams',
      visible: isSuperAdmin || isBranchAdmin,
      matchRoutes: ['/teams'],
    },
    {
      id: 'reports',
      label: 'Reports & Analytics',
      icon: <BarChart3 className="w-5 h-5 shrink-0" />,
      route: '/reports',
      visible: isSuperAdmin || isBranchAdmin,
      matchRoutes: ['/reports'],
    },
    {
      id: 'campus-coordinators',
      label: 'Campus Coordinators',
      icon: <Building2 className="w-5 h-5 shrink-0" />,
      route: '/campus-coordinators',
      visible: isSuperAdmin,
      matchRoutes: ['/campus-coordinators'],
    },
    {
      id: 'challenges',
      label: 'Challenge Mode',
      icon: <Flame className="w-5 h-5 shrink-0" />,
      route: '/challenges',
      visible: isSuperAdmin || isBranchAdmin,
      matchRoutes: ['/challenges'],
    },
    {
      id: 'audit',
      label: 'Audit Log',
      icon: <ShieldCheck className="w-5 h-5 shrink-0" />,
      route: '/audit',
      visible: isSuperAdmin || isBranchAdmin,
      matchRoutes: ['/audit'],
    },
    {
      id: 'colleges',
      label: 'College Management',
      icon: <Building2 className="w-5 h-5 shrink-0" />,
      route: '/colleges',
      visible: isSuperAdmin || isBranchAdmin,
      matchRoutes: ['/colleges'],
    },
    {
      id: 'settings',
      label: 'Settings',
      icon: <Settings className="w-5 h-5 shrink-0" />,
      route: '/settings',
      visible: isSuperAdmin || isBranchAdmin,
      matchRoutes: ['/settings'],
    },
  ];

  // 4. Campus Coordinator Navigation: Exactly 2 pages (Requirement 13)
  const campusCoordinatorNavItems: SidebarNavItem[] = [
    {
      id: 'campus-home',
      label: 'Campus Home',
      icon: <Home className="w-5 h-5 shrink-0" />,
      route: '/campus/home',
      visible: true,
      matchRoutes: ['/campus/home', '/overview'],
    },
    {
      id: 'campus-history',
      label: 'Daily History',
      icon: <Clock className="w-5 h-5 shrink-0" />,
      route: '/campus/history',
      visible: true,
      matchRoutes: ['/campus/history'],
    },
  ];

  const navItems = user?.role === 'CAMPUS_COORDINATOR'
    ? campusCoordinatorNavItems
    : isCaller
    ? callerNavItems
    : isTL
    ? tlNavItems
    : isManager
    ? managerNavItems
    : standardNavItems;

  return (
    <aside
      className={`bg-[#13283A] text-[#5C6670] flex flex-col border-r border-[#1F3A56]/60 transition-all duration-300 z-30 select-none ${
        isCollapsed ? 'w-16' : 'w-60'
      }`}
    >
      {/* Brand Header */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-[#1F3A56]/80 shrink-0">
        <div className="flex items-center gap-3 overflow-hidden cursor-pointer" onClick={() => onNavigate(isCaller ? '/caller/home' : '/overview')}>
          <div className="w-8 h-8 rounded-lg bg-[#1F3A56] text-[#C98A24] border border-[#C98A24]/30 flex items-center justify-center font-bold text-sm shrink-0">
            D
          </div>
          {!isCollapsed && (
            <div className="truncate">
              <span className="font-bold text-white text-sm tracking-tight block">Dreams & Degrees</span>
              <span className="text-[10px] text-[#C98A24] font-medium tracking-wide block -mt-0.5">
                Callers ERP
              </span>
            </div>
          )}
        </div>

        <button
          onClick={onToggleCollapse}
          className="text-[#5C6670] hover:text-white p-1.5 rounded-lg hover:bg-[#1F3A56] transition-colors cursor-pointer"
          title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Nav List */}
      <nav className="flex-1 py-3 px-2.5 space-y-1 overflow-y-auto">
        {navItems
          .filter((item) => item.visible)
          .map((item) => {
            const hasSubItemActive = item.subItems?.some(
              (s) => currentRoute === s.route || (s.id === 'mgr-sub-referrals' && currentRoute === '/applications')
            );
            const isActive = 
              item.matchRoutes?.some((r) => currentRoute === r || (r !== '/overview' && currentRoute.startsWith(r))) ||
              currentRoute === item.route || 
              (item.route !== '/overview' && currentRoute.startsWith(item.route)) ||
              hasSubItemActive;

            return (
              <div key={item.id} className="space-y-1">
                <button
                  onClick={() => onNavigate(item.route)}
                  title={isCollapsed ? item.label : undefined}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium transition-all relative cursor-pointer ${
                    isActive
                      ? 'bg-[#1F3A56] text-white font-semibold before:content-[\'\'] before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-1 before:bg-[#C98A24] before:rounded-r'
                      : 'text-[#5C6670] hover:bg-[#1F3A56]/60 hover:text-white'
                  } ${isCollapsed ? 'justify-center px-0' : ''}`}
                >
                  {item.icon}
                  {!isCollapsed && (
                    <span className="truncate flex-1 text-left">{item.label}</span>
                  )}
                  {!isCollapsed && item.badge && (
                    <span className="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-[#C98A24]/20 text-[#C98A24] border border-[#C98A24]/30">
                      {item.badge}
                    </span>
                  )}
                </button>

                {/* Sub-items list (e.g. My Referrals vs Entire Branch) */}
                {!isCollapsed && item.subItems && (
                  <div className="pl-6 pr-1 py-0.5 space-y-1 border-l-2 border-[#1F3A56] ml-4">
                    {item.subItems.map((sub) => {
                      const isSubActive =
                        currentRoute === sub.route ||
                        (sub.id === 'mgr-sub-referrals' && currentRoute === '/applications');
                      return (
                        <button
                          key={sub.id}
                          onClick={() => onNavigate(sub.route)}
                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                            isSubActive
                              ? 'bg-[#1F3A56] text-white font-semibold'
                              : 'text-[#5C6670] hover:text-[#E3E5E0] hover:bg-[#1F3A56]/40'
                          }`}
                        >
                          <span className="truncate">{sub.label}</span>
                          {isSubActive && <span className="w-1.5 h-1.5 rounded-full bg-[#C98A24] ml-1 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
      </nav>

      {/* User Card at Bottom */}
      <div className="p-3 border-t border-white/10 shrink-0 bg-[#13283A]/60">
        {!isCollapsed ? (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-[#1F3A56] text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-xs">
                {user.name.charAt(0)}
              </div>
              <div className="truncate flex-1 min-w-0">
                <div className="text-xs font-bold text-white truncate">{user.name}</div>
                <div className="text-[10px] text-[#5C6670] truncate">{user.designation || user.role}</div>
                <div className="text-[10px] text-[#C98A24] font-semibold truncate">Branch: {user.branchName || user.branchId}</div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1 border-t border-white/10/80">
              <RoleBadge role={user.role} />
              <button
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[#5C6670] hover:text-[#A8271F] hover:bg-[#13283A] rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                title="Sign Out"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Logout</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-[#1F3A56] text-white flex items-center justify-center font-bold text-xs" title={`${user.name} (${user.branchId})`}>
              {user.name.charAt(0)}
            </div>
            <button
              onClick={onLogout}
              className="text-[#5C6670] hover:text-[#A8271F] p-1.5 rounded-lg hover:bg-[#13283A] transition-colors cursor-pointer"
              title="Sign Out"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};
