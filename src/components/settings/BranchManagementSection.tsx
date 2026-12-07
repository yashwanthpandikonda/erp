import React, { useState, useEffect } from 'react';
import { 
  Building2, Plus, Search, Edit2, AlertTriangle, 
  Check, X, Loader2, Phone, MapPin, Target, ShieldAlert, RotateCcw 
} from 'lucide-react';
import { apiClient, BranchItemResponse, BranchDependencyCheckResponse } from '../../services/apiClient';
import { StatusBadge } from '../ui/StatusBadge';
import { BRANCHES } from '../../data/branches';

export const BranchManagementSection: React.FC = () => {
  const [branches, setBranches] = useState<BranchItemResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');

  // Modals
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<BranchItemResponse | null>(null);
  const [deactivatingBranch, setDeactivatingBranch] = useState<BranchItemResponse | null>(null);
  const [deactivateReason, setDeactivateReason] = useState('');
  const [dependencyInfo, setDependencyInfo] = useState<BranchDependencyCheckResponse | null>(null);
  const [depLoading, setDepLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form fields for Add / Edit
  const [formData, setFormData] = useState({
    name: '',
    code: '',
    address: '',
    city: '',
    state: 'Andhra Pradesh',
    pin_code: '',
    phone: '',
    email: '',
    target_enrollments: 100,
    active: true,
  });

  const loadBranches = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.listBranches();
      if (data && data.length > 0) {
        setBranches(data);
      } else {
        // Fallback to static branches if backend table is empty
        const fallback: BranchItemResponse[] = BRANCHES.map(b => ({
          id: b.id,
          name: b.name,
          code: b.code || `${b.id}-01`,
          address: b.address || '',
          city: b.city || '',
          state: b.state || '',
          pin_code: b.pin_code || '500001',
          phone: b.phone || '',
          email: b.email || '',
          active: b.active ?? true,
          target_enrollments: b.targetEnrollments || 100,
          created_at: new Date().toISOString(),
        }));
        setBranches(fallback);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load branches.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBranches();
  }, []);

  const openAddModal = () => {
    // Generate suggestion for new code based on count
    const nextNum = branches.length + 1;
    setFormData({
      name: '',
      code: `BR-${String(nextNum).padStart(2, '0')}`,
      address: '',
      city: '',
      state: 'Andhra Pradesh',
      pin_code: '',
      phone: '+91 ',
      email: '',
      target_enrollments: 100,
      active: true,
    });
    setFormError(null);
    setAddModalOpen(true);
  };

  const openEditModal = (b: BranchItemResponse) => {
    setEditingBranch(b);
    setFormData({
      name: b.name,
      code: b.code,
      address: b.address,
      city: b.city,
      state: b.state,
      pin_code: b.pin_code,
      phone: b.phone,
      email: b.email || '',
      target_enrollments: b.target_enrollments,
      active: b.active,
    });
    setFormError(null);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!formData.name.trim() || !formData.code.trim() || !formData.address.trim() || !formData.city.trim() || !formData.phone.trim()) {
      setFormError('Please fill in all required fields.');
      return;
    }

    setActionLoading(true);
    try {
      await apiClient.createBranch(formData);
      setAddModalOpen(false);
      await loadBranches();
    } catch (err: any) {
      setFormError(err.message || 'Failed to create branch.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBranch) return;
    setFormError(null);

    setActionLoading(true);
    try {
      await apiClient.updateBranch(editingBranch.id, {
        name: formData.name,
        address: formData.address,
        city: formData.city,
        state: formData.state,
        pin_code: formData.pin_code,
        phone: formData.phone,
        email: formData.email,
        target_enrollments: Number(formData.target_enrollments),
        active: formData.active,
      });
      setEditingBranch(null);
      await loadBranches();
    } catch (err: any) {
      setFormError(err.message || 'Failed to update branch.');
    } finally {
      setActionLoading(false);
    }
  };

  const openDeactivateModal = async (b: BranchItemResponse) => {
    setDeactivatingBranch(b);
    setDeactivateReason('');
    setFormError(null);
    setDepLoading(true);
    try {
      const dep = await apiClient.getBranchDependencies(b.id);
      setDependencyInfo(dep);
    } catch (err: any) {
      setDependencyInfo(null);
    } finally {
      setDepLoading(false);
    }
  };

  const handleConfirmDeactivate = async () => {
    if (!deactivatingBranch) return;
    if (!deactivateReason.trim() || deactivateReason.trim().length < 5) {
      setFormError('A valid reason (at least 5 characters) is required to deactivate.');
      return;
    }

    setActionLoading(true);
    try {
      await apiClient.deactivateBranch(deactivatingBranch.id, deactivateReason.trim());
      setDeactivatingBranch(null);
      await loadBranches();
    } catch (err: any) {
      setFormError(err.message || 'Failed to deactivate branch.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleReactivate = async (b: BranchItemResponse) => {
    setActionLoading(true);
    try {
      await apiClient.reactivateBranch(b.id);
      await loadBranches();
    } catch (err: any) {
      alert(err.message || 'Failed to reactivate branch.');
    } finally {
      setActionLoading(false);
    }
  };

  // Filter branches
  const filteredBranches = branches.filter((b) => {
    if (statusFilter === 'ACTIVE' && !b.active) return false;
    if (statusFilter === 'INACTIVE' && b.active) return false;
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      const matchName = b.name.toLowerCase().includes(q);
      const matchCode = b.code.toLowerCase().includes(q);
      const matchCity = b.city.toLowerCase().includes(q);
      return matchName || matchCode || matchCity;
    }
    return true;
  });

  return (
    <div className="bg-white p-6 rounded-lg border border-[#E3E5E0] shadow-xs space-y-5">
      {/* Top Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E3E5E0]">
        <div>
          <h2 className="text-base font-bold text-[#17202A]">Branch Management</h2>
          <p className="text-xs text-[#5C6670] mt-0.5">
            Configure company branches, targets, addresses, and operational active status.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#1F3A56] hover:bg-[#13283A] text-white rounded-md text-xs font-semibold shadow-xs transition-colors cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Branch</span>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between text-xs">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#5C6670]" />
          <input
            type="text"
            placeholder="Search branch name, code, or city..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 border border-[#E3E5E0] rounded-md text-xs focus:outline-hidden focus:ring-1 focus:ring-[#1F3A56] focus:border-[#1F3A56] bg-white text-[#17202A]"
          />
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setStatusFilter('ALL')}
            className={`px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
              statusFilter === 'ALL'
                ? 'bg-[#17202A] text-white'
                : 'bg-[#F3F4F1] text-[#5C6670] hover:text-[#17202A]'
            }`}
          >
            All ({branches.length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('ACTIVE')}
            className={`px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
              statusFilter === 'ACTIVE'
                ? 'bg-[#17202A] text-white'
                : 'bg-[#F3F4F1] text-[#5C6670] hover:text-[#17202A]'
            }`}
          >
            Active ({branches.filter((b) => b.active).length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('INACTIVE')}
            className={`px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
              statusFilter === 'INACTIVE'
                ? 'bg-[#17202A] text-white'
                : 'bg-[#F3F4F1] text-[#5C6670] hover:text-[#17202A]'
            }`}
          >
            Inactive ({branches.filter((b) => !b.active).length})
          </button>
        </div>
      </div>

      {/* Loading & Error States */}
      {loading && (
        <div className="py-10 text-center text-xs text-[#5C6670] flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#1F3A56]" />
          <span>Loading branch details...</span>
        </div>
      )}

      {error && (
        <div className="p-3 bg-[#FBEBEA] border border-[#FBEBEA] text-[#A8271F] text-xs rounded-md flex items-center justify-between">
          <span>{error}</span>
          <button
            onClick={loadBranches}
            className="px-2.5 py-1 bg-white border border-[#A8271F] rounded text-[#A8271F] font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Empty State */}
      {!loading && filteredBranches.length === 0 && (
        <div className="py-12 text-center text-xs text-[#5C6670] border border-dashed border-[#E3E5E0] rounded-lg p-6">
          <Building2 className="w-8 h-8 text-[#5C6670] mx-auto mb-2 opacity-50" />
          <p className="font-semibold text-[#17202A]">No branches match your filter</p>
          <p className="mt-1">Try clearing the search query or changing status filters.</p>
        </div>
      )}

      {/* Branch Cards List */}
      {!loading && filteredBranches.length > 0 && (
        <div className="space-y-3">
          {filteredBranches.map((b) => (
            <div
              key={b.id}
              className={`p-4 rounded-lg border transition-colors ${
                b.active ? 'border-[#E3E5E0] bg-white' : 'border-[#E3E5E0] bg-[#F3F4F1] opacity-80'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-[#E3E5E0]">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-[#17202A]">{b.name}</h3>
                  <span className="font-mono text-xs font-semibold px-2 py-0.5 bg-[#F3F4F1] text-[#1F3A56] border border-[#E3E5E0] rounded">
                    {b.code}
                  </span>
                  <StatusBadge status={b.active ? 'APPROVED' : 'INACTIVE'} />
                </div>
                <div className="flex items-center gap-1.5 self-end sm:self-auto">
                  <button
                    type="button"
                    onClick={() => openEditModal(b)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-[#17202A] hover:bg-[#EEF0F2] border border-[#E3E5E0] rounded-md transition-colors cursor-pointer"
                  >
                    <Edit2 className="w-3 h-3 text-[#5C6670]" />
                    <span>Edit</span>
                  </button>
                  {b.active ? (
                    <button
                      type="button"
                      onClick={() => openDeactivateModal(b)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-[#A8271F] hover:bg-[#FBEBEA] border border-[#FBEBEA] rounded-md transition-colors cursor-pointer"
                    >
                      <AlertTriangle className="w-3 h-3 text-[#A8271F]" />
                      <span>Deactivate</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleReactivate(b)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-[#1E7344] hover:bg-[#E7F3EC] border border-[#E7F3EC] rounded-md transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3 text-[#1E7344]" />
                      <span>Reactivate</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Branch Details Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-3 text-xs text-[#5C6670]">
                <div className="flex items-start gap-1.5">
                  <MapPin className="w-3.5 h-3.5 mt-0.5 text-[#5C6670] shrink-0" />
                  <div>
                    <div className="text-[#17202A] font-medium leading-relaxed">{b.address}</div>
                    <div className="text-[11px] text-[#5C6670]">
                      {b.city}, {b.state} - {b.pin_code}
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-1.5">
                  <Phone className="w-3.5 h-3.5 mt-0.5 text-[#5C6670] shrink-0" />
                  <div>
                    <div className="font-mono tabular-nums text-[#17202A]">{b.phone}</div>
                    {b.email && <div className="text-[11px] text-[#5C6670]">{b.email}</div>}
                  </div>
                </div>

                <div className="flex items-start gap-1.5">
                  <Target className="w-3.5 h-3.5 mt-0.5 text-[#5C6670] shrink-0" />
                  <div>
                    <div className="text-[#17202A] font-medium">
                      Target: <span className="font-mono tabular-nums font-bold">{b.target_enrollments}</span> enrollments
                    </div>
                    {b.deactivation_reason && !b.active && (
                      <div className="text-[11px] text-[#A8271F] mt-1 italic">
                        Reason: {b.deactivation_reason}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* MODAL 1: ADD BRANCH */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg border border-[#E3E5E0] max-w-md w-full p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-[#E3E5E0]">
              <h3 className="text-sm font-bold text-[#17202A]">Add New Branch</h3>
              <button onClick={() => setAddModalOpen(false)} className="text-[#5C6670] hover:text-[#17202A] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-2.5 bg-[#FBEBEA] border border-[#FBEBEA] text-[#A8271F] text-xs rounded-md">
                {formError}
              </div>
            )}

            <form onSubmit={handleCreateSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#17202A] mb-1">
                  Branch Name <span className="text-[#A8271F]">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Visakhapatnam Metropolitan Branch"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E3E5E0] rounded-md text-xs focus:outline-hidden focus:border-[#1F3A56]"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-[#17202A] mb-1">
                    Branch Code <span className="text-[#A8271F]">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. VTZ-05"
                    value={formData.code}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 border border-[#E3E5E0] rounded-md text-xs font-mono focus:outline-hidden focus:border-[#1F3A56]"
                    required
                  />
                  <span className="text-[10px] text-[#5C6670] mt-0.5 block">Unique system identifier</span>
                </div>

                <div>
                  <label className="block font-semibold text-[#17202A] mb-1">
                    Enrollment Target <span className="text-[#A8271F]">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={formData.target_enrollments}
                    onChange={(e) => setFormData({ ...formData, target_enrollments: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-[#E3E5E0] rounded-md text-xs font-mono tabular-nums focus:outline-hidden focus:border-[#1F3A56]"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#17202A] mb-1">
                  Address <span className="text-[#A8271F]">*</span>
                </label>
                <input
                  type="text"
                  placeholder="Street / Building address"
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E3E5E0] rounded-md text-xs focus:outline-hidden focus:border-[#1F3A56]"
                  required
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold text-[#17202A] mb-1">
                    City <span className="text-[#A8271F]">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="City"
                    value={formData.city}
                    onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E3E5E0] rounded-md text-xs focus:outline-hidden focus:border-[#1F3A56]"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#17202A] mb-1">
                    State <span className="text-[#A8271F]">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="State"
                    value={formData.state}
                    onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E3E5E0] rounded-md text-xs focus:outline-hidden focus:border-[#1F3A56]"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#17202A] mb-1">
                    PIN Code <span className="text-[#A8271F]">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="PIN"
                    maxLength={6}
                    value={formData.pin_code}
                    onChange={(e) => setFormData({ ...formData, pin_code: e.target.value.replace(/\D/g, '') })}
                    className="w-full px-3 py-2 border border-[#E3E5E0] rounded-md text-xs font-mono focus:outline-hidden focus:border-[#1F3A56]"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-[#17202A] mb-1">
                    Contact Phone <span className="text-[#A8271F]">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="+91 40 6829 4100"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E3E5E0] rounded-md text-xs font-mono focus:outline-hidden focus:border-[#1F3A56]"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#17202A] mb-1">Contact Email</label>
                  <input
                    type="email"
                    placeholder="qa-contact-014@example.invalid"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E3E5E0] rounded-md text-xs focus:outline-hidden focus:border-[#1F3A56]"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-[#E3E5E0]">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-3 py-1.5 text-xs text-[#5C6670] hover:bg-[#F3F4F1] border border-[#E3E5E0] rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-4 py-1.5 text-xs font-semibold bg-[#1F3A56] hover:bg-[#13283A] text-white rounded-md cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                >
                  {actionLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Branch</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: EDIT BRANCH */}
      {editingBranch && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg border border-[#E3E5E0] max-w-md w-full p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-[#E3E5E0]">
              <h3 className="text-sm font-bold text-[#17202A]">Edit Branch: {editingBranch.name}</h3>
              <button onClick={() => setEditingBranch(null)} className="text-[#5C6670] hover:text-[#17202A] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-2.5 bg-[#FBEBEA] border border-[#FBEBEA] text-[#A8271F] text-xs rounded-md">
                {formError}
              </div>
            )}

            <form onSubmit={handleEditSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#17202A] mb-1">Branch Name</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E3E5E0] rounded-md text-xs focus:outline-hidden focus:border-[#1F3A56]"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-[#17202A] mb-1">Branch Code (Read-Only)</label>
                  <input
                    type="text"
                    value={formData.code}
                    disabled
                    className="w-full px-3 py-2 border border-[#E3E5E0] rounded-md text-xs font-mono bg-[#EEF0F2] text-[#5C6670] cursor-not-allowed"
                  />
                  <span className="text-[10px] text-[#5C6670] mt-0.5 block">Code is immutable</span>
                </div>

                <div>
                  <label className="block font-semibold text-[#17202A] mb-1">Enrollment Target</label>
                  <input
                    type="number"
                    min="1"
                    value={formData.target_enrollments}
                    onChange={(e) => setFormData({ ...formData, target_enrollments: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-[#E3E5E0] rounded-md text-xs font-mono tabular-nums focus:outline-hidden focus:border-[#1F3A56]"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#17202A] mb-1">Address</label>
                <input
                  type="text"
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E3E5E0] rounded-md text-xs focus:outline-hidden focus:border-[#1F3A56]"
                  required
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold text-[#17202A] mb-1">City</label>
                  <input
                    type="text"
                    value={formData.city}
                    onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E3E5E0] rounded-md text-xs focus:outline-hidden focus:border-[#1F3A56]"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#17202A] mb-1">State</label>
                  <input
                    type="text"
                    value={formData.state}
                    onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E3E5E0] rounded-md text-xs focus:outline-hidden focus:border-[#1F3A56]"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#17202A] mb-1">PIN Code</label>
                  <input
                    type="text"
                    value={formData.pin_code}
                    onChange={(e) => setFormData({ ...formData, pin_code: e.target.value.replace(/\D/g, '') })}
                    className="w-full px-3 py-2 border border-[#E3E5E0] rounded-md text-xs font-mono focus:outline-hidden focus:border-[#1F3A56]"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-[#17202A] mb-1">Phone</label>
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E3E5E0] rounded-md text-xs font-mono focus:outline-hidden focus:border-[#1F3A56]"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#17202A] mb-1">Email</label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E3E5E0] rounded-md text-xs focus:outline-hidden focus:border-[#1F3A56]"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-[#E3E5E0]">
                <button
                  type="button"
                  onClick={() => setEditingBranch(null)}
                  className="px-3 py-1.5 text-xs text-[#5C6670] hover:bg-[#F3F4F1] border border-[#E3E5E0] rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-4 py-1.5 text-xs font-semibold bg-[#1F3A56] hover:bg-[#13283A] text-white rounded-md cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                >
                  {actionLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Changes</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: DEACTIVATE BRANCH WITH DEPENDENCY PROTECTION */}
      {deactivatingBranch && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg border border-[#E3E5E0] max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#E3E5E0]">
              <div className="flex items-center gap-2 text-[#A8271F] font-bold text-sm">
                <ShieldAlert className="w-4 h-4" />
                <span>Deactivate Branch: {deactivatingBranch.name}</span>
              </div>
              <button onClick={() => setDeactivatingBranch(null)} className="text-[#5C6670] hover:text-[#17202A] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {depLoading ? (
              <div className="py-6 text-center text-xs text-[#5C6670] flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-[#1F3A56]" />
                <span>Checking branch dependency relationships...</span>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                {dependencyInfo && (
                  <div className="p-3 bg-[#FBF1E1] border border-[#FBF1E1] rounded-md text-[#9A5B00] space-y-1">
                    <div className="font-semibold text-xs flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-[#9A5B00] shrink-0" />
                      Branch Dependencies Identified:
                    </div>
                    <ul className="list-disc pl-5 space-y-0.5 text-[11px] text-[#9A5B00]">
                      <li>Active Employees: {dependencyInfo.active_employees} ({dependencyInfo.callers} callers, {dependencyInfo.team_leaders} TLs, {dependencyInfo.managers} managers)</li>
                      <li>Historical Applications: {dependencyInfo.applications}</li>
                      <li>Pending Approvals: {dependencyInfo.pending_approvals}</li>
                      <li>Incentive Ledger Records: {dependencyInfo.incentive_ledger_entries}</li>
                    </ul>
                    <p className="text-[10px] text-[#9A5B00] mt-1 italic">
                      Protection: Deactivating will block new applications and staff assignments. Historical records and audit histories are permanently preserved.
                    </p>
                  </div>
                )}

                {formError && (
                  <div className="p-2.5 bg-[#FBEBEA] border border-[#FBEBEA] text-[#A8271F] text-xs rounded-md">
                    {formError}
                  </div>
                )}

                <div>
                  <label className="block font-semibold text-[#17202A] mb-1">
                    Deactivation Reason <span className="text-[#A8271F]">*</span>
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Specify operational or compliance reason for deactivating this branch..."
                    value={deactivateReason}
                    onChange={(e) => setDeactivateReason(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E3E5E0] rounded-md text-xs focus:outline-hidden focus:border-[#A8271F]"
                    required
                  />
                  <span className="text-[10px] text-[#5C6670] mt-0.5 block">Recorded in the audit log.</span>
                </div>

                <div className="pt-2 flex justify-end gap-2 border-t border-[#E3E5E0]">
                  <button
                    type="button"
                    onClick={() => setDeactivatingBranch(null)}
                    className="px-3 py-1.5 text-xs text-[#5C6670] hover:bg-[#F3F4F1] border border-[#E3E5E0] rounded-md cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDeactivate}
                    disabled={actionLoading || !deactivateReason.trim() || deactivateReason.trim().length < 5}
                    className="px-4 py-1.5 text-xs font-semibold bg-[#A8271F] hover:bg-[#A8271F] text-white rounded-md cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {actionLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Confirm Deactivation</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
