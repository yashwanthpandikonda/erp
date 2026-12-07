import React, { useCallback, useState, useEffect, useMemo } from 'react';
import { 
  Users, Search, Filter, RefreshCw, MoreVertical, Eye, 
  Target, UserCheck, UserX, AlertCircle, CheckCircle2, 
  ArrowLeftRight, Shield, Building2, Phone, Mail, Award,
  Loader2, UserPlus, Lock, X
} from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import { useAuth } from '../../context/AuthContext';
import { RoleBadge } from '../common/Badge';
import { BRANCHES } from '../../data/branches';
import { EmployeeDetailsModal } from './EmployeeDetailsModal';
import { EditAdmissionTargetModal } from './EditAdmissionTargetModal';

export interface EmployeeDirectoryItem {
  id: number;
  employee_id: string;
  name: string;
  phone: string;
  email?: string | null;
  role: string;
  role_label: string;
  designation?: string | null;
  branch_id?: number | null;
  branch_code?: string | null;
  branch_name?: string | null;
  team_id?: number | null;
  team_name?: string | null;
  reporting_manager_id?: number | null;
  reporting_manager_name?: string | null;
  team_leader_id?: number | null;
  team_leader_name?: string | null;
  assistant_manager_id?: number | null;
  assistant_manager_name?: string | null;
  daily_target: number;
  weekly_target: number;
  monthly_target: number;
  is_active: boolean;
  created_at?: string | null;
}

interface EmployeeDirectoryViewProps {
  onOpenCreateEmployee?: () => void;
  onOpenReissuePassword?: () => void;
  activeBranchId?: string;
  onBranchChange?: (branchId: string) => void;
}

export const EmployeeDirectoryView: React.FC<EmployeeDirectoryViewProps> = ({
  onOpenCreateEmployee,
  onOpenReissuePassword,
  activeBranchId,
  onBranchChange,
}) => {
  const { user, isSuperAdmin, isBranchAdmin } = useAuth();

  const [employees, setEmployees] = useState<EmployeeDirectoryItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  // Filters state
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [branchFilter, setBranchFilter] = useState<string>(
    activeBranchId || (isSuperAdmin ? 'ALL' : user.branchId || 'HYD')
  );
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [teamFilter, setTeamFilter] = useState<string>('ALL');
  const [visibleCount, setVisibleCount] = useState<number>(10);

  // Available teams for dropdown
  const [availableTeams, setAvailableTeams] = useState<any[]>([]);

  // Modals state
  const [detailsModalOpen, setDetailsModalOpen] = useState<boolean>(false);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);

  const [editTargetModalOpen, setEditTargetModalOpen] = useState<boolean>(false);
  const [targetUserId, setTargetUserId] = useState<number | null>(null);

  const [teamModalOpen, setTeamModalOpen] = useState<boolean>(false);
  const [teamReassignUser, setTeamReassignUser] = useState<EmployeeDirectoryItem | null>(null);
  const [newTeamId, setNewTeamId] = useState<string>('');
  const [reassignReason, setReassignReason] = useState<string>('Organizational capacity realigning');
  const [reassigning, setReassigning] = useState<boolean>(false);

  // Sync external activeBranchId if provided
  useEffect(() => {
    if (activeBranchId && activeBranchId !== branchFilter) {
      setBranchFilter(activeBranchId);
    }
  }, [activeBranchId, branchFilter]);

  const loadData = useCallback(async (searchText?: string) => {
    setLoading(true);
    setError(null);
    try {
      const branchParam = branchFilter === 'ALL' ? undefined : branchFilter;
      const roleParam = roleFilter === 'ALL' ? undefined : roleFilter;
      const statusParam = statusFilter === 'ALL' ? undefined : statusFilter;
      const searchParam = searchText?.trim() || undefined;

      const res = await apiClient.getEmployeeDirectory({
        branch_id: branchParam,
        role: roleParam,
        status: statusParam,
        search: searchParam,
      });
      setEmployees(res || []);

      // Load teams for branch
      try {
        const teamsRes = await apiClient.getTeams(branchParam);
        setAvailableTeams(teamsRes || []);
      } catch (_) {
        setAvailableTeams([]);
      }
    } catch (err: any) {
      console.error('Failed to load employee directory:', err);
      setError(err.message || 'Failed to load employee directory.');
    } finally {
      setLoading(false);
    }
  }, [branchFilter, roleFilter, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Reset to first 10 when any filter or search query changes
  useEffect(() => {
    setVisibleCount(10);
  }, [searchQuery, roleFilter, branchFilter, statusFilter, teamFilter]);

  // Client-side text search & team filter
  const filteredEmployees = useMemo(() => {
    return employees.filter((emp) => {
      if (teamFilter !== 'ALL') {
        if (teamFilter === 'UNASSIGNED') {
          if (emp.team_id) return false;
        } else if (String(emp.team_id) !== teamFilter) {
          return false;
        }
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = emp.name.toLowerCase().includes(q);
        const matchesCode = emp.employee_id.toLowerCase().includes(q);
        const matchesPhone = emp.phone ? emp.phone.includes(q) : false;
        const matchesEmail = emp.email ? emp.email.toLowerCase().includes(q) : false;
        if (!matchesName && !matchesCode && !matchesPhone && !matchesEmail) {
          return false;
        }
      }

      return true;
    });
  }, [employees, searchQuery, teamFilter]);

  // Sliced to visibleCount (starts at 10)
  const displayedEmployees = useMemo(() => {
    return filteredEmployees.slice(0, visibleCount);
  }, [filteredEmployees, visibleCount]);

  const handleOpenDetails = (emp: EmployeeDirectoryItem) => {
    setSelectedUserId(emp.id);
    setDetailsModalOpen(true);
  };

  const handleOpenEditTargets = (empId: number) => {
    setTargetUserId(empId);
    setEditTargetModalOpen(true);
  };

  const handleOpenTeamReassign = (emp: EmployeeDirectoryItem) => {
    setTeamReassignUser(emp);
    setNewTeamId(emp.team_id ? String(emp.team_id) : '');
    setTeamModalOpen(true);
  };

  const handleSaveTeamReassign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamReassignUser) return;

    setReassigning(true);
    try {
      await apiClient.updateEmployeeTeam(
        teamReassignUser.id,
        newTeamId ? Number(newTeamId) : null,
        reassignReason
      );
      setSuccessToast(`Team updated for ${teamReassignUser.name}.`);
      setTeamModalOpen(false);
      loadData(searchQuery);
      setTimeout(() => setSuccessToast(null), 3000);
    } catch (err: any) {
      alert(err.message || 'Failed to reassign team.');
    } finally {
      setReassigning(false);
    }
  };

  const handleToggleStatus = async (emp: EmployeeDirectoryItem) => {
    const action = emp.is_active ? 'deactivate' : 'activate';
    const confirmMsg = emp.is_active
      ? `Are you sure you want to deactivate employee "${emp.name}" (${emp.employee_id})? Active sessions will be revoked.`
      : `Are you sure you want to activate employee "${emp.name}" (${emp.employee_id})?`;

    if (!window.confirm(confirmMsg)) return;

    try {
      await apiClient.updateEmployeeStatus(emp.id, !emp.is_active, `Administrative ${action}`);
      setSuccessToast(`Employee "${emp.name}" has been ${action}d.`);
      loadData(searchQuery);
      setTimeout(() => setSuccessToast(null), 3000);
    } catch (err: any) {
      alert(err.message || `Failed to ${action} employee.`);
    }
  };

  const getInitials = (name: string) => {
    if (!name) return 'EM';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  return (
    <div className="space-y-4">
      {/* Success Toast */}
      {successToast && (
        <div className="fixed top-4 right-4 z-50 p-4 bg-emerald-600 text-white rounded-xl shadow-xl flex items-center gap-2 text-xs font-semibold animate-in slide-in-from-top-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{successToast}</span>
        </div>
      )}

      {/* Section Header & Primary Actions */}
      <div className="bg-white p-5 rounded-2xl border border-[#E3E5E0] shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#005B94]" />
            <h2 className="text-base sm:text-lg font-bold text-[#17202A] tracking-tight">
              Section A: Employee Management Directory
            </h2>
          </div>
          <p className="text-xs text-[#5C6670] mt-1">
            Authoritative staff directory with organizational hierarchy, contact information, and admission targets.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => loadData(searchQuery)}
            disabled={loading}
            className="p-2.5 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#475569] text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Refresh Directory"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          {onOpenReissuePassword && (
            <button
              onClick={onOpenReissuePassword}
              className="inline-flex items-center px-3.5 py-2 border border-[#9A5B00] bg-[#FBF1E1] hover:bg-[#F7E7CD] text-[#9A5B00] text-xs font-semibold rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5 mr-1.5 text-[#9A5B00]" />
              Reissue Password
            </button>
          )}

          {onOpenCreateEmployee && (
            <button
              onClick={onOpenCreateEmployee}
              className="inline-flex items-center px-4 py-2 bg-[#1E7344] hover:bg-[#165A34] text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer"
            >
              <UserPlus className="w-4 h-4 mr-1.5" />
              + Create Employee
            </button>
          )}
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white p-4 rounded-2xl border border-[#E3E5E0] shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {/* Search Input with explicit Search Button */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadData(searchQuery);
            }}
            className="lg:col-span-2 flex items-center gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name, ID (e.g. EMP-C-001), mobile or email..."
                className="w-full pl-9 pr-8 py-2 text-xs text-[#0F172A] bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer p-0.5"
                  title="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="px-3.5 py-2 bg-[#005B94] hover:bg-[#004775] text-white text-xs font-bold rounded-xl shadow-xs transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Search</span>
            </button>
          </form>

          {/* Branch Filter (Super Admin sees all, Branch Admin locked) */}
          <div>
            <select
              value={branchFilter}
              disabled={!isSuperAdmin}
              onChange={(e) => {
                setBranchFilter(e.target.value);
                if (onBranchChange) onBranchChange(e.target.value);
              }}
              className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl font-medium text-[#0F172A] disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isSuperAdmin && <option value="ALL">All Branches (HQ)</option>}
              {BRANCHES.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          {/* Role Filter */}
          <div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl font-medium text-[#0F172A]"
            >
              <option value="ALL">All Roles</option>
              <option value="CALLER">Callers</option>
              <option value="TEAM_LEADER">Team Leaders</option>
              <option value="MANAGER">Managers</option>
              <option value="ASSISTANT_MANAGER">Assistant Managers</option>
              <option value="BRANCH_ADMIN">Branch Admins</option>
              {isSuperAdmin && <option value="SUPER_ADMIN">Super Admins</option>}
              <option value="CAMPUS_COORDINATOR">Campus Coordinators</option>
            </select>
          </div>

          {/* Status Filter */}
          <div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl font-medium text-[#0F172A]"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active Employees</option>
              <option value="INACTIVE">Inactive Employees</option>
            </select>
          </div>
        </div>

        {/* Secondary filters row (Team filter + count indicator) */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F1F5F9] text-xs">
          <div className="flex items-center gap-2">
            <span className="text-[#64748B] font-medium flex items-center gap-1">
              <Filter className="w-3.5 h-3.5" /> Team:
            </span>
            <select
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              className="px-2.5 py-1 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg font-medium"
            >
              <option value="ALL">All Teams</option>
              <option value="UNASSIGNED">Unassigned Employees</option>
              {availableTeams.map((t) => (
                <option key={t.id} value={String(t.id)}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <span className="text-[#64748B] font-medium">
            Showing <strong className="text-[#0F172A]">{displayedEmployees.length}</strong> of{' '}
            <strong className="text-[#0F172A]">{filteredEmployees.length}</strong> employees
            {filteredEmployees.length !== employees.length && (
              <span className="text-[#94A3B8] ml-1">(filtered from {employees.length})</span>
            )}
          </span>
        </div>
      </div>

      {/* Directory Table */}
      <div className="bg-white rounded-2xl border border-[#E3E5E0] shadow-xs overflow-hidden">
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-2 text-[#5C6670]">
            <Loader2 className="w-8 h-8 animate-spin text-[#005B94]" />
            <span className="text-xs">Loading employee directory...</span>
          </div>
        ) : error ? (
          <div className="p-8 text-center text-red-600 space-y-2">
            <AlertCircle className="w-8 h-8 mx-auto" />
            <p className="text-xs font-semibold">{error}</p>
          </div>
        ) : filteredEmployees.length === 0 ? (
          <div className="py-16 text-center text-[#5C6670] space-y-2">
            <Users className="w-10 h-10 text-[#94A3B8] mx-auto opacity-50" />
            <p className="text-sm font-bold text-[#17202A]">No employees found</p>
            <p className="text-xs text-[#64748B]">Try adjusting your search criteria or role filters.</p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-bold text-[#475569] uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3.5">Employee Name & ID</th>
                  <th className="px-3 py-3.5">Role</th>
                  <th className="px-3 py-3.5">Branch</th>
                  <th className="px-3 py-3.5">Assigned Team</th>
                  <th className="px-3 py-3.5">Hierarchy (Mgr / TL)</th>
                  <th className="px-3 py-3.5 text-center">Daily</th>
                  <th className="px-3 py-3.5 text-center">Weekly</th>
                  <th className="px-3 py-3.5 text-center">Monthly</th>
                  <th className="px-3 py-3.5 text-center">Status</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {displayedEmployees.map((emp) => {
                  return (
                    <tr key={emp.id} className="hover:bg-[#F8FAFC] transition-colors">
                      {/* Name & ID */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 font-bold text-xs flex items-center justify-center shrink-0">
                            {getInitials(emp.name)}
                          </div>
                          <div>
                            <span className="font-bold text-[#0F172A] block leading-snug">
                              {emp.name}
                            </span>
                            <span className="font-mono text-[10px] text-[#64748B] block">
                              {emp.employee_id}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Role */}
                      <td className="px-3 py-3 whitespace-nowrap">
                        <RoleBadge role={emp.role as any} />
                      </td>

                      {/* Branch */}
                      <td className="px-3 py-3 text-[#334155] font-medium whitespace-nowrap">
                        {emp.branch_name || 'HQ'}
                      </td>

                      {/* Assigned Team */}
                      <td className="px-3 py-3">
                        {emp.team_name ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-[#1E293B]">
                            <Users className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                            {emp.team_name}
                          </span>
                        ) : (
                          <span className="text-[11px] text-[#94A3B8] italic">Unassigned</span>
                        )}
                      </td>

                      {/* Hierarchy (Reporting Manager / TL) */}
                      <td className="px-3 py-3 text-[11px]">
                        <div className="space-y-0.5">
                          <span className="text-[#475569] block">
                            Mgr: <strong className="text-[#0F172A] font-semibold">{emp.reporting_manager_name || 'Not Available'}</strong>
                          </span>
                          {emp.team_leader_name && (
                            <span className="text-[#64748B] block">
                              TL: <strong className="text-[#0F172A] font-semibold">{emp.team_leader_name}</strong>
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Targets: Daily, Weekly, Monthly */}
                      <td className="px-3 py-3 text-center">
                        <span className="inline-block px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 font-bold font-mono text-xs border border-blue-200/60">
                          {emp.daily_target}
                        </span>
                      </td>

                      <td className="px-3 py-3 text-center">
                        <span className="inline-block px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 font-bold font-mono text-xs border border-indigo-200/60">
                          {emp.weekly_target}
                        </span>
                      </td>

                      <td className="px-3 py-3 text-center">
                        <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 font-bold font-mono text-xs border border-emerald-200/60">
                          {emp.monthly_target}
                        </span>
                      </td>

                      {/* Status */}
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            emp.is_active
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-gray-100 text-gray-600 border border-gray-200'
                          }`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${emp.is_active ? 'bg-emerald-500' : 'bg-gray-400'}`} />
                          {emp.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* More / View Details */}
                          <button
                            onClick={() => handleOpenDetails(emp)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#005B94] hover:bg-blue-50 rounded-lg border border-blue-200 transition-colors cursor-pointer"
                            title="View Employee Profile"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>More</span>
                          </button>

                          {/* Edit Admission Targets */}
                          <button
                            onClick={() => handleOpenEditTargets(emp.id)}
                            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold text-[#475569] hover:text-[#0F172A] hover:bg-gray-100 rounded-lg border border-[#CBD5E1] transition-colors cursor-pointer"
                            title="Configure Targets"
                          >
                            <Target className="w-3.5 h-3.5 text-blue-600" />
                            <span>Targets</span>
                          </button>

                          {/* Reassign Team */}
                          <button
                            onClick={() => handleOpenTeamReassign(emp)}
                            className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-gray-100 rounded-lg border border-[#CBD5E1] transition-colors cursor-pointer"
                            title="Change Team Assignment"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5" />
                          </button>

                          {/* Toggle Active/Inactive */}
                          <button
                            onClick={() => handleToggleStatus(emp)}
                            className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                              emp.is_active
                                ? 'text-red-600 border-red-200 hover:bg-red-50'
                                : 'text-emerald-600 border-emerald-200 hover:bg-emerald-50'
                            }`}
                            title={emp.is_active ? 'Deactivate Employee' : 'Activate Employee'}
                          >
                            {emp.is_active ? (
                              <UserX className="w-3.5 h-3.5" />
                            ) : (
                              <UserCheck className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Show More / Pagination Footer */}
          {filteredEmployees.length > 10 && (
            <div className="p-4 border-t border-[#E2E8F0] bg-[#F8FAFC] flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-xs text-[#64748B] font-medium">
                Showing <strong className="text-[#0F172A]">{displayedEmployees.length}</strong> of{' '}
                <strong className="text-[#0F172A]">{filteredEmployees.length}</strong> employees
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {displayedEmployees.length < filteredEmployees.length && (
                  <button
                    type="button"
                    onClick={() =>
                      setVisibleCount((prev) => Math.min(prev + 10, filteredEmployees.length))
                    }
                    className="px-4 py-2 bg-[#005B94] hover:bg-[#004775] text-white text-xs font-bold rounded-xl shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
                  >
                    <span>Show 10 More</span>
                    <span className="text-[10px] opacity-80">
                      (+{Math.min(10, filteredEmployees.length - displayedEmployees.length)})
                    </span>
                  </button>
                )}

                {displayedEmployees.length < filteredEmployees.length && (
                  <button
                    type="button"
                    onClick={() => setVisibleCount(filteredEmployees.length)}
                    className="px-3.5 py-2 bg-white hover:bg-[#F1F5F9] border border-[#CBD5E1] text-[#475569] text-xs font-semibold rounded-xl shadow-2xs transition-colors cursor-pointer"
                  >
                    Show All ({filteredEmployees.length})
                  </button>
                )}

                {visibleCount > 10 && (
                  <button
                    type="button"
                    onClick={() => setVisibleCount(10)}
                    className="px-3.5 py-2 bg-white hover:bg-[#F1F5F9] border border-[#CBD5E1] text-[#475569] text-xs font-semibold rounded-xl shadow-2xs transition-colors cursor-pointer"
                  >
                    Show Less (Top 10)
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}
      </div>

      {/* MODAL 1: Employee Details Side Panel / Modal */}
      {detailsModalOpen && (
        <EmployeeDetailsModal
          isOpen={detailsModalOpen}
          onClose={() => setDetailsModalOpen(false)}
          userId={selectedUserId}
          onEditTargets={(uid) => {
            setDetailsModalOpen(false);
            handleOpenEditTargets(uid);
          }}
        />
      )}

      {/* MODAL 2: Individual Admission Target Management */}
      {editTargetModalOpen && (
        <EditAdmissionTargetModal
          isOpen={editTargetModalOpen}
          onClose={() => setEditTargetModalOpen(false)}
          preselectedUserId={targetUserId}
          onTargetUpdated={() => {
            loadData(searchQuery);
          }}
        />
      )}

      {/* MODAL 3: Reassign Team Dialog */}
      {teamModalOpen && teamReassignUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl border border-[#D5D9DC] w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E5E9EC] bg-gradient-to-r from-[#17202A] to-[#1E3048] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ArrowLeftRight className="w-5 h-5 text-blue-300" />
                <h3 className="text-base font-bold text-white">Change Team Assignment</h3>
              </div>
              <button
                onClick={() => setTeamModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-white/70 hover:text-white"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveTeamReassign} className="p-6 space-y-4 text-xs">
              <div>
                <span className="text-[#64748B] block font-medium">Employee</span>
                <span className="text-sm font-bold text-[#0F172A] mt-0.5 block">
                  {teamReassignUser.name} ({teamReassignUser.employee_id})
                </span>
                <span className="text-[11px] text-[#475569]">
                  Current Team: <strong>{teamReassignUser.team_name || 'Unassigned'}</strong>
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                  Select New Team
                </label>
                <select
                  value={newTeamId}
                  onChange={(e) => setNewTeamId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
                >
                  <option value="">-- No Team (Unassigned) --</option>
                  {availableTeams.map((t) => (
                    <option key={t.id} value={String(t.id)}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                  Reassignment Reason
                </label>
                <input
                  type="text"
                  required
                  value={reassignReason}
                  onChange={(e) => setReassignReason(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
                  placeholder="e.g. Workload rebalancing or branch expansion"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setTeamModalOpen(false)}
                  className="px-4 py-2 font-semibold text-[#64748B] hover:text-[#0F172A]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reassigning}
                  className="px-4 py-2 font-bold text-white bg-[#005B94] hover:bg-[#004775] rounded-xl shadow-xs disabled:opacity-50 flex items-center gap-1.5"
                >
                  {reassigning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                  <span>Save Assignment</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
