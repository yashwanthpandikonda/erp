import React, { useState, useMemo } from 'react';
import { 
  Award, TrendingUp, Clock, AlertCircle, 
  Search, Filter, CheckCircle2, ChevronDown, 
  Building2, ShieldAlert, Sparkles, HelpCircle, 
  ExternalLink, Calendar, RefreshCw, X
} from 'lucide-react';
import { useApp, normalizeCourse } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { IncentiveBadge, StageBadge, ReviewBadge } from '../common/Badge';
import { isInReportingPeriod } from '../../utils/reportingPeriods';

interface CallerEarningsViewProps {
  onNavigate: (route: string) => void;
  onSelectApplication: (id: string) => void;
}

export const CallerEarningsView: React.FC<CallerEarningsViewProps> = ({
  onNavigate,
  onSelectApplication,
}) => {
  const { applications, colleges, branchIncentiveRates, getReferralIncentive } = useApp();
  const { user } = useAuth();

  // Search & Filter state
  const [search, setSearch] = useState('');
  const [filterCollege, setFilterCollege] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterDateRange, setFilterDateRange] = useState('ALL');

  // Caller referrals only
  const myApps = useMemo(() => {
    return applications.filter(
      (a) => a.assignedCallerId === user.id || a.createdById === user.id
    );
  }, [applications, user.id]);

  // Evaluate incentive details for each referral
  const evaluatedItems = useMemo(() => {
    return myApps.map((app) => {
      const evaluation = getReferralIncentive(app);
      return {
        app,
        ...evaluation,
      };
    });
  }, [myApps, getReferralIncentive]);

  // Aggregate Metrics
  const eligibleItems = useMemo(() => 
    evaluatedItems.filter((item) => item.status === 'ELIGIBLE'), 
    [evaluatedItems]
  );

  const pendingReviewItems = useMemo(() => 
    evaluatedItems.filter((item) => item.status === 'PENDING_REVIEW'), 
    [evaluatedItems]
  );

  const inProgressItems = useMemo(() => 
    evaluatedItems.filter((item) => item.status === 'IN_PROGRESS'), 
    [evaluatedItems]
  );

  const totalIncentiveEarned = useMemo(() => 
    eligibleItems.reduce((acc, curr) => acc + curr.amount, 0),
    [eligibleItems]
  );

  const totalPendingIncentive = useMemo(() => 
    pendingReviewItems.reduce((acc, curr) => acc + curr.amount, 0),
    [pendingReviewItems]
  );

  const potentialInProgressIncentive = useMemo(() => 
    inProgressItems.reduce((acc, curr) => acc + curr.amount, 0),
    [inProgressItems]
  );

  // College-wise breakdown of earned incentives
  const collegeBreakdown = useMemo(() => {
    const map = new Map<string, { collegeName: string; count: number; earned: number; totalAssigned: number }>();

    colleges.forEach((col) => {
      map.set(col.id, {
        collegeName: col.name,
        count: 0,
        earned: 0,
        totalAssigned: 0,
      });
    });

    evaluatedItems.forEach((item) => {
      const entry = map.get(item.collegeId) || {
        collegeName: item.collegeName,
        count: 0,
        earned: 0,
        totalAssigned: 0,
      };
      entry.totalAssigned += 1;
      if (item.status === 'ELIGIBLE') {
        entry.count += 1;
        entry.earned += item.amount;
      }
      map.set(item.collegeId, entry);
    });

    return Array.from(map.entries())
      .filter(([_, val]) => val.totalAssigned > 0)
      .sort((a, b) => b[1].earned - a[1].earned);
  }, [colleges, evaluatedItems]);

  // Filtered referrals list for table
  const filteredItems = useMemo(() => {
    const now = new Date();
    return evaluatedItems.filter((item) => {
      if (filterCollege !== 'ALL' && item.collegeId !== filterCollege) return false;
      if (filterStatus !== 'ALL' && item.status !== filterStatus) return false;

      // Date range filtering
      if (filterDateRange !== 'ALL') {
        if (!isInReportingPeriod(item.app.createdAt, filterDateRange, now)) return false;
      }

      // Search query
      if (search.trim()) {
        const q = search.toLowerCase().trim();
        return (
          item.studentName.toLowerCase().includes(q) ||
          item.studentPhone.includes(q) ||
          item.collegeName.toLowerCase().includes(q) ||
          item.applicationId.toLowerCase().includes(q)
        );
      }

      return true;
    });
  }, [evaluatedItems, filterCollege, filterStatus, filterDateRange, search]);



  return (
    <div className="space-y-6">
      {/* 1. Header with Policy Explainer */}
      <div className="bg-gradient-to-r from-[#13283A] via-[#1C3549] to-[#1F3A56] text-white rounded-2xl p-6 sm:p-8 shadow-xl border border-[#1F3A56]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-[#9A5B00] text-[#9A5B00] border border-[#9A5B00] flex items-center gap-1.5 shadow-2xs">
                <Award className="w-3.5 h-3.5" />
                Performance Incentives Dashboard
              </span>
              <span className="text-xs text-[#5C6670] font-medium">
                • {user.name} ({user.branchName})
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
              Caller Incentive & Milestones
            </h1>
            <p className="text-xs sm:text-sm text-[#5C6670] max-w-2xl leading-relaxed">
              Incentive eligibility is calculated dynamically based on each university partner's approved milestone. 
              Only official, manager-approved stages count towards earnings.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              onClick={() => onNavigate('/caller/referrals')}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#1F3A56] hover:bg-[#13283A] text-white text-xs font-bold rounded-xl shadow-md transition-colors cursor-pointer"
            >
              <span>My Referrals ({myApps.length})</span>
            </button>
          </div>
        </div>

        {/* Policy Notice Box */}
        <div className="mt-6 pt-5 border-t border-white/10 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-[#5C6670]">
          <div className="flex items-start gap-2.5 bg-white/5 p-3 rounded-xl border border-white/10">
            <Sparkles className="w-4 h-4 text-[#9A5B00] shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-white block">Application-Stage Incentive Colleges</span>
              <span>Eligible early when the student confirms seat token or verified campus tour (e.g. GITAM, KLU, Chaitanya).</span>
            </div>
          </div>

          <div className="flex items-start gap-2.5 bg-white/5 p-3 rounded-xl border border-white/10">
            <Building2 className="w-4 h-4 text-[#C98A24] shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-white block">Final-Admission Incentive Colleges</span>
              <span>Eligible strictly after formal orientation and final enrollment confirmation (e.g. Anurag, Mahindra, Amrita).</span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Key Earnings Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Incentive Eligible */}
        <div className="bg-gradient-to-br from-[#E7F3EC] to-[#E7F3EC] p-5 rounded-2xl border border-[#E7F3EC] shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-[#1E7344] uppercase tracking-wider">Total Incentive Eligible</span>
            <span className="p-2 rounded-xl bg-[#E7F3EC] text-[#1E7344]">
              <Award className="w-4 h-4" />
            </span>
          </div>
          <div className="text-3xl font-black text-[#1E7344]">
            ₹{totalIncentiveEarned.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-[#1E7344] font-medium mt-1 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#1E7344]" />
            <span>Eligible under approved milestone rules</span>
          </div>
        </div>

        {/* Pending Review Incentive */}
        <div className="bg-gradient-to-br from-[#FBF1E1] to-[#FBF1E1] p-5 rounded-2xl border border-[#FBF1E1] shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-[#9A5B00] uppercase tracking-wider">Pending Review</span>
            <span className="p-2 rounded-xl bg-[#FBF1E1] text-[#9A5B00]">
              <Clock className="w-4 h-4" />
            </span>
          </div>
          <div className="text-3xl font-black text-[#9A5B00]">
            ₹{totalPendingIncentive.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-[#9A5B00] font-medium mt-1">
            {pendingReviewItems.length} submission(s) awaiting manager sign-off
          </div>
        </div>

        {/* Incentive-Eligible Referrals Count */}
        <div className="bg-white p-5 rounded-2xl border border-[#E3E5E0] shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-[#5C6670] uppercase tracking-wider">Eligible Referrals</span>
            <span className="p-2 rounded-xl bg-[#E5EBF1] text-[#1F3A56]">
              <CheckCircle2 className="w-4 h-4" />
            </span>
          </div>
          <div className="text-3xl font-black text-[#17202A]">
            {eligibleItems.length}
          </div>
          <div className="text-[11px] text-[#5C6670] font-medium mt-1">
            Out of {myApps.length} total referrals ({Math.round((eligibleItems.length / (myApps.length || 1)) * 100)}% unlocked)
          </div>
        </div>

        {/* In-Progress Pipeline Potential */}
        <div className="bg-white p-5 rounded-2xl border border-[#E3E5E0] shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-[#5C6670] uppercase tracking-wider">Pipeline Potential</span>
            <span className="p-2 rounded-xl bg-[#E5EBF1] text-[#1F3A56]">
              <TrendingUp className="w-4 h-4" />
            </span>
          </div>
          <div className="text-3xl font-black text-[#1F3A56]">
            ₹{potentialInProgressIncentive.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-[#5C6670] font-medium mt-1">
            {inProgressItems.length} referrals advancing to milestone
          </div>
        </div>
      </div>

      {/* 3. College-Wise Incentive Breakdown Chips/Cards */}
      <div className="bg-white p-5 rounded-2xl border border-[#E3E5E0] shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#17202A]">College-Wise Earnings Breakdown</h3>
            <p className="text-xs text-[#5C6670]">Summary of unlocked rewards across partner institutions</p>
          </div>
          <span className="text-xs font-semibold px-2.5 py-0.5 rounded bg-[#EEF0F2] text-[#5C6670]">
            {collegeBreakdown.length} Colleges Active
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          {collegeBreakdown.map(([collegeId, data]) => {
            const rule = branchIncentiveRates.find((r) => r.collegeId === collegeId);
            return (
              <div
                key={collegeId}
                onClick={() => setFilterCollege(filterCollege === collegeId ? 'ALL' : collegeId)}
                className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
                  filterCollege === collegeId
                    ? 'border-[#1F3A56] bg-[#E5EBF1]/60 shadow-xs ring-1 ring-[#1F3A56]'
                    : 'border-[#E3E5E0] bg-[#F3F4F1]/50 hover:bg-[#F3F4F1] hover:border-[#E3E5E0]'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#17202A] truncate max-w-[160px]" title={data.collegeName}>
                    {data.collegeName}
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white border border-[#E3E5E0] text-[#5C6670]">
                    {data.count} Eligible
                  </span>
                </div>

                <div className="mt-2 flex items-baseline justify-between">
                  <span className="text-lg font-black text-[#17202A]">
                    ₹{data.earned.toLocaleString('en-IN')}
                  </span>
                  <span className="text-[10px] text-[#5C6670]">
                    {rule?.ruleType === 'STAGE_BASED' ? 'Stage-Based' : 'Final Enroll'}
                  </span>
                </div>

                <div className="text-[10px] text-[#5C6670] mt-1 truncate">
                  Milestone: {rule?.milestoneStageLabel?.split('. ')[1] || rule?.targetStageName || 'Enrollment'}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. Earnings Table & Filters */}
      <div className="bg-white rounded-2xl border border-[#E3E5E0] shadow-xs overflow-hidden">
        {/* Table Filter Controls */}
        <div className="p-4 sm:p-5 border-b border-[#E3E5E0] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#17202A]">Referrals Incentive Ledger</h3>
              <p className="text-xs text-[#5C6670]">Detailed breakdown of milestone eligibility per student referral</p>
            </div>

            <div className="text-xs text-[#5C6670] font-medium">
              Showing <span className="font-bold text-[#17202A]">{filteredItems.length}</span> records
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {/* Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#5C6670] absolute left-3 top-3" />
              <input
                type="text"
                placeholder="Search student or phone..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs border border-[#E3E5E0] rounded-xl focus:outline-hidden focus:border-[#1F3A56] bg-[#F3F4F1]/50"
              />
            </div>

            {/* Filter College */}
            <div>
              <select
                value={filterCollege}
                onChange={(e) => setFilterCollege(e.target.value)}
                className="w-full py-2 px-3 text-xs border border-[#E3E5E0] rounded-xl bg-[#F3F4F1]/50 focus:outline-hidden focus:border-[#1F3A56]"
              >
                <option value="ALL">All Colleges</option>
                {colleges.map((col) => (
                  <option key={col.id} value={col.id}>
                    {col.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Filter Eligibility Status */}
            <div>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="w-full py-2 px-3 text-xs border border-[#E3E5E0] rounded-xl bg-[#F3F4F1]/50 focus:outline-hidden focus:border-[#1F3A56]"
              >
                <option value="ALL">All Eligibility Statuses</option>
                <option value="ELIGIBLE">Eligible (Earned)</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="PENDING_REVIEW">Pending Review</option>
                <option value="NOT_ELIGIBLE">Not Eligible</option>
              </select>
            </div>

            {/* Filter Date Range */}
            <div>
              <select
                value={filterDateRange}
                onChange={(e) => setFilterDateRange(e.target.value)}
                className="w-full py-2 px-3 text-xs border border-[#E3E5E0] rounded-xl bg-[#F3F4F1]/50 focus:outline-hidden focus:border-[#1F3A56]"
              >
                <option value="ALL">All Time</option>
                <option value="30_DAYS">Last 30 Days</option>
                <option value="60_DAYS">Last 60 Days</option>
                <option value="90_DAYS">Last 90 Days</option>
              </select>
            </div>
          </div>
        </div>

        {/* Table Content */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-[#F3F4F1] border-b border-[#E3E5E0] text-[#5C6670] font-semibold">
                <th className="py-3 px-4">Student</th>
                <th className="py-3 px-3">College</th>
                <th className="py-3 px-3">Current Approved Stage</th>
                <th className="py-3 px-3">Incentive Milestone</th>
                <th className="py-3 px-3">Eligibility Status</th>
                <th className="py-3 px-3">Incentive Amount</th>
                <th className="py-3 px-3">Eligible Date</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3E5E0]">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[#5C6670]">
                    No incentive records match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => (
                  <tr
                    key={item.applicationId}
                    onClick={() => onSelectApplication(item.applicationId)}
                    className="hover:bg-[#F3F4F1]/80 transition-colors cursor-pointer group"
                  >
                    {/* Student */}
                    <td className="py-3 px-4">
                      <div className="font-bold text-[#17202A] group-hover:text-[#1F3A56] transition-colors">
                        {item.studentName}
                      </div>
                      <div className="flex items-center gap-1.5 text-[10px] text-[#5C6670] font-mono mt-0.5">
                        <span>{item.applicationId}</span>
                        <span>•</span>
                        <span>+91 {item.studentPhone}</span>
                      </div>
                    </td>

                    {/* College */}
                    <td className="py-3 px-3">
                      <div className="font-semibold text-[#17202A] line-clamp-1">{item.collegeName}</div>
                      <div className="text-[10px] text-[#5C6670]">{normalizeCourse(item.app.courseOfInterest)}</div>
                    </td>

                    {/* Current Stage */}
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-[#17202A] text-xs">
                          {item.currentStageName || item.currentStage}
                        </span>
                        {item.app.lifecycleStatus === 'CANCELLED' && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-[#FBEBEA] text-[#A8271F] border border-[#A8271F]">
                            Cancelled
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Incentive Milestone */}
                    <td className="py-3 px-3">
                      <div className="text-[#17202A] font-medium">{item.milestoneStageLabel}</div>
                      <span className="text-[10px] text-[#1F3A56] bg-[#E5EBF1] px-1.5 py-0.2 rounded font-medium">
                        {item.milestoneStage === 'FINAL_ENROLLMENT' ? 'Final-Admission Rule' : 'Application-Stage Rule'}
                      </span>
                    </td>

                    {/* Eligibility Status */}
                    <td className="py-3 px-3">
                      <IncentiveBadge status={item.status} />
                    </td>

                    {/* Incentive Amount */}
                    <td className="py-3 px-3">
                      <span className={`font-mono font-black text-sm ${
                        item.status === 'ELIGIBLE' 
                          ? 'text-[#1E7344]' 
                          : item.status === 'PENDING_REVIEW' 
                            ? 'text-[#9A5B00]' 
                            : 'text-[#5C6670]'
                      }`}>
                        ₹{item.amount.toLocaleString('en-IN')}
                      </span>
                    </td>

                    {/* Eligible Date */}
                    <td className="py-3 px-3 text-[#5C6670] font-mono text-[11px]">
                      {item.eligibleDate ? (
                        <span className="flex items-center gap-1 text-[#1E7344] font-semibold">
                          <CheckCircle2 className="w-3 h-3 text-[#1E7344]" />
                          {item.eligibleDate}
                        </span>
                      ) : (
                        <span className="text-[#5C6670]">—</span>
                      )}
                    </td>

                    {/* Action */}
                    <td className="py-3 px-4 text-right">
                      <button className="text-xs font-bold text-[#1F3A56] hover:text-[#13283A]">
                        View Details →
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
};
