import React, { useCallback, useState, useEffect } from 'react';
import { 
  Trophy, Flame, Plus, Clock, Users, CheckCircle2, 
  XCircle, AlertCircle, IndianRupee, Calendar, 
  Target, ShieldCheck, ChevronRight, Award, Loader2,
  Filter, Check, X, Sparkles
} from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import { useAuth } from '../../context/AuthContext';
import { BRANCHES } from '../../data/branches';

interface ChallengeItem {
  id: number;
  title: string;
  description?: string;
  scope_type: 'COMPANY' | 'BRANCH';
  branch_id?: number | null;
  branch_name?: string | null;
  required_admissions: number;
  reward_amount: number;
  start_time: string;
  duration_hours: number;
  end_time: string;
  eligibility_criteria: string;
  status: string;
  created_by: number;
  creator_name?: string;
  created_at: string;
  participant_count: number;
  completed_count: number;
  my_participation?: {
    id: number;
    response_status: string;
    completed_admissions: number;
    is_completed: boolean;
    completed_at?: string | null;
    reward_status: string;
    time_remaining_seconds: number;
  } | null;
}

export const ChallengeModeView: React.FC = () => {
  const { user, isSuperAdmin, isBranchAdmin, isCaller, isTL } = useAuth();
  const [challenges, setChallenges] = useState<ChallengeItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [scopeFilter, setScopeFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Create Challenge Modal
  const [createModalOpen, setCreateModalOpen] = useState<boolean>(false);
  const [formTitle, setFormTitle] = useState<string>('');
  const [formDesc, setFormDesc] = useState<string>('');
  const [formAdmissions, setFormAdmissions] = useState<number>(5);
  const [formReward, setFormReward] = useState<number>(5000);
  const [formDuration, setFormDuration] = useState<number>(24);
  const [formScope, setFormScope] = useState<'COMPANY' | 'BRANCH'>(
    isBranchAdmin ? 'BRANCH' : 'COMPANY'
  );
  const [formBranchId, setFormBranchId] = useState<number>(
    user.branchId ? Number(user.branchId) : 1
  );
  const [creating, setCreating] = useState<boolean>(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Participants & Rewards Modal
  const [participantsModalOpen, setParticipantsModalOpen] = useState<boolean>(false);
  const [selectedChallenge, setSelectedChallenge] = useState<ChallengeItem | null>(null);
  const [participants, setParticipants] = useState<any[]>([]);
  const [loadingParticipants, setLoadingParticipants] = useState<boolean>(false);

  // Success Toast
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const loadChallenges = useCallback(async () => {
    setLoading(true);
    try {
      const scopeParam = scopeFilter === 'ALL' ? undefined : scopeFilter;
      const statusParam = statusFilter === 'ALL' ? undefined : statusFilter;
      const res = await apiClient.getChallenges(scopeParam, statusParam);
      setChallenges(res || []);
    } catch (err) {
      console.error('Failed to load challenges:', err);
    } finally {
      setLoading(false);
    }
  }, [scopeFilter, statusFilter]);

  useEffect(() => {
    loadChallenges();
  }, [loadChallenges]);

  const handleCreateChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setCreating(true);

    try {
      await apiClient.createChallenge({
        title: formTitle.trim(),
        description: formDesc.trim() || undefined,
        required_admissions: Number(formAdmissions),
        reward_amount: Number(formReward),
        duration_hours: Number(formDuration),
        scope_type: isBranchAdmin ? 'BRANCH' : formScope,
        branch_id: (isBranchAdmin || formScope === 'BRANCH') ? Number(formBranchId) : undefined,
      });

      setToastMsg('New challenge published successfully.');
      setCreateModalOpen(false);
      // Reset form
      setFormTitle('');
      setFormDesc('');
      setFormAdmissions(5);
      setFormReward(5000);
      setFormDuration(24);
      loadChallenges();
      setTimeout(() => setToastMsg(null), 3000);
    } catch (err: any) {
      setCreateError(err.message || 'Failed to create challenge.');
    } finally {
      setCreating(false);
    }
  };

  const handleRespond = async (challengeId: number, action: 'ACCEPT' | 'DECLINE') => {
    try {
      await apiClient.respondToChallenge(challengeId, action);
      setToastMsg(`Challenge ${action === 'ACCEPT' ? 'accepted! Countdown active.' : 'declined.'}`);
      loadChallenges();
      setTimeout(() => setToastMsg(null), 3000);
    } catch (err: any) {
      alert(err.message || 'Failed to respond to challenge.');
    }
  };

  const openParticipantsModal = async (c: ChallengeItem) => {
    setSelectedChallenge(c);
    setParticipantsModalOpen(true);
    setLoadingParticipants(true);
    try {
      const p = await apiClient.getChallengeParticipants(c.id);
      setParticipants(p || []);
    } catch (err: any) {
      alert(err.message || 'Failed to load participants.');
    } finally {
      setLoadingParticipants(false);
    }
  };

  const handleApproveReward = async (participantId: number, action: 'APPROVE' | 'REJECT') => {
    const notes = prompt(`Enter notes for reward ${action.toLowerCase()}:`, action === 'APPROVE' ? 'Admissions verified & approved' : 'Verification failed');
    if (notes === null) return;

    try {
      await apiClient.approveChallengeReward(participantId, action, notes);
      setToastMsg(`Reward ${action.toLowerCase()}d successfully.`);
      if (selectedChallenge) {
        const p = await apiClient.getChallengeParticipants(selectedChallenge.id);
        setParticipants(p || []);
      }
      loadChallenges();
      setTimeout(() => setToastMsg(null), 3000);
    } catch (err: any) {
      alert(err.message || `Failed to ${action.toLowerCase()} reward.`);
    }
  };

  const canCreate = isSuperAdmin || isBranchAdmin;

  return (
    <div className="space-y-5 animate-in fade-in-50 duration-200">
      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed top-4 right-4 z-50 p-4 bg-emerald-600 text-white rounded-xl shadow-xl flex items-center gap-2 text-xs font-semibold animate-in slide-in-from-top-2">
          <Check className="w-4 h-4" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Header Banner */}
      <div className="p-6 rounded-2xl bg-gradient-to-r from-[#17202A] via-[#241738] to-[#17202A] text-white shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-300 text-[11px] font-semibold mb-2 border border-amber-400/30">
            <Flame className="w-3.5 h-3.5 text-amber-400" />
            <span>High-Octane Admission Sprints</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            Challenge Mode
          </h1>
          <p className="text-xs text-amber-100/80 mt-1">
            {isSuperAdmin
              ? 'Launch company-wide or branch admission sprints with extra cash rewards in INR.'
              : isBranchAdmin
              ? 'Create branch-specific challenges to incentivize admission targets with extra bonuses.'
              : 'Accept live challenges, complete verified admissions, and claim bonus rewards!'}
          </p>
        </div>

        {canCreate && (
          <button
            onClick={() => {
              setFormTitle('');
              setFormDesc('');
              setFormAdmissions(5);
              setFormReward(5000);
              setFormDuration(24);
              setFormScope(isBranchAdmin ? 'BRANCH' : 'COMPANY');
              setFormBranchId(user.branchId ? Number(user.branchId) : 1);
              setCreateError(null);
              setCreateModalOpen(true);
            }}
            className="px-4 py-2.5 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white rounded-xl text-xs font-bold transition-all shadow-md flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Create New Challenge</span>
          </button>
        )}
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-3 rounded-xl border border-[#D5D9DC] shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-semibold text-[#5C6670] flex items-center gap-1">
            <Filter className="w-3.5 h-3.5" /> Scope:
          </span>
          {['ALL', 'COMPANY', 'BRANCH'].map((sc) => (
            <button
              key={sc}
              onClick={() => setScopeFilter(sc)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                scopeFilter === sc
                  ? 'bg-[#17202A] text-white shadow-xs'
                  : 'bg-[#F1F5F9] text-[#5C6670] hover:bg-[#E2E8F0]'
              }`}
            >
              {sc === 'ALL' ? 'All Scopes' : sc === 'COMPANY' ? 'Company-Wide' : 'Branch-Specific'}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-[#5C6670]">Status:</span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg px-2.5 py-1.5 font-medium"
          >
            <option value="ALL">All Statuses</option>
            <option value="PUBLISHED">Active & Published</option>
            <option value="COMPLETED">Completed</option>
            <option value="EXPIRED">Expired</option>
          </select>
        </div>
      </div>

      {/* Challenges Grid */}
      {loading ? (
        <div className="py-16 text-center text-[#5C6670]">
          <Loader2 className="w-8 h-8 animate-spin mx-auto mb-2 text-amber-500" />
          <span className="text-xs">Loading active challenges...</span>
        </div>
      ) : challenges.length === 0 ? (
        <div className="py-16 text-center bg-white rounded-2xl border border-[#D5D9DC] p-8">
          <Trophy className="w-12 h-12 text-[#94A3B8] mx-auto mb-3 opacity-50" />
          <h3 className="text-base font-bold text-[#17202A]">No Challenges Available</h3>
          <p className="text-xs text-[#5C6670] mt-1 max-w-sm mx-auto">
            {canCreate
              ? 'Click "Create New Challenge" above to launch an admission sprint for your callers.'
              : 'There are no active challenges at the moment. Check back soon!'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {challenges.map((c) => {
            const isCompany = c.scope_type === 'COMPANY';
            const part = c.my_participation;
            const hasAccepted = part?.response_status === 'ACCEPTED';
            const hasDeclined = part?.response_status === 'DECLINED';
            const isCompleted = part?.is_completed;
            const progressPct = part ? Math.min(100, Math.round((part.completed_admissions / c.required_admissions) * 100)) : 0;
            const isChallengeActive = c.status === 'PUBLISHED';

            return (
              <div
                key={c.id}
                className={`bg-white rounded-2xl border overflow-hidden shadow-xs hover:shadow-md transition-all flex flex-col justify-between ${
                  hasAccepted ? 'border-amber-400 ring-1 ring-amber-400/30' : 'border-[#D5D9DC]'
                }`}
              >
                <div>
                  {/* Card Header */}
                  <div className="p-4 border-b border-[#F1F5F9] bg-[#FAFAFA] flex items-center justify-between">
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                        isCompany
                          ? 'bg-purple-50 text-purple-700 border-purple-200'
                          : 'bg-blue-50 text-blue-700 border-blue-200'
                      }`}
                    >
                      {isCompany ? 'Company-Wide' : `Branch: ${c.branch_name || 'Assigned'}`}
                    </span>

                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        c.status === 'PUBLISHED'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-gray-100 text-gray-700'
                      }`}
                    >
                      {c.status}
                    </span>
                  </div>

                  {/* Body */}
                  <div className="p-5 space-y-4">
                    <div>
                      <h3 className="text-base font-bold text-[#17202A] leading-snug">
                        {c.title}
                      </h3>
                      {c.description && (
                        <p className="text-xs text-[#5C6670] mt-1 line-clamp-2">
                          {c.description}
                        </p>
                      )}
                      <p className="text-[11px] text-[#64748B] mt-1">
                        Created by: <strong className="text-[#1E293B] font-semibold">{c.creator_name || 'Admin'}</strong>
                      </p>
                    </div>

                    {/* Metrics Row */}
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                        <span className="text-[10px] text-[#64748B] block font-medium">Target</span>
                        <div className="flex items-center gap-1 font-bold text-[#0F172A] text-sm mt-0.5">
                          <Target className="w-4 h-4 text-blue-600" />
                          <span>{c.required_admissions} Admissions</span>
                        </div>
                      </div>

                      <div className="p-2.5 rounded-xl bg-gradient-to-br from-amber-50 to-orange-50 border border-amber-200/60">
                        <span className="text-[10px] text-amber-800 block font-medium">Extra Reward</span>
                        <div className="flex items-center gap-0.5 font-bold text-amber-900 text-sm mt-0.5">
                          <IndianRupee className="w-3.5 h-3.5" />
                          <span>{c.reward_amount.toLocaleString('en-IN')}</span>
                        </div>
                      </div>
                    </div>

                    {/* Time Window */}
                    <div className="flex items-center justify-between text-[11px] text-[#64748B] pt-1 border-t border-[#F1F5F9]">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-blue-500" />
                        <span>Duration: {c.duration_hours}h</span>
                      </span>
                      <span>Expires: {new Date(c.end_time).toLocaleDateString('en-IN')}</span>
                    </div>

                    {/* Employee's Personal Progress (If Accepted) */}
                    {hasAccepted && (
                      <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-xl space-y-2">
                        <div className="flex items-center justify-between text-xs font-bold text-[#17202A]">
                          <span className="flex items-center gap-1 text-amber-900">
                            <Flame className="w-4 h-4 text-amber-600 fill-amber-500" />
                            Your Sprint Progress
                          </span>
                          <span className="font-mono text-amber-900">
                            {part.completed_admissions} / {c.required_admissions}
                          </span>
                        </div>

                        {/* Progress Bar */}
                        <div className="w-full bg-amber-200/70 h-2 rounded-full overflow-hidden">
                          <div
                            className="bg-gradient-to-r from-amber-500 to-orange-500 h-full rounded-full transition-all duration-500"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>

                        <div className="flex items-center justify-between text-[11px]">
                          {isCompleted ? (
                            <span className="text-emerald-700 font-bold flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Completed! ({part.reward_status})
                            </span>
                          ) : (
                            <span className="text-[#64748B]">
                              {c.required_admissions - part.completed_admissions} remaining
                            </span>
                          )}

                          {part.time_remaining_seconds > 0 && (
                            <span className="font-mono font-bold text-amber-800">
                              {Math.floor(part.time_remaining_seconds / 3600)}h {Math.floor((part.time_remaining_seconds % 3600) / 60)}m left
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Card Footer Actions */}
                <div className="p-4 border-t border-[#E5E9EC] bg-[#FAFAFA] flex items-center justify-between gap-2">
                  <div className="text-[11px] text-[#5C6670]">
                    <span className="font-bold text-[#17202A]">{c.participant_count}</span> joined
                    {c.completed_count > 0 && ` • ${c.completed_count} completed`}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {/* Admin Participants Modal Button */}
                    {canCreate && (
                      <button
                        onClick={() => openParticipantsModal(c)}
                        className="px-2.5 py-1.5 text-xs font-semibold text-[#005B94] hover:bg-blue-50 border border-blue-200 rounded-lg transition-colors cursor-pointer"
                      >
                        Participants ({c.participant_count})
                      </button>
                    )}

                    {/* Employee Accept/Decline */}
                    {!canCreate && isChallengeActive && !hasAccepted && !hasDeclined && (
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => handleRespond(c.id, 'DECLINE')}
                          className="px-2.5 py-1.5 text-xs font-semibold text-[#64748B] hover:bg-gray-200 rounded-lg transition-colors cursor-pointer"
                        >
                          Decline
                        </button>
                        <button
                          onClick={() => handleRespond(c.id, 'ACCEPT')}
                          className="px-3.5 py-1.5 text-xs font-bold text-white bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 rounded-lg shadow-xs transition-all cursor-pointer flex items-center gap-1"
                        >
                          <Flame className="w-3.5 h-3.5" />
                          <span>Accept Challenge</span>
                        </button>
                      </div>
                    )}

                    {hasAccepted && (
                      <span className="text-xs font-bold text-amber-700 bg-amber-100 px-2.5 py-1 rounded-lg">
                        Accepted
                      </span>
                    )}

                    {hasDeclined && (
                      <span className="text-xs font-medium text-gray-500 bg-gray-100 px-2.5 py-1 rounded-lg">
                        Declined
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* CREATE MODAL */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-[#D5D9DC] w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E5E9EC] bg-gradient-to-r from-[#17202A] to-[#241738] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Flame className="w-5 h-5 text-amber-400" />
                <h3 className="text-base font-bold text-white">Create Admission Challenge</h3>
              </div>
              <button onClick={() => setCreateModalOpen(false)} className="text-white/70 hover:text-white">
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateChallenge} className="p-6 space-y-4">
              {createError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{createError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                  Challenge Title <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g. Weekend Mega Admission Sprint"
                  className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                  Description / Motivation Note
                </label>
                <textarea
                  rows={2}
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="Short brief on guidelines, college targets or motivation..."
                  className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                    Required Admissions <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={formAdmissions}
                    onChange={(e) => setFormAdmissions(parseInt(e.target.value) || 1)}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                    Reward Amount (INR) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="100"
                    step="100"
                    required
                    value={formReward}
                    onChange={(e) => setFormReward(parseInt(e.target.value) || 0)}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg font-bold font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                    Duration (Hours) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="720"
                    required
                    value={formDuration}
                    onChange={(e) => setFormDuration(parseInt(e.target.value) || 24)}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
                  />
                  <p className="text-[10px] text-[#64748B] mt-0.5">Defaults to 24 hours</p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                    Scope Type
                  </label>
                  {isBranchAdmin ? (
                    <div className="py-2 px-3 bg-[#EEF0F2] border border-[#CBD5E1] rounded-lg text-xs font-semibold text-[#17202A]">
                      Branch-Restricted (Home Branch)
                    </div>
                  ) : (
                    <select
                      value={formScope}
                      onChange={(e) => setFormScope(e.target.value as 'COMPANY' | 'BRANCH')}
                      className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
                    >
                      <option value="COMPANY">Company-Wide (All Branches)</option>
                      <option value="BRANCH">Branch-Specific</option>
                    </select>
                  )}
                </div>
              </div>

              {/* Branch selector if BRANCH scope */}
              {(isSuperAdmin && formScope === 'BRANCH') && (
                <div>
                  <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                    Target Branch <span className="text-red-500">*</span>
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
              )}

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
                  disabled={creating}
                  className="px-5 py-2 text-xs font-bold text-white bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 disabled:opacity-50 rounded-xl shadow-xs"
                >
                  {creating ? 'Publishing...' : 'Publish Challenge'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PARTICIPANTS & REWARDS MODAL */}
      {participantsModalOpen && selectedChallenge && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-[#D5D9DC] w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-[#E5E9EC] bg-gradient-to-r from-[#17202A] to-[#1E3048] text-white flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-white">{selectedChallenge.title}</h3>
                <p className="text-xs text-blue-200/80">
                  Target: {selectedChallenge.required_admissions} admissions • Reward: ₹{selectedChallenge.reward_amount.toLocaleString('en-IN')}
                </p>
              </div>
              <button onClick={() => setParticipantsModalOpen(false)} className="text-white/70 hover:text-white">
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              {loadingParticipants ? (
                <div className="py-12 text-center text-[#5C6670]">
                  <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-[#005B94]" />
                  Loading participants...
                </div>
              ) : participants.length === 0 ? (
                <div className="py-12 text-center text-[#5C6670]">
                  No employees have responded to this challenge yet.
                </div>
              ) : (
                <div className="divide-y divide-[#E5E9EC]">
                  {participants.map((p) => (
                    <div key={p.id} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <div className="font-bold text-xs text-[#17202A]">{p.user_name}</div>
                        <div className="text-[11px] text-[#5C6670] font-mono">
                          {p.user_phone} • {p.branch_name || 'Branch'}
                        </div>
                        <div className="text-[11px] text-[#005B94] font-semibold mt-0.5">
                          Progress: {p.completed_admissions} / {p.required_admissions} admissions
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            p.reward_status === 'APPROVED'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : p.is_completed
                              ? 'bg-amber-50 text-amber-700 border border-amber-200'
                              : 'bg-gray-100 text-gray-700'
                          }`}
                        >
                          {p.is_completed ? `Reward: ${p.reward_status}` : p.response_status}
                        </span>

                        {p.is_completed && p.reward_status === 'PENDING_APPROVAL' && (
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => handleApproveReward(p.id, 'APPROVE')}
                              className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-bold cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              onClick={() => handleApproveReward(p.id, 'REJECT')}
                              className="px-2 py-1 bg-red-600 hover:bg-red-700 text-white rounded text-[11px] font-bold cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
