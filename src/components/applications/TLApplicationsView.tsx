import React, { useState, useMemo } from 'react';
import { 
  Search, Filter, Plus, Eye, EyeOff, 
  ChevronDown, ChevronUp, AlertCircle, CheckCircle2, 
  Clock, XCircle, ArrowRight, ShieldCheck, UserCheck, 
  Building2, Users, FileText, Check, AlertTriangle, ExternalLink
} from 'lucide-react';
import { useApp, normalizeCourse } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { Application } from '../../types/application';
import { StatusBadge, ReviewBadge, StageBadge, FollowUpBadge } from '../common/Badge';
import { StageUpdateModal } from '../caller/StageUpdateModal';
import { CancellationRequestModal } from '../caller/CancellationRequestModal';
import { calculateStageProgress } from '../../utils/stageProgress';
import { formatISTDate, formatISTTime } from '../../utils/dateUtils';
import { getPermittedApplications } from '../../utils/permissions';

interface TLApplicationsViewProps {
  initialTab?: 'MY_REFERRALS' | 'TEAM_APPLICATIONS';
  onNavigate: (route: string) => void;
  onSelectApplication: (id: string) => void;
  onOpenQuickAdd: () => void;
}

export const TLApplicationsView: React.FC<TLApplicationsViewProps> = ({
  initialTab = 'TEAM_APPLICATIONS',
  onNavigate,
  onSelectApplication,
  onOpenQuickAdd,
}) => {
  const { applications, colleges, workflows, teams, employees } = useApp();
  const { user } = useAuth();

  // Part 4.3: Exactly Two Scopes: My Referrals vs My Team's Applications
  const [activeTab, setActiveTab] = useState<'MY_REFERRALS' | 'TEAM_APPLICATIONS'>(initialTab);

  React.useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Shared Phone Masking State
  const [maskPhones, setMaskPhones] = useState(false);

  // Tab A: My Referrals Search & Modals
  const [mySearch, setMySearch] = useState('');
  const [stageModalApp, setStageModalApp] = useState<Application | null>(null);
  const [cancellationModalApp, setCancellationModalApp] = useState<Application | null>(null);

  // Tab B: My Team Applications Search & Filters
  const [teamSearch, setTeamSearch] = useState('');
  const [selectedCallerFilter, setSelectedCallerFilter] = useState('ALL');
  const [selectedStageFilter, setSelectedStageFilter] = useState('ALL');
  const [selectedReviewFilter, setSelectedReviewFilter] = useState('ALL');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState('ALL');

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

  // Assigned callers
  const assignedCallers = useMemo(() => {
    return employees.filter(
      (e) => e.role === 'CALLER' && (e.tlId === user.id || myTeam.callerIds.includes(e.id))
    );
  }, [employees, user.id, myTeam.callerIds]);

  const assignedCallerIds = useMemo(() => {
    return new Set(assignedCallers.map((c) => c.id));
  }, [assignedCallers]);

  // 1. My Referrals Dataset: applications created by the TL directly (Part 4.3)
  const myReferrals = useMemo(() => {
    return applications.filter((a) => a.createdById === user.id);
  }, [applications, user.id]);

  // 2. My Team Applications Dataset: applications created by assigned callers (Part 4.3)
  // Strictly isolated: TL cannot see other TL teams!
  const teamApplications = useMemo(() => {
    return applications.filter((a) => {
      if (a.createdById === user.id) return false; // Own referrals are in Tab A
      if (a.teamId === myTeam.id) return true;
      if (a.assignedTLId === user.id) return true;
      if (assignedCallerIds.has(a.assignedCallerId) || assignedCallerIds.has(a.createdById)) return true;
      return false;
    });
  }, [applications, user.id, myTeam.id, assignedCallerIds]);

  // Filtered Tab A
  const filteredMyReferrals = useMemo(() => {
    if (!mySearch.trim()) return myReferrals;
    const q = mySearch.toLowerCase().trim();
    return myReferrals.filter(
      (a) => a.id.toLowerCase().includes(q) || a.studentName.toLowerCase().includes(q) || a.studentPhone.includes(q)
    );
  }, [myReferrals, mySearch]);

  // Filtered Tab B
  const filteredTeamApps = useMemo(() => {
    return teamApplications.filter((a) => {
      if (selectedCallerFilter !== 'ALL' && a.assignedCallerId !== selectedCallerFilter && a.createdById !== selectedCallerFilter) return false;
      if (selectedStageFilter !== 'ALL' && a.currentStage !== selectedStageFilter) return false;
      if (selectedReviewFilter !== 'ALL' && a.reviewStatus !== selectedReviewFilter) return false;
      if (selectedStatusFilter !== 'ALL' && a.lifecycleStatus !== selectedStatusFilter) return false;

      if (teamSearch.trim()) {
        const q = teamSearch.toLowerCase().trim();
        return (
          a.id.toLowerCase().includes(q) ||
          a.studentName.toLowerCase().includes(q) ||
          a.studentPhone.includes(q) ||
          a.collegeName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [teamApplications, selectedCallerFilter, selectedStageFilter, selectedReviewFilter, selectedStatusFilter, teamSearch]);

  return (
    <div className="space-y-6">
      {/* 1. Header Banner */}
      <div className="bg-white p-6 rounded-2xl border border-[#E3E5E0] shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#E5EBF1] text-[#1F3A56]">
              Applications Console
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#E7F3EC] text-[#1E7344] border border-[#E7F3EC]">
              <ShieldCheck className="w-3.5 h-3.5" />
              Team Scope: {myTeam.name} ({myTeam.collegeName})
            </span>
          </div>

          <h1 className="text-xl font-bold text-[#17202A] mt-1.5 flex items-center gap-2">
            <span>Team Applications Management</span>
          </h1>

          <p className="text-xs text-[#5C6670] mt-1">
            Supervise applications registered across your assigned callers and manage your own direct candidate referrals.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setMaskPhones(!maskPhones)}
            className="inline-flex items-center px-3 py-2 bg-[#EEF0F2] hover:bg-[#E3E5E0] text-[#5C6670] text-xs font-semibold rounded-xl transition-colors cursor-pointer"
          >
            {maskPhones ? <Eye className="w-4 h-4 mr-1.5" /> : <EyeOff className="w-4 h-4 mr-1.5" />}
            <span>{maskPhones ? 'Reveal Phone' : 'Mask Phone'}</span>
          </button>

          <button
            onClick={onOpenQuickAdd}
            className="inline-flex items-center px-4 py-2 bg-[#1F3A56] hover:bg-[#13283A] text-white text-xs font-semibold rounded-xl shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4 mr-1.5" />
            <span>Add Referral</span>
          </button>
        </div>
      </div>

      {/* 2. Navigation Tabs (Part 4.3: My Referrals vs My Team's Applications) */}
      <div className="flex border-b border-[#E3E5E0] bg-white px-4 rounded-xl shadow-xs">
        <button
          onClick={() => setActiveTab('TEAM_APPLICATIONS')}
          className={`py-3.5 px-5 text-xs font-bold border-b-2 transition-colors cursor-pointer flex items-center gap-2 ${
            activeTab === 'TEAM_APPLICATIONS'
              ? 'border-[#1F3A56] text-[#1F3A56]'
              : 'border-transparent text-[#5C6670] hover:text-[#17202A]'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>My Team’s Applications</span>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E5EBF1] text-[#1F3A56]">
            {teamApplications.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('MY_REFERRALS')}
          className={`py-3.5 px-5 text-xs font-bold border-b-2 transition-colors cursor-pointer flex items-center gap-2 ${
            activeTab === 'MY_REFERRALS'
              ? 'border-[#1F3A56] text-[#1F3A56]'
              : 'border-transparent text-[#5C6670] hover:text-[#17202A]'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>My Referrals</span>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E5EBF1] text-[#1F3A56]">
            {myReferrals.length}
          </span>
        </button>
      </div>

      {/* 3. TAB 1: MY TEAM'S APPLICATIONS */}
      {activeTab === 'TEAM_APPLICATIONS' && (
        <div className="space-y-4">
          {/* Filters Bar */}
          <div className="bg-white p-4 rounded-xl border border-[#E3E5E0] shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[240px] max-w-md">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#5C6670]" />
              <input
                type="text"
                value={teamSearch}
                onChange={(e) => setTeamSearch(e.target.value)}
                placeholder="Search candidate name, phone, or application ID..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-[#E3E5E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F3A56]/20 focus:border-[#1F3A56]"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap text-xs">
              {/* Caller Filter */}
              <select
                value={selectedCallerFilter}
                onChange={(e) => setSelectedCallerFilter(e.target.value)}
                className="px-2.5 py-1.5 border border-[#E3E5E0] rounded-lg bg-white text-[#5C6670] font-medium text-xs focus:outline-none"
              >
                <option value="ALL">All Assigned Callers ({assignedCallers.length})</option>
                {assignedCallers.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>

              {/* Review Status Filter */}
              <select
                value={selectedReviewFilter}
                onChange={(e) => setSelectedReviewFilter(e.target.value)}
                className="px-2.5 py-1.5 border border-[#E3E5E0] rounded-lg bg-white text-[#5C6670] font-medium text-xs focus:outline-none"
              >
                <option value="ALL">All Review Statuses</option>
                <option value="APPROVED">Approved</option>
                <option value="PENDING_REVIEW">Pending Review</option>
                <option value="REJECTED">Rejected</option>
              </select>

              {/* Lifecycle Status Filter */}
              <select
                value={selectedStatusFilter}
                onChange={(e) => setSelectedStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 border border-[#E3E5E0] rounded-lg bg-white text-[#5C6670] font-medium text-xs focus:outline-none"
              >
                <option value="ALL">All Lifecycles</option>
                <option value="ACTIVE">Active</option>
                <option value="CANCELLED">Cancelled</option>
                <option value="ON_HOLD">On Hold</option>
              </select>
            </div>
          </div>

          {/* Table */}
          <div className="bg-white rounded-xl border border-[#E3E5E0] shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E3E5E0] bg-[#F3F4F1] text-[#5C6670] font-semibold">
                    <th className="py-3.5 px-4">Application ID</th>
                    <th className="py-3.5 px-4">Student Name & Contact</th>
                    <th className="py-3.5 px-4">Assigned Caller</th>
                    <th className="py-3.5 px-4">College & Course</th>
                    <th className="py-3.5 px-4">Current Stage</th>
                    <th className="py-3.5 px-3 text-center">Review Status</th>
                    <th className="py-3.5 px-3 text-center">Lifecycle</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3E5E0]">
                  {filteredTeamApps.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-[#5C6670]">
                        No team applications found matching current filters.
                      </td>
                    </tr>
                  ) : (
                    filteredTeamApps.map((app) => (
                      <tr key={app.id} className="hover:bg-[#F3F4F1]/80 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-[#1F3A56]">
                          {app.id}
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="font-bold text-[#17202A]">{app.studentName}</div>
                          <div className="text-[11px] text-[#5C6670] font-mono">
                            +91 {maskPhones ? 'XXXXX X' + app.studentPhone.slice(-4) : app.studentPhone}
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-[#17202A]">{app.assignedCallerName}</div>
                          <div className="text-[10px] text-[#5C6670]">{myTeam.name}</div>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-[#17202A]">{app.collegeName}</div>
                          <div className="text-[11px] text-[#5C6670]">{normalizeCourse(app.courseOfInterest)}</div>
                        </td>

                        <td className="py-3.5 px-4">
                          <StageBadge stage={app.currentStage} stageName={app.currentStageName} />
                        </td>

                        <td className="py-3.5 px-3 text-center">
                          <ReviewBadge status={app.reviewStatus} />
                        </td>

                        <td className="py-3.5 px-3 text-center">
                          <StatusBadge status={app.lifecycleStatus} />
                        </td>

                        <td className="py-3.5 px-4 text-right">
                          <button
                            onClick={() => onSelectApplication(app.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#EEF0F2] hover:bg-[#E5EBF1] text-[#5C6670] hover:text-[#1F3A56] font-semibold rounded-lg text-xs transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Inspect</span>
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
      )}

      {/* 4. TAB 2: MY REFERRALS (Applications created by TL) */}
      {activeTab === 'MY_REFERRALS' && (
        <div className="space-y-4">
          <div className="p-4 bg-[#FBF1E1] border border-[#FBF1E1] rounded-xl flex items-center justify-between text-xs text-[#9A5B00]">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-[#9A5B00] shrink-0" />
              <span>
                <strong>Approval Policy Notice:</strong> Submissions created by Team Leaders follow the approval engine and require review by an assigned Manager or Branch Administrator. Self-approval is strictly prevented.
              </span>
            </div>
            <button
              onClick={onOpenQuickAdd}
              className="px-3 py-1.5 bg-[#9A5B00] hover:bg-[#9A5B00] text-white font-bold rounded-lg text-xs shrink-0 cursor-pointer"
            >
              + New Referral
            </button>
          </div>

          <div className="bg-white rounded-xl border border-[#E3E5E0] shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E3E5E0] bg-[#F3F4F1] text-[#5C6670] font-semibold">
                    <th className="py-3.5 px-4">Application ID</th>
                    <th className="py-3.5 px-4">Candidate Name</th>
                    <th className="py-3.5 px-4">Phone</th>
                    <th className="py-3.5 px-4">College</th>
                    <th className="py-3.5 px-4">Current Stage</th>
                    <th className="py-3.5 px-3 text-center">Review Status</th>
                    <th className="py-3.5 px-3 text-center">Lifecycle</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3E5E0]">
                  {filteredMyReferrals.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-[#5C6670]">
                        You have not registered any direct referrals yet. Click "Add Referral" to register a candidate.
                      </td>
                    </tr>
                  ) : (
                    filteredMyReferrals.map((app) => (
                      <tr key={app.id} className="hover:bg-[#F3F4F1]/80 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-[#1F3A56]">
                          {app.id}
                        </td>

                        <td className="py-3.5 px-4 font-bold text-[#17202A]">
                          {app.studentName}
                        </td>

                        <td className="py-3.5 px-4 font-mono text-[#5C6670]">
                          +91 {maskPhones ? 'XXXXX X' + app.studentPhone.slice(-4) : app.studentPhone}
                        </td>

                        <td className="py-3.5 px-4 text-[#17202A] font-medium">
                          {app.collegeName}
                        </td>

                        <td className="py-3.5 px-4">
                          <StageBadge stage={app.currentStage} stageName={app.currentStageName} />
                        </td>

                        <td className="py-3.5 px-3 text-center">
                          <ReviewBadge status={app.reviewStatus} />
                        </td>

                        <td className="py-3.5 px-3 text-center">
                          <StatusBadge status={app.lifecycleStatus} />
                        </td>

                        <td className="py-3.5 px-4 text-right">
                          <button
                            onClick={() => onSelectApplication(app.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#EEF0F2] hover:bg-[#E5EBF1] text-[#5C6670] hover:text-[#1F3A56] font-semibold rounded-lg text-xs transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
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
      )}
    </div>
  );
};
