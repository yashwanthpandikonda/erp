import React, { useState, useMemo } from 'react';
import { 
  Award, TrendingUp, Clock, AlertCircle, 
  Search, Filter, CheckCircle2, ChevronDown, 
  Building2, ShieldAlert, Sparkles, HelpCircle, 
  ExternalLink, Calendar, RefreshCw, X, ShieldCheck, 
  User, Check, Info, Users, ArrowRight
} from 'lucide-react';
import { useApp, normalizeCourse } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { IncentiveBadge, StageBadge, ReviewBadge } from '../common/Badge';
import { Application } from '../../types/application';

interface TLEarningsViewProps {
  onNavigate: (route: string) => void;
  onSelectApplication: (id: string) => void;
}

export const TLEarningsView: React.FC<TLEarningsViewProps> = ({
  onNavigate,
  onSelectApplication,
}) => {
  const { applications, colleges, branchIncentiveRates, teams } = useApp();
  const { user } = useAuth();

  // Search and filter state
  const [search, setSearch] = useState('');
  const [filterMilestone, setFilterMilestone] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');

  // Find user's assigned team & college
  const myTeam = useMemo(() => {
    return teams.find((t) => t.tlId === user.id || t.id === user.teamId) || {
      id: '1',
      name: user.teamName || 'NIAT Admissions Team',
      branchId: user.branchId || '1',
      tlId: user.id,
      tlName: user.name,
      callerIds: [],
      collegeName: 'National Institute of Applied Technology',
      managerId: '3',
      managerName: 'QA Person 039',
    };
  }, [teams, user.id, user.teamId, user.teamName, user.branchId, user.name]);

  // Personal applications owned by the logged-in Team Leader.
  // Must strictly scope to authoritative creator/referral ownership.
  // Team membership, assigned team, or supervised callers must NEVER contribute to personal incentive portfolio.
  const personalApps = useMemo(() => {
    return applications.filter(
      (a) => a.createdById === user.id || a.assignedCallerId === user.id
    );
  }, [applications, user.id]);

  // Evaluated personal applications with incentive eligibility
  const evaluatedItems = useMemo(() => {
    return personalApps.map((app) => {
      // Find rules applicable for this college
      const rules = branchIncentiveRates.filter((r) => r.collegeId === app.collegeId && r.active);
      const isPersonalReferral = true;

      // Check if any rule is met by approved stage
      let bestRule = rules.find((r) => {
        if (r.milestoneStage === 'FINAL_ENROLLMENT' && app.finalEnrollmentConfirmed && app.reviewStatus === 'APPROVED') return true;
        if (r.milestoneStage === 'INITIAL_ADMISSION' && app.initialAdmissionConfirmed && app.reviewStatus === 'APPROVED') return true;
        if (r.targetStageId && app.stages?.[r.targetStageId]?.reviewStatus === 'APPROVED') return true;
        return false;
      });

      // If not yet approved, check if pending approval on milestone
      let pendingRule = !bestRule ? rules.find((r) => {
        if (r.milestoneStage === 'INITIAL_ADMISSION' && app.stages?.[r.targetStageId || '']?.reviewStatus === 'PENDING_APPROVAL') return true;
        if (r.milestoneStage === 'INITIAL_ADMISSION' && app.reviewStatus === 'PENDING_REVIEW' && app.currentStage === 'INITIAL_ADMISSION') return true;
        if (r.milestoneStage === 'FINAL_ENROLLMENT' && app.reviewStatus === 'PENDING_REVIEW' && app.currentStage === 'FINAL_ENROLLMENT') return true;
        return false;
      }) : undefined;

      const primaryRule = bestRule || pendingRule || rules[0] || null;

      let status: 'ELIGIBLE' | 'PENDING_APPROVAL' | 'IN_PROGRESS' = 'IN_PROGRESS';
      let eligibleAmount = 0;

      if (!primaryRule) {
        // No unconfigured rule default - amount remains strictly 0
        status = 'IN_PROGRESS';
        eligibleAmount = 0;
      } else if (app.lifecycleStatus === 'CANCELLED') {
        status = 'IN_PROGRESS';
        eligibleAmount = 0;
      } else if (bestRule) {
        status = 'ELIGIBLE';
        eligibleAmount = bestRule.amount;
      } else if (pendingRule || app.reviewStatus === 'PENDING_REVIEW') {
        status = 'PENDING_APPROVAL';
        eligibleAmount = primaryRule.amount;
      } else {
        status = 'IN_PROGRESS';
        eligibleAmount = 0;
      }

      return {
        app,
        isPersonalReferral,
        rule: primaryRule || {
          id: 'UNCONFIGURED',
          collegeId: app.collegeId,
          collegeName: app.collegeName,
          ruleName: 'No Configured Rule',
          targetStageId: '',
          targetStageName: 'Unconfigured',
          amount: 0,
          active: false,
          ruleType: 'STAGE_BASED',
          effectiveDate: '',
          description: 'No active incentive rule configured for this institution.',
          milestoneStage: 'UNCONFIGURED',
          milestoneStageLabel: 'Unconfigured',
        },
        status,
        amount: eligibleAmount,
        collegeId: app.collegeId,
        collegeName: app.collegeName,
        milestoneName: primaryRule ? (primaryRule.milestoneStageLabel || primaryRule.targetStageName || 'Admissions Milestone') : 'Unconfigured Rule',
      };
    });
  }, [personalApps, branchIncentiveRates]);

  // Filtered evaluated list
  const filteredItems = useMemo(() => {
    return evaluatedItems.filter((item) => {
      // Status filter
      if (filterStatus !== 'ALL' && item.status !== filterStatus) return false;

      // Milestone filter
      if (filterMilestone !== 'ALL' && item.rule.milestoneStage !== filterMilestone) return false;

      // Search query
      if (search.trim()) {
        const q = search.toLowerCase();
        const studentMatch = item.app.studentName.toLowerCase().includes(q);
        const idMatch = item.app.id.toLowerCase().includes(q);
        const phoneMatch = item.app.studentPhone.includes(q);
        const callerMatch = (item.app.assignedCallerName || '').toLowerCase().includes(q);
        if (!studentMatch && !idMatch && !phoneMatch && !callerMatch) return false;
      }

      return true;
    });
  }, [evaluatedItems, filterStatus, filterMilestone, search]);

  // Aggregate Metrics
  const eligibleItems = useMemo(() => 
    evaluatedItems.filter((item) => item.status === 'ELIGIBLE'), 
    [evaluatedItems]
  );

  const pendingItems = useMemo(() => 
    evaluatedItems.filter((item) => item.status === 'PENDING_APPROVAL'), 
    [evaluatedItems]
  );

  const inProgressItems = useMemo(() => 
    evaluatedItems.filter((item) => item.status === 'IN_PROGRESS'), 
    [evaluatedItems]
  );

  const totalEligibleAmount = useMemo(() => 
    eligibleItems.reduce((acc, curr) => acc + curr.amount, 0),
    [eligibleItems]
  );

  const totalPendingAmount = useMemo(() => 
    pendingItems.reduce((acc, curr) => acc + curr.amount, 0),
    [pendingItems]
  );

  // Milestone breakdown
  const milestoneBreakdown = useMemo(() => {
    const map = new Map<string, { milestone: string; count: number; totalAmount: number; college: string }>();

    eligibleItems.forEach((item) => {
      const key = `${item.collegeName} — ${item.milestoneName}`;
      const entry = map.get(key) || {
        milestone: item.milestoneName,
        college: item.collegeName,
        count: 0,
        totalAmount: 0,
      };
      entry.count += 1;
      entry.totalAmount += item.amount;
      map.set(key, entry);
    });

    return Array.from(map.values());
  }, [eligibleItems]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* 1. Header Banner */}
      <div className="bg-white p-6 rounded-2xl border border-[#E3E5E0] shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase bg-[#E5EBF1] text-[#13283A]">
              Team Leader Incentive Portfolio
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#E7F3EC] text-[#1E7344] border border-[#E7F3EC]">
              <ShieldCheck className="w-3.5 h-3.5" />
              Assigned College: {myTeam.collegeName}
            </span>
          </div>

          <h1 className="text-xl font-bold text-[#17202A] mt-2">
            Incentive Eligibility & Rewards Overview
          </h1>
          <p className="text-xs text-[#5C6670] mt-0.5">
            Logged in as <strong>{user.name}</strong> (Team Leader) · Personal Referral Incentive Portfolio
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3 py-1.5 rounded-lg bg-[#E5EBF1] border border-[#E5EBF1] text-[#13283A] text-xs font-semibold flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#1F3A56]" />
            <span>Personal Portfolio Scope</span>
          </span>
        </div>
      </div>

      {/* 2. Key Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Total Approved Incentive Eligible */}
        <div className="bg-white p-5 rounded-xl border border-[#E3E5E0] shadow-xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-[#5C6670] uppercase tracking-wider">
              Total Incentive Eligible
            </div>
            <div className="text-2xl font-bold text-[#17202A] mt-1">
              ₹{totalEligibleAmount.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] text-[#1E7344] font-semibold mt-0.5 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Approved milestone rules</span>
            </div>
          </div>
          <div className="w-12 h-12 rounded-xl bg-[#E7F3EC] text-[#1E7344] flex items-center justify-center">
            <Award className="w-6 h-6" />
          </div>
        </div>

        {/* Card 2: Pending Eligibility */}
        <div className="bg-white p-5 rounded-xl border border-[#E3E5E0] shadow-xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-[#5C6670] uppercase tracking-wider">
              Pending Eligibility
            </div>
            <div className="text-2xl font-bold text-[#17202A] mt-1">
              ₹{totalPendingAmount.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] text-[#9A5B00] font-semibold mt-0.5 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              <span>{pendingItems.length} submission(s) in review</span>
            </div>
          </div>
          <div className="w-12 h-12 rounded-xl bg-[#FBF1E1] text-[#9A5B00] flex items-center justify-center">
            <Clock className="w-6 h-6" />
          </div>
        </div>

        {/* Card 3: Qualifying Applications */}
        <div className="bg-white p-5 rounded-xl border border-[#E3E5E0] shadow-xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-[#5C6670] uppercase tracking-wider">
              Qualifying Applications
            </div>
            <div className="text-2xl font-bold text-[#17202A] mt-1">
              {eligibleItems.length}
            </div>
            <div className="text-[11px] text-[#1F3A56] font-semibold mt-0.5">
              Personal qualifying referrals
            </div>
          </div>
          <div className="w-12 h-12 rounded-xl bg-[#E5EBF1] text-[#1F3A56] flex items-center justify-center">
            <TrendingUp className="w-6 h-6" />
          </div>
        </div>

        {/* Card 4: Personal Pipeline */}
        <div className="bg-white p-5 rounded-xl border border-[#E3E5E0] shadow-xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-[#5C6670] uppercase tracking-wider">
              In-Progress Applications
            </div>
            <div className="text-2xl font-bold text-[#17202A] mt-1">
              {inProgressItems.length}
            </div>
            <div className="text-[11px] text-[#1F3A56] font-semibold mt-0.5 truncate max-w-[150px]">
              Active Referrals
            </div>
          </div>
          <div className="w-12 h-12 rounded-xl bg-[#E5EBF1] text-[#1F3A56] flex items-center justify-center">
            <Building2 className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* 3. Governance Policy Notice */}
      <div className="p-4 bg-[#FBF1E1] border border-[#FBF1E1] rounded-xl text-xs text-[#9A5B00] flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-[#9A5B00] shrink-0 mt-0.5" />
        <div>
          <div className="font-bold text-[#9A5B00]">Official Incentive Eligibility Policy:</div>
          <p className="text-[#9A5B00] mt-0.5 leading-relaxed text-[11px]">
            Incentive amounts displayed represent verified performance eligibility based on approved milestone stages configured by Super Admin Raja. 
            <strong> Amounts are not labeled as paid</strong> until actual payout disbursements are completed through corporate payroll. Cancelled applications are strictly excluded from reward computations.
          </p>
        </div>
      </div>

      {/* 4. Incentives Earned by College and Milestone */}
      <div className="bg-white p-5 rounded-2xl border border-[#E3E5E0] shadow-xs space-y-3">
        <div className="flex items-center justify-between border-b border-[#E3E5E0] pb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#1F3A56]" />
            <h3 className="text-sm font-bold text-[#17202A]">Incentives Earned by College & Milestone</h3>
          </div>
          <span className="text-xs text-[#5C6670] font-medium">
            {milestoneBreakdown.length} qualifying milestone category(ies)
          </span>
        </div>

        {milestoneBreakdown.length === 0 ? (
          <div className="py-8 text-center text-[#5C6670] text-xs">
            No approved personal milestones achieved yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-1">
            {milestoneBreakdown.map((item, idx) => (
              <div 
                key={idx}
                className="p-4 rounded-xl border border-[#E3E5E0] bg-[#F3F4F1]/60 hover:bg-[#F3F4F1] transition-colors flex items-center justify-between"
              >
                <div>
                  <div className="text-[11px] font-semibold text-[#5C6670]">{item.college}</div>
                  <div className="text-sm font-bold text-[#17202A] mt-0.5">{item.milestone}</div>
                  <div className="text-xs text-[#5C6670] mt-1 font-medium">
                    {item.count} qualifying candidate(s)
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-base font-bold text-[#1E7344]">
                    ₹{item.totalAmount.toLocaleString('en-IN')}
                  </div>
                  <span className="inline-block mt-0.5 px-2 py-0.5 bg-[#E7F3EC] text-[#1E7344] text-[10px] font-bold rounded-full">
                    Eligible
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 5. Table of Qualifying Applications */}
      <div className="bg-white rounded-2xl border border-[#E3E5E0] shadow-xs overflow-hidden">
        {/* Table Toolbar */}
        <div className="p-5 border-b border-[#E3E5E0] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-[#17202A]">
              Qualifying Applications Table
            </h3>
            <p className="text-xs text-[#5C6670] mt-0.5">
              Review individual candidate milestone qualification and incentive entitlement.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            {/* Search */}
            <div className="relative min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-[#5C6670] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search student, app ID..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 border border-[#E3E5E0] rounded-lg bg-[#F3F4F1] focus:bg-white focus:outline-none focus:border-[#1F3A56]"
              />
            </div>

            {/* Status Filter */}
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="border border-[#E3E5E0] rounded-lg px-2.5 py-1.5 bg-white font-semibold text-[#5C6670]"
            >
              <option value="ALL">All Statuses</option>
              <option value="ELIGIBLE">Eligible (Approved)</option>
              <option value="PENDING_APPROVAL">Pending Review</option>
              <option value="IN_PROGRESS">In Progress</option>
            </select>

            {/* Milestone Filter */}
            <select
              value={filterMilestone}
              onChange={(e) => setFilterMilestone(e.target.value)}
              className="border border-[#E3E5E0] rounded-lg px-2.5 py-1.5 bg-white font-semibold text-[#5C6670]"
            >
              <option value="ALL">All Milestones</option>
              <option value="INITIAL_ADMISSION">Seat Reservation / Initial</option>
              <option value="FINAL_ENROLLMENT">Final Enrollment</option>
              <option value="CAMPUS_VISIT">Campus Tour</option>
            </select>
          </div>
        </div>

        {/* Applications List */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E3E5E0] bg-[#F3F4F1]/80 text-[#5C6670] font-semibold">
                <th className="py-3 px-4">Application & Student</th>
                <th className="py-3 px-4">Creator / Telecaller</th>
                <th className="py-3 px-4">College & Program</th>
                <th className="py-3 px-4">Current Milestone Reached</th>
                <th className="py-3 px-4">Configured Rule</th>
                <th className="py-3 px-3 text-center">Eligibility Status</th>
                <th className="py-3 px-4 text-right">Incentive Amount</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3E5E0]">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[#5C6670]">
                    No personal qualifying applications found matching the selected filters.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => (
                  <tr key={item.app.id} className="hover:bg-[#F3F4F1]/70 transition-colors">
                    {/* App ID & Student */}
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-[#17202A]">{item.app.studentName}</div>
                      <div className="font-mono text-[11px] text-[#1F3A56] flex items-center gap-1.5 mt-0.5">
                        <span>{item.app.id}</span>
                        <span className="px-1.5 py-0.2 bg-[#E5EBF1] text-[#1F3A56] font-bold text-[9px] rounded-sm">
                          Personal Referral
                        </span>
                      </div>
                    </td>

                    {/* Creator / Telecaller */}
                    <td className="py-3.5 px-4 text-[#5C6670]">
                      <div className="font-semibold">{item.app.createdByName || user.name}</div>
                      <div className="text-[10px] text-[#5C6670] font-mono">
                        Authoritative Owner
                      </div>
                    </td>

                    {/* College & Program */}
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-[#17202A]">{item.app.collegeName}</div>
                      <div className="text-[11px] text-[#5C6670]">{normalizeCourse(item.app.courseOfInterest)}</div>
                    </td>

                    {/* Milestone Reached */}
                    <td className="py-3.5 px-4">
                      <StageBadge stage={item.app.currentStage} stageName={item.app.currentStageName} />
                      <div className="text-[10px] text-[#5C6670] mt-0.5">
                        {item.app.reviewStatus === 'APPROVED' ? 'Approved milestone' : 'Awaiting reviewer'}
                      </div>
                    </td>

                    {/* Configured Rule */}
                    <td className="py-3.5 px-4 text-[#5C6670]">
                      <div className="font-semibold text-[#17202A] text-[11px]">{item.rule.ruleName}</div>
                      <div className="text-[10px] text-[#5C6670] truncate max-w-[160px]">{item.rule.description}</div>
                    </td>

                    {/* Eligibility Status */}
                    <td className="py-3.5 px-3 text-center">
                      <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                        item.status === 'ELIGIBLE' 
                          ? 'bg-[#E7F3EC] text-[#1E7344] border border-[#E7F3EC]' 
                          : item.status === 'PENDING_APPROVAL'
                          ? 'bg-[#FBF1E1] text-[#9A5B00] border border-[#FBF1E1]'
                          : 'bg-[#EEF0F2] text-[#5C6670]'
                      }`}>
                        {item.status === 'ELIGIBLE' ? 'Eligible' : item.status === 'PENDING_APPROVAL' ? 'Pending Approval' : 'In Progress'}
                      </span>
                    </td>

                    {/* Incentive Amount */}
                    <td className="py-3.5 px-4 text-right">
                      <div className={`font-mono font-bold text-sm ${
                        item.status === 'ELIGIBLE' 
                          ? 'text-[#1E7344]' 
                          : item.status === 'PENDING_APPROVAL'
                          ? 'text-[#9A5B00]'
                          : 'text-[#5C6670]'
                      }`}>
                        {item.amount > 0 ? `₹${item.amount.toLocaleString('en-IN')}` : '—'}
                      </div>
                      <div className="text-[9px] text-[#5C6670]">
                        {item.status === 'ELIGIBLE' ? 'Milestone met' : 'Target reward'}
                      </div>
                    </td>

                    {/* Action */}
                    <td className="py-3.5 px-4 text-right">
                      <button
                        onClick={() => onSelectApplication(item.app.id)}
                        className="px-2.5 py-1 bg-[#EEF0F2] hover:bg-[#E5EBF1] text-[#5C6670] hover:text-[#1F3A56] font-semibold rounded-lg text-xs transition-colors cursor-pointer"
                      >
                        Inspect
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
