import React, { useState, useMemo } from 'react';
import { 
  Search, Filter, Plus, Eye, EyeOff, 
  ChevronDown, ChevronUp, AlertCircle, CheckCircle2, 
  Clock, XCircle, ArrowRight, ShieldCheck, UserCheck, 
  Building2, Users, FileText, Check, AlertTriangle, ExternalLink
} from 'lucide-react';
import { useApp, normalizeCourse } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { Application, ApplicationStage } from '../../types/application';
import { StatusBadge, ReviewBadge, StageBadge, FollowUpBadge } from '../common/Badge';
import { StageUpdateModal } from '../caller/StageUpdateModal';
import { CancellationRequestModal } from '../caller/CancellationRequestModal';
import { calculateStageProgress } from '../../utils/stageProgress';
import { formatISTDate, formatISTTime } from '../../utils/dateUtils';
import { getPermittedApplications, getDetailedAccessTeamIds } from '../../utils/permissions';
import { isInReportingPeriod } from '../../utils/reportingPeriods';

interface ManagerApplicationsViewProps {
  initialTab?: 'MY_REFERRALS' | 'ENTIRE_BRANCH';
  onNavigate: (route: string) => void;
  onSelectApplication: (id: string) => void;
  onOpenQuickAdd: () => void;
}

export const ManagerApplicationsView: React.FC<ManagerApplicationsViewProps> = ({
  initialTab = 'MY_REFERRALS',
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
    getCollegeWorkflow, 
    getWorkflowVersion
  } = useApp();
  const { user } = useAuth();

  // REQUIREMENT 3: Two Clearly Separated Tabs
  // Tab A: My Referrals (only applications created by logged-in Manager)
  // Tab B: Entire Branch (applications belonging to Manager's assigned management scope)
  const [activeTab, setActiveTab] = useState<'MY_REFERRALS' | 'ENTIRE_BRANCH'>(initialTab);

  React.useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  const handleTabChange = (tab: 'MY_REFERRALS' | 'ENTIRE_BRANCH') => {
    setActiveTab(tab);
    onNavigate(tab === 'MY_REFERRALS' ? '/applications/my-referrals' : '/applications/entire-branch');
  };

  // Shared state: Phone masking
  const [maskPhones, setMaskPhones] = useState(false);

  // Tab A State: Search, Filter & Accordion
  const [mySearch, setMySearch] = useState('');
  const [myCollegeFilter, setMyCollegeFilter] = useState('ALL');
  const [myStageFilter, setMyStageFilter] = useState('ALL');
  const [myStatusFilter, setMyStatusFilter] = useState('ALL');
  const [myExpandedIds, setMyExpandedIds] = useState<Set<string>>(new Set());

  // Tab A Modals: Stage Update & Cancellation
  const [stageModalApp, setStageModalApp] = useState<Application | null>(null);
  const [resubmitStageId, setResubmitStageId] = useState<string | undefined>(undefined);
  const [resubmitReason, setResubmitReason] = useState<string | undefined>(undefined);
  const [cancellationModalApp, setCancellationModalApp] = useState<Application | null>(null);

  // Tab B State: Search & Filters
  const [branchSearch, setBranchSearch] = useState('');
  const [branchCollegeFilter, setBranchCollegeFilter] = useState('ALL');
  const [branchCreatorFilter, setBranchCreatorFilter] = useState('ALL');
  const [branchTeamFilter, setBranchTeamFilter] = useState('ALL');
  const [branchStageFilter, setBranchStageFilter] = useState('ALL');
  const [branchReviewFilter, setBranchReviewFilter] = useState('ALL');
  const [branchLifecycleFilter, setBranchLifecycleFilter] = useState('ALL');
  const [branchDateRange, setBranchDateRange] = useState<'ALL' | '7DAYS' | '30DAYS' | 'THIS_MONTH'>('ALL');
  const [branchCurrentPage, setBranchCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // 1. Tab A Dataset: Strictly applications created by logged-in Manager (Requirement 3)
  const myReferrals = useMemo(() => {
    return applications.filter((a) => a.createdById === user.id);
  }, [applications, user.id]);

  // 2. Tab B Dataset: Applications belonging to Manager's assigned scope (Part 3.3)
  const entireBranchApplications = useMemo(() => {
    return getPermittedApplications(user, applications, teams, employees, { scope: 'DETAILED_BRANCH' });
  }, [user, applications, teams, employees]);

  // Branch team list and employees for filters (scoped to assigned teams)
  const branchTeamsList = useMemo(() => {
    const detailedTeamIds = getDetailedAccessTeamIds(user, teams);
    return teams.filter((t) => detailedTeamIds.includes(t.id));
  }, [user, teams]);

  const branchEmployeesList = useMemo(() => {
    return employees.filter((e) => e.branchId === user.branchId);
  }, [employees, user.branchId]);

  // Tab A Filtered Referrals
  const filteredMyReferrals = useMemo(() => {
    return myReferrals.filter((app) => {
      if (myCollegeFilter !== 'ALL' && app.collegeId !== myCollegeFilter) return false;
      if (myStageFilter !== 'ALL' && app.currentStage !== myStageFilter) return false;
      if (myStatusFilter !== 'ALL') {
        if (myStatusFilter === 'ACTIVE' && app.lifecycleStatus !== 'ACTIVE') return false;
        if (myStatusFilter === 'PENDING' && app.reviewStatus !== 'PENDING_REVIEW') return false;
        if (myStatusFilter === 'APPROVED' && app.reviewStatus !== 'APPROVED') return false;
        if (myStatusFilter === 'CANCELLED' && app.lifecycleStatus !== 'CANCELLED') return false;
      }

      if (mySearch.trim()) {
        const q = mySearch.toLowerCase().trim();
        const collegeName = (colleges.find((c) => c.id === app.collegeId)?.name || app.collegeName).toLowerCase();
        return (
          app.studentName.toLowerCase().includes(q) ||
          app.studentPhone.includes(q) ||
          collegeName.includes(q) ||
          app.id.toLowerCase().includes(q) ||
          app.courseOfInterest.toLowerCase().includes(q)
        );
      }
      return true;
    }).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [myReferrals, myCollegeFilter, myStageFilter, myStatusFilter, mySearch, colleges]);

  // Tab B Filtered Branch Applications
  const filteredBranchApplications = useMemo(() => {
    const now = new Date();
    return entireBranchApplications.filter((app) => {
      if (branchCollegeFilter !== 'ALL' && app.collegeId !== branchCollegeFilter) return false;
      if (branchCreatorFilter !== 'ALL' && app.createdById !== branchCreatorFilter) return false;
      if (branchTeamFilter !== 'ALL' && app.teamId !== branchTeamFilter) return false;
      if (branchStageFilter !== 'ALL' && app.currentStage !== branchStageFilter) return false;
      if (branchReviewFilter !== 'ALL' && app.reviewStatus !== branchReviewFilter) return false;
      if (branchLifecycleFilter !== 'ALL' && app.lifecycleStatus !== branchLifecycleFilter) return false;

      // Date range filter
      if (branchDateRange !== 'ALL') {
        if (!isInReportingPeriod(app.createdAt, branchDateRange, now)) return false;
      }

      if (branchSearch.trim()) {
        const q = branchSearch.toLowerCase().trim();
        const collegeName = (colleges.find((c) => c.id === app.collegeId)?.name || app.collegeName).toLowerCase();
        const creatorName = (app.createdByName || '').toLowerCase();
        const callerName = (app.assignedCallerName || '').toLowerCase();
        return (
          app.studentName.toLowerCase().includes(q) ||
          app.studentPhone.includes(q) ||
          app.id.toLowerCase().includes(q) ||
          collegeName.includes(q) ||
          creatorName.includes(q) ||
          callerName.includes(q) ||
          app.courseOfInterest.toLowerCase().includes(q)
        );
      }
      return true;
    }).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [
    entireBranchApplications,
    branchCollegeFilter,
    branchCreatorFilter,
    branchTeamFilter,
    branchStageFilter,
    branchReviewFilter,
    branchLifecycleFilter,
    branchDateRange,
    branchSearch,
    colleges,
  ]);

  // Tab B Pagination
  const totalBranchPages = Math.ceil(filteredBranchApplications.length / itemsPerPage) || 1;
  const paginatedBranchApps = useMemo(() => {
    const start = (branchCurrentPage - 1) * itemsPerPage;
    return filteredBranchApplications.slice(start, start + itemsPerPage);
  }, [filteredBranchApplications, branchCurrentPage]);

  // Toggle Tab A Accordion
  const toggleMyExpand = (appId: string) => {
    setMyExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(appId)) {
        next.delete(appId);
      } else {
        next.add(appId);
      }
      return next;
    });
  };

  const formatPhone = (phone: string) => {
    if (!maskPhones) return `+91 ${phone}`;
    if (phone.length <= 5) return '+91 •••••';
    return `+91 ${phone.slice(0, 5)} •••••`;
  };

  return (
    <div className="space-y-6">
      {/* 1. Header Banner & Two Clearly Separated Tabs */}
      <div className="bg-white p-5 rounded-2xl border border-[#E3E5E0] shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase bg-[#E5EBF1] text-[#13283A]">
              Applications Management
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#EEF0F2] text-[#5C6670]">
              <Building2 className="w-3.5 h-3.5" />
              Branch Scope: {user.branchName}
            </span>
          </div>
          <h1 className="text-xl font-bold text-[#17202A] mt-1">
            Student Applications & Referrals
          </h1>
          <p className="text-xs text-[#5C6670] mt-0.5">
            Rule: Two separated views — manage your personal referrals independently from full branch oversight.
          </p>
        </div>

        {/* Action Button */}
        <div className="flex items-center gap-2">
          <button
            onClick={onOpenQuickAdd}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#1F3A56] hover:bg-[#13283A] text-white font-semibold text-xs rounded-xl shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add New Referral / Application</span>
          </button>
        </div>
      </div>

      {/* 2. Top-Level Segmented Tabs: "My Referrals" vs "Entire Branch" (Requirement 3) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E3E5E0] pb-2">
        <div className="inline-flex p-1 bg-white rounded-2xl border border-[#E3E5E0] shadow-xs">
          <button
            onClick={() => handleTabChange('MY_REFERRALS')}
            className={`px-5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'MY_REFERRALS'
                ? 'bg-[#1F3A56] text-white shadow-sm'
                : 'text-[#5C6670] hover:text-[#17202A] hover:bg-[#F3F4F1]'
            }`}
          >
            <UserCheck className="w-4 h-4" />
            <span>My Referrals</span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              activeTab === 'MY_REFERRALS' ? 'bg-[#1F3A56] text-white' : 'bg-[#EEF0F2] text-[#5C6670]'
            }`}>
              {myReferrals.length}
            </span>
          </button>

          <button
            onClick={() => handleTabChange('ENTIRE_BRANCH')}
            className={`px-5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'ENTIRE_BRANCH'
                ? 'bg-[#1F3A56] text-white shadow-sm'
                : 'text-[#5C6670] hover:text-[#17202A] hover:bg-[#F3F4F1]'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Entire Branch</span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              activeTab === 'ENTIRE_BRANCH' ? 'bg-[#1F3A56] text-white' : 'bg-[#EEF0F2] text-[#5C6670]'
            }`}>
              {entireBranchApplications.length}
            </span>
          </button>
        </div>

        {/* Global Privacy Toggle */}
        <button
          onClick={() => setMaskPhones(!maskPhones)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#E3E5E0] rounded-xl text-xs text-[#5C6670] hover:bg-[#F3F4F1] shadow-2xs self-start sm:self-auto cursor-pointer"
          title={maskPhones ? 'Unmask Phone Numbers' : 'Mask Phone Numbers'}
        >
          {maskPhones ? <EyeOff className="w-4 h-4 text-[#9A5B00]" /> : <Eye className="w-4 h-4 text-[#1E7344]" />}
          <span>{maskPhones ? 'Phones Masked' : 'Mask Phones'}</span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* TAB A: MY REFERRALS VIEW                                                  */}
      {/* ========================================================================= */}
      {activeTab === 'MY_REFERRALS' && (
        <div className="space-y-4">
          {/* Subheader Alert: Submitter Cannot Self-Approve */}
          <div className="p-3.5 bg-[#E5EBF1]/80 border border-[#E5EBF1] rounded-xl flex items-center justify-between text-xs text-[#13283A] gap-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#1F3A56] shrink-0" />
              <span>
                <strong>Independent Governance Enforced:</strong> As Manager, applications and stage updates you create are personal referrals. You <strong>cannot self-approve</strong> your own submissions; they route automatically to an authorized Branch Administrator (e.g. Sravani Reddy).
              </span>
            </div>
            <button
              onClick={() => onNavigate('/approvals')}
              className="text-xs font-bold text-[#1F3A56] hover:text-[#13283A] underline shrink-0 cursor-pointer"
            >
              Approval Centre →
            </button>
          </div>

          {/* Search & Filter Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-[#E3E5E0] shadow-2xs text-xs">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[#5C6670] absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search your referrals by student name, phone, course..."
                value={mySearch}
                onChange={(e) => setMySearch(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 bg-white border border-[#E3E5E0] rounded-lg focus:outline-hidden focus:border-[#1F3A56] text-[#17202A] placeholder-[#5C6670]"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={myCollegeFilter}
                onChange={(e) => setMyCollegeFilter(e.target.value)}
                className="border border-[#E3E5E0] rounded-lg px-2.5 py-1.5 bg-white text-[#5C6670] focus:outline-hidden"
              >
                <option value="ALL">All Colleges</option>
                {colleges.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>

              <select
                value={myStageFilter}
                onChange={(e) => setMyStageFilter(e.target.value)}
                className="border border-[#E3E5E0] rounded-lg px-2.5 py-1.5 bg-white text-[#5C6670] focus:outline-hidden"
              >
                <option value="ALL">All Stages</option>
                <option value="APPLICATION_STARTED">Application Started</option>
                <option value="APPLICATION_FEE_PAID">Application Fee</option>
                <option value="EXAM_SCHEDULED">Exam Stage</option>
                <option value="CAMPUS_VISIT">Campus Visit</option>
                <option value="INITIAL_ADMISSION">Initial Admission</option>
                <option value="FINAL_ENROLLMENT">Final Enrollment</option>
              </select>

              <select
                value={myStatusFilter}
                onChange={(e) => setMyStatusFilter(e.target.value)}
                className="border border-[#E3E5E0] rounded-lg px-2.5 py-1.5 bg-white text-[#5C6670] focus:outline-hidden"
              >
                <option value="ALL">All Review Statuses</option>
                <option value="APPROVED">Approved</option>
                <option value="PENDING">Pending Review</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </div>
          </div>

          {/* Referrals Table matching Caller format with exact stage dots & accordion */}
          <div className="bg-white rounded-2xl shadow-sm border border-[#E3E5E0] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#1F3A56] text-white font-bold text-xs select-none">
                    <th className="py-4 px-6 w-1/4">Applicant Name</th>
                    <th className="py-4 px-6 w-1/4">College & Course</th>
                    <th className="py-4 px-6 w-1/4">Current Stage & Progression</th>
                    <th className="py-4 px-6 text-right w-1/4">Action</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-[#E3E5E0]">
                  {filteredMyReferrals.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-12 text-center text-[#5C6670]">
                        <p className="font-semibold text-[#5C6670]">No personal referrals found.</p>
                        <p className="text-[11px] text-[#5C6670] mt-1">
                          Click "+ Add New Referral / Application" above to register candidates you have directly counselled.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredMyReferrals.map((app) => {
                      const isExpanded = myExpandedIds.has(app.id);
                      const wf = getWorkflowVersion(app.workflowVersionId || '') || getCollegeWorkflow(app.collegeId);
                      const progress = calculateStageProgress(app, wf, branchIncentiveRates);
                      const collegeObj = colleges.find((c) => c.id === app.collegeId);
                      const collegeDisplayName = collegeObj?.name || app.collegeName;

                      return (
                        <React.Fragment key={app.id}>
                          <tr className="hover:bg-[#F3F4F1]/70 transition-colors">
                            {/* 1. Name & ID */}
                            <td className="py-4 px-6">
                              <span className="font-semibold text-[#17202A] text-sm block">
                                {app.studentName}
                              </span>
                              <span className="text-[10px] text-[#5C6670] font-mono">
                                {app.id}
                              </span>
                            </td>

                            {/* 2. College & Course */}
                            <td className="py-4 px-6">
                              <span className="font-semibold text-[#17202A] text-xs leading-snug block">
                                {collegeDisplayName}
                              </span>
                              <span className="text-[10px] text-[#5C6670] block">
                                {normalizeCourse(app.courseOfInterest)}
                              </span>
                            </td>

                            {/* 3. Stage & Dynamic Dots */}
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

                              {/* Progress Dots */}
                              <div 
                                className="flex items-center gap-1 mt-1.5"
                                title={`Current Stage: ${progress.currentApprovedStageName} (${progress.dots.length} milestones)`}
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

                            {/* 4. Actions */}
                            <td className="py-4 px-6 text-right">
                              <div className="flex items-center justify-end gap-2 flex-wrap sm:flex-nowrap">
                                {!progress.isCancelled && !progress.isFullyCompleted && (
                                  <button
                                    onClick={() => {
                                      setResubmitStageId(undefined);
                                      setResubmitReason(undefined);
                                      setStageModalApp(app);
                                    }}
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
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#FBEBEA] text-[#A8271F] font-bold text-xs rounded-lg border border-[#FBEBEA]">
                                    Cancelled
                                  </span>
                                )}

                                {/* See More / Less Toggle */}
                                <button
                                  onClick={() => toggleMyExpand(app.id)}
                                  className="inline-flex items-center gap-1 text-xs font-bold text-[#1F3A56] hover:text-[#1F3A56] cursor-pointer ml-1"
                                >
                                  <span>{isExpanded ? 'See Less' : 'See More'}</span>
                                  {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                </button>
                              </div>
                            </td>
                          </tr>

                          {/* Accordion Row */}
                          {isExpanded && (
                            <tr className="bg-[#F3F4F1]/50">
                              <td colSpan={4} className="p-0 border-t border-[#E3E5E0]">
                                <div className="p-6 space-y-5">
                                  {/* Cancellation Banner */}
                                  {progress.isCancelled && (
                                    <div className="p-3.5 bg-[#FBEBEA] border border-[#FBEBEA] rounded-xl flex items-start gap-2.5 text-xs text-[#A8271F]">
                                      <AlertTriangle className="w-4 h-4 text-[#A8271F] shrink-0 mt-0.5" />
                                      <div className="space-y-0.5">
                                        <div className="font-bold text-[#A8271F]">Admission Cancelled — Stage Progression Stopped</div>
                                        <div className="text-[#5C6670]">
                                          Reason: <span className="font-semibold text-[#A8271F]">{app.cancellationReason || app.cancellationRequest?.reason || 'Student withdrew'}</span>
                                          {(app.cancellationNotes || app.cancellationRequest?.notes) && ` • ${app.cancellationNotes || app.cancellationRequest?.notes}`}
                                        </div>
                                      </div>
                                    </div>
                                  )}

                                  {/* Metadata Strip */}
                                  <div className="bg-[#F3F4F1] p-4 rounded-xl grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs border border-[#E3E5E0]/80">
                                    <div className="space-y-0.5">
                                      <span className="text-[#5C6670] block font-semibold">Phone Number</span>
                                      <span className="text-[#17202A] font-mono font-bold">{formatPhone(app.studentPhone)}</span>
                                    </div>
                                    <div className="space-y-0.5">
                                      <span className="text-[#5C6670] block font-semibold">State</span>
                                      <span className="text-[#17202A] font-medium">{app.studentDetails?.state || 'Telangana'}</span>
                                    </div>
                                    <div className="space-y-0.5">
                                      <span className="text-[#5C6670] block font-semibold">District / City</span>
                                      <span className="text-[#17202A] font-medium">{app.studentDetails?.city || 'Hyderabad'}</span>
                                    </div>
                                    <div className="space-y-0.5">
                                      <span className="text-[#5C6670] block font-semibold">Creation Date</span>
                                      <span className="text-[#17202A] font-mono font-medium">
                                        {formatISTDate(app.createdAt)} {formatISTTime(app.createdAt)}
                                      </span>
                                    </div>
                                  </div>

                                  {/* 6-Stage Progression History Table */}
                                  <div className="space-y-3">
                                    <div className="flex items-center justify-between">
                                      <div>
                                        <h4 className="text-sm font-bold text-[#17202A]">Progression Stages</h4>
                                        <p className="text-[11px] text-[#5C6670]">
                                          Actual event timestamps & independent branch admin review status.
                                        </p>
                                      </div>
                                      <button
                                        onClick={() => onSelectApplication(app.id)}
                                        className="text-xs font-bold text-[#1F3A56] hover:text-[#13283A] flex items-center gap-1"
                                      >
                                        <span>Open Full File</span>
                                        <ExternalLink className="w-3.5 h-3.5" />
                                      </button>
                                    </div>

                                    <div className="bg-white rounded-xl border border-[#E3E5E0] overflow-hidden shadow-2xs">
                                      <table className="w-full text-left text-xs">
                                        <thead>
                                          <tr className="border-b border-[#E3E5E0] text-[#5C6670] font-semibold bg-[#F3F4F1]">
                                            <th className="py-3 px-5 w-3/12">Stage</th>
                                            <th className="py-3 px-3 text-center w-2/12">Actual Event (IST)</th>
                                            <th className="py-3 px-3 text-center w-2/12">Submission & Approval</th>
                                            <th className="py-3 px-3 text-center w-2/12">Review Status</th>
                                            <th className="py-3 px-3 text-left w-2/12">Remarks / Notes</th>
                                            <th className="py-3 px-4 text-center w-1/12">Reward</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-[#E3E5E0]">
                                          {progress.dots.map((stg) => (
                                            <tr key={stg.order} className="hover:bg-[#F3F4F1]/50">
                                              <td className="py-3 px-5">
                                                <div className="flex items-center gap-2">
                                                  <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                                                    stg.isCompleted ? 'bg-[#1E7344] text-white' :
                                                    stg.isInconsistent ? 'bg-[#9A5B00] text-white' :
                                                    stg.isPending ? 'bg-[#9A5B00] text-white animate-pulse' :
                                                    stg.isRejected ? 'bg-[#A8271F] text-white' : 'bg-[#E3E5E0] text-white'
                                                  }`}>
                                                    {stg.order}
                                                  </span>
                                                  <span className="font-semibold text-[#17202A]">{stg.stageName}</span>
                                                </div>
                                              </td>
                                              <td className="py-3 px-3 text-center font-mono">
                                                {stg.completionDate !== '-' ? (
                                                  <div>
                                                    <span className="font-semibold block">{stg.completionDate}</span>
                                                    <span className="text-[10px] text-[#5C6670] block">{stg.completionTime}</span>
                                                  </div>
                                                ) : '-'}
                                              </td>
                                              <td className="py-3 px-3 text-center font-mono text-[10px]">
                                                {stg.reviewStatus === 'INCONSISTENT' && <div className="text-[#9A5B00] font-bold">Not recorded</div>}
                                                {stg.submittedDate && <div className="text-[#5C6670]">Sub: {stg.submittedDate}</div>}
                                                {stg.approvedDate && <div className="text-[#1E7344] font-bold">App: {stg.approvedDate}</div>}
                                                {!stg.submittedDate && !stg.approvedDate && stg.reviewStatus !== 'INCONSISTENT' && '-'}
                                              </td>
                                              <td className="py-3 px-3 text-center">
                                                {stg.reviewStatus === 'INCONSISTENT' ? (
                                                  <span className="px-2 py-0.5 rounded-full bg-[#FBF1E1] text-[#9A5B00] font-bold text-[10px] border border-[#9A5B00]">
                                                    Inconsistent
                                                  </span>
                                                ) : stg.reviewStatus === 'APPROVED' ? (
                                                  <span className="px-2 py-0.5 rounded-full bg-[#E7F3EC] text-[#1E7344] font-bold text-[10px] border border-[#E7F3EC]">
                                                    Approved
                                                  </span>
                                                ) : stg.reviewStatus === 'PENDING' ? (
                                                  <span className="px-2 py-0.5 rounded-full bg-[#FBF1E1] text-[#9A5B00] font-bold text-[10px] border border-[#FBF1E1] animate-pulse">
                                                    Pending Admin Review
                                                  </span>
                                                ) : stg.reviewStatus === 'REJECTED' ? (
                                                  <div className="flex flex-col items-center gap-1">
                                                    <span className="px-2 py-0.5 rounded-full bg-[#FBEBEA] text-[#A8271F] font-bold text-[10px] border border-[#FBEBEA]">
                                                      Rejected
                                                    </span>
                                                    {stg.rejectionReason && (
                                                      <span className="text-[10px] text-[#A8271F] truncate max-w-[120px]" title={stg.rejectionReason}>
                                                        "{stg.rejectionReason}"
                                                      </span>
                                                    )}
                                                  </div>
                                                ) : '-'}
                                              </td>
                                              <td className="py-3 px-3 text-[#5C6670] text-[11px] truncate max-w-[160px]" title={stg.notes || ''}>
                                                {stg.notes || '-'}
                                              </td>
                                              <td className="py-3 px-4 text-center font-mono font-bold text-[#1E7344]">
                                                {stg.rewardAmount}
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
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB B: ENTIRE BRANCH VIEW                                                 */}
      {/* ========================================================================= */}
      {activeTab === 'ENTIRE_BRANCH' && (
        <div className="space-y-4">
          {/* Branch Overview Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="bg-white p-3.5 rounded-xl border border-[#E3E5E0] shadow-2xs">
              <span className="text-[10px] uppercase font-bold text-[#5C6670] block mb-0.5">Total Branch Apps</span>
              <span className="text-xl font-black text-[#17202A]">{entireBranchApplications.length}</span>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-[#E3E5E0] shadow-2xs">
              <span className="text-[10px] uppercase font-bold text-[#1E7344] block mb-0.5">Approved Started</span>
              <span className="text-xl font-black text-[#1E7344]">
                {entireBranchApplications.filter((a) => a.reviewStatus === 'APPROVED' && a.lifecycleStatus !== 'CANCELLED').length}
              </span>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-[#E3E5E0] shadow-2xs">
              <span className="text-[10px] uppercase font-bold text-[#9A5B00] block mb-0.5">Pending Approvals</span>
              <span className="text-xl font-black text-[#9A5B00]">
                {entireBranchApplications.filter((a) => a.reviewStatus === 'PENDING_REVIEW').length}
              </span>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-[#E3E5E0] shadow-2xs">
              <span className="text-[10px] uppercase font-bold text-[#A8271F] block mb-0.5">Cancelled Apps</span>
              <span className="text-xl font-black text-[#A8271F]">
                {entireBranchApplications.filter((a) => a.lifecycleStatus === 'CANCELLED').length}
              </span>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-[#E3E5E0] shadow-2xs">
              <span className="text-[10px] uppercase font-bold text-[#1F3A56] block mb-0.5">Active Counselled</span>
              <span className="text-xl font-black text-[#1F3A56]">
                {entireBranchApplications.filter((a) => a.lifecycleStatus === 'ACTIVE').length}
              </span>
            </div>
          </div>

          {/* Search & Multi-Filter Control Strip (Requirement 3: Tab B) */}
          <div className="bg-white p-4 rounded-xl border border-[#E3E5E0] shadow-2xs space-y-3 text-xs">
            {/* Search Input */}
            <div className="relative">
              <Search className="w-4 h-4 text-[#5C6670] absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search branch applications by student name, phone number, App ID, creator name, college..."
                value={branchSearch}
                onChange={(e) => {
                  setBranchSearch(e.target.value);
                  setBranchCurrentPage(1);
                }}
                className="w-full pl-9 pr-3 py-2 bg-white border border-[#E3E5E0] rounded-lg focus:outline-hidden focus:border-[#1F3A56] text-[#17202A] placeholder-[#5C6670]"
              />
            </div>

            {/* Filter Dropdowns Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {/* 1. College */}
              <div>
                <label className="text-[10px] text-[#5C6670] font-bold block mb-1">College</label>
                <select
                  value={branchCollegeFilter}
                  onChange={(e) => {
                    setBranchCollegeFilter(e.target.value);
                    setBranchCurrentPage(1);
                  }}
                  className="w-full border border-[#E3E5E0] rounded-lg p-1.5 bg-white text-[#5C6670] truncate"
                >
                  <option value="ALL">All Colleges</option>
                  {colleges.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              {/* 2. Creator */}
              <div>
                <label className="text-[10px] text-[#5C6670] font-bold block mb-1">Creator</label>
                <select
                  value={branchCreatorFilter}
                  onChange={(e) => {
                    setBranchCreatorFilter(e.target.value);
                    setBranchCurrentPage(1);
                  }}
                  className="w-full border border-[#E3E5E0] rounded-lg p-1.5 bg-white text-[#5C6670] truncate"
                >
                  <option value="ALL">All Creators</option>
                  {branchEmployeesList.map((emp) => (
                    <option key={emp.id} value={emp.id}>{emp.name} ({emp.role.substring(0, 3)})</option>
                  ))}
                </select>
              </div>

              {/* 3. Team */}
              <div>
                <label className="text-[10px] text-[#5C6670] font-bold block mb-1">Team</label>
                <select
                  value={branchTeamFilter}
                  onChange={(e) => {
                    setBranchTeamFilter(e.target.value);
                    setBranchCurrentPage(1);
                  }}
                  className="w-full border border-[#E3E5E0] rounded-lg p-1.5 bg-white text-[#5C6670] truncate"
                >
                  <option value="ALL">All Teams</option>
                  {branchTeamsList.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>

              {/* 4. Current Stage */}
              <div>
                <label className="text-[10px] text-[#5C6670] font-bold block mb-1">Stage</label>
                <select
                  value={branchStageFilter}
                  onChange={(e) => {
                    setBranchStageFilter(e.target.value);
                    setBranchCurrentPage(1);
                  }}
                  className="w-full border border-[#E3E5E0] rounded-lg p-1.5 bg-white text-[#5C6670] truncate"
                >
                  <option value="ALL">All Stages</option>
                  <option value="APPLICATION_STARTED">Application Started</option>
                  <option value="APPLICATION_FEE_PAID">Fee Paid</option>
                  <option value="EXAM_SCHEDULED">Exam Stage</option>
                  <option value="CAMPUS_VISIT">Campus Visit</option>
                  <option value="INITIAL_ADMISSION">Initial Admission</option>
                  <option value="FINAL_ENROLLMENT">Final Enrollment</option>
                </select>
              </div>

              {/* 5. Review Status */}
              <div>
                <label className="text-[10px] text-[#5C6670] font-bold block mb-1">Review</label>
                <select
                  value={branchReviewFilter}
                  onChange={(e) => {
                    setBranchReviewFilter(e.target.value);
                    setBranchCurrentPage(1);
                  }}
                  className="w-full border border-[#E3E5E0] rounded-lg p-1.5 bg-white text-[#5C6670]"
                >
                  <option value="ALL">All Reviews</option>
                  <option value="APPROVED">Approved</option>
                  <option value="PENDING_REVIEW">Pending</option>
                  <option value="REJECTED">Rejected</option>
                  
                </select>
              </div>

              {/* 6. Lifecycle Status */}
              <div>
                <label className="text-[10px] text-[#5C6670] font-bold block mb-1">Lifecycle</label>
                <select
                  value={branchLifecycleFilter}
                  onChange={(e) => {
                    setBranchLifecycleFilter(e.target.value);
                    setBranchCurrentPage(1);
                  }}
                  className="w-full border border-[#E3E5E0] rounded-lg p-1.5 bg-white text-[#5C6670]"
                >
                  <option value="ALL">All Lifecycles</option>
                  <option value="ACTIVE">Active</option>
                  <option value="ON_HOLD">On Hold</option>
                  
                  <option value="CANCELLED">Cancelled</option>
                </select>
              </div>

              {/* 7. Date Range */}
              <div>
                <label className="text-[10px] text-[#5C6670] font-bold block mb-1">Date Range</label>
                <select
                  value={branchDateRange}
                  onChange={(e) => {
                    setBranchDateRange(e.target.value as any);
                    setBranchCurrentPage(1);
                  }}
                  className="w-full border border-[#E3E5E0] rounded-lg p-1.5 bg-white text-[#5C6670]"
                >
                  <option value="ALL">All Time</option>
                  <option value="7DAYS">Last 7 Days</option>
                  <option value="30DAYS">Last 30 Days</option>
                  <option value="THIS_MONTH">This Month</option>
                </select>
              </div>
            </div>

            {/* Reset Filters */}
            {(branchCollegeFilter !== 'ALL' || branchCreatorFilter !== 'ALL' || branchTeamFilter !== 'ALL' || 
              branchStageFilter !== 'ALL' || branchReviewFilter !== 'ALL' || branchLifecycleFilter !== 'ALL' || 
              branchDateRange !== 'ALL' || branchSearch) && (
              <div className="flex justify-end pt-1">
                <button
                  onClick={() => {
                    setBranchCollegeFilter('ALL');
                    setBranchCreatorFilter('ALL');
                    setBranchTeamFilter('ALL');
                    setBranchStageFilter('ALL');
                    setBranchReviewFilter('ALL');
                    setBranchLifecycleFilter('ALL');
                    setBranchDateRange('ALL');
                    setBranchSearch('');
                    setBranchCurrentPage(1);
                  }}
                  className="text-xs text-[#1F3A56] hover:underline font-semibold"
                >
                  Reset All Filters
                </button>
              </div>
            )}
          </div>

          {/* Entire Branch Applications Table */}
          <div className="bg-white rounded-2xl shadow-sm border border-[#E3E5E0] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#F3F4F1] border-b border-[#E3E5E0] text-[#5C6670] font-semibold select-none">
                    <th className="py-3 px-4">App ID</th>
                    <th className="py-3 px-4">Student Name & Contact</th>
                    <th className="py-3 px-4">Creator & Team</th>
                    <th className="py-3 px-4">College & Program</th>
                    <th className="py-3 px-4">Current Stage</th>
                    <th className="py-3 px-3 text-center">Review</th>
                    <th className="py-3 px-3 text-center">Lifecycle</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-[#E3E5E0]">
                  {paginatedBranchApps.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-[#5C6670]">
                        No applications in {user.branchName} match your current filter settings.
                      </td>
                    </tr>
                  ) : (
                    paginatedBranchApps.map((app) => (
                      <tr
                        key={app.id}
                        onClick={() => onSelectApplication(app.id)}
                        className="hover:bg-[#F3F4F1] transition-colors cursor-pointer group"
                      >
                        <td className="py-3 px-4 font-mono font-bold text-[#1F3A56] group-hover:underline">
                          {app.id}
                        </td>

                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#17202A] group-hover:text-[#1F3A56]">
                            {app.studentName}
                          </div>
                          <div className="text-[11px] text-[#5C6670] font-mono mt-0.5">
                            {formatPhone(app.studentPhone)}
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#17202A]">{app.createdByName || app.assignedCallerName}</div>
                          <div className="text-[10px] text-[#5C6670]">
                            {app.createdByRole || 'CALLER'} • {app.teamName || 'HQ'}
                          </div>
                        </td>

                        <td className="py-3 px-4 max-w-[200px]">
                          <div className="font-medium text-[#17202A] truncate" title={app.collegeName}>
                            {app.collegeName}
                          </div>
                          <div className="text-[11px] text-[#5C6670] truncate" title={normalizeCourse(app.courseOfInterest)}>
                            {normalizeCourse(app.courseOfInterest)}
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <StageBadge stage={app.currentStage} />
                        </td>

                        <td className="py-3 px-3 text-center">
                          <ReviewBadge status={app.reviewStatus} />
                        </td>

                        <td className="py-3 px-3 text-center">
                          <StatusBadge status={app.lifecycleStatus} />
                        </td>

                        <td className="py-3 px-4 text-right">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectApplication(app.id);
                            }}
                            className="p-1.5 rounded-lg hover:bg-[#E5EBF1] text-[#5C6670] hover:text-[#1F3A56] transition-colors"
                            title="Inspect Application File"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            <div className="px-4 py-3 bg-[#F3F4F1] border-t border-[#E3E5E0] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#5C6670]">
              <div>
                Showing <strong>{filteredBranchApplications.length > 0 ? (branchCurrentPage - 1) * itemsPerPage + 1 : 0}</strong> to{' '}
                <strong>{Math.min(branchCurrentPage * itemsPerPage, filteredBranchApplications.length)}</strong> of{' '}
                <strong>{filteredBranchApplications.length}</strong> branch applications
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setBranchCurrentPage((p) => Math.max(p - 1, 1))}
                  disabled={branchCurrentPage === 1}
                  className="px-2.5 py-1 rounded border border-[#E3E5E0] bg-white hover:bg-[#F3F4F1] disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Previous
                </button>
                <span className="px-3 py-1 font-medium bg-white border border-[#E3E5E0] rounded">
                  Page {branchCurrentPage} of {totalBranchPages}
                </span>
                <button
                  onClick={() => setBranchCurrentPage((p) => Math.min(p + 1, totalBranchPages))}
                  disabled={branchCurrentPage === totalBranchPages}
                  className="px-2.5 py-1 rounded border border-[#E3E5E0] bg-white hover:bg-[#F3F4F1] disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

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
