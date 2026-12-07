import React, { useCallback, useState, useEffect, useMemo } from 'react';
import { 
  X, ChevronRight, Building2, Users, Award, 
  AlertTriangle, RefreshCw, Filter, Calendar, 
  ArrowLeft, CheckCircle2, UserX, FileText, ChevronDown
} from 'lucide-react';
import { 
  apiClient, 
  IncentiveBranchDrilldownResponse, 
  IncentiveTeamDrilldownItem, 
  IncentiveCallerDrilldownItem, 
  IncentiveDrilldownApplicationItem,
  IncentiveKpiSummaryResponse
} from '../../services/apiClient';
import { currentReportingYear } from '../../utils/reportingPeriods';

interface IncentiveDrilldownModalProps {
  isOpen: boolean;
  onClose: () => void;
  userRole: 'SUPER_ADMIN' | 'BRANCH_ADMIN';
  userBranchId?: string;
  initialBranchId?: string;
  initialPeriod?: string;
}

export const IncentiveDrilldownModal: React.FC<IncentiveDrilldownModalProps> = ({
  isOpen,
  onClose,
  userRole,
  userBranchId,
  initialBranchId,
  initialPeriod = 'ALL',
}) => {
  // Navigation State: 'COMPANY' | 'BRANCH' | 'TEAM' | 'CALLER'
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(initialBranchId || (userRole === 'BRANCH_ADMIN' ? (userBranchId || 'HYD') : null));
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [selectedCallerId, setSelectedCallerId] = useState<string | null>(null);

  // Period / Date filter state
  const [period, setPeriod] = useState<string>(initialPeriod);
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Data State
  const [kpiSummary, setKpiSummary] = useState<IncentiveKpiSummaryResponse | null>(null);
  const [branchDrilldown, setBranchDrilldown] = useState<IncentiveBranchDrilldownResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Load KPI Summary and Branch Drilldown
  const loadSummaryAndBranch = useCallback(async (
    targetBranchId: string | null,
    targetPeriod: string,
    targetStartDate = '',
    targetEndDate = '',
  ) => {
    setLoading(true);
    setError(null);
    if (userRole === 'BRANCH_ADMIN' && !userBranchId) {
      setKpiSummary(null);
      setBranchDrilldown(null);
      setError('Your account has no assigned branch. Contact an administrator.');
      setLoading(false);
      return;
    }
    try {
      const summaryParams: any = { period: targetPeriod };
      if (targetPeriod === 'CUSTOM') {
        if (targetStartDate) summaryParams.start_date = targetStartDate;
        if (targetEndDate) summaryParams.end_date = targetEndDate;
      }
      if (userRole === 'BRANCH_ADMIN') {
        summaryParams.branch_id = userBranchId;
      }

      // Load Company / Branch summary
      const summary = await apiClient.getIncentiveKpiSummary(summaryParams);
      setKpiSummary(summary);

      // Load drilldown if branch is selected
      const effectiveBranch = userRole === 'BRANCH_ADMIN' ? userBranchId : targetBranchId;
      if (effectiveBranch) {
        const drilldown = await apiClient.getIncentiveBranchDrilldown(effectiveBranch, {
          period: targetPeriod,
          start_date: targetPeriod === 'CUSTOM' ? targetStartDate : undefined,
          end_date: targetPeriod === 'CUSTOM' ? targetEndDate : undefined,
        });
        setBranchDrilldown(drilldown);
      } else {
        setBranchDrilldown(null);
      }
    } catch (err: any) {
      setError(err?.detail || err?.message || 'Failed to load incentive drilldown data');
    } finally {
      setLoading(false);
    }
  }, [userRole, userBranchId]);

  // Reset or initialize on modal open
  useEffect(() => {
    if (isOpen) {
      const bId = userRole === 'BRANCH_ADMIN' ? (userBranchId || null) : initialBranchId || null;
      setSelectedBranchId(bId);
      setSelectedTeamId(null);
      setSelectedCallerId(null);
      setSearchQuery('');
      setPeriod(initialPeriod);
      loadSummaryAndBranch(bId, initialPeriod);
    }
  }, [isOpen, initialBranchId, userRole, userBranchId, initialPeriod, loadSummaryAndBranch]);

  const handlePeriodChange = (newPeriod: string) => {
    setPeriod(newPeriod);
    if (newPeriod !== 'CUSTOM') {
      loadSummaryAndBranch(selectedBranchId, newPeriod, customStartDate, customEndDate);
    }
  };

  const applyCustomFilter = () => {
    if (period === 'CUSTOM') {
      loadSummaryAndBranch(selectedBranchId, 'CUSTOM', customStartDate, customEndDate);
    }
  };

  const selectBranch = (branchId: string) => {
    setSelectedBranchId(branchId);
    setSelectedTeamId(null);
    setSelectedCallerId(null);
    loadSummaryAndBranch(branchId, period, customStartDate, customEndDate);
  };

  const selectTeam = (teamId: string) => {
    setSelectedTeamId(teamId);
    setSelectedCallerId(null);
  };

  const selectCaller = (callerId: string) => {
    setSelectedCallerId(callerId);
  };

  // Resolve current active team & caller objects
  const activeTeam = useMemo(() => {
    if (!branchDrilldown || !selectedTeamId) return null;
    return branchDrilldown.teams.find((t) => t.team_id === selectedTeamId) || null;
  }, [branchDrilldown, selectedTeamId]);

  const activeCaller = useMemo(() => {
    if (!activeTeam || !selectedCallerId) return null;
    return activeTeam.callers.find((c) => c.caller_id === selectedCallerId) || null;
  }, [activeTeam, selectedCallerId]);

  // Applications list for selected context
  const displayedApplications = useMemo(() => {
    if (activeCaller) {
      return activeCaller.applications;
    }
    if (activeTeam) {
      return activeTeam.callers.flatMap((c) => c.applications);
    }
    if (branchDrilldown) {
      return branchDrilldown.teams.flatMap((t) => t.callers.flatMap((c) => c.applications));
    }
    return [];
  }, [activeCaller, activeTeam, branchDrilldown]);

  // Search filtered applications
  const filteredApplications = useMemo(() => {
    if (!searchQuery.trim()) return displayedApplications;
    const q = searchQuery.toLowerCase();
    return displayedApplications.filter(
      (a) =>
        a.application_id.toLowerCase().includes(q) ||
        a.student_name.toLowerCase().includes(q) ||
        a.college_name.toLowerCase().includes(q) ||
        a.caller_name.toLowerCase().includes(q) ||
        (a.course_name && a.course_name.toLowerCase().includes(q))
    );
  }, [displayedApplications, searchQuery]);

  // Metrics to show in the header card
  const activeMetrics = useMemo(() => {
    if (activeCaller) {
      return {
        label: `${activeCaller.caller_name}'s Earnings`,
        earned: activeCaller.earned_amount,
        qualifying: activeCaller.qualifying_admissions_count,
        lost: activeCaller.lost_amount,
        unconfigured: activeCaller.unconfigured_count,
      };
    }
    if (activeTeam) {
      return {
        label: `${activeTeam.team_name} Earnings`,
        earned: activeTeam.earned_amount,
        qualifying: activeTeam.qualifying_admissions_count,
        lost: activeTeam.lost_amount,
        unconfigured: activeTeam.unconfigured_count,
      };
    }
    if (branchDrilldown) {
      return {
        label: `${branchDrilldown.branch_name} Earnings`,
        earned: branchDrilldown.earned_amount,
        qualifying: branchDrilldown.qualifying_admissions_count,
        lost: branchDrilldown.lost_amount,
        unconfigured: branchDrilldown.unconfigured_count,
      };
    }
    if (kpiSummary) {
      return {
        label: 'Company-Wide Total Earnings',
        earned: kpiSummary.company_total.earned_amount,
        qualifying: kpiSummary.company_total.qualifying_admissions_count,
        lost: kpiSummary.company_total.lost_amount,
        unconfigured: kpiSummary.company_total.unconfigured_count,
      };
    }
    return { label: 'Incentive Earnings', earned: 0, qualifying: 0, lost: 0, unconfigured: 0 };
  }, [activeCaller, activeTeam, branchDrilldown, kpiSummary]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#13283A]/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl border border-[#E3E5E0] w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Modal Top Header */}
        <div className="bg-gradient-to-r from-[#13283A] via-[#1C3549] to-[#13283A] text-white p-5 flex items-center justify-between gap-4 border-b border-white/10">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-[#1E7344] text-[#1E7344] border border-[#1E7344]">
                Authoritative Incentive Ledger
              </span>
              <span className="text-xs text-[#5C6670]">• Manager-Approved Final Admissions</span>
            </div>
            <h2 className="text-xl font-bold mt-1 text-white flex items-center gap-2">
              <Award className="w-5 h-5 text-[#1E7344]" />
              Incentive Earnings & Multi-Level Audit Drill-Down
            </h2>
          </div>

          <div className="flex items-center gap-3">
            {/* Period Selector */}
            <div className="flex items-center gap-1.5 bg-[#13283A] border border-[#1F3A56] px-3 py-1.5 rounded-xl text-xs">
              <Calendar className="w-3.5 h-3.5 text-[#5C6670]" />
              <select
                id="incentive-modal-period-filter"
                value={period}
                onChange={(e) => handlePeriodChange(e.target.value)}
                className="bg-transparent text-white focus:outline-hidden cursor-pointer text-xs"
              >
                <option value="ALL" className="bg-[#13283A]">All Time (Default)</option>
                <option value="THIS_MONTH" className="bg-[#13283A]">This Month</option>
                <option value="LAST_MONTH" className="bg-[#13283A]">Last Month</option>
                <option value="THIS_YEAR" className="bg-[#13283A]">This Year ({currentReportingYear()})</option>
                <option value="CUSTOM" className="bg-[#13283A]">Custom Date Range...</option>
              </select>
            </div>

            {/* Refresh Button */}
            <button
              onClick={() => loadSummaryAndBranch(selectedBranchId, period, customStartDate, customEndDate)}
              disabled={loading}
              className="p-2 rounded-xl bg-[#13283A] hover:bg-[#F3F4F1] text-[#5C6670] hover:text-white transition-colors cursor-pointer"
              title="Refresh Data"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>

            {/* Close Button */}
            <button
              id="close-incentive-drilldown-modal"
              onClick={onClose}
              className="p-2 rounded-xl bg-[#13283A] hover:bg-[#F3F4F1] text-[#5C6670] hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Custom Date Filter Row if CUSTOM selected */}
        {period === 'CUSTOM' && (
          <div className="bg-[#E5EBF1] border-b border-[#E5EBF1] px-6 py-2.5 flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold text-[#1F3A56]">Custom Qualifying Approval Date Range:</span>
            <input
              type="date"
              value={customStartDate}
              onChange={(e) => setCustomStartDate(e.target.value)}
              className="bg-white border border-[#E3E5E0] rounded px-2.5 py-1 text-[#17202A]"
            />
            <span className="text-[#5C6670]">to</span>
            <input
              type="date"
              value={customEndDate}
              onChange={(e) => setCustomEndDate(e.target.value)}
              className="bg-white border border-[#E3E5E0] rounded px-2.5 py-1 text-[#17202A]"
            />
            <button
              onClick={applyCustomFilter}
              className="bg-[#1F3A56] hover:bg-[#1F3A56] text-white font-semibold px-3 py-1 rounded shadow-xs cursor-pointer"
            >
              Apply Filter
            </button>
          </div>
        )}

        {/* Breadcrumb Navigation Bar */}
        <div className="bg-[#EEF0F2] border-b border-[#E3E5E0] px-6 py-2.5 flex items-center justify-between text-xs flex-wrap gap-2">
          <div className="flex items-center gap-1.5 text-[#5C6670] flex-wrap font-medium">
            {userRole === 'SUPER_ADMIN' ? (
              <button
                id="breadcrumb-company"
                onClick={() => {
                  setSelectedBranchId(null);
                  setSelectedTeamId(null);
                  setSelectedCallerId(null);
                }}
                className={`hover:text-[#1F3A56] cursor-pointer ${
                  !selectedBranchId ? 'text-[#1F3A56] font-bold' : ''
                }`}
              >
                Company (All 4 Branches)
              </button>
            ) : (
              <span className="font-bold text-[#17202A]">
                {branchDrilldown?.branch_name || 'My Authorized Branch'}
              </span>
            )}

            {selectedBranchId && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-[#5C6670]" />
                <button
                  id={`breadcrumb-branch-${selectedBranchId}`}
                  onClick={() => {
                    setSelectedTeamId(null);
                    setSelectedCallerId(null);
                  }}
                  className={`hover:text-[#1F3A56] cursor-pointer ${
                    selectedBranchId && !selectedTeamId ? 'text-[#1F3A56] font-bold' : ''
                  }`}
                >
                  {branchDrilldown?.branch_name || selectedBranchId}
                </button>
              </>
            )}

            {activeTeam && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-[#5C6670]" />
                <button
                  id={`breadcrumb-team-${activeTeam.team_id}`}
                  onClick={() => setSelectedCallerId(null)}
                  className={`hover:text-[#1F3A56] cursor-pointer ${
                    activeTeam && !selectedCallerId ? 'text-[#1F3A56] font-bold' : ''
                  }`}
                >
                  {activeTeam.team_name}
                </button>
              </>
            )}

            {activeCaller && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-[#5C6670]" />
                <span className="text-[#1F3A56] font-bold">
                  {activeCaller.caller_name} ({activeCaller.caller_id})
                </span>
              </>
            )}
          </div>

          <div className="text-[11px] text-[#5C6670] font-medium">
            Filtering: <span className="font-semibold text-[#5C6670]">{period.replace('_', ' ')}</span>
            {branchDrilldown && <span> · Scope: <strong className="text-[#1F3A56]">{branchDrilldown.branch_name}</strong></span>}
          </div>
        </div>

        {/* Error Banner */}
        {error && (
          <div className="m-4 p-3 bg-[#FBEBEA] border border-[#FBEBEA] rounded-xl text-xs text-[#A8271F] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#A8271F]" />
              <span>{error}</span>
            </div>
            <button
              onClick={() => loadSummaryAndBranch(selectedBranchId, period, customStartDate, customEndDate)}
              className="text-[#A8271F] font-bold underline cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Scrollable Modal Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Executive Active Summary KPI Grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {/* Total Earned KPI */}
            <div className="bg-[#E7F3EC] border border-[#E7F3EC] rounded-xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-[#1E7344] text-xs font-semibold">
                <span>Total Incentives Earned</span>
                <Award className="w-4 h-4 text-[#1E7344]" />
              </div>
              <div className="text-2xl font-black text-[#1E7344] mt-1">
                ₹{activeMetrics.earned.toLocaleString('en-IN')}
              </div>
              <div className="text-[11px] text-[#1E7344] mt-1 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Across {activeMetrics.qualifying} final admissions</span>
              </div>
            </div>

            {/* Qualifying Final Admissions KPI */}
            <div className="bg-[#E5EBF1]/80 border border-[#E5EBF1] rounded-xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-[#1F3A56] text-xs font-semibold">
                <span>Qualifying Final Admissions</span>
                <CheckCircle2 className="w-4 h-4 text-[#1F3A56]" />
              </div>
              <div className="text-2xl font-black text-[#13283A] mt-1">
                {activeMetrics.qualifying}
              </div>
              <div className="text-[11px] text-[#1F3A56] mt-1">
                Manager-approved intake verified
              </div>
            </div>

            {/* Lost to Cancellations KPI */}
            <div className="bg-[#FBEBEA] border border-[#FBEBEA] rounded-xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-[#A8271F] text-xs font-semibold">
                <span>Lost to Cancellations</span>
                <UserX className="w-4 h-4 text-[#A8271F]" />
              </div>
              <div className="text-2xl font-black text-[#A8271F] mt-1">
                ₹{activeMetrics.lost.toLocaleString('en-IN')}
              </div>
              <div className="text-[11px] text-[#A8271F] mt-1">
                Excluded from active earned total
              </div>
            </div>

            {/* Unconfigured Rates KPI */}
            <div className="bg-[#FBF1E1] border border-[#FBF1E1] rounded-xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-[#9A5B00] text-xs font-semibold">
                <span>Unconfigured Rates</span>
                <AlertTriangle className="w-4 h-4 text-[#9A5B00]" />
              </div>
              <div className="text-2xl font-black text-[#9A5B00] mt-1">
                {activeMetrics.unconfigured}
              </div>
              <div className="text-[11px] text-[#9A5B00] mt-1">
                Admissions with rate not configured
              </div>
            </div>
          </div>

          {/* Loading Indicator */}
          {loading && (
            <div className="py-12 flex flex-col items-center justify-center text-[#5C6670]">
              <RefreshCw className="w-8 h-8 animate-spin text-[#1F3A56] mb-2" />
              <p className="text-sm font-semibold">Computing authorized SQL aggregation...</p>
            </div>
          )}

          {/* LEVEL 1: Super Admin Company-Wide 4 Branches Breakdown */}
          {!loading && userRole === 'SUPER_ADMIN' && !selectedBranchId && kpiSummary && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-[#17202A]">Branch-Wise Incentive Breakdown</h3>
                  <p className="text-xs text-[#5C6670]">
                    Comprehensive performance for Hyderabad, Vijayawada, Kakinada, and Tirupati.
                  </p>
                </div>
                <span className="text-xs font-semibold text-[#5C6670] bg-[#EEF0F2] px-2.5 py-1 rounded-lg">
                  Company Total: ₹{kpiSummary.company_total.earned_amount.toLocaleString('en-IN')}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {kpiSummary.branches.map((b) => (
                  <div
                    key={b.branch_id}
                    id={`branch-card-${b.branch_id}`}
                    onClick={() => selectBranch(b.branch_id)}
                    className="bg-white border border-[#E3E5E0] rounded-xl p-5 shadow-xs hover:border-[#1F3A56] hover:shadow-md transition-all cursor-pointer group flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-xs font-bold font-mono px-2 py-0.5 rounded bg-[#EEF0F2] text-[#5C6670]">
                          {b.branch_id}
                        </span>
                        <Building2 className="w-4 h-4 text-[#5C6670] group-hover:text-[#1F3A56] transition-colors" />
                      </div>
                      <h4 className="font-bold text-[#17202A] text-base group-hover:text-[#1F3A56] transition-colors">
                        {b.branch_name}
                      </h4>
                      <p className="text-xs text-[#5C6670] mt-0.5">{b.city}</p>
                    </div>

                    <div className="mt-4 pt-3 border-t border-[#E3E5E0] space-y-1.5">
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-[#5C6670]">Earned Incentives:</span>
                        <strong className="text-[#1E7344] font-bold text-sm">
                          ₹{b.earned_amount.toLocaleString('en-IN')}
                        </strong>
                      </div>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-[#5C6670]">Qualifying Admissions:</span>
                        <span className="font-semibold text-[#17202A]">{b.qualifying_admissions_count}</span>
                      </div>
                      {b.lost_amount > 0 && (
                        <div className="flex justify-between items-center text-[11px] text-[#A8271F]">
                          <span>Lost to Cancellations:</span>
                          <span>₹{b.lost_amount.toLocaleString('en-IN')}</span>
                        </div>
                      )}
                      {b.unconfigured_count > 0 && (
                        <div className="flex justify-between items-center text-[11px] text-[#9A5B00]">
                          <span>Unconfigured Rates:</span>
                          <span>{b.unconfigured_count} apps</span>
                        </div>
                      )}
                      <div className="text-[11px] font-bold text-[#1F3A56] group-hover:underline flex items-center justify-end gap-1 mt-2">
                        <span>Drill-down to Teams</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* LEVEL 2: Teams Breakdown in Selected Branch */}
          {!loading && selectedBranchId && !selectedTeamId && branchDrilldown && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-[#17202A]">
                    Teams in {branchDrilldown.branch_name} ({branchDrilldown.teams.length} Teams)
                  </h3>
                  <p className="text-xs text-[#5C6670]">
                    Select a team to inspect individual caller earnings and qualifying admissions.
                  </p>
                </div>
                {userRole === 'SUPER_ADMIN' && (
                  <button
                    onClick={() => setSelectedBranchId(null)}
                    className="inline-flex items-center text-xs text-[#5C6670] hover:text-[#1F3A56] font-semibold cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 mr-1" />
                    Back to All Branches
                  </button>
                )}
              </div>

              {branchDrilldown.teams.length === 0 ? (
                <div className="text-center py-10 bg-[#F3F4F1] rounded-xl border border-dashed border-[#E3E5E0]">
                  <p className="text-xs text-[#5C6670]">No teams registered in this branch.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {branchDrilldown.teams.map((t) => (
                    <div
                      key={t.team_id}
                      id={`team-card-${t.team_id}`}
                      onClick={() => selectTeam(t.team_id)}
                      className="bg-white border border-[#E3E5E0] rounded-xl p-5 shadow-xs hover:border-[#1F3A56] hover:shadow-md transition-all cursor-pointer group flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-[#EEF0F2] text-[#5C6670]">
                            {t.team_id}
                          </span>
                          <Users className="w-4 h-4 text-[#5C6670] group-hover:text-[#1F3A56] transition-colors" />
                        </div>
                        <h4 className="font-bold text-[#17202A] text-sm group-hover:text-[#1F3A56] transition-colors">
                          {t.team_name}
                        </h4>
                        <div className="text-[11px] text-[#5C6670] mt-1 space-y-0.5">
                          {t.tl_name && <div>Team Leader: <strong className="text-[#5C6670]">{t.tl_name}</strong></div>}
                          {t.manager_name && <div>Manager: <strong className="text-[#5C6670]">{t.manager_name}</strong></div>}
                        </div>
                      </div>

                      <div className="mt-4 pt-3 border-t border-[#E3E5E0] space-y-1">
                        <div className="flex justify-between items-center text-xs">
                          <span className="text-[#5C6670]">Earned Total:</span>
                          <strong className="text-[#1E7344] font-bold">
                            ₹{t.earned_amount.toLocaleString('en-IN')}
                          </strong>
                        </div>
                        <div className="flex justify-between items-center text-xs">
                          <span className="text-[#5C6670]">Qualifying Admissions:</span>
                          <span className="font-semibold text-[#17202A]">{t.qualifying_admissions_count}</span>
                        </div>
                        <div className="flex justify-between items-center text-xs">
                          <span className="text-[#5C6670]">Contributing Callers:</span>
                          <span className="font-semibold text-[#17202A]">{t.callers.length}</span>
                        </div>
                        {t.lost_amount > 0 && (
                          <div className="flex justify-between items-center text-[11px] text-[#A8271F]">
                            <span>Lost to Cancellations:</span>
                            <span>₹{t.lost_amount.toLocaleString('en-IN')}</span>
                          </div>
                        )}
                        <div className="text-[11px] font-bold text-[#1F3A56] group-hover:underline flex items-center justify-end gap-1 mt-2">
                          <span>View Callers</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* LEVEL 3: Callers Breakdown in Selected Team */}
          {!loading && selectedTeamId && !selectedCallerId && activeTeam && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-[#17202A]">
                    Callers in {activeTeam.team_name} ({activeTeam.callers.length} Callers)
                  </h3>
                  <p className="text-xs text-[#5C6670]">
                    Click a caller to view their individual qualifying admissions and approval logs.
                  </p>
                </div>
                <button
                  onClick={() => setSelectedTeamId(null)}
                  className="inline-flex items-center text-xs text-[#5C6670] hover:text-[#1F3A56] font-semibold cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5 mr-1" />
                  Back to Teams
                </button>
              </div>

              {activeTeam.callers.length === 0 ? (
                <div className="text-center py-10 bg-[#F3F4F1] rounded-xl border border-dashed border-[#E3E5E0]">
                  <p className="text-xs text-[#5C6670]">No qualifying caller admissions recorded for this team in the selected period.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {activeTeam.callers.map((c) => (
                    <div
                      key={c.caller_id}
                      id={`caller-card-${c.caller_id}`}
                      onClick={() => selectCaller(c.caller_id)}
                      className="bg-white border border-[#E3E5E0] rounded-xl p-5 shadow-xs hover:border-[#1E7344] hover:shadow-md transition-all cursor-pointer group flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-[#EEF0F2] text-[#5C6670]">
                            {c.caller_id}
                          </span>
                          <Award className="w-4 h-4 text-[#1E7344]" />
                        </div>
                        <h4 className="font-bold text-[#17202A] text-sm group-hover:text-[#1E7344] transition-colors">
                          {c.caller_name}
                        </h4>
                        <p className="text-xs text-[#5C6670]">{activeTeam.team_name}</p>
                      </div>

                      <div className="mt-4 pt-3 border-t border-[#E3E5E0] space-y-1">
                        <div className="flex justify-between items-center text-xs">
                          <span className="text-[#5C6670]">Personal Earned Total:</span>
                          <strong className="text-[#1E7344] font-bold">
                            ₹{c.earned_amount.toLocaleString('en-IN')}
                          </strong>
                        </div>
                        <div className="flex justify-between items-center text-xs">
                          <span className="text-[#5C6670]">Qualifying Admissions:</span>
                          <span className="font-semibold text-[#17202A]">{c.qualifying_admissions_count}</span>
                        </div>
                        {c.lost_amount > 0 && (
                          <div className="flex justify-between items-center text-[11px] text-[#A8271F]">
                            <span>Lost to Cancellations:</span>
                            <span>₹{c.lost_amount.toLocaleString('en-IN')}</span>
                          </div>
                        )}
                        <div className="text-[11px] font-bold text-[#1E7344] group-hover:underline flex items-center justify-end gap-1 mt-2">
                          <span>Inspect Applications ({c.applications.length})</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* LEVEL 4: Underlying Qualifying Applications Table */}
          {!loading && (selectedCallerId || (selectedTeamId && activeTeam?.callers.length === 1)) && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-[#17202A] flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#1F3A56]" />
                    Qualifying Applications ({filteredApplications.length} Records)
                  </h3>
                  <p className="text-xs text-[#5C6670]">
                    Immutable ledger records and manager approval details for this scope.
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search student, app ID, college..."
                    className="bg-white border border-[#E3E5E0] rounded-xl px-3 py-1.5 text-xs text-[#17202A] focus:outline-hidden focus:ring-1 focus:ring-[#1F3A56] w-64"
                  />
                  {selectedCallerId && (
                    <button
                      onClick={() => setSelectedCallerId(null)}
                      className="inline-flex items-center text-xs text-[#5C6670] hover:text-[#1F3A56] font-semibold cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5 mr-1" />
                      Back to Callers
                    </button>
                  )}
                </div>
              </div>

              {filteredApplications.length === 0 ? (
                <div className="text-center py-12 bg-[#F3F4F1] rounded-xl border border-dashed border-[#E3E5E0]">
                  <p className="text-xs text-[#5C6670]">No qualifying applications found matching criteria.</p>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-[#E3E5E0]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#EEF0F2] text-[#5C6670] font-bold border-b border-[#E3E5E0]">
                      <tr>
                        <th className="p-3">Application ID</th>
                        <th className="p-3">Student & City</th>
                        <th className="p-3">College & Course</th>
                        <th className="p-3">Beneficiary Caller</th>
                        <th className="p-3">Milestone Stage</th>
                        <th className="p-3">Incentive Status</th>
                        <th className="p-3">Amount</th>
                        <th className="p-3">Final Manager Approval</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E3E5E0] bg-white">
                      {filteredApplications.map((app) => (
                        <tr key={app.application_id} className="hover:bg-[#F3F4F1]/80 transition-colors">
                          <td className="p-3 font-mono font-bold text-[#1F3A56]">
                            {app.application_id}
                          </td>
                          <td className="p-3">
                            <div className="font-semibold text-[#17202A]">{app.student_name}</div>
                            {app.student_phone && (
                              <div className="text-[11px] text-[#5C6670]">{app.student_phone}</div>
                            )}
                          </td>
                          <td className="p-3">
                            <div className="font-medium text-[#17202A]">{app.college_name}</div>
                            <div className="text-[11px] text-[#5C6670]">{app.course_name || 'Undergraduate'}</div>
                          </td>
                          <td className="p-3">
                            <div className="font-semibold text-[#17202A]">{app.caller_name}</div>
                            <div className="text-[10px] text-[#5C6670] font-mono">{app.caller_id}</div>
                          </td>
                          <td className="p-3">
                            <span className="px-2 py-0.5 rounded bg-[#EEF0F2] text-[#5C6670] font-semibold text-[11px]">
                              {app.milestone_stage.replace('_', ' ')}
                            </span>
                          </td>
                          <td className="p-3">
                            {app.status === 'EARNED' && (
                              <span className="px-2 py-0.5 rounded-full bg-[#E7F3EC] text-[#1E7344] font-bold text-[10px]">
                                EARNED
                              </span>
                            )}
                            {app.status === 'LOST' && (
                              <span className="px-2 py-0.5 rounded-full bg-[#FBEBEA] text-[#A8271F] font-bold text-[10px]">
                                LOST (CANCELLED)
                              </span>
                            )}
                            {app.status === 'NOT_CONFIGURED' && (
                              <span className="px-2 py-0.5 rounded-full bg-[#FBF1E1] text-[#9A5B00] font-bold text-[10px]">
                                NOT CONFIGURED
                              </span>
                            )}
                          </td>
                          <td className="p-3">
                            {app.status === 'EARNED' && (
                              <span className="font-bold text-[#1E7344] text-sm">
                                ₹{app.amount ? app.amount.toLocaleString('en-IN') : '0'}
                              </span>
                            )}
                            {app.status === 'LOST' && (
                              <span className="font-semibold text-[#A8271F] line-through text-xs">
                                ₹{app.amount ? app.amount.toLocaleString('en-IN') : '0'}
                              </span>
                            )}
                            {app.status === 'NOT_CONFIGURED' && (
                              <span className="font-semibold text-[#9A5B00] text-xs italic">
                                Unconfigured Rate
                              </span>
                            )}
                          </td>
                          <td className="p-3 text-[11px] text-[#5C6670]">
                            <div>
                              Approved by <strong className="text-[#17202A]">{app.approved_by_manager_name || 'Senior Manager'}</strong>
                            </div>
                            {app.approval_date && (
                              <div className="text-[10px] text-[#5C6670]">
                                {new Date(app.approval_date).toLocaleDateString('en-IN', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                })}
                              </div>
                            )}
                            {app.lost_at && (
                              <div className="text-[10px] text-[#A8271F] mt-0.5 font-medium">
                                Cancelled: {new Date(app.lost_at).toLocaleDateString('en-IN')}
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Bottom Footer */}
        <div className="bg-[#F3F4F1] border-t border-[#E3E5E0] px-6 py-3 flex items-center justify-between text-xs text-[#5C6670]">
          <div className="flex items-center gap-2">
            <span className="font-medium">Callers ERP Incentive Engine:</span>
            <span>Zero payout disbursement without prior rate configuration. Payout processing not implemented.</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-[#E3E5E0] hover:bg-[#E3E5E0] text-[#5C6670] font-bold rounded-lg transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
