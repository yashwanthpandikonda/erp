import React, { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppProvider, useApp } from './context/AppContext';
import { apiClient } from './services/apiClient';
import { AppLayout } from './components/layout/AppLayout';
import { LoginPage } from './components/auth/LoginPage';
import { ForgotPasswordModal } from './components/auth/ForgotPasswordModal';
import { AdminPasswordResetModal } from './components/auth/AdminPasswordResetModal';
import { SessionExpiredModal } from './components/auth/SessionExpiredModal';
import { ChangePasswordScreen } from './components/auth/ChangePasswordScreen';

// Lazy-loaded route views for route-level code splitting
const UnifiedDashboardView = React.lazy(() =>
  import('./components/dashboard/UnifiedDashboardView').then((m) => ({ default: m.UnifiedDashboardView }))
);
const TLDashboard = React.lazy(() =>
  import('./components/dashboard/TLDashboard').then((m) => ({ default: m.TLDashboard }))
);
const CallerHomeView = React.lazy(() =>
  import('./components/caller/CallerHomeView').then((m) => ({ default: m.CallerHomeView }))
);
const CallerEarningsView = React.lazy(() =>
  import('./components/caller/CallerEarningsView').then((m) => ({ default: m.CallerEarningsView }))
);
const CallerReferralsView = React.lazy(() =>
  import('./components/caller/CallerReferralsView').then((m) => ({ default: m.CallerReferralsView }))
);
const TLTeamView = React.lazy(() =>
  import('./components/teams/TLTeamView').then((m) => ({ default: m.TLTeamView }))
);
const TLEarningsView = React.lazy(() =>
  import('./components/teams/TLEarningsView').then((m) => ({ default: m.TLEarningsView }))
);
const TLApplicationsView = React.lazy(() =>
  import('./components/applications/TLApplicationsView').then((m) => ({ default: m.TLApplicationsView }))
);
const ApplicationTable = React.lazy(() =>
  import('./components/applications/ApplicationTable').then((m) => ({ default: m.ApplicationTable }))
);
const ApplicationDetailView = React.lazy(() =>
  import('./components/applications/ApplicationDetailView').then((m) => ({ default: m.ApplicationDetailView }))
);
const ManagerApplicationsView = React.lazy(() =>
  import('./components/applications/ManagerApplicationsView').then((m) => ({ default: m.ManagerApplicationsView }))
);
const ReviewApprovalCentre = React.lazy(() =>
  import('./components/approvals/ReviewApprovalCentre').then((m) => ({ default: m.ReviewApprovalCentre }))
);
const TeamManagementView = React.lazy(() =>
  import('./components/teams/TeamManagementView').then((m) => ({ default: m.TeamManagementView }))
);
const ManagerTeamPerformanceView = React.lazy(() =>
  import('./components/teams/ManagerTeamPerformanceView').then((m) => ({ default: m.ManagerTeamPerformanceView }))
);
const ReportsView = React.lazy(() =>
  import('./components/reports/ReportsView').then((m) => ({ default: m.ReportsView }))
);
const AuditLogView = React.lazy(() =>
  import('./components/audit/AuditLogView').then((m) => ({ default: m.AuditLogView }))
);
const SettingsView = React.lazy(() =>
  import('./components/settings/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const CollegeManagementView = React.lazy(() =>
  import('./components/colleges/CollegeManagementView').then((m) => ({ default: m.CollegeManagementView }))
);
const CampusCoordinatorHomeView = React.lazy(() =>
  import('./components/campus/CampusCoordinatorHomeView').then((m) => ({ default: m.CampusCoordinatorHomeView }))
);
const CampusDailyHistoryView = React.lazy(() =>
  import('./components/campus/CampusDailyHistoryView').then((m) => ({ default: m.CampusDailyHistoryView }))
);
const CampusCoordinatorManagementView = React.lazy(() =>
  import('./components/campus/CampusCoordinatorManagementView').then((m) => ({ default: m.CampusCoordinatorManagementView }))
);
const ChallengeModeView = React.lazy(() =>
  import('./components/challenges/ChallengeModeView').then((m) => ({ default: m.ChallengeModeView }))
);
const AccessDenied = React.lazy(() =>
  import('./components/common/AccessDenied').then((m) => ({ default: m.AccessDenied }))
);

const MainAppContent: React.FC = () => {
  const { user, isLoggedIn, loadingAuth, isSuperAdmin, isBranchAdmin, isManager, isTL, isCaller, logout } = useAuth();
  const [currentRoute, setCurrentRoute] = useState<string>(() => {
    return window.location.pathname && window.location.pathname !== '/'
      ? window.location.pathname
      : '/overview';
  });

  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname;
      if (path && path !== '/') {
        setCurrentRoute(path);
      } else {
        setCurrentRoute('/overview');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const [returnToRoute, setReturnToRoute] = useState<string | null>(null);
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState<string | null>(null);

  // Quick Add Application modal trigger
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  // Auth modals for logged-out view (if needed for dev/modal tests)
  const [forgotPasswordOpen, setForgotPasswordOpen] = useState(false);
  const [adminResetDemoOpen, setAdminResetDemoOpen] = useState(false);
  const [sessionExpiredOpen, setSessionExpiredOpen] = useState(false);

  useEffect(() => {
    apiClient.setOnSessionExpired(() => {
      setReturnToRoute(currentRoute);
      setSessionExpiredNotice('You were logged out. Please log in again.');
    });
    return () => {
      apiClient.setOnSessionExpired(null);
    };
  }, [currentRoute]);

  const handleNavigate = (route: string) => {
    setCurrentRoute(route);
    if (window.location.pathname !== route) {
      window.history.pushState({}, '', route);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectApplication = (id: string) => {
    setCurrentRoute(`/applications/${id}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = () => {
    logout();
    setSessionExpiredNotice(null);
  };

  if (loadingAuth) {
    return (
      <div className="min-h-screen bg-[#F3F4F1] flex items-center justify-center font-sans">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 rounded-full border-2 border-[#13283A] border-t-transparent animate-spin" />
          <span className="text-xs font-medium text-[#5C6670]">Loading Callers ERP...</span>
        </div>
      </div>
    );
  }

  if (!isLoggedIn || !user) {
    return (
      <>
        <LoginPage
          onLoginSuccess={() => {
            setSessionExpiredNotice(null);
            if (returnToRoute) {
              setCurrentRoute(returnToRoute);
              setReturnToRoute(null);
            }
          }}
          sessionExpiredNotice={sessionExpiredNotice}
        />
        <ForgotPasswordModal
          isOpen={forgotPasswordOpen}
          onClose={() => setForgotPasswordOpen(false)}
          onOpenAdminResetDemo={() => {
            setForgotPasswordOpen(false);
            setAdminResetDemoOpen(true);
          }}
        />
        <AdminPasswordResetModal
          isOpen={adminResetDemoOpen}
          onClose={() => setAdminResetDemoOpen(false)}
        />
        <SessionExpiredModal
          isOpen={sessionExpiredOpen}
          onClose={() => setSessionExpiredOpen(false)}
          onReLogin={() => {
            setSessionExpiredOpen(false);
            handleLogout();
          }}
        />
      </>
    );
  }

  // Mandatory First-Login Password Change Guard
  if (user?.mustChangePassword) {
    return (
      <ChangePasswordScreen
        onPasswordChanged={() => {
          setCurrentRoute('/overview');
        }}
        onLogout={handleLogout}
      />
    );
  }

  // Render role-specific dashboard on /overview
  const renderDashboard = () => {
    switch (user.role) {
      case 'SUPER_ADMIN':
      case 'BRANCH_ADMIN':
      case 'MANAGER':
      case 'ASSISTANT_MANAGER':
        return (
          <UnifiedDashboardView
            onNavigate={handleNavigate}
            onSelectApplication={handleSelectApplication}
            onOpenQuickAdd={() => setQuickAddOpen(true)}
          />
        );
      case 'CAMPUS_COORDINATOR':
        return (
          <CampusCoordinatorHomeView
            onNavigate={handleNavigate}
          />
        );
      case 'TEAM_LEADER':
        return (
          <TLDashboard
            onNavigate={handleNavigate}
            onSelectApplication={handleSelectApplication}
            onOpenQuickAdd={() => setQuickAddOpen(true)}
          />
        );
      case 'CALLER':
      default:
        return (
          <CallerHomeView
            onNavigate={handleNavigate}
            onSelectApplication={handleSelectApplication}
            onOpenQuickAdd={() => setQuickAddOpen(true)}
          />
        );
    }
  };

  // Render Page Content based on route
  const renderPage = () => {
    const baseRoute = currentRoute.split('?')[0];
    const urlParams = new URLSearchParams(currentRoute.includes('?') ? currentRoute.split('?')[1] : '');
    const initialStatusFilter = urlParams.get('status') || undefined;

    // 0. Dedicated Campus Coordinator Navigation Routes (Strictly 2 pages only)
    if (user?.role === 'CAMPUS_COORDINATOR') {
      if (baseRoute === '/campus/history') {
        return <CampusDailyHistoryView onNavigate={handleNavigate} />;
      }
      return <CampusCoordinatorHomeView onNavigate={handleNavigate} />;
    }

    // 1. Dedicated Caller Navigation Routes
    if (isCaller) {
      if (baseRoute === '/caller/home' || baseRoute === '/overview') {
        return (
          <CallerHomeView
            onNavigate={handleNavigate}
            onSelectApplication={handleSelectApplication}
            onOpenQuickAdd={() => setQuickAddOpen(true)}
          />
        );
      }

      if (baseRoute === '/caller/earnings') {
        return (
          <CallerEarningsView
            onNavigate={handleNavigate}
            onSelectApplication={handleSelectApplication}
          />
        );
      }

      if (baseRoute === '/caller/referrals' || baseRoute === '/applications') {
        return (
          <CallerReferralsView
            initialStatusFilter={initialStatusFilter}
            onNavigate={handleNavigate}
            onSelectApplication={handleSelectApplication}
            onOpenQuickAdd={() => setQuickAddOpen(true)}
          />
        );
      }
    }

    // 2. Dedicated Team Leader Navigation Routes (Part 4)
    if (isTL) {
      if (baseRoute === '/caller/home' || baseRoute === '/tl/home' || baseRoute === '/overview' || baseRoute === '/tl/performance') {
        return (
          <TLDashboard
            onNavigate={handleNavigate}
            onSelectApplication={handleSelectApplication}
            onOpenQuickAdd={() => setQuickAddOpen(true)}
          />
        );
      }

      if (baseRoute === '/caller/earnings' || baseRoute === '/tl/earnings') {
        return (
          <TLEarningsView
            onNavigate={handleNavigate}
            onSelectApplication={handleSelectApplication}
          />
        );
      }

      if (baseRoute === '/caller/referrals' || baseRoute === '/applications/my-referrals') {
        return (
          <TLApplicationsView
            initialTab="MY_REFERRALS"
            onNavigate={handleNavigate}
            onSelectApplication={handleSelectApplication}
            onOpenQuickAdd={() => setQuickAddOpen(true)}
          />
        );
      }

      if (baseRoute === '/tl/my-team') {
        return (
          <TLTeamView
            onNavigate={handleNavigate}
            onSelectApplication={handleSelectApplication}
          />
        );
      }

      if (baseRoute === '/applications') {
        return (
          <TLApplicationsView
            initialTab="TEAM_APPLICATIONS"
            onNavigate={handleNavigate}
            onSelectApplication={handleSelectApplication}
            onOpenQuickAdd={() => setQuickAddOpen(true)}
          />
        );
      }
    }

    // Standard Dashboards for Admin, Manager, TL
    if (currentRoute === '/overview') {
      return renderDashboard();
    }

    if (
      currentRoute === '/applications' || 
      currentRoute === '/applications/my-referrals' || 
      currentRoute === '/applications/entire-branch'
    ) {
      if (isManager) {
        return (
          <ManagerApplicationsView
            initialTab={currentRoute === '/applications/entire-branch' ? 'ENTIRE_BRANCH' : 'MY_REFERRALS'}
            onNavigate={handleNavigate}
            onSelectApplication={handleSelectApplication}
            onOpenQuickAdd={() => setQuickAddOpen(true)}
          />
        );
      }
      return (
        <ApplicationTable
          onSelectApplication={handleSelectApplication}
          onOpenQuickAdd={() => setQuickAddOpen(true)}
        />
      );
    }

    if (currentRoute.startsWith('/applications/')) {
      const appId = currentRoute.replace('/applications/', '');
      if (appId !== 'my-referrals' && appId !== 'entire-branch') {
        return (
          <ApplicationDetailView
            applicationId={appId}
            onBack={() => handleNavigate(isCaller ? '/caller/referrals' : isTL ? '/applications' : '/applications')}
            onSelectApplication={handleSelectApplication}
          />
        );
      }
    }

    if (currentRoute === '/approvals') {
      if (!isSuperAdmin && !isBranchAdmin && !isManager && !isTL) {
        return (
          <AccessDenied
            requiredPermission="Reviewer Authorization"
            attemptedResource="Review & Approval Centre"
            onBack={() => handleNavigate('/overview')}
          />
        );
      }
      return <ReviewApprovalCentre onSelectApplication={handleSelectApplication} />;
    }

    if (currentRoute === '/teams') {
      if (isTL) {
        return (
          <TLTeamView
            onNavigate={handleNavigate}
            onSelectApplication={handleSelectApplication}
          />
        );
      }
      if (!isSuperAdmin && !isBranchAdmin && !isManager) {
        return (
          <AccessDenied
            requiredPermission="Administrative Management Access"
            attemptedResource="Team & Employee Roster"
            onBack={() => handleNavigate('/overview')}
          />
        );
      }
      if (isManager) {
        return (
          <ManagerTeamPerformanceView
            onNavigate={handleNavigate}
            onSelectApplication={handleSelectApplication}
          />
        );
      }
      return <TeamManagementView />;
    }

    if (currentRoute === '/reports') {
      if (!isSuperAdmin && !isBranchAdmin) {
        return (
          <AccessDenied
            requiredPermission="Super Admin or Branch Admin Access"
            attemptedResource="Company-Wide Enterprise Reports"
            onBack={() => handleNavigate('/overview')}
          />
        );
      }
      return <ReportsView />;
    }

    if (currentRoute === '/audit') {
      if (!isSuperAdmin && !isBranchAdmin) {
        return (
          <AccessDenied
            requiredPermission="Security Audit Access"
            attemptedResource="Compliance Audit Trail"
            onBack={() => handleNavigate('/overview')}
          />
        );
      }
      return <AuditLogView />;
    }

    if (currentRoute === '/campus-coordinators') {
      if (!isSuperAdmin) {
        return (
          <AccessDenied
            requiredPermission="Super Admin Access"
            attemptedResource="Campus Coordinator Management"
            onBack={() => handleNavigate('/overview')}
          />
        );
      }
      return <CampusCoordinatorManagementView />;
    }

    if (currentRoute === '/challenges') {
      return <ChallengeModeView />;
    }

    if (currentRoute === '/colleges') {
      if (!isSuperAdmin && !isBranchAdmin) {
        return (
          <AccessDenied
            requiredPermission="Super Admin or Branch Admin Access"
            attemptedResource="College & Workflow Management"
            onBack={() => handleNavigate('/overview')}
          />
        );
      }
      return <CollegeManagementView onSelectApplication={handleSelectApplication} />;
    }

    if (currentRoute === '/settings') {
      if (!isSuperAdmin && !isBranchAdmin) {
        return (
          <AccessDenied
            requiredPermission="Super Admin or Branch Admin Access"
            attemptedResource="System Settings & Master Data"
            onBack={() => handleNavigate('/overview')}
          />
        );
      }
      return <SettingsView />;
    }

    return renderDashboard();
  };

  return (
    <AppLayout
      currentRoute={currentRoute}
      onNavigate={handleNavigate}
      onSelectApplication={handleSelectApplication}
      onLogout={handleLogout}
      quickAddOpen={quickAddOpen}
      onOpenQuickAdd={() => setQuickAddOpen(true)}
      onCloseQuickAdd={() => setQuickAddOpen(false)}
    >
      <React.Suspense fallback={
        <div className="py-20 flex flex-col items-center justify-center font-sans space-y-3">
          <div className="w-7 h-7 rounded-full border-2 border-[#13283A] border-t-transparent animate-spin" />
          <span className="text-xs text-[#5C6670]">Loading page...</span>
        </div>
      }>
        {renderPage()}
      </React.Suspense>
    </AppLayout>
  );
};

export function App() {
  return (
    <AuthProvider>
      <AppProvider>
        <MainAppContent />
      </AppProvider>
    </AuthProvider>
  );
}

export default App;
