import React, { useState, useMemo } from 'react';
import { 
  Users, TrendingUp, Award, CheckCircle2, 
  Clock, XCircle, ArrowRight, ShieldCheck, 
  Calendar, Building2, Filter, Eye, ChevronRight, X,
  Search, ChevronLeft
} from 'lucide-react';
import { useApp, normalizeCourse } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { Application } from '../../types/application';
import { Employee, Team } from '../../types/team';
import { StatusBadge, ReviewBadge, StageBadge } from '../common/Badge';
import { getDetailedAccessTeamIds, getPermittedApplications } from '../../utils/permissions';
import { isInReportingPeriod } from '../../utils/reportingPeriods';

interface ManagerTeamPerformanceViewProps {
  onNavigate: (route: string) => void;
  onSelectApplication: (id: string) => void;
}

export const ManagerTeamPerformanceView: React.FC<ManagerTeamPerformanceViewProps> = ({
  onNavigate,
  onSelectApplication,
}) => {
  const { applications, employees, teams, colleges, changeRequests } = useApp();
  const { user } = useAuth();

  // REQUIREMENT 4: Date-Range Filters
  const [reportingPeriod, setReportingPeriod] = useState<'ALL_TIME' | 'THIS_MONTH' | 'LAST_30_DAYS' | 'THIS_QUARTER'>('ALL_TIME');
  
  // Drill-down Modal State (clicking employee or metric to inspect authorized records)
  const [inspectModalOpen, setInspectModalOpen] = useState(false);
  const [inspectorTitle, setInspectorTitle] = useState('');
  const [inspectorApps, setInspectorApps] = useState<Application[]>([]);

  // STRICT REQUIREMENT 4: Scoped strictly to the Manager's assigned scope (Part 3.4)
  const managedTeamIds = useMemo(() => {
    return getDetailedAccessTeamIds(user, teams);
  }, [user, teams]);

  const branchApps = useMemo(() => {
    return getPermittedApplications(user, applications, teams, employees, { scope: 'DETAILED_BRANCH' });
  }, [user, applications, teams, employees]);

  const branchChangeRequests = useMemo(() => {
    return changeRequests.filter((cr) => 
      cr.branchId === user.branchId && (branchApps.some((a) => a.id === cr.applicationId) || cr.submittedById === user.id)
    );
  }, [changeRequests, user.branchId, user.id, branchApps]);

  const branchTeams = useMemo(() => {
    return teams.filter((t) => managedTeamIds.includes(t.id));
  }, [teams, managedTeamIds]);

  const branchEmployees = useMemo(() => {
    return employees.filter(
      (e) => e.branchId === user.branchId && (e.teamId ? managedTeamIds.includes(e.teamId) : e.managerId === user.id)
    );
  }, [employees, user.branchId, user.id, managedTeamIds]);

  const branchTLs = useMemo(() => {
    return branchEmployees.filter((e) => e.role === 'TEAM_LEADER');
  }, [branchEmployees]);

  const branchCallers = useMemo(() => {
    return branchEmployees.filter((e) => e.role === 'CALLER');
  }, [branchEmployees]);

  // Caller-wise table search, filter and pagination state
  const [callerSearch, setCallerSearch] = useState('');
  const [callerTeamFilter, setCallerTeamFilter] = useState('ALL');
  const [callerPage, setCallerPage] = useState(1);
  const CALLER_PAGE_SIZE = 10;

  // Filtered callers
  const filteredCallers = useMemo(() => {
    return branchCallers.filter((caller) => {
      if (callerSearch.trim()) {
        const q = callerSearch.toLowerCase();
        const matchesName = caller.name.toLowerCase().includes(q);
        const matchesPhone = caller.phone.includes(q);
        if (!matchesName && !matchesPhone) return false;
      }
      if (callerTeamFilter !== 'ALL') {
        const team = branchTeams.find((t) => t.id === callerTeamFilter);
        if (caller.teamId !== callerTeamFilter && !team?.callerIds.includes(caller.id)) {
          return false;
        }
      }
      return true;
    });
  }, [branchCallers, callerSearch, callerTeamFilter, branchTeams]);

  const totalCallerPages = Math.ceil(filteredCallers.length / CALLER_PAGE_SIZE) || 1;
  const paginatedCallers = useMemo(() => {
    const start = (callerPage - 1) * CALLER_PAGE_SIZE;
    return filteredCallers.slice(start, start + CALLER_PAGE_SIZE);
  }, [filteredCallers, callerPage]);

  const handleCallerSearchChange = (val: string) => {
    setCallerSearch(val);
    setCallerPage(1);
  };

  const handleCallerTeamChange = (val: string) => {
    setCallerTeamFilter(val);
    setCallerPage(1);
  };

  // Apply reporting period date filter to branch applications
  const periodFilteredApps = useMemo(() => {
    if (reportingPeriod === 'ALL_TIME') return branchApps;
    const now = new Date();
    return branchApps.filter((app) => {
      if (reportingPeriod === 'LAST_30_DAYS') {
        return isInReportingPeriod(app.createdAt, 'LAST_30_DAYS', now);
      }
      if (reportingPeriod === 'THIS_MONTH') {
        return isInReportingPeriod(app.createdAt, 'THIS_MONTH', now);
      }
      if (reportingPeriod === 'THIS_QUARTER') {
        return isInReportingPeriod(app.createdAt, 'THIS_QUARTER', now);
      }
      return true;
    });
  }, [branchApps, reportingPeriod]);

  // Approved Applications in selected period (CONSISTENT CONVERSION DENOMINATOR)
  const approvedApps = useMemo(() => {
    return periodFilteredApps.filter(
      (a) => a.reviewStatus === 'APPROVED' && a.lifecycleStatus !== 'CANCELLED'
    );
  }, [periodFilteredApps]);

  const totalApprovedCount = approvedApps.length || 1; // avoid division by zero

  const initialAdmissionsApps = useMemo(() => {
    return periodFilteredApps.filter(
      (a) => a.initialAdmissionConfirmed && a.lifecycleStatus !== 'CANCELLED'
    );
  }, [periodFilteredApps]);

  const finalEnrollmentApps = useMemo(() => {
    return periodFilteredApps.filter(
      (a) => a.finalEnrollmentConfirmed && a.lifecycleStatus !== 'CANCELLED'
    );
  }, [periodFilteredApps]);

  const activeApps = useMemo(() => {
    return periodFilteredApps.filter((a) => a.lifecycleStatus === 'ACTIVE');
  }, [periodFilteredApps]);

  const cancelledApps = useMemo(() => {
    return periodFilteredApps.filter((a) => a.lifecycleStatus === 'CANCELLED');
  }, [periodFilteredApps]);

  const pendingApprovalsApps = useMemo(() => {
    return periodFilteredApps.filter((a) => a.reviewStatus === 'PENDING_REVIEW');
  }, [periodFilteredApps]);

  // Open inspector modal for a list of applications
  const openInspector = (title: string, apps: Application[]) => {
    setInspectorTitle(title);
    setInspectorApps(apps);
    setInspectModalOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* 1. Header Banner */}
      <div className="bg-white p-6 rounded-2xl border border-[#E3E5E0] shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase bg-[#E5EBF1] text-[#1F3A56]">
              Branch Performance Analytics
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#E7F3EC] text-[#1E7344] border border-[#E7F3EC]">
              <ShieldCheck className="w-3.5 h-3.5" />
              Assigned Branch: {user.branchName} Only
            </span>
          </div>

          <h1 className="text-xl font-bold text-[#17202A] mt-1.5">
            Team Leader & Caller Performance
          </h1>

          <p className="text-xs text-[#5C6670] mt-0.5">
            Strictly scoped to {user.branchName}. Click any metric or employee to drill down into underlying authorized records.
          </p>
        </div>

        {/* Date-Range Filter (Requirement 4) */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 bg-[#F3F4F1] border border-[#E3E5E0] rounded-xl p-1 text-xs font-medium">
            <Calendar className="w-3.5 h-3.5 text-[#5C6670] ml-2" />
            <span className="text-[#5C6670] text-[11px] font-semibold pr-1">Period:</span>
            <select
              value={reportingPeriod}
              onChange={(e) => setReportingPeriod(e.target.value as any)}
              className="bg-white border border-[#E3E5E0] rounded-lg px-2.5 py-1 text-xs font-bold text-[#17202A] focus:outline-hidden cursor-pointer"
            >
              <option value="ALL_TIME">All Time Records</option>
              <option value="THIS_MONTH">This Month</option>
              <option value="LAST_30_DAYS">Last 30 Days</option>
              <option value="THIS_QUARTER">This Quarter</option>
            </select>
          </div>
        </div>
      </div>

      {/* 2. Conversion KPI Strip (Consistent Denominator = Approved Started) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* Approved Started */}
        <div
          onClick={() => openInspector(`Approved Applications (${user.branchName})`, approvedApps)}
          className="bg-white p-4 rounded-xl border border-[#E3E5E0] shadow-xs hover:border-[#E5EBF1] transition-all cursor-pointer group"
        >
          <span className="text-[11px] font-semibold text-[#5C6670] uppercase block mb-1">
            Approved Started
          </span>
          <div className="text-2xl font-black text-[#17202A] group-hover:text-[#1F3A56] transition-colors">
            {approvedApps.length}
          </div>
          <div className="text-[10px] text-[#5C6670] mt-1 flex items-center justify-between">
            <span>Base Denominator</span>
            <ArrowRight className="w-3 h-3 text-[#5C6670] group-hover:text-[#1F3A56] transition-all" />
          </div>
        </div>

        {/* Initial Admissions + Conversion % */}
        <div
          onClick={() => openInspector(`Initial Admissions (${user.branchName})`, initialAdmissionsApps)}
          className="bg-white p-4 rounded-xl border border-[#E3E5E0] shadow-xs hover:border-[#1E7344] transition-all cursor-pointer group"
        >
          <span className="text-[11px] font-semibold text-[#1E7344] uppercase block mb-1">
            Initial Admissions
          </span>
          <div className="text-2xl font-black text-[#1E7344] group-hover:text-[#1E7344] transition-colors">
            {initialAdmissionsApps.length}
          </div>
          <div className="text-[10px] text-[#1E7344] font-semibold mt-1 flex items-center justify-between">
            <span>{Math.round((initialAdmissionsApps.length / totalApprovedCount) * 100)}% Conv. Rate</span>
            <ArrowRight className="w-3 h-3 text-[#1E7344]" />
          </div>
        </div>

        {/* Final Enrollments + Conversion % */}
        <div
          onClick={() => openInspector(`Final Enrollments (${user.branchName})`, finalEnrollmentApps)}
          className="bg-white p-4 rounded-xl border border-[#E3E5E0] shadow-xs hover:border-[#1E7344] transition-all cursor-pointer group"
        >
          <span className="text-[11px] font-semibold text-[#1E7344] uppercase block mb-1">
            Final Enrollments
          </span>
          <div className="text-2xl font-black text-[#1E7344] group-hover:text-[#1E7344] transition-colors">
            {finalEnrollmentApps.length}
          </div>
          <div className="text-[10px] text-[#1E7344] font-semibold mt-1 flex items-center justify-between">
            <span>{Math.round((finalEnrollmentApps.length / totalApprovedCount) * 100)}% Conv. Rate</span>
            <ArrowRight className="w-3 h-3 text-[#1E7344]" />
          </div>
        </div>

        {/* Active Pipeline */}
        <div
          onClick={() => openInspector(`Active Applications (${user.branchName})`, activeApps)}
          className="bg-white p-4 rounded-xl border border-[#E3E5E0] shadow-xs hover:border-[#E5EBF1] transition-all cursor-pointer group"
        >
          <span className="text-[11px] font-semibold text-[#5C6670] uppercase block mb-1">
            Active Pipeline
          </span>
          <div className="text-2xl font-black text-[#1F3A56] group-hover:text-[#1F3A56] transition-colors">
            {activeApps.length}
          </div>
          <div className="text-[10px] text-[#5C6670] mt-1 flex items-center justify-between">
            <span>Active in pipeline</span>
            <ArrowRight className="w-3 h-3 text-[#5C6670]" />
          </div>
        </div>

        {/* Cancelled Applications */}
        <div
          onClick={() => openInspector(`Cancelled Applications (${user.branchName})`, cancelledApps)}
          className="bg-white p-4 rounded-xl border border-[#E3E5E0] shadow-xs hover:border-[#A8271F] transition-all cursor-pointer group"
        >
          <span className="text-[11px] font-semibold text-[#A8271F] uppercase block mb-1">
            Cancelled Apps
          </span>
          <div className="text-2xl font-black text-[#A8271F] group-hover:text-[#A8271F] transition-colors">
            {cancelledApps.length}
          </div>
          <div className="text-[10px] text-[#A8271F] mt-1 flex items-center justify-between">
            <span>Preserved history</span>
            <ArrowRight className="w-3 h-3 text-[#A8271F]" />
          </div>
        </div>

        {/* Pending Approvals */}
        <div
          onClick={() => openInspector(`Pending Approvals (${user.branchName})`, pendingApprovalsApps)}
          className="bg-white p-4 rounded-xl border border-[#E3E5E0] shadow-xs hover:border-[#9A5B00] transition-all cursor-pointer group"
        >
          <span className="text-[11px] font-semibold text-[#9A5B00] uppercase block mb-1">
            Pending Approvals
          </span>
          <div className="text-2xl font-black text-[#9A5B00] group-hover:text-[#9A5B00] transition-colors">
            {pendingApprovalsApps.length}
          </div>
          <div className="text-[10px] text-[#9A5B00] mt-1 flex items-center justify-between">
            <span>Not counted in starts</span>
            <ArrowRight className="w-3 h-3 text-[#9A5B00]" />
          </div>
        </div>
      </div>

      {/* 3. Section 1: Team Leader-wise Performance (Requirement 4) */}
      <div className="bg-white p-5 rounded-2xl border border-[#E3E5E0] shadow-xs space-y-4">
        <div className="flex items-center justify-between border-b border-[#E3E5E0] pb-3">
          <div>
            <h3 className="text-sm font-bold text-[#17202A]">
              1. Team Leader-wise Performance ({user.branchName})
            </h3>
            <p className="text-[11px] text-[#5C6670] mt-0.5">
              Aggregate conversion rates under Team Leaders assigned in {user.branchName}.
            </p>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 bg-[#E5EBF1] text-[#1F3A56] rounded-lg">
            {branchTLs.length} Team Leader(s)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#F3F4F1] border-b border-[#E3E5E0] text-[#5C6670] font-semibold">
                <th className="py-3 px-4">Team Leader Name</th>
                <th className="py-3 px-4">Supervised Team</th>
                <th className="py-3 px-3 text-center">Assigned Callers</th>
                <th className="py-3 px-3 text-center">Approved Starts</th>
                <th className="py-3 px-3 text-center">Initial Admits</th>
                <th className="py-3 px-3 text-center">Final Enrolled</th>
                <th className="py-3 px-3 text-center">Cancelled</th>
                <th className="py-3 px-3 text-center">Pending</th>
                <th className="py-3 px-4 text-right">Conversion Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3E5E0]">
              {branchTLs.map((tl) => {
                const team = branchTeams.find((t) => t.tlId === tl.id || t.id === tl.teamId);
                const callers = branchCallers.filter((c) => c.teamId === team?.id || team?.callerIds.includes(c.id));
                const tlApps = periodFilteredApps.filter(
                  (a) => a.assignedTLId === tl.id || a.teamId === team?.id
                );
                const tlApproved = tlApps.filter((a) => a.reviewStatus === 'APPROVED' && a.lifecycleStatus !== 'CANCELLED');
                const tlInitial = tlApproved.filter((a) => a.initialAdmissionConfirmed);
                const tlFinal = tlApproved.filter((a) => a.finalEnrollmentConfirmed);
                const tlCancelled = tlApps.filter((a) => a.lifecycleStatus === 'CANCELLED');
                const tlPending = tlApps.filter((a) => a.reviewStatus === 'PENDING_REVIEW');
                const convRate = tlApproved.length > 0 ? Math.round((tlInitial.length / tlApproved.length) * 100) : 0;

                return (
                  <tr
                    key={tl.id}
                    onClick={() => openInspector(`Applications under TL ${tl.name}`, tlApps)}
                    className="hover:bg-[#E5EBF1]/50 transition-colors cursor-pointer group"
                  >
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-[#17202A] group-hover:text-[#1F3A56] flex items-center gap-1.5">
                        <span>{tl.name}</span>
                        <ChevronRight className="w-3.5 h-3.5 text-[#5C6670] group-hover:text-[#1F3A56] transition-all opacity-0 group-hover:opacity-100" />
                      </div>
                      <div className="text-[10px] text-[#5C6670] font-mono">{tl.phone}</div>
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-[#5C6670]">
                      {team?.name || tl.teamName || 'Branch Team'}
                    </td>
                    <td className="py-3.5 px-3 text-center font-medium text-[#5C6670]">
                      {callers.length} Callers
                    </td>
                    <td className="py-3.5 px-3 text-center font-bold text-[#17202A]">
                      {tlApproved.length}
                    </td>
                    <td className="py-3.5 px-3 text-center font-bold text-[#1E7344]">
                      {tlInitial.length}
                    </td>
                    <td className="py-3.5 px-3 text-center font-bold text-[#1E7344]">
                      {tlFinal.length}
                    </td>
                    <td className="py-3.5 px-3 text-center font-semibold text-[#A8271F]">
                      {tlCancelled.length}
                    </td>
                    <td className="py-3.5 px-3 text-center font-semibold text-[#9A5B00]">
                      {tlPending.length}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-bold text-[#1F3A56]">
                      {convRate}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. Section 2: Caller-wise Approved Applications & Performance (Requirement 4) */}
      <div className="bg-white p-5 rounded-2xl border border-[#E3E5E0] shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between border-b border-[#E3E5E0] pb-3 gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#17202A]">
              2. Caller-wise Approved Applications & Funnel Milestones
            </h3>
            <p className="text-[11px] text-[#5C6670] mt-0.5">
              Live counsellor conversion performance across approved applications in {user.branchName}.
            </p>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 bg-[#E5EBF1] text-[#1F3A56] rounded-lg shrink-0 self-start md:self-auto">
            {filteredCallers.length} of {branchCallers.length} Telecaller(s)
          </span>
        </div>

        {/* Filters & Search Toolbar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs bg-[#F3F4F1]/80 p-3 rounded-xl border border-[#E3E5E0]">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            {/* Search */}
            <div className="relative min-w-[200px] flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 text-[#5C6670] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search caller name, phone..."
                value={callerSearch}
                onChange={(e) => handleCallerSearchChange(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 bg-white border border-[#E3E5E0] rounded-lg text-xs placeholder-[#5C6670] focus:outline-none focus:border-[#1F3A56]"
              />
            </div>

            {/* Team Filter */}
            <div className="flex items-center gap-1.5">
              <span className="text-[#5C6670] font-medium">Team:</span>
              <select
                value={callerTeamFilter}
                onChange={(e) => handleCallerTeamChange(e.target.value)}
                className="bg-white border border-[#E3E5E0] rounded-lg px-2.5 py-1.5 font-medium text-[#17202A] focus:outline-none focus:border-[#1F3A56] text-xs"
              >
                <option value="ALL">All Teams</option>
                {branchTeams.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </div>

            {(callerSearch || callerTeamFilter !== 'ALL') && (
              <button
                onClick={() => {
                  setCallerSearch('');
                  setCallerTeamFilter('ALL');
                  setCallerPage(1);
                }}
                className="text-xs text-[#A8271F] hover:text-[#A8271F] font-semibold cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>

          <div className="text-[11px] text-[#5C6670] font-medium">
            Page {callerPage} of {totalCallerPages}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#F3F4F1] border-b border-[#E3E5E0] text-[#5C6670] font-semibold">
                <th className="py-3 px-4">Caller Name</th>
                <th className="py-3 px-4">Team Assignment</th>
                <th className="py-3 px-3 text-center">Approved Starts</th>
                <th className="py-3 px-3 text-center">Initial Admits</th>
                <th className="py-3 px-3 text-center">Final Enrolled</th>
                <th className="py-3 px-3 text-center">Active Pipeline</th>
                <th className="py-3 px-3 text-center">Cancelled</th>
                <th className="py-3 px-3 text-center">Pending Review</th>
                <th className="py-3 px-4 text-right">Conversion Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3E5E0]">
              {paginatedCallers.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-[#5C6670] text-xs">
                    No callers found matching your search or filters.
                  </td>
                </tr>
              ) : (
                paginatedCallers.map((caller) => {
                  const callerApps = periodFilteredApps.filter(
                    (a) => a.assignedCallerId === caller.id || a.createdById === caller.id
                  );
                  const callerApproved = callerApps.filter((a) => a.reviewStatus === 'APPROVED' && a.lifecycleStatus !== 'CANCELLED');
                  const callerInitial = callerApproved.filter((a) => a.initialAdmissionConfirmed);
                  const callerFinal = callerApproved.filter((a) => a.finalEnrollmentConfirmed);
                  const callerActive = callerApps.filter((a) => a.lifecycleStatus === 'ACTIVE');
                  const callerCancelled = callerApps.filter((a) => a.lifecycleStatus === 'CANCELLED');
                  const callerPending = callerApps.filter((a) => a.reviewStatus === 'PENDING_REVIEW');
                  const convRate = callerApproved.length > 0 ? Math.round((callerInitial.length / callerApproved.length) * 100) : 0;

                  return (
                    <tr
                      key={caller.id}
                      onClick={() => openInspector(`Applications for ${caller.name}`, callerApps)}
                      className="hover:bg-[#E5EBF1]/50 transition-colors cursor-pointer group"
                    >
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#17202A] group-hover:text-[#1F3A56] flex items-center gap-1.5">
                          <span>{caller.name}</span>
                          <ChevronRight className="w-3.5 h-3.5 text-[#5C6670] group-hover:text-[#1F3A56] transition-all opacity-0 group-hover:opacity-100" />
                        </div>
                        <div className="text-[10px] text-[#5C6670] font-mono">{caller.phone}</div>
                      </td>
                      <td className="py-3 px-4 text-[#5C6670] font-medium">
                        {caller.teamName || 'Alpha Team'}
                      </td>
                      <td className="py-3 px-3 text-center font-bold text-[#17202A]">
                        {callerApproved.length}
                      </td>
                      <td className="py-3 px-3 text-center font-bold text-[#1E7344]">
                        {callerInitial.length}
                      </td>
                      <td className="py-3 px-3 text-center font-bold text-[#1E7344]">
                        {callerFinal.length}
                      </td>
                      <td className="py-3 px-3 text-center font-medium text-[#1F3A56]">
                        {callerActive.length}
                      </td>
                      <td className="py-3 px-3 text-center font-semibold text-[#A8271F]">
                        {callerCancelled.length}
                      </td>
                      <td className="py-3 px-3 text-center font-semibold text-[#9A5B00]">
                        {callerPending.length}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-[#1F3A56]">
                        {convRate}%
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between border-t border-[#E3E5E0] pt-3 gap-2 text-xs text-[#5C6670]">
          <div>
            Showing{' '}
            <span className="font-semibold text-[#17202A]">
              {filteredCallers.length === 0 ? 0 : (callerPage - 1) * CALLER_PAGE_SIZE + 1}
            </span>{' '}
            to{' '}
            <span className="font-semibold text-[#17202A]">
              {Math.min(callerPage * CALLER_PAGE_SIZE, filteredCallers.length)}
            </span>{' '}
            of <span className="font-semibold text-[#17202A]">{filteredCallers.length}</span> records
          </div>

          <div className="flex items-center gap-1.5 self-end sm:self-auto">
            <button
              onClick={() => setCallerPage((p) => Math.max(1, p - 1))}
              disabled={callerPage <= 1}
              className="px-2.5 py-1 rounded-lg border border-[#E3E5E0] text-xs font-semibold text-[#5C6670] hover:bg-[#F3F4F1] disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Previous</span>
            </button>
            <span className="px-2 py-1 text-[#5C6670] font-semibold text-xs">
              {callerPage} / {totalCallerPages}
            </span>
            <button
              onClick={() => setCallerPage((p) => Math.min(totalCallerPages, p + 1))}
              disabled={callerPage >= totalCallerPages}
              className="px-2.5 py-1 rounded-lg border border-[#E3E5E0] text-xs font-semibold text-[#5C6670] hover:bg-[#F3F4F1] disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 transition-colors"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* 5. Section 3: College-wise Application Funnel (Requirement 4) */}
      <div className="bg-white p-5 rounded-2xl border border-[#E3E5E0] shadow-xs space-y-4">
        <div className="flex items-center justify-between border-b border-[#E3E5E0] pb-3">
          <div>
            <h3 className="text-sm font-bold text-[#17202A]">
              3. College-wise Application Funnel for {user.branchName}
            </h3>
            <p className="text-[11px] text-[#5C6670] mt-0.5">
              Institution conversion progression scoped strictly to your branch candidates.
            </p>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 bg-[#EEF0F2] text-[#5C6670] rounded-lg">
            {colleges.length} Partner Institutions
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#F3F4F1] border-b border-[#E3E5E0] text-[#5C6670] font-semibold">
                <th className="py-3 px-4">College Institution</th>
                <th className="py-3 px-3 text-center">Applications Started</th>
                <th className="py-3 px-3 text-center">Fee Paid</th>
                <th className="py-3 px-3 text-center">Exam / Campus Visit</th>
                <th className="py-3 px-3 text-center">Initial Admission</th>
                <th className="py-3 px-3 text-center">Final Enrollment</th>
                <th className="py-3 px-4 text-right">Cohort Conv. Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3E5E0]">
              {colleges.map((col) => {
                const colApps = periodFilteredApps.filter(
                  (a) => a.collegeId === col.id && a.reviewStatus === 'APPROVED' && a.lifecycleStatus !== 'CANCELLED'
                );
                const colFeePaid = colApps.filter(
                  (a) => a.currentStage === 'APPLICATION_FEE_PAID' || a.currentStage === 'EXAM_SCHEDULED' || a.currentStage === 'CAMPUS_VISIT' || a.initialAdmissionConfirmed || a.finalEnrollmentConfirmed
                ).length;
                const colExamVisit = colApps.filter(
                  (a) => a.currentStage === 'EXAM_SCHEDULED' || a.currentStage === 'CAMPUS_VISIT' || a.initialAdmissionConfirmed || a.finalEnrollmentConfirmed
                ).length;
                const colInitial = colApps.filter((a) => a.initialAdmissionConfirmed).length;
                const colFinal = colApps.filter((a) => a.finalEnrollmentConfirmed).length;
                const convRate = colApps.length > 0 ? Math.round((colFinal / colApps.length) * 100) : 0;

                return (
                  <tr
                    key={col.id}
                    onClick={() => openInspector(`Applications for ${col.name}`, colApps)}
                    className="hover:bg-[#F3F4F1] transition-colors cursor-pointer group"
                  >
                    <td className="py-3.5 px-4 font-bold text-[#17202A] group-hover:text-[#1F3A56]">
                      {col.name}
                      <span className="block text-[10px] text-[#5C6670] font-normal">{col.location} • {col.type}</span>
                    </td>
                    <td className="py-3.5 px-3 text-center font-bold text-[#17202A]">{colApps.length}</td>
                    <td className="py-3.5 px-3 text-center font-semibold text-[#1F3A56]">{colFeePaid}</td>
                    <td className="py-3.5 px-3 text-center font-semibold text-[#1F3A56]">{colExamVisit}</td>
                    <td className="py-3.5 px-3 text-center font-bold text-[#1E7344]">{colInitial}</td>
                    <td className="py-3.5 px-3 text-center font-bold text-[#1E7344]">{colFinal}</td>
                    <td className="py-3.5 px-4 text-right font-mono font-bold text-[#17202A]">{convRate}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 6. Drill-down Record Inspector Modal (Requirement 4) */}
      {inspectModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#13283A]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full p-6 shadow-2xl border border-[#E3E5E0] space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-[#E3E5E0] pb-3">
              <div>
                <h3 className="font-bold text-base text-[#17202A]">{inspectorTitle}</h3>
                <span className="text-xs text-[#5C6670]">
                  {inspectorApps.length} authorized student records in {user.branchName}
                </span>
              </div>
              <button
                onClick={() => setInspectModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[#EEF0F2] text-[#5C6670] hover:text-[#5C6670] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 divide-y divide-[#E3E5E0] pr-1">
              {inspectorApps.length === 0 ? (
                <div className="py-12 text-center text-[#5C6670] text-xs">
                  No matching student records found for this selection.
                </div>
              ) : (
                inspectorApps.map((app) => (
                  <div
                    key={app.id}
                    onClick={() => {
                      setInspectModalOpen(false);
                      onSelectApplication(app.id);
                    }}
                    className="py-3 px-2 rounded-lg hover:bg-[#F3F4F1] transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-[#1F3A56]">{app.id}</span>
                        <span className="font-bold text-[#17202A]">{app.studentName}</span>
                        <ReviewBadge status={app.reviewStatus} />
                        <StatusBadge status={app.lifecycleStatus} />
                      </div>
                      <div className="text-[11px] text-[#5C6670] mt-0.5">
                        {app.collegeName} • {normalizeCourse(app.courseOfInterest)} • Stage: <strong className="text-[#5C6670]">{app.currentStageName || app.currentStage}</strong>
                      </div>
                      <div className="text-[10px] text-[#5C6670] mt-0.5">
                        Created by: {app.createdByName} ({app.createdByRole}) • Caller: {app.assignedCallerName}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-semibold text-[#1F3A56] hover:underline">
                        Open File →
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="flex justify-end pt-3 border-t border-[#E3E5E0]">
              <button
                onClick={() => setInspectModalOpen(false)}
                className="px-4 py-2 bg-[#13283A] text-white rounded-xl text-xs font-semibold hover:bg-[#13283A] transition-colors cursor-pointer"
              >
                Close Inspector
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
