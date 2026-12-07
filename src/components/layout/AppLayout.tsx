import React, { useState } from 'react';

import { useAuth } from '../../context/AuthContext';

import { Sidebar } from './Sidebar';

import { Navbar } from './Navbar';

const DemoToolbar: React.ComponentType<any> = import.meta.env.DEV
  ? React.lazy(() => import('../demo/DemoToolbar').then(m => ({ default: m.DemoToolbar })))
  : () => null;

const DemoJourneyModal: React.ComponentType<any> = import.meta.env.DEV
  ? React.lazy(() => import('../demo/DemoJourneyModal').then(m => ({ default: m.DemoJourneyModal })))
  : () => null;

import { QuickApplicationModal } from '../applications/QuickApplicationModal';

import { ForgotPasswordModal } from '../auth/ForgotPasswordModal';

import { AdminPasswordResetModal } from '../auth/AdminPasswordResetModal';

import { SessionExpiredModal } from '../auth/SessionExpiredModal';

import { BottomNav } from '../ui/BottomNav';



interface AppLayoutProps {

  currentRoute: string;

  onNavigate: (route: string) => void;

  onSelectApplication: (id: string) => void;

  onLogout: () => void;

  quickAddOpen?: boolean;

  onOpenQuickAdd?: () => void;

  onCloseQuickAdd?: () => void;

  children: React.ReactNode;

}



export const AppLayout: React.FC<AppLayoutProps> = ({

  currentRoute,

  onNavigate,

  onSelectApplication,

  onLogout,

  quickAddOpen,

  onOpenQuickAdd,

  onCloseQuickAdd,

  children,

}) => {

  const { user } = useAuth();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);



  // Global modals

  const [journeyModalOpen, setJourneyModalOpen] = useState(false);

  const [quickAddModalOpen, setQuickAddModalOpen] = useState(false);

  const [forgotPasswordOpen, setForgotPasswordOpen] = useState(false);

  const [adminResetDemoOpen, setAdminResetDemoOpen] = useState(false);

  const [sessionExpiredOpen, setSessionExpiredOpen] = useState(false);



  // Synchronized quick-add modal controls

  const isQuickAddOpen = quickAddOpen !== undefined ? quickAddOpen : quickAddModalOpen;

  const handleOpenQuickAdd = onOpenQuickAdd || (() => setQuickAddModalOpen(true));

  const handleCloseQuickAdd = onCloseQuickAdd || (() => setQuickAddModalOpen(false));



  // Prototype simulator toolbar is disabled in production and hidden by default in development

  const showDevSimulator = import.meta.env.DEV && typeof window !== 'undefined' && window.location.search.includes('simulator=true');



  return (

    <div className="min-h-screen bg-[#F3F4F1] flex flex-col antialiased">

      {/* 1. Prototype Simulator Toolbar (Isolated only if explicitly queried in DEV) */}

      {showDevSimulator && DemoToolbar && (

        <React.Suspense fallback={null}>

          <DemoToolbar

            onOpenJourneys={() => setJourneyModalOpen(true)}

            onOpenQuickAdd={handleOpenQuickAdd}

          />

        </React.Suspense>

      )}



      {/* 2. Main Shell: Sidebar + Content Area */}

      <div className="flex-1 flex overflow-hidden">

        {/* Desktop Sidebar (primary navigation for all roles) */}

        <div className="hidden lg:flex">

          <Sidebar

            currentRoute={currentRoute}

            onNavigate={onNavigate}

            isCollapsed={sidebarCollapsed}

            onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}

            onLogout={onLogout}

          />

        </div>



        {/* Navigation Drawer Overlay (mobile menu) */}

        {mobileSidebarOpen && (

          <div className="fixed inset-0 z-50 flex">

            <div

              className="fixed inset-0 bg-[#13283A]/60 backdrop-blur-xs"

              onClick={() => setMobileSidebarOpen(false)}

            />

            <div className="relative flex-1 flex flex-col max-w-xs w-full bg-[#13283A] shadow-2xl z-50 animate-in slide-in-from-left duration-200">

              <Sidebar

                currentRoute={currentRoute}

                onNavigate={(route) => {

                  onNavigate(route);

                  setMobileSidebarOpen(false);

                }}

                isCollapsed={false}

                onToggleCollapse={() => setMobileSidebarOpen(false)}

                onLogout={onLogout}

              />

            </div>

          </div>

        )}



        {/* Main Content Column */}

        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">

          {/* Top Navbar */}

          <Navbar

            currentRoute={currentRoute}

            onNavigate={onNavigate}

            onToggleSidebar={() => setSidebarCollapsed(!sidebarCollapsed)}

            onToggleMobileSidebar={() => setMobileSidebarOpen(true)}

            onOpenQuickAdd={handleOpenQuickAdd}

            onSelectApplication={onSelectApplication}

            onLogout={onLogout}

          />



          {/* Page Body */}

          <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 pb-20 sm:pb-8">

            <div className="w-full max-w-[1920px] mx-auto space-y-6">

              {children}

            </div>

          </main>

        </div>

      </div>



      {/* Phone Bottom Navigation Bar */}

      <BottomNav

        currentRoute={currentRoute}

        onNavigate={onNavigate}

        onOpenAdd={handleOpenQuickAdd}

        role={user?.role}

      />



      {/* Global Modals */}

      {showDevSimulator && (
        <React.Suspense fallback={null}>
          <DemoJourneyModal
            isOpen={journeyModalOpen}
            onClose={() => setJourneyModalOpen(false)}
            onNavigate={onNavigate}
            onOpenQuickAdd={handleOpenQuickAdd}
          />
        </React.Suspense>
      )}



      <QuickApplicationModal

        isOpen={isQuickAddOpen}

        onClose={handleCloseQuickAdd}

        onSuccessNavigate={(appId) => {

          handleCloseQuickAdd();

          onSelectApplication(appId);

        }}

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

        onReLogin={onLogout}

      />

    </div>

  );

};

