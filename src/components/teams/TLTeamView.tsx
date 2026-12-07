import React, { useState, useMemo } from 'react';
import { 
  Users, Eye, CheckCircle2, Clock, 
  XCircle, ArrowRight, ShieldCheck, Phone,
  Building2, GraduationCap, Award, ExternalLink, X, Search
} from 'lucide-react';
import { useApp, normalizeCourse } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { Application } from '../../types/application';
import { Employee } from '../../types/team';
import { StatusBadge, ReviewBadge, StageBadge } from '../common/Badge';

interface TLTeamViewProps {
  onNavigate: (route: string) => void;
  onSelectApplication: (id: string) => void;
}

export const TLTeamView: React.FC<TLTeamViewProps> = ({
  onNavigate,
  onSelectApplication,
}) => {
  const { applications, employees, teams } = useApp();
  const { user } = useAuth();

  const [search, setSearch] = useState('');
  const [selectedCaller, setSelectedCaller] = useState<Employee | null>(null);
  const [callerAppsModalOpen, setCallerAppsModalOpen] = useState(false);

  // Find user's assigned team
  const myTeam = useMemo(() => {
    return teams.find((t) => t.tlId === user.id || t.id === user.teamId) || {
      id: '1',
      name: user.teamName || 'NIAT Admissions Team',
      branchId: user.branchId || '1',
      tlId: user.id,
      tlName: user.name,
      callerIds: [] as string[],
      collegeName: 'National Institute of Applied Technology',
      managerId: '3',
      managerName: 'QA Person 039',
    };
  }, [teams, user.id, user.teamId, user.teamName, user.branchId, user.name]);

  // TL's assigned callers ONLY (Part 4.2)
  const assignedCallers = useMemo(() => {
    return employees.filter(
      (e) => e.role === 'CALLER' && (e.tlId === user.id || myTeam.callerIds.includes(e.id))
    );
  }, [employees, user.id, myTeam.callerIds]);

  // Reporting Manager (Part 1 & 4.1)
  const reportingManager = useMemo(() => {
    const currentEmp = employees.find((e) => e.id === user.id);
    if (currentEmp?.managerId) {
      const mgr = employees.find((e) => e.id === currentEmp.managerId);
      if (mgr) return mgr.name;
    }
    if (myTeam.managerId) {
      const mgr = employees.find((e) => e.id === myTeam.managerId);
      if (mgr) return mgr.name;
    }
    const mgr = employees.find((e) => e.role === 'MANAGER' && e.branchId === user.branchId);
    return mgr?.name || myTeam.managerName || 'QA Person 039';
  }, [employees, user.id, user.branchId, myTeam]);

  // Filtered callers list
  const filteredCallers = useMemo(() => {
    if (!search.trim()) return assignedCallers;
    const q = search.toLowerCase().trim();
    return assignedCallers.filter(
      (c) => c.name.toLowerCase().includes(q) || c.phone.includes(q) || (c.email && c.email.toLowerCase().includes(q))
    );
  }, [assignedCallers, search]);

  // Compute metrics for each caller
  const callerMetrics = useMemo(() => {
    const map = new Map<string, {
      total: number;
      approved: number;
      initialAdmit: number;
      finalEnroll: number;
      pending: number;
      cancelled: number;
      apps: Application[];
    }>();

    assignedCallers.forEach((caller) => {
      const cApps = applications.filter((a) => a.assignedCallerId === caller.id || a.createdById === caller.id);
      const approved = cApps.filter((a) => a.reviewStatus === 'APPROVED' && a.lifecycleStatus !== 'CANCELLED');
      const initialAdmit = approved.filter((a) => a.initialAdmissionConfirmed || a.currentStage === 'INITIAL_ADMISSION').length;
      const finalEnroll = approved.filter((a) => a.finalEnrollmentConfirmed || a.currentStage === 'FINAL_ENROLLMENT').length;
      const pending = cApps.filter((a) => a.reviewStatus === 'PENDING_REVIEW').length;
      const cancelled = cApps.filter((a) => a.lifecycleStatus === 'CANCELLED').length;

      map.set(caller.id, {
        total: cApps.length,
        approved: approved.length,
        initialAdmit,
        finalEnroll,
        pending,
        cancelled,
        apps: cApps,
      });
    });

    return map;
  }, [assignedCallers, applications]);

  const handleOpenCallerApps = (caller: Employee) => {
    setSelectedCaller(caller);
    setCallerAppsModalOpen(true);
  };

  const selectedCallerApps = useMemo(() => {
    if (!selectedCaller) return [];
    return callerMetrics.get(selectedCaller.id)?.apps || [];
  }, [selectedCaller, callerMetrics]);

  return (
    <div className="space-y-6">
      {/* 1. Header Banner */}
      <div className="bg-white p-6 rounded-2xl border border-[#E3E5E0] shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#E5EBF1] text-[#1F3A56]">
              Team Roster & Telecaller Supervision
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#E7F3EC] text-[#1E7344] border border-[#E7F3EC]">
              <ShieldCheck className="w-3.5 h-3.5" />
              Assigned College: {myTeam.collegeName || 'University Partner'}
            </span>
          </div>

          <h1 className="text-xl font-bold text-[#17202A] mt-1.5 flex items-center gap-2">
            <span>{user.name}’s Assigned Team</span>
            <span className="text-xs font-normal text-[#5C6670] font-mono">({myTeam.name})</span>
          </h1>

          <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-[#5C6670]">
            <span className="font-semibold text-[#17202A]">Role: Team Leader</span>
            <span>·</span>
            <span>Branch: <strong className="text-[#17202A]">{user.branchName}</strong></span>
            <span>·</span>
            <span>Reporting Manager: <strong className="text-[#1F3A56]">{reportingManager}</strong></span>
            <span>·</span>
            <span>Active Assigned Callers: <strong className="text-[#1E7344]">{assignedCallers.length}</strong></span>
          </div>

          <p className="text-xs text-[#5C6670] mt-1">
            Displaying only callers reporting directly to your supervision scope. Team reassignments are managed by authorized Branch Administrators.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => onNavigate('/applications')}
            className="inline-flex items-center px-4 py-2 bg-[#1F3A56] hover:bg-[#13283A] text-white text-xs font-semibold rounded-xl shadow-xs transition-colors cursor-pointer"
          >
            <Eye className="w-4 h-4 mr-1.5" />
            <span>View All Team Applications</span>
          </button>
        </div>
      </div>

      {/* 2. Search & Overview Summary */}
      <div className="bg-white p-4 rounded-xl border border-[#E3E5E0] shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#5C6670]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search assigned callers by name, phone, or email..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-[#E3E5E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F3A56]/20 focus:border-[#1F3A56]"
          />
        </div>

        <div className="text-xs text-[#5C6670] flex items-center gap-4">
          <span>Showing <strong>{filteredCallers.length}</strong> of <strong>{assignedCallers.length}</strong> callers</span>
          <span className="text-[#5C6670]">|</span>
          <span className="text-[#1E7344] font-medium">All assigned to {myTeam.collegeName}</span>
        </div>
      </div>

      {/* 3. Callers Roster Table (Part 4.2) */}
      <div className="bg-white rounded-xl border border-[#E3E5E0] shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E3E5E0] bg-[#F3F4F1] text-[#5C6670] font-semibold">
                <th className="py-3.5 px-4">Caller Name & Contact</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Assigned Team / College</th>
                <th className="py-3.5 px-3 text-center">Approved Apps</th>
                <th className="py-3.5 px-3 text-center text-[#1E7344]">Initial Admits</th>
                <th className="py-3.5 px-3 text-center text-[#1E7344]">Final Enrollments</th>
                <th className="py-3.5 px-3 text-center text-[#9A5B00]">Pending Reviews</th>
                <th className="py-3.5 px-3 text-center text-[#A8271F]">Cancelled</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3E5E0]">
              {filteredCallers.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-[#5C6670]">
                    No assigned callers match your search criteria.
                  </td>
                </tr>
              ) : (
                filteredCallers.map((caller) => {
                  const metrics = callerMetrics.get(caller.id) || {
                    total: 0,
                    approved: 0,
                    initialAdmit: 0,
                    finalEnroll: 0,
                    pending: 0,
                    cancelled: 0,
                    apps: [],
                  };

                  return (
                    <tr key={caller.id} className="hover:bg-[#F3F4F1]/80 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-[#17202A]">{caller.name}</div>
                        <div className="text-[11px] text-[#5C6670] font-mono flex items-center gap-1.5 mt-0.5">
                          <Phone className="w-3 h-3 text-[#5C6670]" />
                          <span>+91 {caller.phone}</span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          caller.active ? 'bg-[#E7F3EC] text-[#1E7344]' : 'bg-[#EEF0F2] text-[#5C6670]'
                        }`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${caller.active ? 'bg-[#1E7344]' : 'bg-[#F3F4F1]'}`} />
                          {caller.active ? 'Active' : 'Inactive'}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-[#17202A]">{myTeam.name}</div>
                        <div className="text-[11px] text-[#1F3A56] font-medium">{myTeam.collegeName}</div>
                      </td>

                      <td className="py-3.5 px-3 text-center font-bold text-[#17202A]">
                        {metrics.approved}
                      </td>

                      <td className="py-3.5 px-3 text-center font-bold text-[#1E7344]">
                        {metrics.initialAdmit}
                      </td>

                      <td className="py-3.5 px-3 text-center font-bold text-[#1E7344]">
                        {metrics.finalEnroll}
                      </td>

                      <td className="py-3.5 px-3 text-center font-bold text-[#9A5B00]">
                        {metrics.pending}
                      </td>

                      <td className="py-3.5 px-3 text-center font-semibold text-[#A8271F]">
                        {metrics.cancelled}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <button
                          onClick={() => handleOpenCallerApps(caller)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#EEF0F2] hover:bg-[#E5EBF1] text-[#5C6670] hover:text-[#1F3A56] font-semibold rounded-lg text-xs transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Inspect ({metrics.total})</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. Caller Applications Drill-down Modal (Part 4.2) */}
      {callerAppsModalOpen && selectedCaller && (
        <div className="fixed inset-0 z-50 bg-[#13283A]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E3E5E0] shadow-xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="p-5 border-b border-[#E3E5E0] flex items-center justify-between bg-[#F3F4F1]/70">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#E5EBF1] text-[#1F3A56]">
                    Caller Applications Drill-down
                  </span>
                  <span className="text-xs text-[#5C6670] font-mono">{selectedCaller.id}</span>
                </div>
                <h3 className="text-base font-bold text-[#17202A] mt-1">
                  {selectedCaller.name}’s Student Records
                </h3>
                <p className="text-xs text-[#5C6670]">
                  Showing {selectedCallerApps.length} student application(s) handled by this counsellor.
                </p>
              </div>

              <button
                onClick={() => setCallerAppsModalOpen(false)}
                className="p-1.5 rounded-lg text-[#5C6670] hover:text-[#5C6670] hover:bg-[#EEF0F2] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Content: Table */}
            <div className="p-5 overflow-y-auto flex-1">
              {selectedCallerApps.length === 0 ? (
                <div className="py-12 text-center text-[#5C6670] text-xs">
                  This caller currently has no registered student applications.
                </div>
              ) : (
                <div className="divide-y divide-[#E3E5E0] border border-[#E3E5E0] rounded-xl overflow-hidden">
                  {selectedCallerApps.map((app) => (
                    <div
                      key={app.id}
                      onClick={() => {
                        setCallerAppsModalOpen(false);
                        onSelectApplication(app.id);
                      }}
                      className="p-3.5 hover:bg-[#E5EBF1]/50 transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-bold text-[#1F3A56]">{app.id}</span>
                          <span className="font-bold text-xs text-[#17202A]">{app.studentName}</span>
                          <span className="text-[11px] text-[#5C6670] font-mono">+91 {app.studentPhone}</span>
                          <ReviewBadge status={app.reviewStatus} />
                          <StatusBadge status={app.lifecycleStatus} />
                        </div>
                        <div className="text-[11px] text-[#5C6670]">
                          {app.collegeName} • {normalizeCourse(app.courseOfInterest)} • Stage: <strong className="text-[#17202A]">{app.currentStageName || app.currentStage}</strong>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-xs font-semibold text-[#1F3A56] hover:text-[#13283A] flex items-center gap-1">
                          <span>View Detail</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-[#E3E5E0] bg-[#F3F4F1] flex items-center justify-between text-xs">
              <span className="text-[#5C6670]">
                Supervised under {myTeam.name}
              </span>
              <button
                onClick={() => setCallerAppsModalOpen(false)}
                className="px-4 py-2 bg-[#13283A] hover:bg-[#13283A] text-white font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
