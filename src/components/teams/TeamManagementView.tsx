import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  Users, UserCheck, UserX, ShieldCheck, Plus, Search, 
  MoreVertical, Edit2, UserPlus, ArrowRight, 
  ArrowLeftRight, CheckCircle2, AlertCircle, X, 
  RotateCcw, History, Lock, Building2, Sparkles, 
  Eye, ShieldAlert, Check, AlertTriangle,
  FolderPlus, Trash2, Award, Target
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../services/apiClient';
import { BRANCHES } from '../../data/branches';
import { RoleBadge } from '../common/Badge';
import { CreateEmployeeModal } from './CreateEmployeeModal';
import { AdminPasswordResetModal } from '../auth/AdminPasswordResetModal';
import { EditAdmissionTargetModal } from './EditAdmissionTargetModal';
import { EmployeeDirectoryView } from './EmployeeDirectoryView';

export interface TeamMemberInfo {
  id: string;
  name: string;
  phone: string;
  email: string;
  role: string;
  designation: string;
  teamId?: string | null;
  teamName?: string | null;
  branchId: string;
  branchName?: string | null;
  isActive: boolean;
}

export interface EligibleLeaderInfo {
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  role: string;
  designation?: string | null;
  branch_id: string;
  branch_name: string;
  current_team_id?: string | null;
  current_team_name?: string | null;
  is_eligible: boolean;
  is_current_leader: boolean;
  eligibility_status: 'AVAILABLE' | 'CURRENT_LEADER' | 'ASSIGNED_OTHER_TEAM' | 'INELIGIBLE';
  eligibility_message: string;
}

export interface TeamDetail {
  id: string;
  name: string;
  description?: string | null;
  branchId: string;
  branchName: string;
  managerId?: string | null;
  managerName?: string | null;
  tlId?: string | null;
  tlName?: string | null;
  tlPhone?: string | null;
  collegeId?: string | null;
  collegeName?: string | null;
  callersCount: number;
  callers: TeamMemberInfo[];
  status: string;
  active: boolean;
  targetApplications: number;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface ConflictedTeamInfo {
  id: string;
  name: string;
  branch_id: string;
  branch_name: string;
  is_active: boolean;
  created_at?: string | null;
  callers_count: number;
}

export interface AssignmentConflict {
  tl_id: string;
  tl_name: string;
  tl_phone?: string | null;
  branch_id: string;
  teams: ConflictedTeamInfo[];
}

export interface TeamSummary {
  totalTeams: number;
  activeTeamLeaders: number;
  totalCallers: number;
  unassignedCallers: number;
}

export interface TeamAuditEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  teamId?: string | null;
  teamName?: string | null;
  employeeId?: string | null;
  employeeName?: string | null;
  previousValue?: string | null;
  newValue?: string | null;
  reason?: string | null;
  actorId: string;
  actorName: string;
  actorRole: string;
  branchId: string;
  createdAt: string;
}

export const TeamManagementView: React.FC = () => {
  const { user, isSuperAdmin, isBranchAdmin } = useAuth();

  // Branch selector state: Branch Admin locked to own branch; Super Admin can select
  const [selectedBranchId, setSelectedBranchId] = useState<string>(
    isSuperAdmin ? (user.branchId || 'HYD') : user.branchId
  );

  // Backend state
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  const [summary, setSummary] = useState<TeamSummary>({
    totalTeams: 0,
    activeTeamLeaders: 0,
    totalCallers: 0,
    unassignedCallers: 0,
  });
  const [teams, setTeams] = useState<TeamDetail[]>([]);
  const [unassignedCallers, setUnassignedCallers] = useState<TeamMemberInfo[]>([]);
  const [eligibleTeamLeaders, setEligibleTeamLeaders] = useState<TeamMemberInfo[]>([]);
  const [conflicts, setConflicts] = useState<AssignmentConflict[]>([]);
  const [branchName, setBranchName] = useState<string>('');

  // Search and Filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [assignmentFilter, setAssignmentFilter] = useState<'ALL' | 'HAS_TL' | 'NEEDS_TL' | 'HAS_CALLERS' | 'HAS_UNASSIGNED'>('ALL');

  // Active action menu
  const [openActionMenuId, setOpenActionMenuId] = useState<string | null>(null);

  // Modals & Drawers state
  const [createModalOpen, setCreateModalOpen] = useState<boolean>(false);
  const [editModalOpen, setEditModalOpen] = useState<boolean>(false);
  const [editingTeam, setEditingTeam] = useState<TeamDetail | null>(null);

  const [assignLeaderModalOpen, setAssignLeaderModalOpen] = useState<boolean>(false);
  const [assignLeaderTargetTeam, setAssignLeaderTargetTeam] = useState<TeamDetail | null>(null);
  const [modalEligibleLeaders, setModalEligibleLeaders] = useState<EligibleLeaderInfo[]>([]);
  const [loadingEligibleLeaders, setLoadingEligibleLeaders] = useState<boolean>(false);
  const [eligibleLeadersError, setEligibleLeadersError] = useState<string | null>(null);


  const [promoteCallerModalOpen, setPromoteCallerModalOpen] = useState<boolean>(false);
  const [manageCallersModalOpen, setManageCallersModalOpen] = useState<boolean>(false);
  const [manageCallersTargetTeam, setManageCallersTargetTeam] = useState<TeamDetail | null>(null);

  const [viewTeamDrawerOpen, setViewTeamDrawerOpen] = useState<boolean>(false);
  const [viewingTeam, setViewingTeam] = useState<TeamDetail | null>(null);

  const [auditDrawerOpen, setAuditDrawerOpen] = useState<boolean>(false);
  const [auditLogs, setAuditLogs] = useState<TeamAuditEntry[]>([]);
  const [loadingAudit, setLoadingAudit] = useState<boolean>(false);
  const [auditFilterAction, setAuditFilterAction] = useState<string>('ALL');

  // Form states
  // 1. Create Team Form
  const [createForm, setCreateForm] = useState<{
    name: string;
    description: string;
    tlId: string;
    initialCallerIds: string[];
  }>({
    name: '',
    description: '',
    tlId: '',
    initialCallerIds: [],
  });
  const [createSubmitting, setCreateSubmitting] = useState<boolean>(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // 2. Edit Team Form
  const [editForm, setEditForm] = useState<{
    name: string;
    description: string;
    isActive: boolean;
  }>({
    name: '',
    description: '',
    isActive: true,
  });
  const [editSubmitting, setEditSubmitting] = useState<boolean>(false);

  // 3. Assign Leader Form
  const [assignLeaderForm, setAssignLeaderForm] = useState<{
    teamId: string;
    tlId: string;
    reason: string;
    confirmReassignment: boolean;
  }>({
    teamId: '',
    tlId: '',
    reason: '',
    confirmReassignment: false,
  });

  const [assignLeaderSubmitting, setAssignLeaderSubmitting] = useState<boolean>(false);

  // 4. Promote Caller Form
  const [promoteForm, setPromoteForm] = useState<{
    callerId: string;
    reason: string;
    assignTeamId: string;
  }>({
    callerId: '',
    reason: '',
    assignTeamId: '',
  });
  const [promoteSubmitting, setPromoteSubmitting] = useState<boolean>(false);
  const [promoteError, setPromoteError] = useState<string | null>(null);

  // 5. Manage Callers Form
  const [manageCallersSelectedToAdd, setManageCallersSelectedToAdd] = useState<string[]>([]);
  const [manageCallersReason, setManageCallersReason] = useState<string>('');
  const [manageCallersSubmitting, setManageCallersSubmitting] = useState<boolean>(false);
  const [manageCallersActiveTab, setManageCallersActiveTab] = useState<'current' | 'add'>('current');

  // Employee Creation & Temporary Password Reissue Modals
  const [createEmployeeModalOpen, setCreateEmployeeModalOpen] = useState<boolean>(false);
  const [editTargetModalOpen, setEditTargetModalOpen] = useState<boolean>(false);
  const [targetEmployeeId, setTargetEmployeeId] = useState<number | null>(null);
  const [reissuePasswordModalOpen, setReissuePasswordModalOpen] = useState<boolean>(false);
  const [reissueTargetUserId, setReissueTargetUserId] = useState<string | undefined>(undefined);

  // Load backend team management data
  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {

      const targetBranch = isSuperAdmin ? selectedBranchId : user.branchId;
      const resp = await apiClient.getTeamManagementData(targetBranch);

      setSummary(resp.summary);
      setTeams(resp.teams || []);
      setUnassignedCallers(resp.unassignedCallers || []);
      setEligibleTeamLeaders(resp.eligibleTeamLeaders || []);
      setConflicts(resp.conflicts || []);
      setBranchName(resp.branchName || user.branchName);
    } catch (err: any) {
      console.error('Failed to load team management data:', err);
      setError(err?.message || 'Failed to load team data from server. Please verify your connection.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user, isSuperAdmin, selectedBranchId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Load audit logs
  const loadAuditLogs = async () => {
    setLoadingAudit(true);
    try {
      const targetBranch = isSuperAdmin ? selectedBranchId : user.branchId;
      const logs = await apiClient.getAuditLogs(targetBranch);
      setAuditLogs(logs || []);
    } catch (err: any) {
      console.error('Failed to load audit logs:', err);
    } finally {
      setLoadingAudit(false);
    }
  };

  const handleOpenAuditDrawer = () => {
    setAuditDrawerOpen(true);
    loadAuditLogs();
  };

  // Filtered Teams calculation
  const filteredTeams = useMemo(() => {
    return teams.filter((t) => {
      // Status filter
      if (statusFilter === 'ACTIVE' && !t.active) return false;
      if (statusFilter === 'INACTIVE' && t.active) return false;

      // Assignment status filter
      if (assignmentFilter === 'HAS_TL' && !t.tlId) return false;
      if (assignmentFilter === 'NEEDS_TL' && t.tlId) return false;
      if (assignmentFilter === 'HAS_CALLERS' && t.callersCount === 0) return false;
      if (assignmentFilter === 'HAS_UNASSIGNED' && unassignedCallers.length === 0) return false;

      // Text search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = t.name.toLowerCase().includes(q);
        const matchesTL = (t.tlName || '').toLowerCase().includes(q);
        const matchesDesc = (t.description || '').toLowerCase().includes(q);
        const matchesCollege = (t.collegeName || '').toLowerCase().includes(q);
        return matchesName || matchesTL || matchesDesc || matchesCollege;
      }

      return true;
    });
  }, [teams, statusFilter, assignmentFilter, searchQuery, unassignedCallers.length]);

  const hasActiveFilters = searchQuery.trim() !== '' || statusFilter !== 'ALL' || assignmentFilter !== 'ALL';

  const clearFilters = () => {
    setSearchQuery('');
    setStatusFilter('ALL');
    setAssignmentFilter('ALL');
  };

  // Helper to show notice
  const showNotice = (type: 'success' | 'error' | 'info', text: string) => {
    setFeedbackNotice({ type, text });
    setTimeout(() => {
      setFeedbackNotice(null);
    }, 6000);
  };

  // --- Handlers ---

  // 1. Create Team
  const handleOpenCreateModal = () => {
    const firstAvailable = eligibleTeamLeaders.find((l) => !l.teamId && !l.teamName);
    setCreateForm({
      name: '',
      description: '',
      tlId: firstAvailable ? firstAvailable.id : '',
      initialCallerIds: [],
    });
    setCreateError(null);
    setCreateModalOpen(true);
  };

  const handleConfirmCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.name.trim()) {
      setCreateError('Team name is required.');
      return;
    }

    setCreateSubmitting(true);
    setCreateError(null);

    try {
      const targetBranch = isSuperAdmin ? selectedBranchId : user.branchId;
      await apiClient.createTeam({
        name: createForm.name.trim(),
        description: createForm.description.trim() || undefined,
        branch_id: targetBranch,
        tl_id: createForm.tlId || undefined,
        initial_caller_ids: createForm.initialCallerIds,
      });

      showNotice('success', `Team "${createForm.name.trim()}" created successfully!`);
      setCreateModalOpen(false);
      await loadData(true);
    } catch (err: any) {
      setCreateError(err?.message || 'Failed to create team. Ensure team name is unique in this branch.');
    } finally {
      setCreateSubmitting(false);
    }
  };

  // 2. Edit Team
  const handleOpenEditModal = (team: TeamDetail) => {
    setEditingTeam(team);
    setEditForm({
      name: team.name,
      description: team.description || '',
      isActive: team.active,
    });
    setOpenActionMenuId(null);
    setEditModalOpen(true);
  };

  const handleConfirmEditTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTeam) return;

    setEditSubmitting(true);
    try {
      await apiClient.updateTeam(editingTeam.id, {
        name: editForm.name.trim() || undefined,
        description: editForm.description.trim() || undefined,
        is_active: editForm.isActive,
      });

      showNotice('success', `Team "${editForm.name}" updated successfully.`);
      setEditModalOpen(false);
      setEditingTeam(null);
      await loadData(true);
    } catch (err: any) {
      showNotice('error', err?.message || 'Failed to update team.');
    } finally {
      setEditSubmitting(false);
    }
  };

  // 3. Assign Leader
  const fetchEligibleLeadersForTeam = useCallback(async (teamId: string) => {
    if (!teamId) {
      setModalEligibleLeaders([]);
      setEligibleLeadersError(null);
      return;
    }

    setLoadingEligibleLeaders(true);
    setEligibleLeadersError(null);
    try {
      const resp = await apiClient.getEligibleTeamLeaders(teamId);
      setModalEligibleLeaders(resp.leaders || []);
    } catch (err: any) {
      console.error('Failed to load eligible team leaders:', err);
      setEligibleLeadersError(err?.message || 'Failed to load eligible Team Leaders from server.');
      setModalEligibleLeaders([]);
    } finally {
      setLoadingEligibleLeaders(false);
    }
  }, []);

  const handleOpenAssignLeader = (team?: TeamDetail) => {
    setAssignLeaderTargetTeam(team || null);
    setAssignLeaderForm({
      teamId: team?.id || '',
      tlId: '',
      reason: '',
      confirmReassignment: false,
    });
    setOpenActionMenuId(null);
    setEligibleLeadersError(null);
    setAssignLeaderModalOpen(true);

    if (team?.id) {
      fetchEligibleLeadersForTeam(team.id);
    } else {
      setModalEligibleLeaders([]);
    }
  };

  const handleTargetTeamChange = (newTeamId: string) => {
    const target = teams.find((t) => t.id === newTeamId) || null;
    setAssignLeaderTargetTeam(target);
    setAssignLeaderForm((prev) => ({
      ...prev,
      teamId: newTeamId,
      tlId: '',
      confirmReassignment: false,
    }));

    if (newTeamId) {
      fetchEligibleLeadersForTeam(newTeamId);
    } else {
      setModalEligibleLeaders([]);
      setEligibleLeadersError(null);
    }
  };

  const handleConfirmAssignLeader = async (e: React.FormEvent) => {
    e.preventDefault();
    if (assignLeaderSubmitting) return; // Prevent duplicate submissions

    if (!assignLeaderForm.teamId) {
      showNotice('error', 'Please select a target team.');
      return;
    }

    if (!assignLeaderForm.tlId) {
      showNotice('error', 'Please select an eligible Team Leader.');
      return;
    }

    if (!assignLeaderForm.reason.trim()) {
      showNotice('error', 'A reason for assignment is required for the audit trail.');
      return;
    }

    const selectedLeader = modalEligibleLeaders.find((l) => l.id === assignLeaderForm.tlId);
    if (selectedLeader && !selectedLeader.is_eligible) {
      showNotice('error', selectedLeader.eligibility_message || 'This leader is not eligible for assignment.');
      return;
    }

    setAssignLeaderSubmitting(true);
    try {
      await apiClient.assignTeamLeader(
        assignLeaderForm.teamId,
        assignLeaderForm.tlId,
        assignLeaderForm.reason.trim(),
        assignLeaderForm.confirmReassignment
      );

      const targetTeam = teams.find((t) => t.id === assignLeaderForm.teamId);
      const leaderName = selectedLeader?.name || 'Selected leader';
      const teamName = targetTeam?.name || 'Target Team';

      showNotice(
        'success',
        `Successfully assigned ${leaderName} as Team Leader of "${teamName}".`
      );

      setAssignLeaderModalOpen(false);
      await loadData(true);
    } catch (err: any) {
      showNotice('error', err?.message || 'Failed to assign team leader.');
    } finally {
      setAssignLeaderSubmitting(false);
    }
  };

  const eligibleTargetTeams = useMemo(() => {
    return teams.filter((t) => t.active);
  }, [teams]);

  // 4. Promote Caller
  const allActiveCallersInBranch = useMemo(() => {
    const callerMap = new Map<string, TeamMemberInfo>();
    // Add unassigned callers
    unassignedCallers.forEach((c) => callerMap.set(c.id, c));
    // Add callers from all branch teams
    teams.forEach((t) => {
      t.callers.forEach((c) => callerMap.set(c.id, c));
    });
    return Array.from(callerMap.values()).filter((c) => c.role === 'CALLER' && c.isActive);
  }, [unassignedCallers, teams]);

  const handleOpenPromoteCaller = () => {
    setPromoteForm({
      callerId: allActiveCallersInBranch[0]?.id || '',
      reason: '',
      assignTeamId: '',
    });
    setPromoteError(null);
    setPromoteCallerModalOpen(true);
  };

  const handleConfirmPromoteCaller = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoteForm.callerId) {
      setPromoteError('Please select a Caller to promote.');
      return;
    }
    if (!promoteForm.reason.trim()) {
      setPromoteError('Reason for promotion is mandatory for compliance audit.');
      return;
    }

    // Anti-self promotion
    if (promoteForm.callerId === user.id) {
      setPromoteError('Self-promotion forbidden: You cannot promote your own account.');
      return;
    }

    setPromoteSubmitting(true);
    setPromoteError(null);

    try {
      await apiClient.promoteCaller(
        promoteForm.callerId,
        promoteForm.reason.trim(),
        promoteForm.assignTeamId || undefined
      );

      const candidate = allActiveCallersInBranch.find((c) => c.id === promoteForm.callerId);
      showNotice('success', `Promoted ${candidate?.name || 'employee'} to Team Leader! Role changes saved.`);
      setPromoteCallerModalOpen(false);
      await loadData(true);
    } catch (err: any) {
      setPromoteError(err?.message || 'Failed to promote caller.');
    } finally {
      setPromoteSubmitting(false);
    }
  };

  // 5. Manage Callers
  const handleOpenManageCallers = (team: TeamDetail) => {
    setManageCallersTargetTeam(team);
    setManageCallersSelectedToAdd([]);
    setManageCallersReason('');
    setManageCallersActiveTab('current');
    setOpenActionMenuId(null);
    setManageCallersModalOpen(true);
  };

  const handleRemoveCallerFromTeam = async (callerId: string, callerName: string) => {
    if (!manageCallersTargetTeam) return;

    setManageCallersSubmitting(true);
    try {
      await apiClient.manageTeamCallers(manageCallersTargetTeam.id, {
        caller_ids_to_remove: [callerId],
        reason: `Removed ${callerName} from team ${manageCallersTargetTeam.name}`,
      });

      showNotice('info', `Removed ${callerName} from ${manageCallersTargetTeam.name}. Now unassigned.`);
      await loadData(true);

      // Refresh local target team state
      setManageCallersTargetTeam((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          callersCount: Math.max(0, prev.callersCount - 1),
          callers: prev.callers.filter((c) => c.id !== callerId),
        };
      });
    } catch (err: any) {
      showNotice('error', err?.message || 'Failed to remove caller.');
    } finally {
      setManageCallersSubmitting(false);
    }
  };

  const handleConfirmAddCallers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manageCallersTargetTeam || manageCallersSelectedToAdd.length === 0) return;

    setManageCallersSubmitting(true);
    try {
      await apiClient.manageTeamCallers(manageCallersTargetTeam.id, {
        caller_ids_to_add: manageCallersSelectedToAdd,
        reason: manageCallersReason.trim() || 'Team staffing update',
      });

      showNotice('success', `Assigned ${manageCallersSelectedToAdd.length} caller(s) to ${manageCallersTargetTeam.name}.`);
      setManageCallersModalOpen(false);
      await loadData(true);
    } catch (err: any) {
      showNotice('error', err?.message || 'Failed to assign callers.');
    } finally {
      setManageCallersSubmitting(false);
    }
  };

  // 6. View Team Drawer
  const handleOpenViewTeam = (team: TeamDetail) => {
    setViewingTeam(team);
    setOpenActionMenuId(null);
    setViewTeamDrawerOpen(true);
  };

  // 7. Toggle Team Status
  const handleToggleTeamStatus = async (team: TeamDetail) => {
    setOpenActionMenuId(null);
    const newStatus = !team.active;
    const actionLabel = newStatus ? 'Reactivate' : 'Deactivate';

    if (!confirm(`Are you sure you want to ${actionLabel.toLowerCase()} team "${team.name}"?`)) {
      return;
    }

    try {
      await apiClient.updateTeam(team.id, { is_active: newStatus });
      showNotice('success', `Team "${team.name}" is now ${newStatus ? 'ACTIVE' : 'INACTIVE'}.`);
      await loadData(true);
    } catch (err: any) {
      showNotice('error', err?.message || `Failed to ${actionLabel.toLowerCase()} team.`);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Feedback Toast / Alert Banner */}
      {feedbackNotice && (
        <div
          className={`p-4 rounded-xl border flex items-center justify-between shadow-xs transition-all animate-fadeIn ${
            feedbackNotice.type === 'success'
              ? 'bg-[#E7F3EC] border-[#E7F3EC] text-[#1E7344]'
              : feedbackNotice.type === 'error'
              ? 'bg-[#FBEBEA] border-[#FBEBEA] text-[#A8271F]'
              : 'bg-[#E5EBF1] border-[#E5EBF1] text-[#13283A]'
          }`}
        >
          <div className="flex items-center gap-3">
            {feedbackNotice.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-[#1E7344] shrink-0" />
            ) : feedbackNotice.type === 'error' ? (
              <AlertCircle className="w-5 h-5 text-[#A8271F] shrink-0" />
            ) : (
              <Sparkles className="w-5 h-5 text-[#1F3A56] shrink-0" />
            )}
            <span className="text-sm font-medium">{feedbackNotice.text}</span>
          </div>
          <button
            onClick={() => setFeedbackNotice(null)}
            className="text-[#5C6670] hover:text-[#5C6670] p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}


      {/* Main Page Header */}
      <div className="bg-white p-6 rounded-2xl border border-[#E3E5E0] shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#E5EBF1] text-[#13283A] flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5" />
              Branch Team Operations
            </span>
            <span className="text-xs font-mono text-[#5C6670] bg-[#EEF0F2] px-2 py-0.5 rounded">
              Branch: {selectedBranchId}
            </span>
            {isBranchAdmin && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#E7F3EC] text-[#1E7344] border border-[#E7F3EC]">
                <Lock className="w-3 h-3 text-[#1E7344]" />
                Authorized Branch Scope
              </span>
            )}
            {isSuperAdmin && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#E5EBF1] text-[#1F3A56] border border-[#E5EBF1]">
                <Sparkles className="w-3 h-3 text-[#1F3A56]" />
                Super Admin Multi-Branch Switcher
              </span>
            )}
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#17202A] mt-2 tracking-tight">
            Team Management
          </h1>
          <p className="text-sm text-[#5C6670] mt-1 max-w-2xl">
            Organize your branch, assign team leaders, and manage callers.
          </p>

          {/* Branch Selector & Info */}
          <div className="mt-3 flex items-center gap-3 flex-wrap text-xs text-[#5C6670]">
            <span className="font-semibold text-[#17202A]">Branch:</span>
            {isSuperAdmin ? (
              <div className="relative inline-block">
                <select
                  value={selectedBranchId}
                  onChange={(e) => setSelectedBranchId(e.target.value)}
                  className="bg-[#F3F4F1] border border-[#E3E5E0] rounded-lg px-2.5 py-1 text-xs font-semibold text-[#17202A] pr-7 focus:ring-2 focus:ring-[#1F3A56] focus:outline-none cursor-pointer"
                >
                  {BRANCHES.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.id})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-bold text-[#17202A] bg-[#EEF0F2] px-2.5 py-1 rounded-lg border border-[#E3E5E0]">
                <Lock className="w-3.5 h-3.5 text-[#5C6670]" />
                {branchName || user.branchName || 'Hyderabad Branch (HQ)'}
              </span>
            )}
            <span>·</span>
            <span className="text-[#5C6670]">
              Administrator: <strong className="text-[#17202A]">{user.name}</strong> ({user.role})
            </span>
          </div>
        </div>

        {/* Header Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => loadData(true)}
            disabled={refreshing}
            title="Refresh Real-time Data"
            className="p-2.5 border border-[#E3E5E0] hover:bg-[#F3F4F1] text-[#5C6670] rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#1F3A56]' : ''}`} />
          </button>

          <button
            onClick={handleOpenAuditDrawer}
            className="inline-flex items-center px-3.5 py-2.5 border border-[#E3E5E0] hover:bg-[#F3F4F1] text-[#5C6670] text-xs font-semibold rounded-xl shadow-xs transition-colors cursor-pointer"
          >
            <History className="w-4 h-4 mr-1.5 text-[#5C6670]" />
            Audit Trail
          </button>

          <button
            onClick={handleOpenPromoteCaller}
            className="inline-flex items-center px-3.5 py-2.5 border border-[#E5EBF1] bg-[#E5EBF1] hover:bg-[#E5EBF1] text-[#1F3A56] text-xs font-semibold rounded-xl shadow-xs transition-colors cursor-pointer"
          >
            <Award className="w-4 h-4 mr-1.5 text-[#1F3A56]" />
            Promote Caller
          </button>

          <button
            onClick={() => handleOpenAssignLeader()}
            className="inline-flex items-center px-3.5 py-2.5 border border-[#E3E5E0] hover:bg-[#F3F4F1] text-[#5C6670] text-xs font-semibold rounded-xl shadow-xs transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4 mr-1.5 text-[#1F3A56]" />
            Assign Team Leader
          </button>

          <button
            onClick={() => setReissuePasswordModalOpen(true)}
            className="inline-flex items-center px-3.5 py-2.5 border border-[#9A5B00] bg-[#FBF1E1] hover:bg-[#FBF1E1] text-[#9A5B00] text-xs font-semibold rounded-xl shadow-xs transition-colors cursor-pointer"
            title="Reissue a temporary password for staff"
          >
            <Lock className="w-3.5 h-3.5 mr-1.5 text-[#9A5B00]" />
            Reissue Password
          </button>

          <button
            onClick={handleOpenCreateModal}
            className="inline-flex items-center px-4 py-2.5 bg-[#1F3A56] hover:bg-[#13283A] text-white text-xs sm:text-sm font-semibold rounded-xl shadow-xs transition-all cursor-pointer hover:shadow-md"
          >
            <Plus className="w-4 h-4 mr-1.5 stroke-[2.5]" />
            + Create Team
          </button>

          <button
            onClick={() => {
              setTargetEmployeeId(null);
              setEditTargetModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#E5EBF1] hover:bg-[#D4DFE8] text-[#1F3A56] rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
            title="Configure Admission Targets"
          >
            <Target className="w-4 h-4 text-[#005B94]" />
            <span>Admission Targets</span>
          </button>

          <button
            onClick={() => setCreateEmployeeModalOpen(true)}
            className="inline-flex items-center px-4 py-2.5 bg-[#1E7344] hover:bg-[#1E7344] text-white text-xs sm:text-sm font-semibold rounded-xl shadow-xs transition-all cursor-pointer hover:shadow-md"
          >
            <UserPlus className="w-4 h-4 mr-1.5 stroke-[2.5]" />
            + Create Employee
          </button>
        </div>
      </div>


      {/* ======================================================== */}
      {/* SECTION A: EMPLOYEE MANAGEMENT (Module 1, 2, 3)          */}
      {/* ======================================================== */}
      <EmployeeDirectoryView
        onOpenCreateEmployee={() => setCreateEmployeeModalOpen(true)}
        onOpenReissuePassword={() => setReissuePasswordModalOpen(true)}
        activeBranchId={selectedBranchId}
        onBranchChange={(newBranchId) => setSelectedBranchId(newBranchId)}
      />

      {/* ======================================================== */}
      {/* SECTION B: TEAM MANAGEMENT (Module 3)                    */}
      {/* ======================================================== */}
      <div className="pt-6 border-t-2 border-[#CBD5E1]">
        <div className="bg-white p-5 rounded-2xl border border-[#E3E5E0] shadow-xs mb-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#1F3A56]" />
              <h2 className="text-base sm:text-lg font-bold text-[#17202A] tracking-tight">
                Section B: Team Management & Operations
              </h2>
            </div>
            <p className="text-xs text-[#5C6670] mt-1">
              Operational team rosters, leader assignments, capacity monitoring, and admission units.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleOpenCreateModal}
              className="inline-flex items-center px-4 py-2.5 bg-[#1F3A56] hover:bg-[#13283A] text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              + Create Team
            </button>
          </div>
        </div>
      </div>

      {/* Summary KPI Cards (Requirement 3: Total Teams, Active Team Leaders, Total Callers, Unassigned Callers) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Total Teams */}
        <div className="bg-white p-5 rounded-2xl border border-[#E3E5E0] shadow-xs hover:border-[#E3E5E0] transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#5C6670] uppercase tracking-wider">
              Total Teams
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#E5EBF1] text-[#1F3A56] flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-[#17202A]">
              {loading ? '-' : summary.totalTeams}
            </span>
            <span className="text-xs font-medium text-[#1E7344] bg-[#E7F3EC] px-2 py-0.5 rounded-md">
              {teams.filter((t) => t.active).length} Active
            </span>
          </div>
          <p className="text-xs text-[#5C6670] mt-2">
            Admissions & outreach units in this branch
          </p>
        </div>

        {/* Card 2: Active Team Leaders */}
        <div className="bg-white p-5 rounded-2xl border border-[#E3E5E0] shadow-xs hover:border-[#E3E5E0] transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#5C6670] uppercase tracking-wider">
              Active Team Leaders
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#E7F3EC] text-[#1E7344] flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-[#17202A]">
              {loading ? '-' : summary.activeTeamLeaders}
            </span>
            <span className="text-xs font-medium text-[#1E7344] bg-[#E7F3EC] px-2 py-0.5 rounded-md">
              {eligibleTeamLeaders.length} Available TLs
            </span>
          </div>
          <p className="text-xs text-[#5C6670] mt-2">
            Stage review & operational leadership
          </p>
        </div>

        {/* Card 3: Total Callers */}
        <div className="bg-white p-5 rounded-2xl border border-[#E3E5E0] shadow-xs hover:border-[#E3E5E0] transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#5C6670] uppercase tracking-wider">
              Total Callers
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#E5EBF1] text-[#1F3A56] flex items-center justify-center">
              <UserCheck className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-[#17202A]">
              {loading ? '-' : summary.totalCallers}
            </span>
            <span className="text-xs font-medium text-[#5C6670] bg-[#EEF0F2] px-2 py-0.5 rounded-md">
              Branch Roster
            </span>
          </div>
          <p className="text-xs text-[#5C6670] mt-2">
            Telecallers driving admissions pipeline
          </p>
        </div>

        {/* Card 4: Unassigned Callers */}
        <div
          className={`bg-white p-5 rounded-2xl border shadow-xs transition-all ${
            summary.unassignedCallers > 0
              ? 'border-[#9A5B00] bg-[#FBF1E1]'
              : 'border-[#E3E5E0]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#5C6670] uppercase tracking-wider">
              Unassigned Callers
            </span>
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                summary.unassignedCallers > 0
                  ? 'bg-[#FBF1E1] text-[#9A5B00]'
                  : 'bg-[#EEF0F2] text-[#5C6670]'
              }`}
            >
              <UserX className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span
              className={`text-3xl font-extrabold ${
                summary.unassignedCallers > 0 ? 'text-[#9A5B00]' : 'text-[#17202A]'
              }`}
            >
              {loading ? '-' : summary.unassignedCallers}
            </span>
            {summary.unassignedCallers > 0 ? (
              <span className="text-xs font-bold text-[#9A5B00] bg-[#FBF1E1] px-2 py-0.5 rounded-md flex items-center gap-1">
                <AlertCircle className="w-3 h-3" />
                Action Needed
              </span>
            ) : (
              <span className="text-xs font-medium text-[#1E7344] bg-[#E7F3EC] px-2 py-0.5 rounded-md">
                100% Assigned
              </span>
            )}
          </div>
          <p className="text-xs text-[#5C6670] mt-2">
            {summary.unassignedCallers > 0
              ? 'Eligible telecallers awaiting team assignment'
              : 'All active callers assigned to teams'}
          </p>
        </div>
      </div>

      {/* Search and Filters Bar (Requirement 3: Search, Filter by team status, Filter by assignment status, Clear filters) */}
      <div className="bg-white p-4 rounded-2xl border border-[#E3E5E0] shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          {/* Search Input */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#5C6670] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by team name, Team Leader, college..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 border border-[#E3E5E0] rounded-xl text-sm placeholder-[#5C6670] focus:outline-none focus:ring-2 focus:ring-[#1F3A56] focus:border-transparent bg-[#F3F4F1]/50"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5C6670] hover:text-[#5C6670]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Team Status Filter */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-[#5C6670]">Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-3 py-2 border border-[#E3E5E0] rounded-xl text-xs font-semibold text-[#5C6670] bg-[#F3F4F1]/50 focus:outline-none focus:ring-2 focus:ring-[#1F3A56] cursor-pointer"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active Units Only</option>
              <option value="INACTIVE">Inactive Units</option>
            </select>
          </div>

          {/* Assignment Status Filter */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-[#5C6670]">Assignment:</span>
            <select
              value={assignmentFilter}
              onChange={(e) => setAssignmentFilter(e.target.value as any)}
              className="px-3 py-2 border border-[#E3E5E0] rounded-xl text-xs font-semibold text-[#5C6670] bg-[#F3F4F1]/50 focus:outline-none focus:ring-2 focus:ring-[#1F3A56] cursor-pointer"
            >
              <option value="ALL">All Configurations</option>
              <option value="HAS_TL">Has Team Leader</option>
              <option value="NEEDS_TL">Needs Team Leader</option>
              <option value="HAS_CALLERS">Has Assigned Callers</option>
              <option value="HAS_UNASSIGNED">Unassigned Callers Available</option>
            </select>
          </div>
        </div>

        {/* Clear Filters Action & Count */}
        <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 md:pt-0 border-t md:border-t-0 border-[#E3E5E0]">
          <span className="text-xs font-medium text-[#5C6670]">
            Showing <strong className="text-[#17202A]">{filteredTeams.length}</strong> of {teams.length} teams
          </span>

          {hasActiveFilters && (
            <button
              onClick={clearFilters}
              className="text-xs font-bold text-[#1F3A56] hover:text-[#13283A] underline transition-colors cursor-pointer"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* Team Table (Requirement 3: Columns: Team Name, Team Leader, Number of Callers, Status, Last Updated, Actions) */}
      <div className="bg-white rounded-2xl border border-[#E3E5E0] shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-12 text-center space-y-4">
            <div className="w-10 h-10 border-4 border-[#1F3A56] border-t-transparent rounded-full animate-spin mx-auto"></div>
            <p className="text-sm font-semibold text-[#5C6670]">Loading branch team roster from server...</p>
          </div>
        ) : error ? (
          <div className="p-12 text-center max-w-md mx-auto space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#FBEBEA] text-[#A8271F] flex items-center justify-center mx-auto">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-[#17202A]">Failed to Load Teams</h3>
            <p className="text-xs text-[#5C6670]">{error}</p>
            <button
              onClick={() => loadData(false)}
              className="px-4 py-2 bg-[#1F3A56] hover:bg-[#13283A] text-white text-xs font-semibold rounded-lg shadow-xs cursor-pointer"
            >
              Retry Connection
            </button>
          </div>
        ) : filteredTeams.length === 0 ? (
          <div className="p-12 text-center max-w-md mx-auto space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#EEF0F2] text-[#5C6670] flex items-center justify-center mx-auto">
              <Users className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-[#17202A]">No Teams Found</h3>
            <p className="text-xs text-[#5C6670]">
              {hasActiveFilters
                ? 'No teams match the current search query or filter criteria. Try clearing filters.'
                : 'No teams currently registered in this branch. Get started by creating your first admissions team.'}
            </p>
            {hasActiveFilters ? (
              <button
                onClick={clearFilters}
                className="px-4 py-2 border border-[#E3E5E0] hover:bg-[#F3F4F1] text-[#5C6670] text-xs font-semibold rounded-lg shadow-xs cursor-pointer"
              >
                Reset Filters
              </button>
            ) : (
              <button
                onClick={handleOpenCreateModal}
                className="px-4 py-2 bg-[#1F3A56] hover:bg-[#13283A] text-white text-xs font-semibold rounded-lg shadow-xs cursor-pointer"
              >
                + Create First Team
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#E3E5E0] text-left">
              <thead className="bg-[#F3F4F1]/80 text-[11px] font-bold text-[#5C6670] uppercase tracking-wider">
                <tr>
                  <th scope="col" className="px-6 py-3.5">
                    Team Name
                  </th>
                  <th scope="col" className="px-6 py-3.5">
                    Team Leader
                  </th>
                  <th scope="col" className="px-6 py-3.5">
                    Number of Callers
                  </th>
                  <th scope="col" className="px-6 py-3.5">
                    Status
                  </th>
                  <th scope="col" className="px-6 py-3.5">
                    Last Updated
                  </th>
                  <th scope="col" className="px-6 py-3.5 text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E5E0] text-sm">
                {filteredTeams.map((team) => {
                  const isMenuOpen = openActionMenuId === team.id;

                  return (
                    <tr
                      key={team.id}
                      className="hover:bg-[#F3F4F1]/60 transition-colors group"
                    >
                      {/* Column 1: Team Name */}
                      <td className="px-6 py-4">
                        <div className="flex items-start gap-3">
                          <div className="w-9 h-9 rounded-xl bg-[#E5EBF1] text-[#1F3A56] border border-[#E5EBF1] flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                            {team.name.slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-[#17202A] group-hover:text-[#1F3A56] transition-colors">
                                {team.name}
                              </span>
                              {team.collegeName && (
                                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-[#EEF0F2] text-[#5C6670]">
                                  {team.collegeName.split(' ')[0]}
                                </span>
                              )}
                            </div>
                            {team.description && (
                              <p className="text-xs text-[#5C6670] line-clamp-1 mt-0.5 max-w-sm">
                                {team.description}
                              </p>
                            )}
                            <div className="flex items-center gap-2 mt-1 text-[11px] text-[#5C6670] font-mono">
                              <span>ID: {team.id}</span>
                              {team.targetApplications > 0 && (
                                <>
                                  <span>·</span>
                                  <span className="text-[#5C6670]">
                                    Target: {team.targetApplications} apps
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Column 2: Team Leader */}
                      <td className="px-6 py-4">
                        {(() => {
                          const teamConflict = conflicts.find((c) =>
                            c.teams.some((ct) => ct.id === team.id)
                          );
                          if (team.tlId && team.tlName) {
                            return (
                              <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-full bg-[#E7F3EC] text-[#1E7344] flex items-center justify-center font-bold text-xs shrink-0 border border-[#E7F3EC]">
                                  {team.tlName.slice(0, 2).toUpperCase()}
                                </div>
                                <div>
                                  <div className="font-semibold text-[#17202A] text-xs sm:text-sm flex items-center gap-1.5">
                                    <span>{team.tlName}</span>
                                    {teamConflict && (
                                      <span
                                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#FBF1E1] text-[#9A5B00] border border-[#9A5B00]"
                                        title={`Conflict: Assigned to ${teamConflict.teams.length} active teams across the organization. Reassign via edit team.`}
                                      >
                                        <AlertTriangle className="w-3 h-3 text-[#9A5B00]" />
                                        Conflict
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-[#5C6670] flex items-center gap-1.5 mt-0.5">
                                    {team.tlPhone && <span>{team.tlPhone}</span>}
                                    <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#1E7344]"></span>
                                    <span className="text-[#1E7344] font-medium">Active TL</span>
                                  </div>
                                </div>
                              </div>
                            );
                          }
                          return (
                            <div className="flex items-center gap-2">
                              <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-[#FBF1E1] text-[#9A5B00] border border-[#FBF1E1] inline-flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3 text-[#9A5B00]" />
                                Needs Leader
                              </span>
                              <button
                                onClick={() => handleOpenAssignLeader(team)}
                                className="text-xs font-semibold text-[#1F3A56] hover:text-[#13283A] underline cursor-pointer"
                              >
                                Assign
                              </button>
                            </div>
                          );
                        })()}
                      </td>

                      {/* Column 3: Number of Callers */}
                      <td className="px-6 py-4">
                        <div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                                team.callersCount > 0
                                  ? 'bg-[#E5EBF1] text-[#1F3A56] border-[#E5EBF1]'
                                  : 'bg-[#EEF0F2] text-[#5C6670] border-[#E3E5E0]'
                              }`}
                            >
                              {team.callersCount} {team.callersCount === 1 ? 'Caller' : 'Callers'}
                            </span>
                            <button
                              onClick={() => handleOpenManageCallers(team)}
                              className="text-xs text-[#5C6670] hover:text-[#1F3A56] font-medium transition-colors cursor-pointer"
                            >
                              Manage
                            </button>
                          </div>

                          {/* Member Preview Avatars */}
                          {team.callers && team.callers.length > 0 && (
                            <div className="flex items-center gap-1 mt-1.5">
                              {team.callers.slice(0, 3).map((c) => (
                                <span
                                  key={c.id}
                                  title={`${c.name} (${c.phone})`}
                                  className="w-5 h-5 rounded-full bg-[#E3E5E0] text-[#5C6670] text-[10px] font-bold flex items-center justify-center border border-white"
                                >
                                  {c.name.charAt(0)}
                                </span>
                              ))}
                              {team.callers.length > 3 && (
                                <span className="text-[10px] text-[#5C6670] font-semibold pl-1">
                                  +{team.callers.length - 3} more
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Column 4: Status */}
                      <td className="px-6 py-4">
                        {team.active ? (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-[#E7F3EC] text-[#1E7344] border border-[#E7F3EC]">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#1E7344] mr-1.5"></span>
                            Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-[#EEF0F2] text-[#5C6670] border border-[#E3E5E0]">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#F3F4F1] mr-1.5"></span>
                            Inactive
                          </span>
                        )}
                      </td>

                      {/* Column 5: Last Updated */}
                      <td className="px-6 py-4 text-xs text-[#5C6670] font-medium">
                        {team.updatedAt
                          ? new Date(team.updatedAt).toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })
                          : 'Recent'}
                      </td>

                      {/* Column 6: Actions (3-Dot Action Menu) */}
                      <td className="px-6 py-4 text-right">
                        <div className="relative inline-block text-left">
                          <button
                            onClick={() =>
                              setOpenActionMenuId(isMenuOpen ? null : team.id)
                            }
                            className="p-1.5 rounded-lg text-[#5C6670] hover:text-[#5C6670] hover:bg-[#EEF0F2] transition-colors cursor-pointer"
                            title="Team Actions"
                          >
                            <MoreVertical className="w-5 h-5" />
                          </button>

                          {/* Action Dropdown Menu */}
                          {isMenuOpen && (
                            <>
                              <div
                                className="fixed inset-0 z-20"
                                onClick={() => setOpenActionMenuId(null)}
                              ></div>
                              <div className="absolute right-0 mt-2 w-52 rounded-xl bg-white shadow-xl border border-[#E3E5E0] z-30 py-1.5 text-xs text-[#5C6670] animate-fadeIn">
                                <button
                                  onClick={() => handleOpenViewTeam(team)}
                                  className="w-full text-left px-3.5 py-2 hover:bg-[#F3F4F1] flex items-center gap-2 cursor-pointer"
                                >
                                  <Eye className="w-4 h-4 text-[#5C6670]" />
                                  <span>View Team & Roster</span>
                                </button>

                                <button
                                  onClick={() => handleOpenManageCallers(team)}
                                  className="w-full text-left px-3.5 py-2 hover:bg-[#F3F4F1] flex items-center gap-2 cursor-pointer text-[#1F3A56] font-semibold"
                                >
                                  <UserPlus className="w-4 h-4 text-[#1F3A56]" />
                                  <span>Manage Callers ({team.callersCount})</span>
                                </button>

                                <button
                                  onClick={() => handleOpenAssignLeader(team)}
                                  className="w-full text-left px-3.5 py-2 hover:bg-[#F3F4F1] flex items-center gap-2 cursor-pointer"
                                >
                                  <ShieldCheck className="w-4 h-4 text-[#1E7344]" />
                                  <span>Change Team Leader</span>
                                </button>

                                {(() => {
                                  const teamConflict = conflicts.find((c) =>
                                    c.teams.some((ct) => ct.id === team.id)
                                  );
                                  if (!teamConflict) return null;
                                  return (
                                    <button
                                      onClick={() => {
                                        setOpenActionMenuId(null);
                                        handleOpenEditModal(team);
                                      }}
                                      className="w-full text-left px-3.5 py-2 hover:bg-[#FBF1E1] flex items-center gap-2 cursor-pointer text-[#9A5B00] font-semibold"
                                    >
                                      <AlertTriangle className="w-4 h-4 text-[#9A5B00]" />
                                      <span>Resolve TL Conflict</span>
                                    </button>
                                  );
                                })()}

                                <button
                                  onClick={() => handleOpenEditModal(team)}
                                  className="w-full text-left px-3.5 py-2 hover:bg-[#F3F4F1] flex items-center gap-2 cursor-pointer"
                                >
                                  <Edit2 className="w-4 h-4 text-[#5C6670]" />
                                  <span>Edit Team Details</span>
                                </button>

                                <div className="border-t border-[#E3E5E0] my-1"></div>

                                <button
                                  onClick={() => handleToggleTeamStatus(team)}
                                  className={`w-full text-left px-3.5 py-2 hover:bg-[#F3F4F1] flex items-center gap-2 cursor-pointer ${
                                    team.active ? 'text-[#A8271F]' : 'text-[#1E7344]'
                                  }`}
                                >
                                  {team.active ? (
                                    <>
                                      <Trash2 className="w-4 h-4" />
                                      <span>Deactivate Team</span>
                                    </>
                                  ) : (
                                    <>
                                      <Check className="w-4 h-4" />
                                      <span>Reactivate Team</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* MODAL 1: Create Team Modal (Requirement 4)                                 */}
      {/* ========================================================================= */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#13283A]/50 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-2xl border border-[#E3E5E0] shadow-2xl max-w-lg w-full overflow-hidden animate-scaleIn">
            <div className="p-6 border-b border-[#E3E5E0] flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-[#17202A] flex items-center gap-2">
                  <FolderPlus className="w-5 h-5 text-[#1F3A56]" />
                  Create New Team
                </h3>
                <p className="text-xs text-[#5C6670] mt-0.5">
                  Establish an admissions unit in {branchName || user.branchName}
                </p>
              </div>
              <button
                onClick={() => setCreateModalOpen(false)}
                className="text-[#5C6670] hover:text-[#5C6670] p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmCreateTeam} className="p-6 space-y-4">
              {createError && (
                <div className="p-3.5 bg-[#FBEBEA] border border-[#FBEBEA] rounded-xl text-[#A8271F] text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-[#A8271F]" />
                  <span>{createError}</span>
                </div>
              )}

              {/* Team Name */}
              <div>
                <label className="block text-xs font-bold text-[#5C6670] uppercase tracking-wider mb-1.5">
                  Team Name <span className="text-[#A8271F]">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g., HYD Delta Admissions Unit"
                  value={createForm.name}
                  onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                  className="w-full px-3.5 py-2.5 border border-[#E3E5E0] rounded-xl text-sm focus:ring-2 focus:ring-[#1F3A56] focus:outline-none"
                />
                <p className="text-[11px] text-[#5C6670] mt-1">
                  Must be unique across {selectedBranchId} branch units.
                </p>
              </div>

              {/* Team Description */}
              <div>
                <label className="block text-xs font-bold text-[#5C6670] uppercase tracking-wider mb-1.5">
                  Team Description <span className="text-[#5C6670] font-normal">(Optional)</span>
                </label>
                <textarea
                  rows={2}
                  placeholder="Focus areas, specialized colleges, or campaign goals..."
                  value={createForm.description}
                  onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
                  className="w-full px-3.5 py-2.5 border border-[#E3E5E0] rounded-xl text-sm focus:ring-2 focus:ring-[#1F3A56] focus:outline-none"
                />
              </div>

              {/* Team Leader Selector */}
              <div>
                <label className="block text-xs font-bold text-[#5C6670] uppercase tracking-wider mb-1.5">
                  Assigned Team Leader
                </label>
                <select
                  value={createForm.tlId}
                  onChange={(e) => setCreateForm({ ...createForm, tlId: e.target.value })}
                  className="w-full px-3.5 py-2.5 border border-[#E3E5E0] rounded-xl text-sm focus:ring-2 focus:ring-[#1F3A56] focus:outline-none bg-white cursor-pointer"
                >
                  <option value="">-- Leave Unassigned for now --</option>
                  {eligibleTeamLeaders.map((tl) => {
                    const isAlreadyAssigned = Boolean(tl.teamId || tl.teamName);
                    return (
                      <option key={tl.id} value={tl.id} disabled={isAlreadyAssigned}>
                        {tl.name} ({tl.phone}) — {isAlreadyAssigned ? `Assigned to: ${tl.teamName} (Unavailable)` : 'Available'}
                      </option>
                    );
                  })}
                </select>
                <p className="text-[11px] text-[#5C6670] mt-1">
                  Eligible Team Leaders residing in {selectedBranchId} branch.
                </p>
              </div>

              {/* Initial Callers Multi-select */}
              <div>
                <label className="block text-xs font-bold text-[#5C6670] uppercase tracking-wider mb-1.5">
                  Initial Callers <span className="text-[#5C6670] font-normal">({createForm.initialCallerIds.length} selected)</span>
                </label>
                {unassignedCallers.length === 0 ? (
                  <div className="p-3 bg-[#F3F4F1] rounded-xl border border-[#E3E5E0] text-xs text-[#5C6670] text-center">
                    No unassigned callers currently available. You can add callers later.
                  </div>
                ) : (
                  <div className="max-h-36 overflow-y-auto p-2 border border-[#E3E5E0] rounded-xl space-y-1.5 bg-[#F3F4F1]/50">
                    {unassignedCallers.map((c) => {
                      const isSelected = createForm.initialCallerIds.includes(c.id);
                      return (
                        <label
                          key={c.id}
                          className="flex items-center gap-2.5 p-2 rounded-lg bg-white border border-[#E3E5E0] hover:border-[#E5EBF1] cursor-pointer text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setCreateForm({
                                  ...createForm,
                                  initialCallerIds: [...createForm.initialCallerIds, c.id],
                                });
                              } else {
                                setCreateForm({
                                  ...createForm,
                                  initialCallerIds: createForm.initialCallerIds.filter((id) => id !== c.id),
                                });
                              }
                            }}
                            className="rounded text-[#1F3A56] focus:ring-[#1F3A56] cursor-pointer"
                          />
                          <div className="flex-1">
                            <span className="font-semibold text-[#17202A]">{c.name}</span>
                            <span className="text-[#5C6670] ml-2">({c.phone})</span>
                          </div>
                          <span className="text-[10px] font-bold text-[#1E7344] bg-[#E7F3EC] px-1.5 py-0.5 rounded">
                            Available
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Modal Buttons */}
              <div className="pt-4 border-t border-[#E3E5E0] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="px-4 py-2.5 border border-[#E3E5E0] hover:bg-[#F3F4F1] text-[#5C6670] text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createSubmitting}
                  className="px-5 py-2.5 bg-[#1F3A56] hover:bg-[#13283A] text-white text-xs font-semibold rounded-xl shadow-xs cursor-pointer disabled:opacity-50 flex items-center gap-2"
                >
                  {createSubmitting ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                      <span>Creating...</span>
                    </>
                  ) : (
                    <span>Create Team</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: Assign Team Leader                                                */}
      {/* ========================================================================= */}
      {assignLeaderModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#13283A]/50 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-2xl border border-[#E3E5E0] shadow-2xl max-w-lg w-full overflow-hidden animate-scaleIn">
            <div className="p-6 border-b border-[#E3E5E0] flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-[#17202A] flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#1E7344]" />
                  Assign Team Leader
                </h3>
                <p className="text-xs text-[#5C6670] mt-0.5">
                  Select and assign an eligible leader to head an admissions team
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAssignLeaderModalOpen(false)}
                className="text-[#5C6670] hover:text-[#5C6670] p-1.5 rounded-lg hover:bg-[#EEF0F2] transition-colors cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmAssignLeader} className="p-6 space-y-4">
              {/* Step 1: Target Team */}
              <div>
                <label htmlFor="target-team-select" className="block text-xs font-bold text-[#5C6670] uppercase tracking-wider mb-1.5">
                  Target Team <span className="text-[#A8271F]">*</span>
                </label>
                <select
                  id="target-team-select"
                  value={assignLeaderForm.teamId}
                  onChange={(e) => handleTargetTeamChange(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-[#E3E5E0] rounded-xl text-sm focus:ring-2 focus:ring-[#1E7344] focus:outline-none bg-white cursor-pointer font-semibold text-[#17202A] transition-colors"
                >
                  <option value="" disabled={eligibleTargetTeams.length > 0}>
                    {eligibleTargetTeams.length === 0 ? 'No eligible teams available' : '-- Select Target Team --'}
                  </option>
                  {eligibleTargetTeams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} (Current TL: {t.tlName || 'Unassigned'})
                    </option>
                  ))}
                </select>
                {eligibleTargetTeams.length === 0 && (
                  <p className="text-xs text-[#A8271F] mt-1.5 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    No eligible teams available in this branch.
                  </p>
                )}
              </div>

              {/* Step 2: Eligible Team Leaders */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-[#5C6670] uppercase tracking-wider">
                    Select Team Leader <span className="text-[#A8271F]">*</span>
                  </label>
                  {assignLeaderForm.teamId && !loadingEligibleLeaders && modalEligibleLeaders.length > 0 && (
                    <span className="text-[11px] text-[#5C6670] font-medium">
                      {modalEligibleLeaders.filter((l) => l.is_eligible).length} available
                    </span>
                  )}
                </div>

                {/* No team selected yet placeholder */}
                {!assignLeaderForm.teamId && (
                  <div className="p-6 border border-dashed border-[#E3E5E0] rounded-xl bg-[#F3F4F1] text-center text-[#5C6670] text-xs space-y-1">
                    <Users className="w-6 h-6 text-[#5C6670] mx-auto mb-1 opacity-70" />
                    <p className="font-semibold text-[#5C6670]">Please select a target team above</p>
                    <p className="text-[11px] text-[#5C6670]">Eligible Team Leaders will load automatically once a team is chosen.</p>
                  </div>
                )}

                {/* Loading State */}
                {assignLeaderForm.teamId && loadingEligibleLeaders && (
                  <div className="p-8 border border-[#E3E5E0] rounded-xl bg-white flex flex-col items-center justify-center gap-2.5 text-[#5C6670] text-xs">
                    <div className="w-6 h-6 border-2 border-[#1E7344] border-t-transparent rounded-full animate-spin"></div>
                    <span className="font-medium">Loading eligible Team Leaders...</span>
                  </div>
                )}

                {/* Error State */}
                {assignLeaderForm.teamId && !loadingEligibleLeaders && eligibleLeadersError && (
                  <div className="p-4 border border-[#FBEBEA] rounded-xl bg-[#FBEBEA] text-[#A8271F] text-xs space-y-2">
                    <div className="flex items-center gap-2 font-bold text-[#A8271F]">
                      <AlertCircle className="w-4 h-4 text-[#A8271F] shrink-0" />
                      Failed to load eligible Team Leaders
                    </div>
                    <p>{eligibleLeadersError}</p>
                    <button
                      type="button"
                      onClick={() => fetchEligibleLeadersForTeam(assignLeaderForm.teamId)}
                      className="px-3 py-1.5 bg-[#A8271F] hover:bg-[#A8271F] text-white rounded-lg font-semibold text-xs transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Retry
                    </button>
                  </div>
                )}

                {/* Empty State */}
                {assignLeaderForm.teamId && !loadingEligibleLeaders && !eligibleLeadersError && modalEligibleLeaders.length === 0 && (
                  <div className="p-6 border border-[#E3E5E0] rounded-xl bg-[#F3F4F1] text-center text-[#5C6670] text-xs space-y-1">
                    <UserX className="w-6 h-6 text-[#5C6670] mx-auto mb-1" />
                    <p className="font-semibold text-[#5C6670]">No eligible Team Leaders available</p>
                    <p className="text-[11px] text-[#5C6670]">There are no active Team Leaders available in this branch.</p>
                  </div>
                )}

                {/* Populated Leaders List */}
                {assignLeaderForm.teamId && !loadingEligibleLeaders && !eligibleLeadersError && modalEligibleLeaders.length > 0 && (
                  <div className="max-h-56 overflow-y-auto space-y-2 p-1 border border-[#E3E5E0] rounded-xl">
                    {modalEligibleLeaders.map((tl) => {
                      const isSelected = assignLeaderForm.tlId === tl.id;
                      const isCurrentLeader = tl.is_current_leader;
                      const leadsOtherTeam = !tl.is_eligible && !isCurrentLeader && Boolean(tl.current_team_id);
                      const isSelectable = tl.is_eligible;

                      return (
                        <div
                          key={tl.id}
                          onClick={() => {
                            if (!isSelectable) return;
                            setAssignLeaderForm({
                              ...assignLeaderForm,
                              tlId: tl.id,
                              confirmReassignment: false,
                            });
                          }}
                          className={`p-3 rounded-xl border transition-all flex items-center justify-between ${
                            isSelected
                              ? 'border-[#1E7344] bg-[#E7F3EC] shadow-xs ring-1 ring-[#1E7344]'
                              : isSelectable
                              ? 'border-[#E3E5E0] hover:border-[#1E7344] hover:bg-[#F3F4F1]/80 bg-white cursor-pointer'
                              : 'border-[#E3E5E0] bg-[#F3F4F1]/60 opacity-60 cursor-not-allowed'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <div
                              className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
                                isSelected
                                  ? 'bg-[#1E7344] text-white'
                                  : isSelectable
                                  ? 'bg-[#EEF0F2] text-[#5C6670]'
                                  : 'bg-[#E3E5E0] text-[#5C6670]'
                              }`}
                            >
                              {tl.name.slice(0, 2).toUpperCase()}
                            </div>
                            <div>
                              <div className="font-bold text-[#17202A] text-xs sm:text-sm flex items-center gap-2">
                                {tl.name}
                                <span className="text-[11px] font-mono text-[#5C6670] bg-[#EEF0F2] px-1.5 py-0.5 rounded font-normal">
                                  {tl.id}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#5C6670] mt-0.5 flex items-center gap-1.5 flex-wrap">
                                <span>{tl.branch_name || `${tl.branch_id} Branch`}</span>
                                <span>·</span>
                                <span>{tl.phone || 'No phone'}</span>
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0 pl-2">
                            {isCurrentLeader ? (
                              <span className="text-[10px] font-semibold text-[#5C6670] bg-[#EEF0F2] border border-[#E3E5E0] px-2 py-0.5 rounded-md inline-block">
                                Current Leader
                              </span>
                            ) : leadsOtherTeam ? (
                              <span
                                className="text-[10px] font-semibold text-[#9A5B00] bg-[#FBF1E1] border border-[#9A5B00] px-2 py-0.5 rounded-md inline-block"
                                title={tl.eligibility_message}
                              >
                                Leads: {tl.current_team_name} (Ineligible)
                              </span>
                            ) : isSelectable ? (
                              <span className="text-[10px] font-semibold text-[#1E7344] bg-[#E7F3EC] border border-[#1E7344] px-2 py-0.5 rounded-md inline-block">
                                Available
                              </span>
                            ) : (
                              <span className="text-[10px] font-semibold text-[#5C6670] bg-[#EEF0F2] border border-[#E3E5E0] px-2 py-0.5 rounded-md inline-block">
                                Not Eligible
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Step 3: Audit Reason */}
              <div>
                <label htmlFor="assignment-reason-input" className="block text-xs font-bold text-[#5C6670] uppercase tracking-wider mb-1.5">
                  Reason for Assignment <span className="text-[#A8271F]">*</span> <span className="text-[#5C6670] font-normal lowercase">(required for audit trail)</span>
                </label>
                <input
                  id="assignment-reason-input"
                  type="text"
                  required
                  placeholder="e.g., Performance realignment, Admissions campaign reallocation"
                  value={assignLeaderForm.reason}
                  onChange={(e) =>
                    setAssignLeaderForm({ ...assignLeaderForm, reason: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 border border-[#E3E5E0] rounded-xl text-sm focus:ring-2 focus:ring-[#1E7344] focus:outline-none transition-colors"
                >
                </input>
              </div>

              {/* Modal Buttons */}
              <div className="pt-4 border-t border-[#E3E5E0]">
                <div className="flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setAssignLeaderModalOpen(false)}
                    className="px-4 py-2.5 border border-[#E3E5E0] hover:bg-[#F3F4F1] text-[#5C6670] text-xs font-semibold rounded-xl cursor-pointer transition-colors"
                  >
                    Cancel
                  </button>
                  {(() => {
                    const selectedLeader = modalEligibleLeaders.find((l) => l.id === assignLeaderForm.tlId);
                    const isFormValid = Boolean(
                      assignLeaderForm.teamId &&
                      assignLeaderForm.tlId &&
                      assignLeaderForm.reason.trim() &&
                      selectedLeader?.is_eligible &&
                      !loadingEligibleLeaders &&
                      !assignLeaderSubmitting
                    );

                    return (
                      <button
                        type="submit"
                        disabled={!isFormValid}
                        className={`px-5 py-2.5 text-xs font-semibold rounded-xl transition-all flex items-center gap-2 ${
                          isFormValid
                            ? 'bg-[#1E7344] hover:bg-[#1E7344] text-white shadow-sm cursor-pointer hover:shadow-md'
                            : 'bg-[#EEF0F2] text-[#5C6670] border border-[#E3E5E0] cursor-not-allowed shadow-none'
                        }`}
                      >
                        {assignLeaderSubmitting ? (
                          <>
                            <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                            <span>Assigning...</span>
                          </>
                        ) : (
                          <>
                            <ShieldCheck className="w-4 h-4" />
                            <span>Confirm Assignment</span>
                          </>
                        )}
                      </button>
                    );
                  })()}
                </div>

                {/* Validation helper message */}
                {(() => {
                  const selectedLeader = modalEligibleLeaders.find((l) => l.id === assignLeaderForm.tlId);
                  const isFormValid = Boolean(
                    assignLeaderForm.teamId &&
                    assignLeaderForm.tlId &&
                    assignLeaderForm.reason.trim() &&
                    selectedLeader?.is_eligible &&
                    !loadingEligibleLeaders &&
                    !assignLeaderSubmitting
                  );

                  if (!isFormValid && !assignLeaderSubmitting) {
                    let helperText = '';
                    if (!assignLeaderForm.teamId) {
                      helperText = 'Please select a target team.';
                    } else if (!assignLeaderForm.tlId) {
                      helperText = 'Please select an eligible Team Leader.';
                    } else if (selectedLeader && !selectedLeader.is_eligible) {
                      helperText = 'Selected leader is ineligible for assignment.';
                    } else if (!assignLeaderForm.reason.trim()) {
                      helperText = 'Reason for assignment is required.';
                    }
                    if (helperText) {
                      return (
                        <p className="text-[11px] text-[#5C6670] text-right mt-1.5">
                          {helperText}
                        </p>
                      );
                    }
                  }
                  return null;
                })()}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: Promote Caller to Team Leader (Requirement 6)                     */}
      {/* ========================================================================= */}
      {promoteCallerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#13283A]/50 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-2xl border border-[#E3E5E0] shadow-2xl max-w-lg w-full overflow-hidden animate-scaleIn">
            <div className="p-6 border-b border-[#E3E5E0] flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-[#17202A] flex items-center gap-2">
                  <Award className="w-5 h-5 text-[#1F3A56]" />
                  Promote Caller to Team Leader
                </h3>
                <p className="text-xs text-[#5C6670] mt-0.5">
                  Upgrade a top telecaller to Team Leader with supervisory stage review permissions
                </p>
              </div>
              <button
                onClick={() => setPromoteCallerModalOpen(false)}
                className="text-[#5C6670] hover:text-[#5C6670] p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmPromoteCaller} className="p-6 space-y-4">
              {promoteError && (
                <div className="p-3.5 bg-[#FBEBEA] border border-[#FBEBEA] rounded-xl text-[#A8271F] text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-[#A8271F]" />
                  <span>{promoteError}</span>
                </div>
              )}

              {/* Step 1: Select Eligible Active Caller */}
              <div>
                <label className="block text-xs font-bold text-[#5C6670] uppercase tracking-wider mb-1.5">
                  Select Telecaller <span className="text-[#A8271F]">*</span>
                </label>
                {allActiveCallersInBranch.length === 0 ? (
                  <div className="p-3 bg-[#F3F4F1] rounded-xl border border-[#E3E5E0] text-xs text-[#5C6670]">
                    No active callers found in this branch to promote.
                  </div>
                ) : (
                  <select
                    value={promoteForm.callerId}
                    onChange={(e) => setPromoteForm({ ...promoteForm, callerId: e.target.value })}
                    className="w-full px-3.5 py-2.5 border border-[#E3E5E0] rounded-xl text-sm focus:ring-2 focus:ring-[#1F3A56] focus:outline-none bg-white cursor-pointer"
                  >
                    {allActiveCallersInBranch.map((c) => (
                      <option key={c.id} value={c.id} disabled={c.id === user.id}>
                        {c.name} ({c.phone}) — {c.teamName ? `Team: ${c.teamName}` : 'Unassigned'}
                        {c.id === user.id ? ' [Cannot Promote Self]' : ''}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Candidate Info Card */}
              {(() => {
                const candidate = allActiveCallersInBranch.find((c) => c.id === promoteForm.callerId);
                if (!candidate) return null;

                return (
                  <div className="p-3.5 rounded-xl bg-[#F3F4F1] border border-[#E3E5E0] text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#17202A]">{candidate.name}</span>
                      <RoleBadge role={candidate.role as any} />
                    </div>
                    <div className="text-[#5C6670] flex items-center gap-3">
                      <span>Phone: {candidate.phone}</span>
                      <span>·</span>
                      <span>Branch: {candidate.branchId}</span>
                    </div>
                    <div className="text-[#5C6670]">
                      Current Assignment: <strong>{candidate.teamName || 'Unassigned Caller'}</strong>
                    </div>
                  </div>
                );
              })()}

              {/* Step 2: Role & Permission Change Impact Dialog (Requirement 6) */}
              <div className="p-3.5 bg-[#E5EBF1] border border-[#E5EBF1] rounded-xl text-[#13283A] text-xs space-y-1.5">
                <div className="font-bold flex items-center gap-1.5 text-[#13283A]">
                  <ShieldAlert className="w-4 h-4 text-[#1F3A56] shrink-0" />
                  Role & Governance Impact
                </div>
                <ul className="list-disc list-inside space-y-1 text-[#5C6670] pl-1">
                  <li>Upgrades role from <strong>CALLER</strong> to <strong>TEAM_LEADER</strong>.</li>
                  <li>Grants Step-1 review and verification permissions for applications.</li>
                  <li><strong>Anti-Self-Approval:</strong> Employee cannot approve their own applications.</li>
                  <li><strong>Privilege Limit:</strong> Cannot grant Super Admin or Branch Admin privileges.</li>
                </ul>
              </div>

              {/* Step 3: Optional Team Assignment */}
              <div>
                <label className="block text-xs font-bold text-[#5C6670] uppercase tracking-wider mb-1.5">
                  Initial Leadership Assignment <span className="text-[#5C6670] font-normal">(Optional)</span>
                </label>
                <select
                  value={promoteForm.assignTeamId}
                  onChange={(e) => setPromoteForm({ ...promoteForm, assignTeamId: e.target.value })}
                  className="w-full px-3.5 py-2.5 border border-[#E3E5E0] rounded-xl text-sm focus:ring-2 focus:ring-[#1F3A56] focus:outline-none bg-white cursor-pointer"
                >
                  <option value="">-- Promote without team assignment (Available TL) --</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      Lead {t.name} (Current TL: {t.tlName || 'None'})
                    </option>
                  ))}
                </select>
              </div>

              {/* Step 4: Mandatory Audit Reason (Requirement 6) */}
              <div>
                <label className="block text-xs font-bold text-[#5C6670] uppercase tracking-wider mb-1.5">
                  Reason for Promotion <span className="text-[#A8271F]">*</span>
                </label>
                <textarea
                  required
                  rows={2}
                  placeholder="State performance accomplishments, promotion justification, or manager recommendation..."
                  value={promoteForm.reason}
                  onChange={(e) => setPromoteForm({ ...promoteForm, reason: e.target.value })}
                  className="w-full px-3.5 py-2.5 border border-[#E3E5E0] rounded-xl text-sm focus:ring-2 focus:ring-[#1F3A56] focus:outline-none"
                />
                <p className="text-[11px] text-[#5C6670] mt-1">
                  Recorded in immutable compliance audit trail with your admin credentials.
                </p>
              </div>

              {/* Modal Buttons */}
              <div className="pt-4 border-t border-[#E3E5E0] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setPromoteCallerModalOpen(false)}
                  className="px-4 py-2.5 border border-[#E3E5E0] hover:bg-[#F3F4F1] text-[#5C6670] text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={promoteSubmitting}
                  className="px-5 py-2.5 bg-[#1F3A56] hover:bg-[#1F3A56] text-white text-xs font-semibold rounded-xl shadow-xs cursor-pointer disabled:opacity-50 flex items-center gap-2"
                >
                  {promoteSubmitting ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                      <span>Promoting...</span>
                    </>
                  ) : (
                    <span>Promote to Team Leader</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4: Manage Callers Modal (Requirement 7)                              */}
      {/* ========================================================================= */}
      {manageCallersModalOpen && manageCallersTargetTeam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#13283A]/50 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-2xl border border-[#E3E5E0] shadow-2xl max-w-xl w-full overflow-hidden animate-scaleIn">
            <div className="p-6 border-b border-[#E3E5E0] flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-[#17202A] flex items-center gap-2">
                  <UserPlus className="w-5 h-5 text-[#1F3A56]" />
                  Manage Callers — {manageCallersTargetTeam.name}
                </h3>
                <p className="text-xs text-[#5C6670] mt-0.5">
                  Leader: {manageCallersTargetTeam.tlName || 'Unassigned'} · Active Callers: {manageCallersTargetTeam.callersCount}
                </p>
              </div>
              <button
                onClick={() => setManageCallersModalOpen(false)}
                className="text-[#5C6670] hover:text-[#5C6670] p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Sub-tabs: Current Callers vs Add Callers */}
            <div className="px-6 pt-4 border-b border-[#E3E5E0] flex items-center gap-4">
              <button
                onClick={() => setManageCallersActiveTab('current')}
                className={`pb-2.5 text-xs font-bold transition-all border-b-2 cursor-pointer ${
                  manageCallersActiveTab === 'current'
                    ? 'border-[#1F3A56] text-[#1F3A56]'
                    : 'border-transparent text-[#5C6670] hover:text-[#17202A]'
                }`}
              >
                Current Members ({manageCallersTargetTeam.callers.length})
              </button>
              <button
                onClick={() => setManageCallersActiveTab('add')}
                className={`pb-2.5 text-xs font-bold transition-all border-b-2 cursor-pointer ${
                  manageCallersActiveTab === 'add'
                    ? 'border-[#1F3A56] text-[#1F3A56]'
                    : 'border-transparent text-[#5C6670] hover:text-[#17202A]'
                }`}
              >
                + Add / Transfer Callers
              </button>
            </div>

            <div className="p-6">
              {manageCallersActiveTab === 'current' ? (
                /* Tab 1: Current Members */
                <div className="space-y-3">
                  {manageCallersTargetTeam.callers.length === 0 ? (
                    <div className="p-8 text-center text-xs text-[#5C6670]">
                      No telecallers currently assigned to this team. Click "+ Add / Transfer Callers" to staff this unit.
                    </div>
                  ) : (
                    <div className="max-h-60 overflow-y-auto space-y-2">
                      {manageCallersTargetTeam.callers.map((caller) => (
                        <div
                          key={caller.id}
                          className="p-3 rounded-xl border border-[#E3E5E0] flex items-center justify-between hover:bg-[#F3F4F1] transition-colors"
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-[#E5EBF1] text-[#13283A] flex items-center justify-center font-bold text-xs">
                              {caller.name.slice(0, 2).toUpperCase()}
                            </div>
                            <div>
                              <div className="font-bold text-[#17202A] text-xs sm:text-sm">
                                {caller.name}
                              </div>
                              <div className="text-[11px] text-[#5C6670]">
                                {caller.phone} · {caller.email}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={manageCallersSubmitting}
                            onClick={() => {
                              setTargetEmployeeId(Number(caller.id));
                              setEditTargetModalOpen(true);
                            }}
                            className="px-2 py-1 text-xs font-semibold text-[#005B94] hover:text-[#004775] border border-blue-200 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer mr-1.5"
                          >
                            Edit Target
                          </button>

                          <button
                            type="button"
                            disabled={manageCallersSubmitting}
                            onClick={() => handleRemoveCallerFromTeam(caller.id, caller.name)}
                            className="px-2.5 py-1 text-xs font-semibold text-[#A8271F] hover:text-[#A8271F] border border-[#FBEBEA] hover:bg-[#FBEBEA] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                /* Tab 2: Add / Transfer Callers */
                <form onSubmit={handleConfirmAddCallers} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-[#5C6670] uppercase tracking-wider mb-1.5">
                      Select Callers to Assign ({manageCallersSelectedToAdd.length} selected)
                    </label>

                    {allActiveCallersInBranch.filter(
                      (c) => c.teamId !== manageCallersTargetTeam.id
                    ).length === 0 ? (
                      <div className="p-4 bg-[#F3F4F1] rounded-xl text-xs text-[#5C6670] text-center">
                        All callers in this branch are already assigned to this team.
                      </div>
                    ) : (
                      <div className="max-h-52 overflow-y-auto space-y-2 p-1 border border-[#E3E5E0] rounded-xl">
                        {allActiveCallersInBranch
                          .filter((c) => c.teamId !== manageCallersTargetTeam.id)
                          .map((c) => {
                            const isSelected = manageCallersSelectedToAdd.includes(c.id);
                            const isUnassigned = !c.teamId;

                            return (
                              <label
                                key={c.id}
                                className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                                  isSelected
                                    ? 'border-[#1F3A56] bg-[#E5EBF1]/50'
                                    : 'border-[#E3E5E0] hover:border-[#E3E5E0] bg-white'
                                }`}
                              >
                                <div className="flex items-center gap-3">
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    onChange={(e) => {
                                      if (e.target.checked) {
                                        setManageCallersSelectedToAdd([
                                          ...manageCallersSelectedToAdd,
                                          c.id,
                                        ]);
                                      } else {
                                        setManageCallersSelectedToAdd(
                                          manageCallersSelectedToAdd.filter((id) => id !== c.id)
                                        );
                                      }
                                    }}
                                    className="rounded text-[#1F3A56] focus:ring-[#1F3A56] cursor-pointer"
                                  />
                                  <div>
                                    <div className="font-bold text-[#17202A] text-xs sm:text-sm">
                                      {c.name}
                                    </div>
                                    <div className="text-[11px] text-[#5C6670]">
                                      {c.phone} · {c.designation}
                                    </div>
                                  </div>
                                </div>

                                <div>
                                  {isUnassigned ? (
                                    <span className="text-[10px] font-bold text-[#1E7344] bg-[#E7F3EC] border border-[#E7F3EC] px-2 py-0.5 rounded-md">
                                      Unassigned (Available)
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-bold text-[#9A5B00] bg-[#FBF1E1] border border-[#FBF1E1] px-2 py-0.5 rounded-md flex items-center gap-1">
                                      <ArrowLeftRight className="w-3 h-3" />
                                      Transfer from {c.teamName}
                                    </span>
                                  )}
                                </div>
                              </label>
                            );
                          })}
                      </div>
                    )}
                  </div>

                  {/* Audit Reason */}
                  <div>
                    <label className="block text-xs font-bold text-[#5C6670] uppercase tracking-wider mb-1.5">
                      Reason for Assignment <span className="text-[#5C6670] font-normal">(Audit Trail)</span>
                    </label>
                    <input
                      type="text"
                      placeholder="e.g., Scaling admissions outreach capacity"
                      value={manageCallersReason}
                      onChange={(e) => setManageCallersReason(e.target.value)}
                      className="w-full px-3.5 py-2.5 border border-[#E3E5E0] rounded-xl text-sm focus:ring-2 focus:ring-[#1F3A56] focus:outline-none"
                    />
                  </div>

                  <div className="pt-3 border-t border-[#E3E5E0] flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => setManageCallersModalOpen(false)}
                      className="px-4 py-2 border border-[#E3E5E0] hover:bg-[#F3F4F1] text-[#5C6670] text-xs font-semibold rounded-xl cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={manageCallersSubmitting || manageCallersSelectedToAdd.length === 0}
                      className="px-5 py-2 bg-[#1F3A56] hover:bg-[#13283A] text-white text-xs font-semibold rounded-xl shadow-xs cursor-pointer disabled:opacity-50 flex items-center gap-2"
                    >
                      {manageCallersSubmitting ? (
                        <>
                          <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                          <span>Assigning...</span>
                        </>
                      ) : (
                        <span>Save Assignments ({manageCallersSelectedToAdd.length})</span>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 5: Edit Team Details                                                */}
      {/* ========================================================================= */}
      {editModalOpen && editingTeam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#13283A]/50 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-2xl border border-[#E3E5E0] shadow-2xl max-w-md w-full overflow-hidden animate-scaleIn">
            <div className="p-6 border-b border-[#E3E5E0] flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-[#17202A] flex items-center gap-2">
                  <Edit2 className="w-5 h-5 text-[#1F3A56]" />
                  Edit Team Details
                </h3>
                <p className="text-xs text-[#5C6670] mt-0.5">Team ID: {editingTeam.id}</p>
              </div>
              <button
                onClick={() => setEditModalOpen(false)}
                className="text-[#5C6670] hover:text-[#5C6670] p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmEditTeam} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#5C6670] uppercase tracking-wider mb-1.5">
                  Team Name <span className="text-[#A8271F]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full px-3.5 py-2.5 border border-[#E3E5E0] rounded-xl text-sm focus:ring-2 focus:ring-[#1F3A56] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#5C6670] uppercase tracking-wider mb-1.5">
                  Team Description
                </label>
                <textarea
                  rows={3}
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  className="w-full px-3.5 py-2.5 border border-[#E3E5E0] rounded-xl text-sm focus:ring-2 focus:ring-[#1F3A56] focus:outline-none"
                />
              </div>

              <div>
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editForm.isActive}
                    onChange={(e) => setEditForm({ ...editForm, isActive: e.target.checked })}
                    className="rounded text-[#1F3A56] focus:ring-[#1F3A56] cursor-pointer"
                  />
                  <span className="text-xs font-semibold text-[#17202A]">
                    Team is Active (Available for assignments and pipeline operations)
                  </span>
                </label>
              </div>

              <div className="pt-4 border-t border-[#E3E5E0] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditModalOpen(false)}
                  className="px-4 py-2.5 border border-[#E3E5E0] hover:bg-[#F3F4F1] text-[#5C6670] text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSubmitting}
                  className="px-5 py-2.5 bg-[#1F3A56] hover:bg-[#13283A] text-white text-xs font-semibold rounded-xl shadow-xs cursor-pointer disabled:opacity-50 flex items-center gap-2"
                >
                  {editSubmitting ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* DRAWER 1: View Team Details & Roster                                      */}
      {/* ========================================================================= */}
      {viewTeamDrawerOpen && viewingTeam && (
        <div className="fixed inset-0 z-50 overflow-hidden bg-[#13283A]/40 backdrop-blur-xs flex justify-end animate-fadeIn">
          <div className="w-full max-w-md bg-white shadow-2xl h-full flex flex-col animate-slideLeft">
            <div className="p-6 border-b border-[#E3E5E0] flex items-center justify-between bg-[#F3F4F1]/50">
              <div>
                <span className="text-xs font-mono text-[#5C6670] uppercase tracking-wider">
                  {viewingTeam.branchId} Branch
                </span>
                <h3 className="text-lg font-bold text-[#17202A] mt-0.5">{viewingTeam.name}</h3>
              </div>
              <button
                onClick={() => setViewTeamDrawerOpen(false)}
                className="text-[#5C6670] hover:text-[#5C6670] p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 flex-1 overflow-y-auto space-y-6">
              {/* Overview Details */}
              <div className="space-y-2">
                <span className="text-xs font-bold text-[#5C6670] uppercase tracking-wider">
                  Team Overview
                </span>
                <div className="p-4 rounded-xl bg-[#F3F4F1] border border-[#E3E5E0] space-y-2 text-xs">
                  <div>
                    <span className="text-[#5C6670]">Description:</span>
                    <p className="font-medium text-[#17202A] mt-0.5">
                      {viewingTeam.description || 'No description provided.'}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-[#E3E5E0]">
                    <span className="text-[#5C6670]">Status:</span>
                    <span
                      className={`font-bold px-2 py-0.5 rounded text-[11px] ${
                        viewingTeam.active
                          ? 'bg-[#E7F3EC] text-[#1E7344]'
                          : 'bg-[#E3E5E0] text-[#5C6670]'
                      }`}
                    >
                      {viewingTeam.status}
                    </span>
                  </div>
                  {viewingTeam.collegeName && (
                    <div className="flex items-center justify-between">
                      <span className="text-[#5C6670]">College:</span>
                      <span className="font-semibold text-[#17202A]">{viewingTeam.collegeName}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Team Leader Card */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#5C6670] uppercase tracking-wider">
                    Team Leader
                  </span>
                  <button
                    onClick={() => {
                      setViewTeamDrawerOpen(false);
                      handleOpenAssignLeader(viewingTeam);
                    }}
                    className="text-xs font-semibold text-[#1F3A56] hover:text-[#13283A]"
                  >
                    Change
                  </button>
                </div>
                {viewingTeam.tlId && viewingTeam.tlName ? (
                  <div className="p-4 rounded-xl bg-[#E7F3EC] border border-[#E7F3EC] flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-[#1E7344] text-white font-bold flex items-center justify-center text-sm">
                      {viewingTeam.tlName.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <div className="font-bold text-[#17202A] text-sm">{viewingTeam.tlName}</div>
                      <div className="text-xs text-[#5C6670] mt-0.5">{viewingTeam.tlPhone || 'No phone'}</div>
                      <span className="text-[10px] font-bold text-[#1E7344] bg-[#E7F3EC] px-2 py-0.5 rounded mt-1 inline-block">
                        Active Leader
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-[#FBF1E1] border border-[#FBF1E1] text-xs text-[#9A5B00] flex items-center justify-between">
                    <span>No Team Leader currently assigned.</span>
                    <button
                      onClick={() => {
                        setViewTeamDrawerOpen(false);
                        handleOpenAssignLeader(viewingTeam);
                      }}
                      className="px-2.5 py-1 bg-[#9A5B00] text-white font-bold rounded-lg text-xs"
                    >
                      Assign TL
                    </button>
                  </div>
                )}
              </div>

              {/* Callers Roster */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#5C6670] uppercase tracking-wider">
                    Telecallers Roster ({viewingTeam.callers.length})
                  </span>
                  <button
                    onClick={() => {
                      setViewTeamDrawerOpen(false);
                      handleOpenManageCallers(viewingTeam);
                    }}
                    className="text-xs font-semibold text-[#1F3A56] hover:text-[#13283A]"
                  >
                    Manage Callers
                  </button>
                </div>

                {viewingTeam.callers.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#5C6670] bg-[#F3F4F1] rounded-xl border border-[#E3E5E0]">
                    No callers assigned to this unit yet.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {viewingTeam.callers.map((c) => (
                      <div
                        key={c.id}
                        className="p-3 rounded-xl border border-[#E3E5E0] flex items-center justify-between"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-[#E3E5E0] text-[#5C6670] font-bold text-xs flex items-center justify-center">
                            {c.name.slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <div className="font-bold text-[#17202A] text-xs">{c.name}</div>
                            <div className="text-[11px] text-[#5C6670]">{c.phone}</div>
                          </div>
                        </div>
                        <span className="text-[10px] font-semibold text-[#5C6670] bg-[#EEF0F2] px-2 py-0.5 rounded">
                          {c.designation}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* DRAWER 2: Team Audit Trail Drawer (Requirement 10)                        */}
      {/* ========================================================================= */}
      {auditDrawerOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden bg-[#13283A]/40 backdrop-blur-xs flex justify-end animate-fadeIn">
          <div className="w-full max-w-xl bg-white shadow-2xl h-full flex flex-col animate-slideLeft">
            <div className="p-6 border-b border-[#E3E5E0] flex items-center justify-between bg-[#F3F4F1]/50">
              <div>
                <span className="text-xs font-mono text-[#5C6670] uppercase tracking-wider">
                  Governance & Compliance
                </span>
                <h3 className="text-lg font-bold text-[#17202A] flex items-center gap-2 mt-0.5">
                  <History className="w-5 h-5 text-[#1F3A56]" />
                  Team Management Audit History
                </h3>
              </div>
              <button
                onClick={() => setAuditDrawerOpen(false)}
                className="text-[#5C6670] hover:text-[#5C6670] p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Audit Filter */}
            <div className="px-6 py-3 border-b border-[#E3E5E0] flex items-center justify-between bg-[#F3F4F1]/30 text-xs">
              <span className="font-semibold text-[#5C6670]">Filter Event Type:</span>
              <select
                value={auditFilterAction}
                onChange={(e) => setAuditFilterAction(e.target.value)}
                className="border border-[#E3E5E0] rounded-lg px-2.5 py-1 text-xs font-semibold text-[#5C6670] bg-white cursor-pointer"
              >
                <option value="ALL">All Actions ({auditLogs.length})</option>
                <option value="CREATE_TEAM">Create Team</option>
                <option value="ASSIGN_LEADER">Assign Leader</option>
                <option value="PROMOTE_CALLER">Promote Caller</option>
                <option value="ASSIGN_CALLERS">Assign Callers</option>
                <option value="REMOVE_CALLER">Remove Caller</option>
                <option value="UPDATE_TEAM">Update Team</option>
              </select>
            </div>

            <div className="p-6 flex-1 overflow-y-auto space-y-3">
              {loadingAudit ? (
                <div className="p-8 text-center space-y-3">
                  <div className="w-8 h-8 border-3 border-[#1F3A56] border-t-transparent rounded-full animate-spin mx-auto"></div>
                  <p className="text-xs text-[#5C6670] font-semibold">Loading audit trail entries...</p>
                </div>
              ) : auditLogs.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#5C6670]">
                  No audit logs recorded for this branch yet.
                </div>
              ) : (
                auditLogs
                  .filter(
                    (log) => auditFilterAction === 'ALL' || log.action === auditFilterAction
                  )
                  .map((log) => {
                    const badgeStyles: Record<string, string> = {
                      CREATE_TEAM: 'bg-[#E5EBF1] text-[#13283A] border-[#E5EBF1]',
                      ASSIGN_LEADER: 'bg-[#E7F3EC] text-[#1E7344] border-[#E7F3EC]',
                      PROMOTE_CALLER: 'bg-[#E5EBF1] text-[#1F3A56] border-[#E5EBF1]',
                      ASSIGN_CALLERS: 'bg-[#E7F3EC] text-[#1E7344] border-[#E7F3EC]',
                      REASSIGN_CALLER: 'bg-[#FBF1E1] text-[#9A5B00] border-[#FBF1E1]',
                      REMOVE_CALLER: 'bg-[#FBEBEA] text-[#A8271F] border-[#FBEBEA]',
                      UPDATE_TEAM: 'bg-[#EEF0F2] text-[#17202A] border-[#E3E5E0]',
                    };

                    const style = badgeStyles[log.action] || 'bg-[#EEF0F2] text-[#17202A] border-[#E3E5E0]';

                    return (
                      <div
                        key={log.id}
                        className="p-4 rounded-xl border border-[#E3E5E0] bg-white shadow-xs space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className={`px-2 py-0.5 rounded text-[11px] font-bold border ${style}`}>
                            {log.action}
                          </span>
                          <span className="text-[11px] text-[#5C6670] font-mono">
                            {new Date(log.createdAt).toLocaleString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>

                        <div className="text-[#17202A] font-semibold">
                          {log.teamName && <span>Team: "{log.teamName}" · </span>}
                          {log.employeeName && <span>Employee: {log.employeeName}</span>}
                        </div>

                        {log.previousValue && (
                          <div className="text-[#5C6670] text-[11px] bg-[#F3F4F1] p-2 rounded-lg">
                            <div>
                              <strong className="text-[#5C6670]">Previous:</strong> {log.previousValue}
                            </div>
                            <div className="mt-1">
                              <strong className="text-[#5C6670]">New:</strong> {log.newValue}
                            </div>
                          </div>
                        )}

                        {log.reason && (
                          <div className="text-[#5C6670] italic text-[11px]">
                            Reason: "{log.reason}"
                          </div>
                        )}

                        <div className="pt-1 border-t border-[#E3E5E0] flex items-center justify-between text-[10px] text-[#5C6670]">
                          <span>
                            Actor: <strong className="text-[#5C6670]">{log.actorName}</strong> ({log.actorRole})
                          </span>
                          <span>Audit ID: {log.id}</span>
                        </div>
                      </div>
                    );
                  })
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Create Employee with Cryptographic Temporary Password */}
      <EditAdmissionTargetModal
        isOpen={editTargetModalOpen}
        onClose={() => setEditTargetModalOpen(false)}
        preselectedUserId={targetEmployeeId}
        onTargetUpdated={() => loadData(false)}
      />

      <CreateEmployeeModal
        isOpen={createEmployeeModalOpen}
        onClose={() => setCreateEmployeeModalOpen(false)}
        onEmployeeCreated={() => loadData(true)}
      />

      {/* MODAL: Reissue Lost Temporary Password */}
      <AdminPasswordResetModal
        isOpen={reissuePasswordModalOpen}
        onClose={() => {
          setReissuePasswordModalOpen(false);
          setReissueTargetUserId(undefined);
        }}
        targetUserId={reissueTargetUserId}
      />

    </div>
  );
};
