import React, { useState, useEffect } from 'react';
import { 
  Building2, Users, UserPlus, Search, CheckCircle2, 
  XCircle, Clock, Calendar, ArrowRight, ShieldCheck, 
  RefreshCw, Edit2, AlertCircle, Eye, Loader2, Sparkles,
  Phone, Mail, MapPin, ChevronRight, Check
} from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import { useAuth } from '../../context/AuthContext';
import { BRANCHES } from '../../data/branches';

interface CoordinatorItem {
  id: number;
  employee_code: string;
  full_name: string;
  phone: string;
  email?: string | null;
  campus_name?: string | null;
  branch_id?: number | null;
  branch_name?: string | null;
  active: boolean;
  created_at: string;
  today_submission_status: string;
  today_expected_visitors: number;
  today_actual_visitors?: number | null;
  today_converted_admissions?: number | null;
}

export const CampusCoordinatorManagementView: React.FC = () => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'ROSTER' | 'SUBMISSIONS'>('ROSTER');
  const [coordinators, setCoordinators] = useState<CoordinatorItem[]>([]);
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedBranchFilter, setSelectedBranchFilter] = useState<string>('ALL');

  // Modals state
  const [createModalOpen, setCreateModalOpen] = useState<boolean>(false);
  const [editModalOpen, setEditModalOpen] = useState<boolean>(false);
  const [editingCoordinator, setEditingCoordinator] = useState<CoordinatorItem | null>(null);

  // Form states
  const [formName, setFormName] = useState<string>('');
  const [formPhone, setFormPhone] = useState<string>('');
  const [formEmail, setFormEmail] = useState<string>('');
  const [formPassword, setFormPassword] = useState<string>('');
  const [formCampusName, setFormCampusName] = useState<string>('');
  const [formBranchId, setFormBranchId] = useState<number>(1);
  const [formSubmitting, setFormSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [coordsRes, subsRes] = await Promise.all([
        apiClient.getCampusCoordinators(),
        apiClient.getAllCampusSubmissions({ limit: 50 })
      ]);
      setCoordinators(coordsRes || []);
      setSubmissions(subsRes || []);
    } catch (err) {
      console.error('Failed to load campus coordinator data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateCoordinator = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanP = formPhone.replace(/\D/g, '');
    if (cleanP.length !== 10 || !['6', '7', '8', '9'].includes(cleanP[0])) {
      setFormError('Mobile number must start with 9, 8, 7, or 6.');
      return;
    }
    setFormSubmitting(true);
    try {
      await apiClient.createCampusCoordinator({
        full_name: formName.trim(),
        phone: formPhone.trim(),
        email: formEmail.trim() || undefined,
        password: formPassword,
        campus_name: formCampusName.trim(),
        branch_id: Number(formBranchId),
      });

      setSuccessToast(`Coordinator ${formName} registered and assigned successfully.`);
      setCreateModalOpen(false);
      // Reset form
      setFormName('');
      setFormPhone('');
      setFormEmail('');
      setFormPassword('');
      setFormCampusName('');
      setFormBranchId(1);
      loadData();
      setTimeout(() => setSuccessToast(null), 3000);
    } catch (err: any) {
      setFormError(err.message || 'Failed to create coordinator account.');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleUpdateCoordinator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCoordinator) return;
    setFormError(null);
    setFormSubmitting(true);
    try {
      await apiClient.updateCampusCoordinator(editingCoordinator.id, {
        full_name: formName.trim(),
        email: formEmail.trim() || undefined,
        campus_name: formCampusName.trim(),
        branch_id: Number(formBranchId),
      });

      setSuccessToast(`Coordinator ${formName} updated successfully.`);
      setEditModalOpen(false);
      setEditingCoordinator(null);
      loadData();
      setTimeout(() => setSuccessToast(null), 3000);
    } catch (err: any) {
      setFormError(err.message || 'Failed to update coordinator account.');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleToggleStatus = async (coord: CoordinatorItem) => {
    const nextStatus = !coord.active;
    const actionText = nextStatus ? 'activate' : 'deactivate';
    if (!window.confirm(`Are you sure you want to ${actionText} ${coord.full_name}'s coordinator account?`)) {
      return;
    }

    try {
      await apiClient.toggleCampusCoordinatorStatus(coord.id, nextStatus);
      setSuccessToast(`Account ${nextStatus ? 'activated' : 'deactivated'} successfully.`);
      loadData();
      setTimeout(() => setSuccessToast(null), 3000);
    } catch (err: any) {
      alert(err.message || 'Failed to change coordinator status.');
    }
  };

  const openEditModal = (c: CoordinatorItem) => {
    setEditingCoordinator(c);
    setFormName(c.full_name);
    setFormPhone(c.phone);
    setFormEmail(c.email || '');
    setFormCampusName(c.campus_name || '');
    setFormBranchId(c.branch_id || 1);
    setFormError(null);
    setEditModalOpen(true);
  };

  // Filtered coordinators
  const filteredCoordinators = coordinators.filter((c) => {
    const matchesSearch =
      c.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.phone.includes(searchQuery) ||
      (c.campus_name && c.campus_name.toLowerCase().includes(searchQuery.toLowerCase())) ||
      c.employee_code.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesBranch =
      selectedBranchFilter === 'ALL' || String(c.branch_id) === selectedBranchFilter;

    return matchesSearch && matchesBranch;
  });

  const totalActive = coordinators.filter((c) => c.active).length;
  const morningSubmitted = coordinators.filter(
    (c) => c.today_submission_status === 'MORNING_SUBMITTED' || c.today_submission_status === 'COMPLETED'
  ).length;
  const completedToday = coordinators.filter((c) => c.today_submission_status === 'COMPLETED').length;

  return (
    <div className="space-y-5 animate-in fade-in-50 duration-200">
      {/* Toast Notification */}
      {successToast && (
        <div className="fixed top-4 right-4 z-50 p-4 bg-emerald-600 text-white rounded-xl shadow-xl flex items-center gap-2 text-xs font-semibold animate-in slide-in-from-top-2">
          <Check className="w-4 h-4" />
          <span>{successToast}</span>
        </div>
      )}

      {/* Header Banner */}
      <div className="p-6 rounded-2xl bg-gradient-to-r from-[#17202A] via-[#1E2E42] to-[#17202A] text-white shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-500/20 text-blue-300 text-[11px] font-semibold mb-2 border border-blue-400/30">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Enterprise Campus Network</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            Campus Coordinator Management
          </h1>
          <p className="text-xs text-blue-200/80 mt-1">
            Super Admin Governance: Create coordinator accounts, assign campuses, monitor morning & evening footfall submissions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={loadData}
            className="p-2.5 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5"
            title="Refresh Data"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            onClick={() => {
              setFormName('');
              setFormPhone('');
              setFormEmail('');
              setFormPassword('');
              setFormCampusName('');
              setFormBranchId(1);
              setFormError(null);
              setCreateModalOpen(true);
            }}
            className="px-4 py-2.5 bg-[#005B94] hover:bg-[#004775] text-white rounded-xl text-xs font-bold transition-all shadow-md flex items-center gap-1.5 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Add Coordinator</span>
          </button>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 bg-white rounded-xl border border-[#D5D9DC] shadow-xs">
          <span className="text-[11px] text-[#5C6670] font-medium block">Total Coordinators</span>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-bold text-[#17202A]">{coordinators.length}</span>
            <span className="text-[10px] text-emerald-600 font-semibold">{totalActive} active</span>
          </div>
        </div>

        <div className="p-4 bg-white rounded-xl border border-[#D5D9DC] shadow-xs">
          <span className="text-[11px] text-[#5C6670] font-medium block">Morning Headcount Reported</span>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-bold text-blue-600">{morningSubmitted}</span>
            <span className="text-[10px] text-[#5C6670]">of {totalActive} campuses</span>
          </div>
        </div>

        <div className="p-4 bg-white rounded-xl border border-[#D5D9DC] shadow-xs">
          <span className="text-[11px] text-[#5C6670] font-medium block">Evening Full Cycle Complete</span>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-bold text-emerald-600">{completedToday}</span>
            <span className="text-[10px] text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded font-semibold">
              Verified
            </span>
          </div>
        </div>

        <div className="p-4 bg-white rounded-xl border border-[#D5D9DC] shadow-xs">
          <span className="text-[11px] text-[#5C6670] font-medium block">Pending Submissions</span>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-bold text-amber-600">{totalActive - morningSubmitted}</span>
            <span className="text-[10px] text-amber-700 font-semibold">Awaiting input</span>
          </div>
        </div>
      </div>

      {/* View Switcher Tabs */}
      <div className="flex items-center gap-2 border-b border-[#D5D9DC] pb-2">
        <button
          onClick={() => setActiveTab('ROSTER')}
          className={`px-4 py-2 text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'ROSTER'
              ? 'bg-[#17202A] text-white shadow-xs'
              : 'text-[#5C6670] hover:bg-[#E5E9EC] hover:text-[#17202A]'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Coordinators Roster ({coordinators.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('SUBMISSIONS')}
          className={`px-4 py-2 text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'SUBMISSIONS'
              ? 'bg-[#17202A] text-white shadow-xs'
              : 'text-[#5C6670] hover:bg-[#E5E9EC] hover:text-[#17202A]'
          }`}
        >
          <Calendar className="w-4 h-4" />
          <span>Footfall Submissions & History</span>
        </button>
      </div>

      {/* Tab 1: Coordinators Roster */}
      {activeTab === 'ROSTER' && (
        <div className="bg-white rounded-2xl border border-[#D5D9DC] shadow-xs overflow-hidden">
          {/* Controls */}
          <div className="p-4 border-b border-[#E5E9EC] flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#5C6670]" />
              <input
                type="text"
                placeholder="Search by name, phone, campus..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl focus:outline-hidden focus:ring-2 focus:ring-[#005B94]/20 focus:border-[#005B94]"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <span className="text-xs text-[#5C6670] font-medium whitespace-nowrap">Branch Filter:</span>
              <select
                value={selectedBranchFilter}
                onChange={(e) => setSelectedBranchFilter(e.target.value)}
                className="text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl px-3 py-2 font-medium"
              >
                <option value="ALL">All Branches</option>
                {BRANCHES.map((b) => (
                  <option key={b.id} value={b.code}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] border-b border-[#E5E9EC] text-[#475569] font-bold uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-3 px-4">Coordinator</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Assigned Campus</th>
                  <th className="py-3 px-4">Branch</th>
                  <th className="py-3 px-4">Today's Footfall</th>
                  <th className="py-3 px-4">Account Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E9EC]">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-[#5C6670]">
                      <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-[#005B94]" />
                      Loading coordinators...
                    </td>
                  </tr>
                ) : filteredCoordinators.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-[#5C6670]">
                      No Campus Coordinators found matching your criteria.
                    </td>
                  </tr>
                ) : (
                  filteredCoordinators.map((c) => (
                    <tr key={c.id} className="hover:bg-[#F8FAFC] transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-[#17202A]">{c.full_name}</div>
                        <span className="text-[11px] font-mono text-[#5C6670]">{c.employee_code}</span>
                      </td>

                      <td className="py-3.5 px-4 text-[#5C6670]">
                        <div className="font-mono">{c.phone}</div>
                        {c.email && <div className="text-[11px] text-[#64748B]">{c.email}</div>}
                      </td>

                      <td className="py-3.5 px-4">
                        <span className="inline-flex items-center gap-1 font-semibold text-[#1E3048]">
                          <Building2 className="w-3.5 h-3.5 text-blue-600" />
                          {c.campus_name || 'Main Campus'}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 font-medium text-[#17202A]">
                        {c.branch_name || 'Unassigned'}
                      </td>

                      <td className="py-3.5 px-4">
                        {c.today_submission_status === 'COMPLETED' ? (
                          <div>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3" /> Completed
                            </span>
                            <span className="block text-[10px] text-[#64748B] mt-0.5 font-mono">
                              Exp: {c.today_expected_visitors} | Act: {c.today_actual_visitors} | Adm: {c.today_converted_admissions}
                            </span>
                          </div>
                        ) : c.today_submission_status === 'MORNING_SUBMITTED' ? (
                          <div>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-bold border border-blue-200">
                              <Clock className="w-3 h-3" /> Morning Submitted
                            </span>
                            <span className="block text-[10px] text-[#64748B] mt-0.5 font-mono">
                              Exp: {c.today_expected_visitors} | Evening pending
                            </span>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[10px] font-bold border border-amber-200">
                            <Clock className="w-3 h-3" /> Pending Morning
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            c.active
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-red-50 text-red-700 border border-red-200'
                          }`}
                        >
                          {c.active ? 'Active' : 'Inactive'}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => openEditModal(c)}
                            className="px-2.5 py-1 text-xs font-semibold text-[#005B94] hover:bg-blue-50 border border-blue-200 rounded-lg transition-colors cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => handleToggleStatus(c)}
                            className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                              c.active
                                ? 'text-red-600 hover:bg-red-50 border-red-200'
                                : 'text-emerald-600 hover:bg-emerald-50 border-emerald-200'
                            }`}
                          >
                            {c.active ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Footfall Submissions & History */}
      {activeTab === 'SUBMISSIONS' && (
        <div className="bg-white rounded-2xl border border-[#D5D9DC] shadow-xs overflow-hidden">
          <div className="p-4 border-b border-[#E5E9EC] flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#17202A]">
              Daily Visitor Footfall & Admission Conversion Submissions
            </h3>
            <span className="text-xs text-[#5C6670] font-medium">Last 50 Entries</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] border-b border-[#E5E9EC] text-[#475569] font-bold uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Branch</th>
                  <th className="py-3 px-4">Coordinator</th>
                  <th className="py-3 px-4">Expected Visitors</th>
                  <th className="py-3 px-4">Actual Visitors</th>
                  <th className="py-3 px-4">Converted Admissions</th>
                  <th className="py-3 px-4">Conversion Rate</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E9EC]">
                {submissions.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-[#5C6670]">
                      No footfall submissions logged yet.
                    </td>
                  </tr>
                ) : (
                  submissions.map((s) => {
                    const convRate = s.actual_visitors && s.actual_visitors > 0
                      ? `${Math.round(((s.converted_admissions || 0) / s.actual_visitors) * 100)}%`
                      : '—';
                    return (
                      <tr key={s.id} className="hover:bg-[#F8FAFC] transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-[#17202A]">
                          {s.date}
                        </td>
                        <td className="py-3.5 px-4 font-medium text-[#17202A]">
                          {s.branch_name}
                        </td>
                        <td className="py-3.5 px-4 text-[#5C6670]">
                          {s.coordinator_name || 'Coordinator'}
                        </td>
                        <td className="py-3.5 px-4 font-mono font-bold text-blue-700">
                          {s.expected_visitors}
                        </td>
                        <td className="py-3.5 px-4 font-mono font-bold text-slate-800">
                          {s.actual_visitors !== null ? s.actual_visitors : '—'}
                        </td>
                        <td className="py-3.5 px-4 font-mono font-bold text-emerald-700">
                          {s.converted_admissions !== null ? s.converted_admissions : '—'}
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-[#17202A]">
                          {convRate}
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              s.submission_status === 'COMPLETED'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : s.submission_status === 'MORNING_SUBMITTED'
                                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                : 'bg-amber-50 text-amber-700 border border-amber-200'
                            }`}
                          >
                            {s.submission_status}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CREATE MODAL */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-[#D5D9DC] w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E5E9EC] bg-gradient-to-r from-[#17202A] to-[#1E3048] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-blue-300" />
                <h3 className="text-base font-bold text-white">Create Campus Coordinator</h3>
              </div>
              <button onClick={() => setCreateModalOpen(false)} className="text-white/70 hover:text-white">
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateCoordinator} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                  Full Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. Ramesh Kumar"
                  className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                    Mobile Phone (10-digit) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    maxLength={10}
                    value={formPhone}
                    onChange={(e) => {
                      let val = e.target.value.replace(/\D/g, '');
                      if (val.length > 0 && !['6', '7', '8', '9'].includes(val[0])) return;
                      setFormPhone(val.slice(0, 10));
                    }}
                    placeholder="9849012345"
                    className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                    Email Address (Optional)
                  </label>
                  <input
                    type="email"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="coordinator@campus.edu"
                    className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                    Campus Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formCampusName}
                    onChange={(e) => setFormCampusName(e.target.value)}
                    placeholder="e.g. Hyderabad Main Campus"
                    className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                    Assigned Branch <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={formBranchId}
                    onChange={(e) => setFormBranchId(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
                  >
                    {BRANCHES.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                  Temporary Password <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formPassword}
                  onChange={(e) => setFormPassword(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg font-mono"
                />
                <span className="text-[10px] text-[#64748B] block mt-1">
                  Coordinator will be required to change password on first login. Role is strictly isolated to Home and Daily History.
                </span>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#E5E9EC]">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-[#64748B] hover:text-[#1E293B] hover:bg-[#F1F5F9] rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting}
                  className="px-5 py-2 text-xs font-bold text-white bg-[#005B94] hover:bg-[#004775] disabled:opacity-50 rounded-xl shadow-xs"
                >
                  {formSubmitting ? 'Creating...' : 'Create Coordinator'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT MODAL */}
      {editModalOpen && editingCoordinator && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-[#D5D9DC] w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E5E9EC] bg-gradient-to-r from-[#17202A] to-[#1E3048] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Edit2 className="w-5 h-5 text-blue-300" />
                <h3 className="text-base font-bold text-white">Edit Coordinator & Assignment</h3>
              </div>
              <button onClick={() => setEditModalOpen(false)} className="text-white/70 hover:text-white">
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateCoordinator} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                    Campus Name
                  </label>
                  <input
                    type="text"
                    required
                    value={formCampusName}
                    onChange={(e) => setFormCampusName(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                    Assigned Branch
                  </label>
                  <select
                    value={formBranchId}
                    onChange={(e) => setFormBranchId(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
                  >
                    {BRANCHES.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#E5E9EC]">
                <button
                  type="button"
                  onClick={() => setEditModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-[#64748B] hover:text-[#1E293B] hover:bg-[#F1F5F9] rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting}
                  className="px-5 py-2 text-xs font-bold text-white bg-[#005B94] hover:bg-[#004775] disabled:opacity-50 rounded-xl shadow-xs"
                >
                  {formSubmitting ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
