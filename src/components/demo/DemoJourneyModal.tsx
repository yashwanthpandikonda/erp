import React from 'react';
import { Play, CheckCircle2, Shield, Users, FileText, Ban, BarChart3, ArrowRight, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface DemoJourneyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (route: string) => void;
  onOpenQuickAdd: () => void;
}

export const DemoJourneyModal: React.FC<DemoJourneyModalProps> = ({
  isOpen,
  onClose,
  onNavigate,
  onOpenQuickAdd,
}) => {
  const { switchUser } = useAuth();

  if (!isOpen) return null;

  const journeys = [
    {
      id: 'A',
      title: 'Journey A: Caller Creates an Application',
      description: 'Log in as Caller Anil Kumar, click Quick Add Application, submit for review, confirm it is marked PENDING_REVIEW and not counted in official totals yet.',
      targetRole: 'USR-CALLER-01',
      roleName: 'Anil Kumar (Caller - HYD)',
      icon: <FileText className="w-5 h-5 text-[#1F3A56]" />,
      actionText: 'Start Journey A',
      run: () => {
        switchUser?.('USR-CALLER-01');
        onNavigate('/overview');
        onClose();
        setTimeout(() => {
          onOpenQuickAdd();
        }, 300);
      },
    },
    {
      id: 'B',
      title: 'Journey B: Manager Approves Application',
      description: 'Switch to Manager Madhu. Open Review & Approvals, inspect pending application for Harika Chowdary (APP-2026-003), approve it, and observe official Application Started totals increase.',
      targetRole: 'USR-MGR-MADHU',
      roleName: 'Madhu (Manager - HYD)',
      icon: <CheckCircle2 className="w-5 h-5 text-[#1E7344]" />,
      actionText: 'Start Journey B',
      run: () => {
        switchUser?.('USR-MGR-MADHU');
        onNavigate('/approvals');
        onClose();
      },
    },
    {
      id: 'C',
      title: 'Journey C: Change Request on Approved App',
      description: 'Open approved app APP-2026-001 (Sai Praneeth Varma). Review pending change request CR-2026-001 (Course change to AI & DS) with before/after diff highlighting.',
      targetRole: 'USR-MGR-MADHU',
      roleName: 'Madhu (Manager - HYD)',
      icon: <Play className="w-5 h-5 text-[#1F3A56]" />,
      actionText: 'Start Journey C',
      run: () => {
        switchUser?.('USR-MGR-MADHU');
        onNavigate('/applications/APP-2026-001');
        onClose();
      },
    },
    {
      id: 'D',
      title: 'Journey D: Rejected Update & Resubmission',
      description: 'Inspect rejected application APP-2026-004 (Tarun Tej Gollapudi). See the mandatory rejection reason. Edit and resubmit while preserving history.',
      targetRole: 'USR-CALLER-01',
      roleName: 'Anil Kumar (Caller - HYD)',
      icon: <Ban className="w-5 h-5 text-[#A8271F]" />,
      actionText: 'Start Journey D',
      run: () => {
        switchUser?.('USR-CALLER-01');
        onNavigate('/applications/APP-2026-004');
        onClose();
      },
    },
    {
      id: 'E',
      title: 'Journey E: Duplicate Application Prevention',
      description: 'Attempt to create an application for student Sai Praneeth (7009100099) at GITAM University. See the immediate duplicate blocking warning with direct link to APP-2026-001. Then see that applying to another college (e.g. Anurag) is allowed!',
      targetRole: 'USR-CALLER-01',
      roleName: 'Anil Kumar (Caller - HYD)',
      icon: <Shield className="w-5 h-5 text-[#9A5B00]" />,
      actionText: 'Test Duplicate Check',
      run: () => {
        switchUser?.('USR-CALLER-01');
        onNavigate('/applications');
        onClose();
        setTimeout(() => {
          onOpenQuickAdd();
        }, 300);
      },
    },
    {
      id: 'F',
      title: 'Journey F: Strict Branch Data Isolation',
      description: 'Verify Hyderabad Branch Admin (Priya) sees only HYD records. Then switch to Vijayawada Manager (Manoj Kumar) and attempt to inspect Hyderabad student records — confirming Access Denied boundary.',
      targetRole: 'USR-MGR-BZA',
      roleName: 'Manoj Kumar (Manager - BZA)',
      icon: <Users className="w-5 h-5 text-[#1F3A56]" />,
      actionText: 'Test Branch Isolation',
      run: () => {
        switchUser?.('USR-MGR-BZA');
        onNavigate('/applications/APP-2026-001'); // Direct access to HYD record while BZA
        onClose();
      },
    },
    {
      id: 'G',
      title: 'Journey G: Super Admin Cohort Reports & CSV Export',
      description: 'Switch to Super Admin Raja. Explore Calendar-Period view vs Application-Cohort conversion. Drill down and export the real filtered dataset to CSV (exclusive to Super Admin).',
      targetRole: 'USR-SA-01',
      roleName: 'Raja (Super Admin)',
      icon: <BarChart3 className="w-5 h-5 text-[#1F3A56]" />,
      actionText: 'Start Journey G',
      run: () => {
        switchUser?.('USR-SA-01');
        onNavigate('/reports');
        onClose();
      },
    },
    {
      id: 'H',
      title: 'Journey H: Employee Transfer & History Preservation',
      description: 'As Super Admin or Branch Admin, reassign an employee to a new branch/team. Observe that existing application creator ownership and past audit history are strictly preserved!',
      targetRole: 'USR-SA-01',
      roleName: 'Raja (Super Admin)',
      icon: <Users className="w-5 h-5 text-[#1E7344]" />,
      actionText: 'Start Journey H',
      run: () => {
        switchUser?.('USR-SA-01');
        onNavigate('/teams');
        onClose();
      },
    },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-[#13283A]/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-4xl max-h-[85vh] rounded-2xl shadow-2xl border border-[#E3E5E0] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-[#13283A] text-white flex items-center justify-between border-b border-white/10">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded text-[11px] font-bold tracking-wide uppercase bg-[#1F3A56] text-white">
                Interactive Validation
              </span>
              <h2 className="text-lg font-bold">Guided Demo Journeys (A – H)</h2>
            </div>
            <p className="text-xs text-[#5C6670] mt-1">
              Test every major workflow and business constraint in 1-click. Persona and context switch automatically.
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-[#5C6670] hover:text-white p-1.5 rounded-lg hover:bg-[#13283A] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content list */}
        <div className="p-6 overflow-y-auto space-y-3 divide-y divide-[#E3E5E0]">
          {journeys.map((j) => (
            <div key={j.id} className="pt-3 first:pt-0 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3 flex-1">
                <div className="w-10 h-10 rounded-xl bg-[#F3F4F1] border border-[#E3E5E0] flex items-center justify-center shrink-0 mt-0.5">
                  {j.icon}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-[#17202A]">{j.title}</h3>
                    <span className="text-[11px] font-medium text-[#5C6670] bg-[#EEF0F2] px-2 py-0.5 rounded">
                      Role: {j.roleName}
                    </span>
                  </div>
                  <p className="text-xs text-[#5C6670] mt-1 leading-relaxed">{j.description}</p>
                </div>
              </div>

              <button
                onClick={j.run}
                className="shrink-0 inline-flex items-center px-3.5 py-1.5 bg-[#1F3A56] hover:bg-[#13283A] text-white text-xs font-semibold rounded-lg shadow-xs hover:shadow transition-all group"
              >
                <span>{j.actionText}</span>
                <ArrowRight className="w-3.5 h-3.5 ml-1.5 group-hover:translate-x-0.5 transition-transform" />
              </button>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-[#F3F4F1] border-t border-[#E3E5E0] flex items-center justify-between text-xs text-[#5C6670]">
          <span>Callers ERP Prototype Suite</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-[#E3E5E0] text-[#5C6670] hover:bg-[#EEF0F2] font-medium"
          >
            Close Guide
          </button>
        </div>
      </div>
    </div>
  );
};
