import React, { useState, useMemo } from 'react';
import { 
  Search, Filter, ChevronDown, ChevronUp, 
  Check, Info, Plus, Eye, EyeOff, 
  X, ExternalLink, Calendar, MapPin, 
  Phone, Sparkles, Building2, CheckCircle2, Clock, AlertTriangle, UserCheck
} from 'lucide-react';
import { useApp, normalizeCourse } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { Application, ApplicationStage } from '../../types/application';
import { StageUpdateModal } from './StageUpdateModal';
import { CancellationRequestModal } from './CancellationRequestModal';
import { calculateStageProgress } from '../../utils/stageProgress';
import { formatISTDate, formatISTTime, formatISTDateTime, getApplicationLastActivity } from '../../utils/dateUtils';
import { ReviewBadge } from '../common/Badge';

interface CallerReferralsViewProps {
  initialStatusFilter?: string;
  onNavigate: (route: string) => void;
  onSelectApplication: (id: string) => void;
  onOpenQuickAdd: () => void;
}

export const CallerReferralsView: React.FC<CallerReferralsViewProps> = ({
  initialStatusFilter,
  onNavigate,
  onSelectApplication,
  onOpenQuickAdd,
}) => {
  const { 
    applications, 
    colleges, 
    workflows, 
    teams,
    employees,
    branchIncentiveRates, 
    getReferralIncentive, 
    createApplication, 
    checkDuplicate,
    getCollegeWorkflow, 
    getWorkflowVersion
  } = useApp();
  const { user } = useAuth();

  // TL Tab State: 'MY_REFERRALS' vs 'TEAM_REFERRALS'
  const isTeamLeader = user.role === 'TEAM_LEADER' || user.role === 'SUPER_ADMIN' || user.role === 'BRANCH_ADMIN' || user.role === 'MANAGER';
  const [tlTab, setTlTab] = useState<'MY_REFERRALS' | 'TEAM_REFERRALS'>('MY_REFERRALS');

  // Search & Filter State
  const [search, setSearch] = useState('');
  const [showFilterPanel, setShowFilterPanel] = useState(false);
  const [filterCollege, setFilterCollege] = useState('ALL');
  const [filterStage, setFilterStage] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState(initialStatusFilter || 'ALL');

  React.useEffect(() => {
    if (initialStatusFilter) {
      setFilterStatus(initialStatusFilter);
    }
  }, [initialStatusFilter]);

  // Accordion Expand/Collapse State (stores open application IDs)
  const [expandedAppIds, setExpandedAppIds] = useState<Set<string>>(new Set(['APP-2026-020'])); // Sharon valli default open

  // Privacy toggle: Phone number masking
  const [maskPhones, setMaskPhones] = useState(false);

  // Stage Update Modal State
  const [stageModalApp, setStageModalApp] = useState<Application | null>(null);
  const [resubmitStageId, setResubmitStageId] = useState<string | undefined>(undefined);
  const [resubmitReason, setResubmitReason] = useState<string | undefined>(undefined);

  // Cancellation Modal State
  const [cancellationModalApp, setCancellationModalApp] = useState<Application | null>(null);

  // 1. Strictly caller's own permitted records
  const myReferrals = useMemo(() => {
    if (user.role === 'SUPER_ADMIN' || user.role === 'BRANCH_ADMIN' || user.role === 'MANAGER') {
      return applications.filter(
        (a) => a.assignedCallerId === 'USR-CALLER-01' || a.assignedCallerId === user.id || a.createdById === user.id || a.createdById === 'USR-CALLER-01'
      );
    }
    return applications.filter(
      (a) => a.assignedCallerId === user.id || a.createdById === user.id
    );
  }, [applications, user.id, user.role]);

  // 2. Applications referred by TL's team members
  const teamReferrals = useMemo(() => {
    const employee = employees.find((e) => e.id === user.id);
    const userTeamId = employee?.teamId || 'TEAM-HYD-NIAT';
    const team = teams.find((t) => t.id === userTeamId || t.tlId === user.id);
    const callerIds = team?.callerIds || ['USR-CALLER-01', 'USR-CALLER-02'];

    return applications.filter((a) => {
      // Belongs to TL's team or assigned callers
      return a.teamId === userTeamId || a.assignedTLId === user.id || callerIds.includes(a.assignedCallerId);
    });
  }, [applications, user.id, employees, teams]);

  // Active dataset based on TL Tab selection
  const activeReferralsDataset = (user.role === 'TEAM_LEADER' && tlTab === 'TEAM_REFERRALS') ? teamReferrals : myReferrals;

  // Filtered referrals list
  const filteredReferrals = useMemo(() => {
    return activeReferralsDataset
      .filter((app) => {
        // College Filter
        if (filterCollege !== 'ALL' && app.collegeId !== filterCollege) return false;

        // Stage Filter
        if (filterStage !== 'ALL' && app.currentStage !== filterStage) return false;

        // Status Filter (Supporting all KPI card filtered views)
        if (filterStatus !== 'ALL') {
          const inc = getReferralIncentive(app);
          if (filterStatus === 'RE_REFER' && app.lifecycleStatus !== 'ACTIVE') return false;
          if (filterStatus === 'ELIGIBLE' && inc.status !== 'ELIGIBLE') return false;
          if (filterStatus === 'PENDING' && (app.reviewStatus !== 'PENDING_REVIEW' || app.lifecycleStatus === 'CANCELLED')) return false;
          if (filterStatus === 'APPROVED' && (app.reviewStatus !== 'APPROVED' || app.lifecycleStatus === 'CANCELLED')) return false;
          if (filterStatus === 'IN_PROGRESS' && (app.lifecycleStatus !== 'ACTIVE' || app.reviewStatus !== 'APPROVED' || app.currentStage === 'FINAL_ENROLLMENT')) return false;
          if (filterStatus === 'INITIAL_ADMISSION') {
            const isInitial = app.lifecycleStatus !== 'CANCELLED' && app.reviewStatus === 'APPROVED' && (
              app.currentStage === 'INITIAL_ADMISSION' || 
              app.currentStage === 'FINAL_ENROLLMENT' || 
              app.initialAdmissionConfirmed || 
              app.currentStageName?.toLowerCase().includes('initial admission') || 
              app.currentStageName?.toLowerCase().includes('seat reservation')
            );
            if (!isInitial) return false;
          }
          if (filterStatus === 'FINAL_ENROLLED') {
            const isFinal = app.lifecycleStatus !== 'CANCELLED' && app.reviewStatus === 'APPROVED' && (
              app.currentStage === 'FINAL_ENROLLMENT' || 
              app.finalEnrollmentConfirmed
            );
            if (!isFinal) return false;
          }
          if (filterStatus === 'CANCELLED' && app.lifecycleStatus !== 'CANCELLED') return false;
        }

        // Search Query: Name, Mobile, College Name, ID, Lead Owner
        if (search.trim()) {
          const q = search.toLowerCase().trim();
          const collegeName = (colleges.find((c) => c.id === app.collegeId)?.name || app.collegeName).toLowerCase();
          const ownerName = (app.assignedCallerName || app.createdByName || '').toLowerCase();
          return (
            app.studentName.toLowerCase().includes(q) ||
            app.studentPhone.includes(q) ||
            collegeName.includes(q) ||
            app.collegeName.toLowerCase().includes(q) ||
            app.id.toLowerCase().includes(q) ||
            ownerName.includes(q)
          );
        }

        return true;
      })
      .sort((a, b) => {
        // Any newly created referral appears right at top
        const isNewA = new Date(a.createdAt).getTime() > new Date('2026-09-15T00:00:00Z').getTime();
        const isNewB = new Date(b.createdAt).getTime() > new Date('2026-09-15T00:00:00Z').getTime();
        if (isNewA && !isNewB) return -1;
        if (!isNewA && isNewB) return 1;
        if (isNewA && isNewB) {
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }

        const nameA = a.studentName.toLowerCase();
        const nameB = b.studentName.toLowerCase();
        if (nameA.includes('arasada')) return -1;
        if (nameB.includes('arasada')) return 1;
        if (nameA.includes('sharon valli')) return -1;
        if (nameB.includes('sharon valli')) return 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [activeReferralsDataset, filterCollege, filterStage, filterStatus, search, getReferralIncentive, colleges]);

  // Toggle Accordion
  const toggleExpand = (appId: string) => {
    setExpandedAppIds((prev) => {
      const next = new Set(prev);
      if (next.has(appId)) {
        next.delete(appId);
      } else {
        next.add(appId);
      }
      return next;
    });
  };

  // Open Stage Update Modal
  const handleOpenStageModal = (app: Application) => {
    setResubmitStageId(undefined);
    setResubmitReason(undefined);
    setStageModalApp(app);
  };

  // Open Stage Update Modal in Resubmission Mode
  const handleOpenResubmit = (app: Application, stageId: string, reason?: string) => {
    setResubmitStageId(stageId);
    setResubmitReason(reason);
    setStageModalApp(app);
  };

  // Format Phone with privacy masking toggle
  const formatPhone = (phone: string) => {
    if (!maskPhones) return `+91 ${phone}`;
    if (phone.length <= 5) return '+91 •••••';
    return `+91 ${phone.slice(0, 5)} •••••`;
  };

  const isTeamView = user.role === 'TEAM_LEADER' && tlTab === 'TEAM_REFERRALS';

  return (
    <div className="space-y-6">
      {/* 1. Subheader Controls: Pill Tabs (with TL options) + Search & Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        {/* Segmented Tab Controls: If user is TL, show both "My Referrals" and "Referred by My Team" */}
        {user.role === 'TEAM_LEADER' ? (
          <div className="inline-flex p-1 bg-white rounded-full border border-[#E3E5E0]/90 shadow-2xs self-start">
            <button
              onClick={() => setTlTab('MY_REFERRALS')}
              className={`px-5 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                tlTab === 'MY_REFERRALS'
                  ? 'bg-[#13283A] text-white shadow-xs'
                  : 'text-[#5C6670] hover:text-[#17202A]'
              }`}
            >
              My Referrals ({myReferrals.length})
            </button>
            <button
              onClick={() => setTlTab('TEAM_REFERRALS')}
              className={`px-5 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                tlTab === 'TEAM_REFERRALS'
                  ? 'bg-[#13283A] text-white shadow-xs'
                  : 'text-[#5C6670] hover:text-[#17202A]'
              }`}
            >
              Referred by My Team ({teamReferrals.length})
            </button>
          </div>
        ) : (
          /* Standard Caller Pill */
          <div className="inline-flex p-1 bg-white rounded-full border border-[#E3E5E0]/90 shadow-2xs self-start">
            <div className="px-5 py-2 rounded-full text-xs font-semibold bg-[#13283A] text-white shadow-xs select-none">
              My Referrals
            </div>
          </div>
        )}

        {/* Right Search Input & Filter Button matching screenshot */}
        <div className="flex items-center gap-2.5">
          {/* Phone Mask Toggle */}
          <button
            onClick={() => setMaskPhones(!maskPhones)}
            className="p-2 text-[#5C6670] hover:text-[#5C6670] bg-white border border-[#E3E5E0] rounded-xl shadow-2xs transition-colors"
            title={maskPhones ? 'Unmask Phone Numbers' : 'Mask Phone Numbers'}
          >
            {maskPhones ? <EyeOff className="w-4 h-4 text-[#9A5B00]" /> : <Eye className="w-4 h-4 text-[#1E7344]" />}
          </button>

          {/* Search Box with Search icon on left */}
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-[#5C6670] absolute left-3.5 top-2.5" />
            <input
              type="text"
              placeholder={isTeamView ? "Search Student, Mobile, or Lead Owner" : "Search by Name or Mobile Number"}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-xs bg-white border border-[#E3E5E0] rounded-xl focus:outline-hidden focus:border-[#1F3A56] shadow-2xs text-[#17202A] placeholder-[#5C6670]"
            />
          </div>

          {/* Filter Funnel Icon with Badge */}
          <div className="relative">
            <button
              onClick={() => setShowFilterPanel(!showFilterPanel)}
              className={`p-2.5 rounded-xl border transition-all cursor-pointer relative ${
                showFilterPanel || filterCollege !== 'ALL' || filterStage !== 'ALL' || filterStatus !== 'ALL'
                  ? 'bg-[#E5EBF1] border-[#1F3A56] text-[#1F3A56] shadow-xs ring-1 ring-[#1F3A56]'
                  : 'bg-white border-[#E3E5E0] text-[#1F3A56] hover:bg-[#F3F4F1] shadow-2xs'
              }`}
              title="Filter referrals"
            >
              <Filter className="w-4 h-4" />
              <span className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-[#1F3A56] text-white rounded-full text-[10px] font-bold flex items-center justify-center shadow-xs">
                {filterCollege !== 'ALL' || filterStage !== 'ALL' || filterStatus !== 'ALL' ? '3' : '1'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Optional Collapsible Filter Bar */}
      {showFilterPanel && (
        <div className="p-4 bg-white rounded-2xl border border-[#E3E5E0] shadow-sm grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="text-[11px] font-bold text-[#5C6670] block mb-1">Filter by College</label>
            <select
              value={filterCollege}
              onChange={(e) => setFilterCollege(e.target.value)}
              className="w-full text-xs border border-[#E3E5E0] rounded-lg p-2 bg-[#F3F4F1] focus:outline-hidden focus:border-[#1F3A56]"
            >
              <option value="ALL">All Colleges</option>
              {colleges.map((col) => (
                <option key={col.id} value={col.id}>
                  {col.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[11px] font-bold text-[#5C6670] block mb-1">Filter by Stage</label>
            <select
              value={filterStage}
              onChange={(e) => setFilterStage(e.target.value)}
              className="w-full text-xs border border-[#E3E5E0] rounded-lg p-2 bg-[#F3F4F1] focus:outline-hidden focus:border-[#1F3A56]"
            >
              <option value="ALL">All Stages</option>
              <option value="APPLICATION_STARTED">Application Started</option>
              <option value="APPLICATION_FEE_PAID">Application Fee</option>
              <option value="EXAM_SCHEDULED">NAT Exam Booked</option>
              <option value="CAMPUS_VISIT">Campus Visit Schedule</option>
              <option value="INITIAL_ADMISSION">Initial Admission</option>
              <option value="FINAL_ENROLLMENT">Final Enrollment</option>
            </select>
          </div>

          <div>
            <label className="text-[11px] font-bold text-[#5C6670] block mb-1">Filter by Status</label>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="w-full text-xs border border-[#E3E5E0] rounded-lg p-2 bg-[#F3F4F1] focus:outline-hidden focus:border-[#1F3A56] font-medium"
            >
              <option value="ALL">All Statuses</option>
              <option value="PENDING">Pending Review</option>
              <option value="APPROVED">Approved Applications</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="INITIAL_ADMISSION">Initial Admissions (Seat Paid)</option>
              <option value="FINAL_ENROLLED">Final Enrolled</option>
              <option value="CANCELLED">Cancelled Applications</option>
              <option value="ELIGIBLE">Incentive Eligible</option>
              <option value="RE_REFER">Re-Refer Available</option>
            </select>
          </div>
        </div>
      )}

      {/* Active Filter Indicator Tag */}
      {filterStatus !== 'ALL' && (
        <div className="flex items-center gap-2 px-1">
          <span className="text-xs text-[#5C6670] font-medium">Filtering by:</span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#E5EBF1] text-[#13283A] border border-[#E5EBF1] shadow-2xs">
            <span>{filterStatus.replace(/_/g, ' ')} ({filteredReferrals.length})</span>
            <button
              onClick={() => setFilterStatus('ALL')}
              className="hover:text-[#1F3A56] font-black ml-1 text-sm leading-none cursor-pointer"
              title="Clear status filter"
            >
              ×
            </button>
          </span>
        </div>
      )}

      {/* 2. Main Referrals Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-[#E3E5E0] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            {/* Header: Deep Navy Blue (#1F3A56) */}
            <thead>
              <tr className="bg-[#1F3A56] text-white font-bold text-xs select-none">
                <th className="py-4 px-6 w-1/4">
                  {isTeamView ? 'Applicant Name' : 'Name'}
                </th>
                <th className="py-4 px-6 w-1/4">College</th>
                <th className="py-4 px-6 w-1/4">Current Stage</th>
                {isTeamView && (
                  <th className="py-4 px-6 w-1/6">Lead Owner</th>
                )}
                <th className="py-4 px-6 text-right w-1/6">Action</th>
              </tr>
            </thead>

            {/* Table Rows with Expandable Row Accordion */}
            <tbody className="divide-y divide-[#E3E5E0]">
              {filteredReferrals.length === 0 ? (
                <tr>
                  <td colSpan={isTeamView ? 5 : 4} className="py-12 text-center text-[#5C6670]">
                    No referrals found matching the selected criteria.
                  </td>
                </tr>
              ) : (
                filteredReferrals.map((app) => {
                  const isExpanded = expandedAppIds.has(app.id);
                  const wf = getWorkflowVersion(app.workflowVersionId || '') || getCollegeWorkflow(app.collegeId);
                  const progress = calculateStageProgress(app, wf, branchIncentiveRates);
                  const collegeObj = colleges.find((c) => c.id === app.collegeId);
                  const collegeDisplayName = collegeObj?.name || app.collegeName;
                  const activity = getApplicationLastActivity(app);

                  return (
                    <React.Fragment key={app.id}>
                      {/* Main Referral Row */}
                      <tr className="hover:bg-[#F3F4F1]/70 transition-colors">
                        {/* 1. Name */}
                        <td className="py-4 px-6">
                          <span className="font-semibold text-[#17202A] text-sm block">
                            {app.studentName}
                          </span>
                          <span className="text-[10px] text-[#5C6670] font-mono">
                            {app.id}
                          </span>
                        </td>

                        {/* 2. College */}
                        <td className="py-4 px-6">
                          <span className="font-semibold text-[#17202A] text-xs leading-snug block">
                            {collegeDisplayName}
                          </span>
                          <span className="text-[10px] text-[#5C6670] block">
                            {normalizeCourse(app.courseOfInterest)}
                          </span>
                        </td>

                        {/* 3. Current Stage with Dynamic Dot Indicator */}
                        <td className="py-4 px-6">
                          <div className="font-medium text-[#5C6670] text-xs flex items-center gap-1.5 flex-wrap">
                            <span>{progress.currentApprovedStageName}</span>
                            {progress.isCancelled ? (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-[#FBEBEA] text-[#A8271F] border border-[#A8271F]">
                                Cancelled
                              </span>
                            ) : app.cancellationRequest?.status === 'PENDING' ? (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-[#FBF1E1] text-[#9A5B00] border border-[#9A5B00] animate-pulse">
                                Cancellation Pending
                              </span>
                            ) : progress.hasPendingUpdate ? (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-[#FBF1E1] text-[#9A5B00] border border-[#9A5B00]">
                                Pending Review
                              </span>
                            ) : progress.isFullyCompleted ? (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-[#E7F3EC] text-[#1E7344] border border-[#1E7344]">
                                Enrolled ✓
                              </span>
                            ) : null}
                          </div>
                          
                          {/* Exact Dynamic Progress Dots */}
                          <div 
                            className="flex items-center gap-1 mt-1.5"
                            title={`Current Stage: ${progress.currentApprovedStageName} (${progress.dots.length} workflow progression milestones)`}
                            aria-label={`Current stage ${progress.currentApprovedStageName}`}
                          >
                            {progress.dots.map((dot) => (
                              <span
                                key={dot.stageId}
                                title={dot.title}
                                className={dot.dotColorClass}
                              />
                            ))}
                          </div>
                        </td>

                        {/* 4. Lead Owner (Visible in Team View for TL) */}
                        {isTeamView && (
                          <td className="py-4 px-6">
                            <span className="font-semibold text-[#17202A] text-xs flex items-center gap-1">
                              <UserCheck className="w-3.5 h-3.5 text-[#1F3A56]" />
                              {app.assignedCallerName || app.createdByName}
                            </span>
                            <span className="text-[10px] text-[#5C6670] font-mono block">
                              {app.assignedCallerId || app.createdById}
                            </span>
                          </td>
                        )}

                        {/* 5. Action Column */}
                        <td className="py-4 px-6 text-right">
                          <div className="flex items-center justify-end gap-2 flex-wrap sm:flex-nowrap">
                            {/* Caller & TL actions on own leads */}
                            {!isTeamView && (
                              <>
                                {!progress.isCancelled && !progress.isFullyCompleted && (
                                  <button
                                    onClick={() => handleOpenStageModal(app)}
                                    className="inline-flex items-center gap-1 px-3 py-1 bg-[#1F3A56] hover:bg-[#13283A] text-white font-semibold text-xs rounded-lg shadow-2xs transition-colors cursor-pointer"
                                    title={`Update stage for ${app.studentName}`}
                                  >
                                    <span>Update Stage</span>
                                  </button>
                                )}

                                {!progress.isCancelled && (
                                  <button
                                    onClick={() => setCancellationModalApp(app)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[#5C6670] hover:text-[#A8271F] hover:bg-[#FBEBEA] border border-[#E3E5E0] hover:border-[#A8271F] font-semibold text-xs rounded-lg transition-colors cursor-pointer"
                                    title={`Report admission cancellation for ${app.studentName}`}
                                  >
                                    <span>Report Cancellation</span>
                                  </button>
                                )}

                                {progress.isCancelled && (
                                  <div className="flex items-center gap-1">
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#FBEBEA] text-[#A8271F] font-bold text-xs rounded-lg border border-[#FBEBEA]">
                                      Cancelled
                                    </span>
                                  </div>
                                )}
                              </>
                            )}

                            {/* See More / See Less Toggle */}
                            <button
                              onClick={() => toggleExpand(app.id)}
                              className="inline-flex items-center gap-1 text-xs font-bold text-[#1F3A56] hover:text-[#1F3A56] cursor-pointer"
                            >
                              <span>{isExpanded ? 'See Less' : 'See More'}</span>
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Expanded Accordion Row */}
                      {isExpanded && (
                        <tr className="bg-[#F3F4F1]/50">
                          <td colSpan={isTeamView ? 5 : 4} className="p-0 border-t border-[#E3E5E0]">
                            <div className="p-6 space-y-6">
                              {/* If Cancelled, show cancellation banner */}
                              {progress.isCancelled && (
                                <div className="p-3.5 bg-[#FBEBEA] border border-[#FBEBEA] rounded-xl flex items-start gap-2.5 text-xs text-[#A8271F]">
                                  <AlertTriangle className="w-4 h-4 text-[#A8271F] shrink-0 mt-0.5" />
                                  <div className="space-y-0.5">
                                    <div className="font-bold text-[#A8271F]">Admission Cancelled — Stage Progression Stopped</div>
                                    <div className="text-[#5C6670]">
                                      Reason: <span className="font-semibold text-[#A8271F]">{app.cancellationReason || app.cancellationRequest?.reason || 'Student withdrew'}</span>
                                      {(app.cancellationNotes || app.cancellationRequest?.notes) && ` • ${app.cancellationNotes || app.cancellationRequest?.notes}`}
                                      {(app.cancelledDate || app.cancellationRequest?.cancellationDate) && ` • Actual Event: ${app.cancelledDate || app.cancellationRequest?.cancellationDate} at ${app.cancelledTime || app.cancellationRequest?.cancellationTime || ''}`}
                                      {app.cancelledByName && ` • Approved by: ${app.cancelledByName}`}
                                    </div>
                                  </div>
                                </div>
                              )}

                              {/* Top Metadata Strip with Separate Creation & Last Activity IST Timestamps */}
                              <div className="bg-[#F3F4F1] p-4 rounded-xl grid grid-cols-2 sm:grid-cols-5 gap-3.5 text-xs border border-[#E3E5E0]/80">
                                <div className="space-y-0.5">
                                  <span className="text-[#5C6670] block font-semibold">Phone Number</span>
                                  <span className="text-[#17202A] font-mono font-bold">
                                    {formatPhone(app.studentPhone)}
                                  </span>
                                </div>

                                <div className="space-y-0.5">
                                  <span className="text-[#5C6670] block font-semibold">Location</span>
                                  <span className="text-[#17202A] font-medium truncate block">
                                    {app.studentDetails?.city || 'Hyderabad'}, {app.studentDetails?.state || 'Telangana'}
                                  </span>
                                </div>

                                <div className="space-y-0.5">
                                  <span className="text-[#5C6670] block font-semibold">Creation Date (IST)</span>
                                  <span className="text-[#17202A] font-mono font-medium block">
                                    {formatISTDateTime(app.createdAt)}
                                  </span>
                                </div>

                                <div className="space-y-0.5">
                                  <span className="text-[#5C6670] block font-semibold">Last Activity (IST)</span>
                                  <span className="text-[#13283A] font-mono font-semibold block">
                                    {activity.fullDisplay}
                                  </span>
                                </div>

                                <div className="space-y-0.5">
                                  <span className="text-[#5C6670] block font-semibold">Review Status</span>
                                  <div>
                                    <ReviewBadge status={app.reviewStatus} />
                                  </div>
                                </div>
                              </div>

                              {/* Progression Stages Section (7 Distinct Columns) */}
                              <div className="space-y-3">
                                <div className="flex items-center justify-between">
                                  <div>
                                    <h4 className="text-sm font-bold text-[#17202A]">
                                      Progression Stages
                                    </h4>
                                    <p className="text-[11px] text-[#5C6670]">
                                      Chronological stage completion history with independent Actual Event, Submission, and Approval timestamps.
                                    </p>
                                  </div>
                                  <button
                                    onClick={() => onSelectApplication(app.id)}
                                    className="text-xs font-bold text-[#1F3A56] hover:text-[#13283A] flex items-center gap-1"
                                  >
                                    <span>Open Full Application File</span>
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </button>
                                </div>

                                <div className="bg-white rounded-xl border border-[#E3E5E0] overflow-hidden shadow-2xs">
                                  <table className="w-full text-left text-xs">
                                    <thead>
                                      <tr className="border-b border-[#E3E5E0] text-[#5C6670] font-semibold bg-[#F3F4F1]">
                                        <th className="py-3 px-4 w-3/12">Stage</th>
                                        <th className="py-3 px-3 text-center w-2/12">Actual Event (IST)</th>
                                        <th className="py-3 px-3 text-center w-2/12">Submission (IST)</th>
                                        <th className="py-3 px-3 text-center w-2/12">Approval / Decision (IST)</th>
                                        <th className="py-3 px-3 text-center w-1/12">Review Status</th>
                                        <th className="py-3 px-3 text-left w-1/12">Remarks / Notes</th>
                                        <th className="py-3 px-4 text-center w-1/12">Reward</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[#E3E5E0]">
                                      {progress.dots.map((stg) => (
                                        <tr key={stg.order} className="hover:bg-[#F3F4F1]/50">
                                          {/* 1. Stage */}
                                          <td className="py-3.5 px-4">
                                            <div className="flex items-center gap-2.5">
                                              <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shadow-2xs ${
                                                stg.isCompleted 
                                                  ? 'bg-[#1E7344] text-white' 
                                                  : stg.isInconsistent
                                                  ? 'bg-[#9A5B00] text-white'
                                                  : stg.isPending
                                                  ? 'bg-[#9A5B00] text-white animate-pulse'
                                                  : stg.isRejected
                                                  ? 'bg-[#A8271F] text-white'
                                                  : stg.isCancelled
                                                  ? 'bg-[#E3E5E0] text-[#5C6670]'
                                                  : stg.isNotApplicable
                                                  ? 'bg-[#E3E5E0] text-[#5C6670]'
                                                  : 'bg-[#E3E5E0] text-white'
                                              }`}>
                                                {stg.order}
                                              </span>
                                              <span className={`font-semibold ${
                                                stg.isCompleted 
                                                  ? 'text-[#17202A]' 
                                                  : stg.isInconsistent
                                                  ? 'text-[#9A5B00]'
                                                  : stg.isPending
                                                  ? 'text-[#9A5B00]'
                                                  : stg.isRejected
                                                  ? 'text-[#A8271F]'
                                                  : stg.isCancelled
                                                  ? 'text-[#5C6670] line-through'
                                                  : 'text-[#5C6670]'
                                              }`}>
                                                {stg.stageName}
                                              </span>
                                              {stg.isCompleted && (
                                                <span className="text-[#1E7344] font-bold text-xs" title="Approved Milestone Cleared">
                                                  ✓
                                                </span>
                                              )}
                                              {stg.isNotApplicable && (
                                                <span 
                                                  className="px-2 py-0.5 bg-[#EEF0F2] text-[#5C6670] rounded text-[10px] font-semibold border border-[#E3E5E0]"
                                                  title={stg.notApplicableReason || 'Stage not required for this college'}
                                                >
                                                  Not Applicable
                                                </span>
                                              )}
                                            </div>
                                          </td>

                                          {/* A. Actual Event (IST) */}
                                          <td className="py-3.5 px-3 text-center">
                                            {stg.isLegacyMissingTimestamp ? (
                                              <div className="space-y-1 inline-flex flex-col items-center">
                                                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#FBF1E1] text-[#9A5B00] border border-[#9A5B00]">
                                                  Timestamp unavailable
                                                </span>
                                                <span className="text-[9px] text-[#9A5B00] font-medium">
                                                  Flagged for data review
                                                </span>
                                              </div>
                                            ) : stg.actualEventDisplay !== '-' ? (
                                              <div className="space-y-0.5">
                                                <span className="font-semibold text-[#17202A] block text-xs">
                                                  {stg.actualEventDisplay}
                                                </span>
                                                {stg.scheduledDate && (
                                                  <span className="block text-[10px] text-[#5C6670] font-sans">
                                                    Sched: {stg.scheduledDate} {stg.scheduledTime || ''}
                                                  </span>
                                                )}
                                              </div>
                                            ) : (
                                              <span className="text-[#5C6670] font-mono">-</span>
                                            )}
                                          </td>

                                          {/* B. Submission (IST) */}
                                          <td className="py-3.5 px-3 text-center">
                                            {stg.submissionDisplay !== '-' ? (
                                              <span className="text-[#5C6670] block text-xs font-medium">
                                                {stg.submissionDisplay}
                                              </span>
                                            ) : (
                                              <span className="text-[#5C6670] font-mono">-</span>
                                            )}
                                          </td>

                                          {/* C. Approval or Rejection Decision (IST) */}
                                          <td className="py-3.5 px-3 text-center">
                                            {stg.reviewStatus === 'INCONSISTENT' ? (
                                              <div className="space-y-1 inline-flex flex-col items-center">
                                                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#FBF1E1] text-[#9A5B00] border border-[#9A5B00]">
                                                  Not recorded
                                                </span>
                                                <span className="text-[9px] text-[#9A5B00] font-medium">
                                                  Flagged for data review
                                                </span>
                                              </div>
                                            ) : stg.approvalDisplay !== '-' ? (
                                              <div className="space-y-0.5">
                                                <span className="text-[#1E7344] block text-xs font-semibold">
                                                  {stg.approvalDisplay}
                                                </span>
                                                {stg.approvedBy && (
                                                  <span className="text-[10px] text-[#5C6670] block">
                                                    By: {stg.approvedBy}
                                                  </span>
                                                )}
                                              </div>
                                            ) : stg.isRejected ? (
                                              <div className="space-y-0.5">
                                                <span className="text-[#A8271F] block text-xs font-semibold">
                                                  Rejected
                                                </span>
                                                {stg.rejectionReason && (
                                                  <span className="text-[10px] text-[#A8271F] block max-w-[140px] truncate" title={stg.rejectionReason}>
                                                    "{stg.rejectionReason}"
                                                  </span>
                                                )}
                                              </div>
                                            ) : (
                                              <span className="text-[#5C6670] font-mono">-</span>
                                            )}
                                          </td>

                                          {/* Review Status */}
                                          <td className="py-3.5 px-3 text-center">
                                            {stg.isCancelled ? (
                                              <span className="px-2 py-0.5 bg-[#EEF0F2] text-[#5C6670] rounded-full font-bold text-[10px]">
                                                Cancelled
                                              </span>
                                            ) : stg.reviewStatus === 'INCONSISTENT' ? (
                                              <div className="space-y-0.5 inline-flex flex-col items-center">
                                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-[#FBF1E1] text-[#9A5B00] border border-[#9A5B00] rounded-full font-bold text-[10px]">
                                                  <AlertTriangle className="w-3 h-3 text-[#9A5B00]" />
                                                  Inconsistent
                                                </span>
                                              </div>
                                            ) : stg.reviewStatus === 'APPROVED' ? (
                                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-[#E7F3EC] text-[#1E7344] border border-[#E7F3EC] rounded-full font-bold text-[10px]">
                                                <Check className="w-3 h-3 stroke-[3]" />
                                                Approved
                                              </span>
                                            ) : stg.reviewStatus === 'PENDING' ? (
                                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-[#FBF1E1] text-[#9A5B00] border border-[#FBF1E1] rounded-full font-bold text-[10px] animate-pulse">
                                                <Clock className="w-3 h-3" />
                                                Pending Review
                                              </span>
                                            ) : stg.reviewStatus === 'REJECTED' ? (
                                              <div className="flex flex-col items-center gap-1">
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#FBEBEA] text-[#A8271F] border border-[#FBEBEA] rounded-full font-bold text-[10px]">
                                                  <X className="w-3 h-3 stroke-[3]" />
                                                  Rejected
                                                </span>
                                                {!isTeamView && (
                                                  <button
                                                    onClick={() => handleOpenResubmit(app, stg.stageId, stg.rejectionReason)}
                                                    className="mt-0.5 px-2 py-0.5 text-[10px] font-bold bg-[#A8271F] hover:bg-[#A8271F] text-white rounded-md shadow-2xs transition-colors cursor-pointer"
                                                    title="Correct actual date/time or remarks and resubmit"
                                                  >
                                                    Correct & Resubmit
                                                  </button>
                                                )}
                                              </div>
                                            ) : stg.reviewStatus === 'NOT_APPLICABLE' ? (
                                              <span className="text-[10px] text-[#5C6670] font-medium">
                                                Not Required
                                              </span>
                                            ) : (
                                              <span className="text-[#5C6670] font-mono">-</span>
                                            )}
                                          </td>

                                          {/* Remarks / Notes */}
                                          <td className="py-3.5 px-3 text-left">
                                            {stg.notes ? (
                                              <span className="text-[11px] text-[#5C6670] line-clamp-2" title={stg.notes}>
                                                {stg.notes}
                                              </span>
                                            ) : (
                                              <span className="text-[#5C6670] font-mono">-</span>
                                            )}
                                          </td>

                                          {/* Reward Amount */}
                                          <td className="py-3.5 px-4 text-center">
                                            <span className={`font-mono font-bold ${
                                              stg.rewardAmount !== '-' ? 'text-[#1E7344]' : 'text-[#5C6670]'
                                            }`}>
                                              {stg.rewardAmount}
                                            </span>
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Stage Update Modal */}
      {stageModalApp && (
        <StageUpdateModal
          isOpen={!!stageModalApp}
          onClose={() => {
            setStageModalApp(null);
            setResubmitStageId(undefined);
            setResubmitReason(undefined);
          }}
          application={stageModalApp}
          resubmitStageId={resubmitStageId}
          resubmitReason={resubmitReason}
        />
      )}

      {/* Cancellation Request Modal */}
      {cancellationModalApp && (
        <CancellationRequestModal
          application={cancellationModalApp}
          currentApprovedStageName={calculateStageProgress(
            cancellationModalApp, 
            getWorkflowVersion(cancellationModalApp.workflowVersionId || '') || getCollegeWorkflow(cancellationModalApp.collegeId),
            branchIncentiveRates
          ).currentApprovedStageName}
          onClose={() => setCancellationModalApp(null)}
          onSuccess={() => setCancellationModalApp(null)}
        />
      )}
    </div>
  );
};
