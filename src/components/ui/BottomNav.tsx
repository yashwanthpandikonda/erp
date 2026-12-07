import React from 'react';
import { Home, Award, GitFork, Plus, Clock, Users, BarChart3, Settings } from 'lucide-react';

export interface BottomNavItem {
  id: string;
  label: string;
  route: string;
  icon: React.ReactNode;
  isAddButton?: boolean;
}

export interface BottomNavProps {
  currentRoute: string;
  onNavigate: (route: string) => void;
  onOpenAdd?: () => void;
  role?: string;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  currentRoute,
  onNavigate,
  onOpenAdd,
  role,
}) => {
  // Navigation definitions strictly adhering to CALLERS_ERP_UI_MASTER_PROMPT Section 2
  let items: BottomNavItem[] = [];

  if (role === 'CALLER') {
    items = [
      {
        id: 'home',
        label: 'Home',
        route: '/caller/home',
        icon: <Home className="w-5 h-5" />,
      },
      {
        id: 'referrals',
        label: 'Students',
        route: '/caller/referrals',
        icon: <GitFork className="w-5 h-5" />,
      },
      {
        id: 'add',
        label: 'Add',
        route: '',
        icon: <Plus className="w-6 h-6" />,
        isAddButton: true,
      },
      {
        id: 'earnings',
        label: 'Earnings',
        route: '/caller/earnings',
        icon: <Award className="w-5 h-5" />,
      },
    ];
  } else if (role === 'TEAM_LEADER') {
    items = [
      {
        id: 'home',
        label: 'Home',
        route: '/overview',
        icon: <Home className="w-5 h-5" />,
      },
      {
        id: 'approvals',
        label: 'Approvals',
        route: '/approvals',
        icon: <Clock className="w-5 h-5" />,
      },
      {
        id: 'team',
        label: 'Team',
        route: '/tl/my-team',
        icon: <Users className="w-5 h-5" />,
      },
      {
        id: 'referrals',
        label: 'Referrals',
        route: '/applications',
        icon: <GitFork className="w-5 h-5" />,
      },
      {
        id: 'earnings',
        label: 'Earnings',
        route: '/caller/earnings',
        icon: <Award className="w-5 h-5" />,
      },
    ];
  } else if (role === 'MANAGER') {
    items = [
      {
        id: 'home',
        label: 'Home',
        route: '/overview',
        icon: <Home className="w-5 h-5" />,
      },
      {
        id: 'approvals',
        label: 'Approvals',
        route: '/approvals',
        icon: <Clock className="w-5 h-5" />,
      },
      {
        id: 'team',
        label: 'Team',
        route: '/teams',
        icon: <Users className="w-5 h-5" />,
      },
      {
        id: 'referrals',
        label: 'Referrals',
        route: '/applications',
        icon: <GitFork className="w-5 h-5" />,
      },
      {
        id: 'earnings',
        label: 'Earnings',
        route: '/caller/earnings',
        icon: <Award className="w-5 h-5" />,
      },
    ];
  } else if (role === 'BRANCH_ADMIN') {
    items = [
      {
        id: 'overview',
        label: 'Overview',
        route: '/overview',
        icon: <Home className="w-5 h-5" />,
      },
      {
        id: 'approvals',
        label: 'Approvals',
        route: '/approvals',
        icon: <Clock className="w-5 h-5" />,
      },
      {
        id: 'reports',
        label: 'Reports',
        route: '/incentives',
        icon: <BarChart3 className="w-5 h-5" />,
      },
      {
        id: 'more',
        label: 'More',
        route: '/settings',
        icon: <Settings className="w-5 h-5" />,
      },
    ];
  } else {
    // Super Admin
    items = [
      {
        id: 'overview',
        label: 'Overview',
        route: '/overview',
        icon: <Home className="w-5 h-5" />,
      },
      {
        id: 'reports',
        label: 'Reports',
        route: '/incentives',
        icon: <BarChart3 className="w-5 h-5" />,
      },
      {
        id: 'approvals',
        label: 'Approvals',
        route: '/approvals',
        icon: <Clock className="w-5 h-5" />,
      },
      {
        id: 'more',
        label: 'More',
        route: '/settings',
        icon: <Settings className="w-5 h-5" />,
      },
    ];
  }

  return (
    <nav className="fixed bottom-0 inset-x-0 bg-white border-t border-[#E3E5E0] z-40 sm:hidden select-none safe-area-pb shadow-xs">
      <div className="flex items-center justify-around h-15 px-2">
        {items.map((item) => {
          if (item.isAddButton) {
            return (
              <button
                key={item.id}
                onClick={onOpenAdd}
                className="flex flex-col items-center justify-center -mt-4 w-12 h-12 rounded-full bg-[#13283A] text-[#C98A24] border-2 border-[#C98A24] shadow-md active:bg-[#1F3A56] transition-colors focus:outline-none cursor-pointer"
                title="Add student"
              >
                {item.icon}
              </button>
            );
          }

          const isActive = currentRoute === item.route || (item.route !== '/overview' && currentRoute.startsWith(item.route));

          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.route)}
              className={`flex flex-col items-center justify-center flex-1 min-h-[44px] py-1 transition-colors relative cursor-pointer ${
                isActive ? 'text-[#C98A24] font-semibold' : 'text-[#5C6670] hover:text-[#13283A]'
              }`}
            >
              {item.icon}
              <span className="text-[11px] mt-0.5 tracking-tight">{item.label}</span>
              {isActive && (
                <span className="w-1.5 h-1.5 rounded-full bg-[#C98A24] mt-0.5" />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
