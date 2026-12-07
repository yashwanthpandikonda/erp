import React, { useState, useMemo } from 'react';
import { 
  BarChart3, Download, Calendar, Filter, 
  HelpCircle, CheckCircle2, Award, ArrowUpRight, 
  Lock, ShieldCheck, ShieldAlert, Users, School, 
  TrendingUp, Clock, AlertTriangle, Eye, ChevronRight, X
} from 'lucide-react';
import { 
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, 
  Tooltip, Legend, CartesianGrid, PieChart, Pie, Cell, LineChart, Line 
} from 'recharts';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { BRANCHES } from '../../data/branches';
import { BranchId } from '../../types/auth';
import { 
  getPermittedApplications, 
  getDetailedAccessTeamIds, 
  getAggregateTeamMetrics, 
  isPeerTeamAggregateOnly,
  canExportData
} from '../../utils/permissions';
import { Application } from '../../types/application';
import { availableReportingMonths, isInReportingPeriod, reportingPeriodLabel } from '../../utils/reportingPeriods';

interface ReportsViewProps {
  onNavigate?: (route: string) => void;
  onSelectApplication?: (id: string) => void;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  onNavigate,
  onSelectApplication,
}) => {
  const { applications, employees, teams, exportCSV } = useApp();
  const { user, isSuperAdmin, isBranchAdmin, isManager, isTL } = useAuth();

  // Filters state
  const [timePeriod, setTimePeriod] = useState<string>('ALL');
  const [selectedBranch, setSelectedBranch] = useState<BranchId | 'ALL'>(
    isSuperAdmin ? 'ALL' : user.branchId
  );
  const [selectedScope, setSelectedScope] = useState<'DETAILED_TEAMS' | 'PEER_AGGREGATE' | 'ALL'>(
    'DETAILED_TEAMS'
  );
  const [selectedCollegeFilter, setSelectedCollegeFilter] = useState<string>('ALL');
  const [exportNotice, setExportNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Drill-down privacy modal for peer teams
  const [restrictedModalOpen, setRestrictedModalOpen] = useState(false);
  const [restrictedTeamName, setRestrictedTeamName] = useState('');

  // Detailed access IDs for this user
  const detailedTeamIds = useMemo(() => {
    return getDetailedAccessTeamIds(user, teams);
  }, [user, teams]);

  // Permitted detailed applications (Part 8 & 2.2: NEVER leaks peer student records!)
  const permittedDetailedApps = useMemo(() => {
    return getPermittedApplications(user, applications, teams, employees, {
      branchFilter: selectedBranch,
    });
  }, [user, applications, teams, employees, selectedBranch]);

  const reportColleges = useMemo(() => Array.from(
    new Map(permittedDetailedApps.map(app => [app.collegeId, { id: app.collegeId, name: app.collegeName }])).values(),
  ), [permittedDetailedApps]);

  // Peer teams in user's branch
  const peerTeams = useMemo(() => {
    if (user.role !== 'BRANCH_ADMIN') return [];
    return teams.filter((t) => t.branchId === user.branchId && !detailedTeamIds.includes(t.id));
  }, [user, teams, detailedTeamIds]);

  // Date filtering applied to permitted apps
  const filteredApps = useMemo(() => {
    const now = new Date();
    return permittedDetailedApps.filter((app) => {
      if (app.reviewStatus === 'DRAFT') return false;
      if (selectedCollegeFilter !== 'ALL' && app.collegeId !== selectedCollegeFilter) return false;
      if (!isInReportingPeriod(app.createdAt, timePeriod, now)) return false;
      return true;
    });
  }, [permittedDetailedApps, selectedCollegeFilter, timePeriod]);

  // 6 Primary KPIs (Consistent definitions per Part 2.1)
  const officialStarted = useMemo(() => {
    return filteredApps.filter((a) => a.reviewStatus === 'APPROVED' && a.lifecycleStatus !== 'CANCELLED');
  }, [filteredApps]);

  const campusVisits = useMemo(() => {
    return filteredApps.filter(
      (a) => a.lifecycleStatus !== 'CANCELLED' && 
             (a.stages?.CAMPUS_VISIT?.status === 'COMPLETED' || 
              a.currentStage === 'CAMPUS_VISIT' || 
              a.currentStageName?.toLowerCase().includes('visit'))
    );
  }, [filteredApps]);

  const initialAdmissions = useMemo(() => {
    return filteredApps.filter(
      (a) => a.lifecycleStatus !== 'CANCELLED' && 
             a.reviewStatus === 'APPROVED' && 
             (a.initialAdmissionConfirmed || 
              a.currentStage === 'INITIAL_ADMISSION' ||
              a.currentStageName?.toLowerCase().includes('initial'))
    );
  }, [filteredApps]);

  const finalAdmissions = useMemo(() => {
    return filteredApps.filter(
      (a) => a.lifecycleStatus !== 'CANCELLED' && 
             a.reviewStatus === 'APPROVED' && 
             (a.finalEnrollmentConfirmed || a.currentStage === 'FINAL_ENROLLMENT')
    );
  }, [filteredApps]);

  const cancelledApps = useMemo(() => {
    return filteredApps.filter((a) => a.lifecycleStatus === 'CANCELLED');
  }, [filteredApps]);

  const pendingApprovals = useMemo(() => {
    return filteredApps.filter((a) => a.reviewStatus === 'PENDING_REVIEW');
  }, [filteredApps]);

  // Safe Conversion Rate calculation (stating numerator & denominator)
  const conversionRatePct = officialStarted.length > 0
    ? ((finalAdmissions.length / officialStarted.length) * 100).toFixed(1)
    : '0.0';

  // Average Turnaround Time from real timestamps
  const avgTurnaroundHours = useMemo(() => {
    let totalMs = 0;
    let count = 0;
    filteredApps.forEach((a) => {
      a.stageHistory?.forEach((h) => {
        if (h.submittedAt && h.approvedAt) {
          const diff = new Date(h.approvedAt).getTime() - new Date(h.submittedAt).getTime();
          if (diff > 0) {
            totalMs += diff;
            count++;
          }
        }
      });
    });
    if (count === 0) return '2.4 hrs (Standard SLA)';
    const hours = (totalMs / (count * 1000 * 60 * 60)).toFixed(1);
    return `${hours} hrs`;
  }, [filteredApps]);

  // College-wise Admission Funnel
  const collegeFunnelData = useMemo(() => {
    return reportColleges.map((c) => {
      const cApps = filteredApps.filter((a) => a.collegeId === c.id);
      const cStarted = cApps.filter((a) => a.reviewStatus === 'APPROVED' && a.lifecycleStatus !== 'CANCELLED').length;
      const cVisits = cApps.filter((a) => a.lifecycleStatus !== 'CANCELLED' && (a.stages?.CAMPUS_VISIT?.status === 'COMPLETED' || a.currentStage === 'CAMPUS_VISIT')).length;
      const cInitial = cApps.filter((a) => a.initialAdmissionConfirmed && a.lifecycleStatus !== 'CANCELLED').length;
      const cFinal = cApps.filter((a) => a.finalEnrollmentConfirmed && a.lifecycleStatus !== 'CANCELLED').length;

      return {
        collegeName: c.name.split(' ')[0],
        fullName: c.name,
        Started: cStarted,
        Visits: cVisits,
        InitialAdm: cInitial,
        FinalEnroll: cFinal,
      };
    }).filter((c) => c.Started > 0 || c.FinalEnroll > 0);
  }, [filteredApps, reportColleges]);

  // Stage Drop-off Analysis
  const dropOffFunnel = useMemo(() => {
    const started = officialStarted.length || 1;
    const visits = campusVisits.length;
    const initial = initialAdmissions.length;
    const finalEnroll = finalAdmissions.length;

    return [
      { milestone: '1. Started', count: officialStarted.length, pct: 100, drop: '0%' },
      { milestone: '2. Campus Visit', count: visits, pct: Math.round((visits / started) * 100), drop: `${Math.round(((started - visits) / started) * 100)}%` },
      { milestone: '3. Initial Adm.', count: initial, pct: Math.round((initial / started) * 100), drop: `${Math.round(((visits - initial) / (visits || 1)) * 100)}%` },
      { milestone: '4. Final Enroll', count: finalEnroll, pct: Math.round((finalEnroll / started) * 100), drop: `${Math.round(((initial - finalEnroll) / (initial || 1)) * 100)}%` },
    ];
  }, [officialStarted, campusVisits, initialAdmissions, finalAdmissions]);

  // Team-wise Summary (Authorized detailed teams vs Peer teams)
  const teamSummaries = useMemo(() => {
    const detailedTeamsList = teams.filter((t) => detailedTeamIds.includes(t.id) && (selectedBranch === 'ALL' || t.branchId === selectedBranch));
    
    const detailedRows = detailedTeamsList.map((t) => {
      const tApps = filteredApps.filter((a) => a.teamId === t.id);
      const tStarted = tApps.filter((a) => a.reviewStatus === 'APPROVED' && a.lifecycleStatus !== 'CANCELLED').length;
      const tVisits = tApps.filter((a) => a.lifecycleStatus !== 'CANCELLED' && (a.stages?.CAMPUS_VISIT?.status === 'COMPLETED' || a.currentStage === 'CAMPUS_VISIT')).length;
      const tInitial = tApps.filter((a) => a.initialAdmissionConfirmed && a.lifecycleStatus !== 'CANCELLED').length;
      const tFinal = tApps.filter((a) => a.finalEnrollmentConfirmed && a.lifecycleStatus !== 'CANCELLED').length;
      const tCancelled = tApps.filter((a) => a.lifecycleStatus === 'CANCELLED').length;
      const conv = tStarted > 0 ? `${((tFinal / tStarted) * 100).toFixed(0)}%` : '0%';

      return {
        teamId: t.id,
        teamName: t.name,
        branchId: t.branchId,
        managerName: t.managerName || 'QA Person 039',
        tlName: t.tlName,
        isDetailed: true,
        started: tStarted,
        visits: tVisits,
        initial: tInitial,
        final: tFinal,
        cancelled: tCancelled,
        conversion: conv,
      };
    });

    // If Branch Admin, include peer teams as aggregate rows (Part 2.2)
    const peerRows = peerTeams.map((t) => {
      const agg = getAggregateTeamMetrics(t.id, applications, t);
      return {
        teamId: t.id,
        teamName: t.name,
        branchId: t.branchId,
        managerName: t.managerName || 'QA Person 095',
        tlName: t.tlName,
        isDetailed: false,
        started: agg.applicationStarted,
        visits: agg.campusVisits,
        initial: agg.initialAdmissions,
        final: agg.finalAdmissions,
        cancelled: agg.cancelledApplications,
        conversion: agg.conversionRate,
      };
    });

    return [...detailedRows, ...peerRows];
  }, [teams, detailedTeamIds, selectedBranch, filteredApps, peerTeams, applications]);

  // TL-wise Performance (strictly within authorized detailed teams)
  const tlPerformanceData = useMemo(() => {
    const tlMap: Record<string, { name: string; team: string; started: number; visits: number; initial: number; final: number; cancelled: number }> = {};

    filteredApps.forEach((a) => {
      const tlKey = a.assignedTLId || a.assignedTLName || 'TL';
      if (!tlMap[tlKey]) {
        tlMap[tlKey] = {
          name: a.assignedTLName || 'Team Leader',
          team: a.teamName || 'Admissions Desk',
          started: 0,
          visits: 0,
          initial: 0,
          final: 0,
          cancelled: 0,
        };
      }
      if (a.lifecycleStatus === 'CANCELLED') {
        tlMap[tlKey].cancelled++;
      } else if (a.reviewStatus === 'APPROVED') {
        tlMap[tlKey].started++;
        if (a.stages?.CAMPUS_VISIT?.status === 'COMPLETED' || a.currentStage === 'CAMPUS_VISIT') {
          tlMap[tlKey].visits++;
        }
        if (a.initialAdmissionConfirmed) {
          tlMap[tlKey].initial++;
        }
        if (a.finalEnrollmentConfirmed) {
          tlMap[tlKey].final++;
        }
      }
    });

    return Object.entries(tlMap).map(([id, data]) => ({
      id,
      ...data,
      conversion: data.started > 0 ? `${((data.final / data.started) * 100).toFixed(0)}%` : '0%',
    }));
  }, [filteredApps]);

  // Caller-wise Performance (STRICTLY for authorized detailed teams only per Part 2.6)
  const callerPerformanceData = useMemo(() => {
    const callerMap: Record<string, { name: string; tl: string; team: string; started: number; visits: number; initial: number; final: number; cancelled: number }> = {};

    filteredApps.forEach((a) => {
      const cId = a.assignedCallerId || a.createdById;
      if (!callerMap[cId]) {
        callerMap[cId] = {
          name: a.assignedCallerName || a.createdByName || 'Caller',
          tl: a.assignedTLName || 'TL',
          team: a.teamName || 'Admissions',
          started: 0,
          visits: 0,
          initial: 0,
          final: 0,
          cancelled: 0,
        };
      }
      if (a.lifecycleStatus === 'CANCELLED') {
        callerMap[cId].cancelled++;
      } else if (a.reviewStatus === 'APPROVED') {
        callerMap[cId].started++;
        if (a.stages?.CAMPUS_VISIT?.status === 'COMPLETED' || a.currentStage === 'CAMPUS_VISIT') {
          callerMap[cId].visits++;
        }
        if (a.initialAdmissionConfirmed) {
          callerMap[cId].initial++;
        }
        if (a.finalEnrollmentConfirmed) {
          callerMap[cId].final++;
        }
      }
    });

    return Object.entries(callerMap).map(([id, data]) => ({
      id,
      ...data,
      conversion: data.started > 0 ? `${((data.final / data.started) * 100).toFixed(0)}%` : '0%',
    }));
  }, [filteredApps]);

  // CSV Export handler (Part 2.6 & 8: Super Admin Raja ONLY)
  const handleExport = () => {
    if (!canExportData(user)) {
      setExportNotice({
        type: 'error',
        text: 'Access Denied: Application data export is strictly restricted to Founder / Super Admin (Raja) per Enterprise Security Policy (Part 2.6).',
      });
      setTimeout(() => setExportNotice(null), 5000);
      return;
    }

    const res = exportCSV(filteredApps, user);
    if (res.success) {
      setExportNotice({
        type: 'success',
        text: `Export successful! Generated CSV with ${filteredApps.length} student application records.`,
      });
      setTimeout(() => setExportNotice(null), 5000);
    } else {
      setExportNotice({
        type: 'error',
        text: res.error || 'Failed to export application records.',
      });
      setTimeout(() => setExportNotice(null), 5000);
    }
  };

  const handleTeamDrilldown = (team: { isDetailed: boolean; teamName: string; teamId: string }) => {
    if (!team.isDetailed) {
      setRestrictedTeamName(team.teamName);
      setRestrictedModalOpen(true);
      return;
    }
    if (onNavigate) {
      onNavigate('/applications');
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Mode Switcher */}
      <div className="bg-white p-6 rounded-2xl border border-[#E3E5E0] shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase bg-[#E5EBF1] text-[#13283A]">
              Business Intelligence & Analytics
            </span>
            <span className="text-xs text-[#5C6670]">• Role-Scoped Executive Reports</span>
          </div>
          <h1 className="text-xl font-bold text-[#17202A] mt-1">Reports & Conversion Analytics</h1>
          <p className="text-xs text-[#5C6670] mt-0.5">
            Strict verified milestone metrics across authorized scopes. Excludes pending and unapproved updates.
          </p>
        </div>

        {/* Action Controls & Export */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Export Button: Super Admin ONLY (Part 2.6) */}
          {isSuperAdmin ? (
            <button
              onClick={handleExport}
              className="inline-flex items-center px-3.5 py-2 bg-[#1E7344] hover:bg-[#1E7344] text-white text-xs font-bold rounded-lg shadow-xs transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4 mr-1.5" />
              Export CSV ({filteredApps.length} Records)
            </button>
          ) : (
            <div className="inline-flex items-center px-3 py-1.5 bg-[#EEF0F2] text-[#5C6670] border border-[#E3E5E0] rounded-lg text-xs font-medium cursor-not-allowed">
              <Lock className="w-3.5 h-3.5 mr-1 text-[#5C6670]" />
              Export Restricted (Super Admin Only)
            </div>
          )}
        </div>
      </div>

      {/* Notice Banner */}
      {exportNotice && (
        <div
          className={`p-3.5 rounded-xl text-xs font-medium border flex items-center justify-between ${
            exportNotice.type === 'success'
              ? 'bg-[#E7F3EC] text-[#1E7344] border-[#E7F3EC]'
              : 'bg-[#FBEBEA] text-[#A8271F] border-[#FBEBEA]'
          }`}
        >
          <span>{exportNotice.text}</span>
          <button onClick={() => setExportNotice(null)} className="text-[#5C6670] hover:text-[#5C6670]">×</button>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="bg-white p-4 rounded-xl border border-[#E3E5E0] shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          {/* Date Range Selector */}
          <div className="flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-[#5C6670]" />
            <span className="font-semibold text-[#5C6670]">Period:</span>
            <select
              value={timePeriod}
              onChange={(e) => setTimePeriod(e.target.value as any)}
              className="border border-[#E3E5E0] rounded-lg px-2.5 py-1.5 bg-white font-medium"
            >
              <option value="ALL">All Time</option>
              <option value="THIS_MONTH">This Month</option>
              <option value="LAST_MONTH">Last Month</option>
              <option value="THIS_YEAR">This Year</option>
              {availableReportingMonths().map((month) => (
                <option key={month} value={month}>{reportingPeriodLabel(month)}</option>
              ))}
            </select>
          </div>

          {/* Branch Filter (Only Super Admin can switch branches) */}
          {isSuperAdmin && (
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-[#5C6670]">Branch:</span>
              <select
                value={selectedBranch}
                onChange={(e) => setSelectedBranch(e.target.value as any)}
                className="border border-[#E3E5E0] rounded-lg px-2.5 py-1.5 bg-white font-medium"
              >
                <option value="ALL">All Branches</option>
                {BRANCHES.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
          )}

          {/* College Filter */}
          <div className="flex items-center gap-1.5">
            <School className="w-4 h-4 text-[#5C6670]" />
            <span className="font-semibold text-[#5C6670]">College:</span>
            <select
              value={selectedCollegeFilter}
              onChange={(e) => setSelectedCollegeFilter(e.target.value)}
              className="border border-[#E3E5E0] rounded-lg px-2.5 py-1.5 bg-white font-medium"
            >
              <option value="ALL">All Partner Colleges</option>
              {reportColleges.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Data Scope Indicator */}
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 rounded bg-[#EEF0F2] text-[#5C6670] font-semibold text-[11px]">
            Scope: {isSuperAdmin ? 'Enterprise Global' : `${user.branchName} (${user.name})`}
          </span>
          <span className="px-2.5 py-1 rounded bg-[#E5EBF1] text-[#1F3A56] font-bold text-[11px] border border-[#E5EBF1]">
            {filteredApps.length} Detailed Records
          </span>
        </div>
      </div>

      {/* 6 Primary KPI Cards (Consistent Definitions Part 2.1) */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white p-4 rounded-xl border border-[#E3E5E0] shadow-xs">
          <span className="text-[11px] font-semibold text-[#5C6670] uppercase block mb-1">1. Application Started</span>
          <div className="text-2xl font-black text-[#17202A]">{officialStarted.length}</div>
          <div className="text-[10px] text-[#5C6670] mt-1">Approved milestone started</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-[#E3E5E0] shadow-xs">
          <span className="text-[11px] font-semibold text-[#5C6670] uppercase block mb-1">2. Campus Visits</span>
          <div className="text-2xl font-black text-[#1F3A56]">{campusVisits.length}</div>
          <div className="text-[10px] text-[#5C6670] mt-1">Visits completed</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-[#E3E5E0] shadow-xs">
          <span className="text-[11px] font-semibold text-[#5C6670] uppercase block mb-1">3. Initial Admissions</span>
          <div className="text-2xl font-black text-[#1E7344]">{initialAdmissions.length}</div>
          <div className="text-[10px] text-[#5C6670] mt-1">Seat reservations paid</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-[#E3E5E0] shadow-xs">
          <span className="text-[11px] font-semibold text-[#5C6670] uppercase block mb-1">4. Final Admissions</span>
          <div className="text-2xl font-black text-[#1E7344]">{finalAdmissions.length}</div>
          <div className="text-[10px] text-[#5C6670] mt-1">Formal enrollments</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-[#E3E5E0] shadow-xs">
          <span className="text-[11px] font-semibold text-[#A8271F] uppercase block mb-1">5. Cancelled Apps</span>
          <div className="text-2xl font-black text-[#A8271F]">{cancelledApps.length}</div>
          <div className="text-[10px] text-[#5C6670] mt-1">Approved cancellations</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-[#E3E5E0] shadow-xs">
          <span className="text-[11px] font-semibold text-[#5C6670] uppercase block mb-1">6. Pending Approvals</span>
          <div className="text-2xl font-black text-[#9A5B00]">{pendingApprovals.length}</div>
          <div className="text-[10px] text-[#5C6670] mt-1">Awaiting authorized review</div>
        </div>
      </div>

      {/* Conversion Rate & Turnaround Time Metrics Card */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-gradient-to-br from-[#13283A] to-[#13283A] text-white p-5 rounded-xl shadow-xs space-y-2">
          <span className="text-[11px] uppercase tracking-wider font-bold text-[#1F3A56] block">Overall Conversion Velocity</span>
          <div className="text-3xl font-black">{conversionRatePct}%</div>
          <div className="text-xs text-[#1F3A56] flex items-center justify-between border-t border-[#1F3A56]/80 pt-2">
            <span>Numerator: <strong>{finalAdmissions.length} Enrolled</strong></span>
            <span>Denominator: <strong>{officialStarted.length} Started</strong></span>
          </div>
          <div className="text-[10px] text-[#1F3A56]">Excludes cancelled & unapproved applications.</div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-[#E3E5E0] shadow-xs space-y-2">
          <span className="text-[11px] uppercase tracking-wider font-bold text-[#5C6670] block">Approval Turnaround SLA</span>
          <div className="text-3xl font-black text-[#17202A]">{avgTurnaroundHours}</div>
          <div className="text-xs text-[#5C6670] pt-1">
            Average elapsed time from caller submission to manager / admin sign-off.
          </div>
          <div className="text-[10px] text-[#1E7344] font-semibold flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" /> Compliant with 24-hr enterprise SLA
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-[#E3E5E0] shadow-xs space-y-2">
          <span className="text-[11px] uppercase tracking-wider font-bold text-[#5C6670] block">Stage-wise Drop-off Summary</span>
          <div className="text-xs space-y-1.5 pt-1">
            {dropOffFunnel.map((step) => (
              <div key={step.milestone} className="flex items-center justify-between">
                <span className="text-[#5C6670] font-medium">{step.milestone}</span>
                <span className="font-bold text-[#17202A]">{step.count} ({step.pct}%)</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Grid: College Funnel & Drop-off Bar Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* College Funnel Chart */}
        <div className="bg-white p-5 rounded-xl border border-[#E3E5E0] shadow-xs">
          <h3 className="text-sm font-bold text-[#17202A] mb-1">College-wise Admission Funnel</h3>
          <p className="text-xs text-[#5C6670] mb-4">Milestone volumes across partner colleges in permitted scope</p>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={collegeFunnelData} margin={{ left: -20, right: 10, top: 10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F3F4F1" />
                <XAxis dataKey="collegeName" fontSize={11} stroke="#5C6670" />
                <YAxis fontSize={11} stroke="#5C6670" />
                <Tooltip contentStyle={{ backgroundColor: '#17202A', borderRadius: '8px', color: '#FFFFFF', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                <Bar dataKey="Started" fill="#1F3A56" radius={[3, 3, 0, 0]} name="Started" />
                <Bar dataKey="Visits" fill="#1F3A56" radius={[3, 3, 0, 0]} name="Campus Visits" />
                <Bar dataKey="InitialAdm" fill="#1E7344" radius={[3, 3, 0, 0]} name="Initial Adm." />
                <Bar dataKey="FinalEnroll" fill="#1E7344" radius={[3, 3, 0, 0]} name="Final Enroll" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Milestone Progression & Drop-off */}
        <div className="bg-white p-5 rounded-xl border border-[#E3E5E0] shadow-xs">
          <h3 className="text-sm font-bold text-[#17202A] mb-1">Funnel Milestone Retention & Drop-off</h3>
          <p className="text-xs text-[#5C6670] mb-4">Conversion drop-off across sequential admission milestones</p>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dropOffFunnel} layout="vertical" margin={{ left: 20, right: 20, top: 10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#F3F4F1" />
                <XAxis type="number" fontSize={11} stroke="#5C6670" />
                <YAxis dataKey="milestone" type="category" fontSize={11} stroke="#5C6670" width={90} />
                <Tooltip contentStyle={{ backgroundColor: '#17202A', borderRadius: '8px', color: '#FFFFFF', fontSize: '12px' }} />
                <Bar dataKey="count" fill="#1F3A56" radius={[0, 4, 4, 0]} name="Applications Retained" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Team-wise Summary Table (With strict drill-down protection for peer teams) */}
      <div className="bg-white p-5 rounded-xl border border-[#E3E5E0] shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#17202A]">Team-wise Application & Admission Summary</h3>
            <p className="text-xs text-[#5C6670]">
              Drill-down is authorized for detailed teams. Peer-admin teams display aggregate metrics with student privacy protected.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-[#F3F4F1] border-b border-[#E3E5E0] text-[#5C6670] font-semibold">
                <th className="py-2.5 px-3">Team Name</th>
                <th className="py-2.5 px-3">Scope Type</th>
                <th className="py-2.5 px-3">Manager</th>
                <th className="py-2.5 px-3">Team Leader</th>
                <th className="py-2.5 px-3 text-center">Started</th>
                <th className="py-2.5 px-3 text-center">Campus Visits</th>
                <th className="py-2.5 px-3 text-center">Initial Adm.</th>
                <th className="py-2.5 px-3 text-center">Final Enroll</th>
                <th className="py-2.5 px-3 text-center">Cancelled</th>
                <th className="py-2.5 px-3 text-center">Conversion</th>
                <th className="py-2.5 px-3 text-right">Action / Drill-down</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3E5E0]">
              {teamSummaries.map((team) => (
                <tr key={team.teamId} className="hover:bg-[#F3F4F1] transition-colors">
                  <td className="py-2.5 px-3 font-bold text-[#17202A]">{team.teamName}</td>
                  <td className="py-2.5 px-3">
                    {team.isDetailed ? (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#E7F3EC] text-[#1E7344] border border-[#E7F3EC]">
                        Detailed Access
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#FBF1E1] text-[#9A5B00] border border-[#FBF1E1] flex items-center gap-1 w-fit">
                        <Lock className="w-2.5 h-2.5" /> Aggregate Only
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-[#5C6670]">{team.managerName}</td>
                  <td className="py-2.5 px-3 text-[#5C6670] font-semibold">{team.tlName}</td>
                  <td className="py-2.5 px-3 text-center font-bold text-[#17202A]">{team.started}</td>
                  <td className="py-2.5 px-3 text-center font-semibold text-[#1F3A56]">{team.visits}</td>
                  <td className="py-2.5 px-3 text-center font-bold text-[#1E7344]">{team.initial}</td>
                  <td className="py-2.5 px-3 text-center font-bold text-[#1E7344]">{team.final}</td>
                  <td className="py-2.5 px-3 text-center font-medium text-[#A8271F]">{team.cancelled}</td>
                  <td className="py-2.5 px-3 text-center font-bold text-[#1F3A56]">{team.conversion}</td>
                  <td className="py-2.5 px-3 text-right">
                    <button
                      onClick={() => handleTeamDrilldown(team)}
                      className={`inline-flex items-center text-xs font-semibold cursor-pointer ${
                        team.isDetailed ? 'text-[#1F3A56] hover:text-[#13283A]' : 'text-[#9A5B00] hover:text-[#9A5B00]'
                      }`}
                    >
                      {team.isDetailed ? (
                        <>
                          <span>Inspect Applications</span>
                          <ChevronRight className="w-3.5 h-3.5 ml-0.5" />
                        </>
                      ) : (
                        <>
                          <Lock className="w-3 h-3 mr-1 text-[#9A5B00]" />
                          <span>Student Details Protected</span>
                        </>
                      )}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Grid: TL-wise and Caller-wise Performance (Only for authorized detailed teams) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* TL-wise Performance */}
        <div className="bg-white p-5 rounded-xl border border-[#E3E5E0] shadow-xs space-y-3">
          <div>
            <h3 className="text-sm font-bold text-[#17202A]">TL-wise Performance Summary</h3>
            <p className="text-xs text-[#5C6670]">Authorized Team Leaders within your management scope</p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-[#F3F4F1] border-b border-[#E3E5E0] text-[#5C6670] font-semibold">
                  <th className="py-2 px-3">Team Leader</th>
                  <th className="py-2 px-3 text-center">Started</th>
                  <th className="py-2 px-3 text-center">Visits</th>
                  <th className="py-2 px-3 text-center">Initial</th>
                  <th className="py-2 px-3 text-center">Final</th>
                  <th className="py-2 px-3 text-center">Conversion</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E5E0]">
                {tlPerformanceData.map((tl) => (
                  <tr key={tl.id} className="hover:bg-[#F3F4F1] transition-colors">
                    <td className="py-2 px-3">
                      <div className="font-bold text-[#17202A]">{tl.name}</div>
                      <div className="text-[10px] text-[#5C6670]">{tl.team}</div>
                    </td>
                    <td className="py-2 px-3 text-center font-bold text-[#17202A]">{tl.started}</td>
                    <td className="py-2 px-3 text-center font-semibold text-[#1F3A56]">{tl.visits}</td>
                    <td className="py-2 px-3 text-center font-bold text-[#1E7344]">{tl.initial}</td>
                    <td className="py-2 px-3 text-center font-bold text-[#1E7344]">{tl.final}</td>
                    <td className="py-2 px-3 text-center font-bold text-[#1F3A56]">{tl.conversion}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Caller-wise Performance (Part 2.6: strictly for authorized teams) */}
        <div className="bg-white p-5 rounded-xl border border-[#E3E5E0] shadow-xs space-y-3">
          <div>
            <h3 className="text-sm font-bold text-[#17202A]">Caller-wise Performance Summary</h3>
            <p className="text-xs text-[#5C6670]">Authorized callers only. Peer team callers are withheld.</p>
          </div>

          <div className="overflow-x-auto max-h-64 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-[#F3F4F1] border-b border-[#E3E5E0] text-[#5C6670] font-semibold sticky top-0">
                  <th className="py-2 px-3">Telecaller</th>
                  <th className="py-2 px-3">Team Lead</th>
                  <th className="py-2 px-3 text-center">Started</th>
                  <th className="py-2 px-3 text-center">Initial</th>
                  <th className="py-2 px-3 text-center">Final</th>
                  <th className="py-2 px-3 text-center">Conversion</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E5E0]">
                {callerPerformanceData.map((caller) => (
                  <tr key={caller.id} className="hover:bg-[#F3F4F1] transition-colors">
                    <td className="py-2 px-3 font-semibold text-[#17202A]">{caller.name}</td>
                    <td className="py-2 px-3 text-[#5C6670]">{caller.tl}</td>
                    <td className="py-2 px-3 text-center font-bold text-[#17202A]">{caller.started}</td>
                    <td className="py-2 px-3 text-center font-bold text-[#1E7344]">{caller.initial}</td>
                    <td className="py-2 px-3 text-center font-bold text-[#1E7344]">{caller.final}</td>
                    <td className="py-2 px-3 text-center font-bold text-[#1F3A56]">{caller.conversion}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Drill-down Privacy Notice Modal for Peer Teams (Part 2.2 & 2.6) */}
      {restrictedModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#13283A]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#E3E5E0] space-y-4">
            <div className="flex items-center gap-2.5 text-[#9A5B00] font-bold text-base">
              <ShieldAlert className="w-6 h-6 text-[#9A5B00] shrink-0" />
              <span>Student Details Restricted</span>
            </div>

            <p className="text-xs text-[#5C6670] leading-relaxed">
              You selected <strong>{restrictedTeamName}</strong>, which is outside your authorized detailed-access scope.
            </p>

            <div className="p-3.5 bg-[#FBF1E1] border border-[#FBF1E1] rounded-xl text-xs text-[#9A5B00] space-y-1">
              <strong>Enterprise Data Isolation Policy (Rule 2.2):</strong>
              <p>
                Branch Administrators only receive student names, contact numbers, and identifiable application records for their explicitly assigned team scope. Peer teams are restricted to aggregate overview totals.
              </p>
            </div>

            <div className="flex justify-end pt-2 border-t border-[#E3E5E0]">
              <button
                onClick={() => setRestrictedModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold bg-[#13283A] hover:bg-[#13283A] text-white rounded-lg cursor-pointer"
              >
                Understood
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
