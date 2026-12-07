import React, { useState, useEffect } from 'react';
import { 
  X, User, Mail, Phone, Building2, Users, Shield, Target, 
  Calendar, Award, History, Activity, CheckCircle2, XCircle, 
  Clock, Edit3, Flame, AlertCircle, Loader2 
} from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import { RoleBadge } from '../common/Badge';

export interface EmployeeDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId: number | string | null;
  onEditTargets?: (userId: number) => void;
  onTeamReassigned?: () => void;
  onStatusChanged?: () => void;
}

export const EmployeeDetailsModal: React.FC<EmployeeDetailsModalProps> = ({
  isOpen,
  onClose,
  userId,
  onEditTargets,
}) => {
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'ALL' | 'TARGETS' | 'CHALLENGES' | 'ACTIVITY'>('ALL');

  useEffect(() => {
    if (!isOpen || !userId) return;

    let mounted = true;
    const fetchDetails = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiClient.getEmployeeDetails(userId);
        if (mounted) {
          setData(res);
        }
      } catch (err: any) {
        if (mounted) {
          setError(err.message || 'Failed to load employee details.');
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    };

    fetchDetails();
    return () => {
      mounted = false;
    };
  }, [isOpen, userId]);

  if (!isOpen) return null;

  const getInitials = (name: string) => {
    if (!name) return 'EM';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl border border-[#D5D9DC] w-full max-w-3xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-5 border-b border-[#E5E9EC] bg-gradient-to-r from-[#17202A] via-[#1E3048] to-[#17202A] text-white flex items-center justify-between">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-blue-500/20 border border-blue-400/40 flex items-center justify-center text-white font-bold text-base shadow-inner">
              {data ? getInitials(data.full_name) : 'EM'}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold text-white tracking-tight">
                  {data ? data.full_name : 'Employee Profile'}
                </h2>
                {data && (
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-white/10 text-blue-200 border border-white/15">
                    {data.employee_id}
                  </span>
                )}
                {data && (
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ${
                      data.is_active
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                        : 'bg-red-500/20 text-red-300 border border-red-400/30'
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${data.is_active ? 'bg-emerald-400' : 'bg-red-400'}`} />
                    {data.account_status}
                  </span>
                )}
              </div>
              <p className="text-xs text-blue-200/80 mt-0.5">
                {data ? `${data.designation} • ${data.branch_name}` : 'Loading employee details...'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Filters */}
        <div className="px-6 py-2.5 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center gap-1.5 overflow-x-auto text-xs">
          {[
            { id: 'ALL', label: 'Full Overview' },
            { id: 'TARGETS', label: 'Targets & Audit History' },
            { id: 'CHALLENGES', label: 'Challenge Sprints' },
            { id: 'ACTIVITY', label: 'Activity Logs' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`px-3 py-1.5 font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-[#17202A] text-white shadow-xs'
                  : 'text-[#64748B] hover:bg-[#E2E8F0]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6">
          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-2 text-[#5C6670]">
              <Loader2 className="w-8 h-8 animate-spin text-[#005B94]" />
              <span className="text-xs">Retrieving authoritative employee profile...</span>
            </div>
          ) : error ? (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : data ? (
            <>
              {/* SECTION A: Personal and Contact Information */}
              {(activeTab === 'ALL') && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#1E293B] uppercase tracking-wider">
                    <User className="w-4 h-4 text-[#005B94]" />
                    <span>A. Personal & Contact Information</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    <div className="p-3 bg-[#F8FAFC] rounded-xl border border-[#E2E8F0]">
                      <span className="text-[10px] text-[#64748B] block font-medium">Full Name</span>
                      <span className="text-xs font-bold text-[#0F172A] mt-0.5 block">{data.full_name}</span>
                    </div>
                    <div className="p-3 bg-[#F8FAFC] rounded-xl border border-[#E2E8F0]">
                      <span className="text-[10px] text-[#64748B] block font-medium">Employee ID</span>
                      <span className="text-xs font-mono font-bold text-[#0F172A] mt-0.5 block">{data.employee_id}</span>
                    </div>
                    <div className="p-3 bg-[#F8FAFC] rounded-xl border border-[#E2E8F0]">
                      <span className="text-[10px] text-[#64748B] block font-medium">Registered Mobile Number</span>
                      <span className="text-xs font-bold text-[#0F172A] mt-0.5 block flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5 text-blue-600" />
                        {data.phone || 'Not Available'}
                      </span>
                    </div>
                    <div className="p-3 bg-[#F8FAFC] rounded-xl border border-[#E2E8F0]">
                      <span className="text-[10px] text-[#64748B] block font-medium">Email Address</span>
                      <span className="text-xs font-medium text-[#0F172A] mt-0.5 block truncate flex items-center gap-1">
                        <Mail className="w-3.5 h-3.5 text-blue-600" />
                        {data.email || 'Not Available'}
                      </span>
                    </div>
                    <div className="p-3 bg-[#F8FAFC] rounded-xl border border-[#E2E8F0]">
                      <span className="text-[10px] text-[#64748B] block font-medium">Account Status</span>
                      <span className={`text-xs font-bold mt-0.5 block ${data.is_active ? 'text-emerald-700' : 'text-red-700'}`}>
                        {data.account_status}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* SECTION B: Work and Organizational Information */}
              {(activeTab === 'ALL') && (
                <div className="space-y-3 pt-2 border-t border-[#E2E8F0]">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#1E293B] uppercase tracking-wider">
                    <Building2 className="w-4 h-4 text-[#005B94]" />
                    <span>B. Work & Organizational Information</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    <div className="p-3 bg-[#F8FAFC] rounded-xl border border-[#E2E8F0]">
                      <span className="text-[10px] text-[#64748B] block font-medium">Assigned Role</span>
                      <div className="mt-1">
                        <RoleBadge role={data.role} />
                      </div>
                    </div>
                    <div className="p-3 bg-[#F8FAFC] rounded-xl border border-[#E2E8F0]">
                      <span className="text-[10px] text-[#64748B] block font-medium">Branch</span>
                      <span className="text-xs font-bold text-[#0F172A] mt-0.5 block">{data.branch_name}</span>
                    </div>
                    <div className="p-3 bg-[#F8FAFC] rounded-xl border border-[#E2E8F0]">
                      <span className="text-[10px] text-[#64748B] block font-medium">Assigned Team</span>
                      <span className="text-xs font-bold text-[#0F172A] mt-0.5 block">{data.team_name}</span>
                    </div>
                    <div className="p-3 bg-[#F8FAFC] rounded-xl border border-[#E2E8F0]">
                      <span className="text-[10px] text-[#64748B] block font-medium">Reporting Manager</span>
                      <span className="text-xs font-semibold text-[#0F172A] mt-0.5 block">{data.reporting_manager}</span>
                    </div>
                    <div className="p-3 bg-[#F8FAFC] rounded-xl border border-[#E2E8F0]">
                      <span className="text-[10px] text-[#64748B] block font-medium">Assistant Manager</span>
                      <span className="text-xs font-semibold text-[#0F172A] mt-0.5 block">{data.assistant_manager}</span>
                    </div>
                    <div className="p-3 bg-[#F8FAFC] rounded-xl border border-[#E2E8F0]">
                      <span className="text-[10px] text-[#64748B] block font-medium">Team Leader</span>
                      <span className="text-xs font-semibold text-[#0F172A] mt-0.5 block">{data.team_leader}</span>
                    </div>
                    <div className="p-3 bg-[#F8FAFC] rounded-xl border border-[#E2E8F0]">
                      <span className="text-[10px] text-[#64748B] block font-medium">Date Joined</span>
                      <span className="text-xs font-medium text-[#0F172A] mt-0.5 block flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-blue-600" />
                        {data.date_joined}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* SECTION C: Admission Targets */}
              {(activeTab === 'ALL' || activeTab === 'TARGETS') && (
                <div className="space-y-3 pt-2 border-t border-[#E2E8F0]">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#1E293B] uppercase tracking-wider">
                      <Target className="w-4 h-4 text-[#005B94]" />
                      <span>C. Admission Targets</span>
                    </div>
                    {onEditTargets && (
                      <button
                        onClick={() => onEditTargets(data.id)}
                        className="inline-flex items-center gap-1 px-3 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold rounded-lg border border-blue-200 transition-colors cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>Edit Targets</span>
                      </button>
                    )}
                  </div>

                  {/* Target Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-4 rounded-xl bg-gradient-to-br from-blue-50 to-indigo-50 border border-blue-200">
                      <span className="text-[10px] font-bold text-blue-800 uppercase tracking-wider">Daily Target</span>
                      <div className="text-2xl font-black text-[#1E3A8A] mt-1">{data.daily_target}</div>
                      <span className="text-[10px] text-blue-600">Admissions / day</span>
                    </div>
                    <div className="p-4 rounded-xl bg-gradient-to-br from-indigo-50 to-purple-50 border border-indigo-200">
                      <span className="text-[10px] font-bold text-indigo-800 uppercase tracking-wider">Weekly Target</span>
                      <div className="text-2xl font-black text-[#3730A3] mt-1">{data.weekly_target}</div>
                      <span className="text-[10px] text-indigo-600">Admissions / week</span>
                    </div>
                    <div className="p-4 rounded-xl bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200">
                      <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider">Monthly Target</span>
                      <div className="text-2xl font-black text-[#065F46] mt-1">{data.monthly_target}</div>
                      <span className="text-[10px] text-emerald-600">Admissions / month</span>
                    </div>
                  </div>

                  {/* Target History Audit Trail */}
                  <div className="space-y-2 mt-3">
                    <span className="text-xs font-bold text-[#475569] block">Target Modification History</span>
                    {data.target_history && data.target_history.length > 0 ? (
                      <div className="border border-[#E2E8F0] rounded-xl overflow-hidden max-h-48 overflow-y-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-bold text-[#475569]">
                            <tr>
                              <th className="px-3 py-2">Period</th>
                              <th className="px-3 py-2">Revision</th>
                              <th className="px-3 py-2">Changed By</th>
                              <th className="px-3 py-2">Reason</th>
                              <th className="px-3 py-2">Date & Time</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#F1F5F9]">
                            {data.target_history.map((h: any) => (
                              <tr key={h.id} className="hover:bg-[#F8FAFC]">
                                <td className="px-3 py-2 font-bold text-[#1E293B]">{h.period_type}</td>
                                <td className="px-3 py-2 font-mono">
                                  {h.old_target !== null ? `${h.old_target} → ` : ''}
                                  <strong className="text-blue-600">{h.new_target}</strong>
                                </td>
                                <td className="px-3 py-2 text-[#475569]">{h.changed_by_name}</td>
                                <td className="px-3 py-2 text-[#64748B] italic">{h.change_reason || 'Target update'}</td>
                                <td className="px-3 py-2 text-[10px] text-[#94A3B8]">{h.created_at}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="text-xs text-[#94A3B8] italic p-3 bg-[#F8FAFC] rounded-lg border border-[#E2E8F0]">
                        No prior target revisions on record. Current targets are default onboarding allocations.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* SECTION D: Other Information */}
              {(activeTab === 'ALL' || activeTab === 'CHALLENGES' || activeTab === 'ACTIVITY') && (
                <div className="space-y-4 pt-2 border-t border-[#E2E8F0]">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#1E293B] uppercase tracking-wider">
                    <Award className="w-4 h-4 text-[#005B94]" />
                    <span>D. Responsibilities, Challenges & Activity</span>
                  </div>

                  {/* Assigned Responsibilities */}
                  {(activeTab === 'ALL') && (
                    <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-1.5">
                      <span className="text-xs font-bold text-[#1E293B] block">Assigned Responsibilities</span>
                      <ul className="list-disc list-inside space-y-1 text-xs text-[#475569]">
                        {data.assigned_responsibilities.map((r: string, idx: number) => (
                          <li key={idx}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Challenge Participation History */}
                  {(activeTab === 'ALL' || activeTab === 'CHALLENGES') && (
                    <div className="space-y-2">
                      <span className="text-xs font-bold text-[#475569] flex items-center gap-1.5">
                        <Flame className="w-3.5 h-3.5 text-amber-500" />
                        Challenge Sprint Participation History
                      </span>
                      {data.challenge_history && data.challenge_history.length > 0 ? (
                        <div className="border border-[#E2E8F0] rounded-xl overflow-hidden max-h-48 overflow-y-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-bold text-[#475569]">
                              <tr>
                                <th className="px-3 py-2">Challenge</th>
                                <th className="px-3 py-2">Scope</th>
                                <th className="px-3 py-2">Target</th>
                                <th className="px-3 py-2">Reward</th>
                                <th className="px-3 py-2">Response</th>
                                <th className="px-3 py-2">Progress</th>
                                <th className="px-3 py-2">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#F1F5F9]">
                              {data.challenge_history.map((c: any) => (
                                <tr key={c.challenge_id} className="hover:bg-[#F8FAFC]">
                                  <td className="px-3 py-2 font-bold text-[#1E293B]">{c.title}</td>
                                  <td className="px-3 py-2 text-[10px] uppercase font-semibold text-[#64748B]">{c.scope_type}</td>
                                  <td className="px-3 py-2">{c.required_admissions}</td>
                                  <td className="px-3 py-2 font-semibold text-amber-700">₹{c.reward_amount.toLocaleString('en-IN')}</td>
                                  <td className="px-3 py-2">
                                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                      c.response_status === 'ACCEPTED' ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-700'
                                    }`}>
                                      {c.response_status}
                                    </span>
                                  </td>
                                  <td className="px-3 py-2 font-mono font-bold">
                                    {c.completed_admissions} / {c.required_admissions}
                                  </td>
                                  <td className="px-3 py-2 text-[10px] font-semibold text-[#475569]">
                                    {c.is_completed ? 'Completed' : c.reward_status}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p className="text-xs text-[#94A3B8] italic p-3 bg-[#F8FAFC] rounded-lg border border-[#E2E8F0]">
                          No challenge sprint participation records found for this employee.
                        </p>
                      )}
                    </div>
                  )}

                  {/* Activity Log */}
                  {(activeTab === 'ALL' || activeTab === 'ACTIVITY') && (
                    <div className="space-y-2">
                      <span className="text-xs font-bold text-[#475569] flex items-center gap-1.5">
                        <Activity className="w-3.5 h-3.5 text-blue-500" />
                        Relevant Audit & Activity Logs
                      </span>
                      {data.activity_history && data.activity_history.length > 0 ? (
                        <div className="border border-[#E2E8F0] rounded-xl overflow-hidden max-h-48 overflow-y-auto divide-y divide-[#F1F5F9]">
                          {data.activity_history.map((act: any) => (
                            <div key={act.id} className="p-2.5 flex items-center justify-between text-xs hover:bg-[#F8FAFC]">
                              <div>
                                <span className="font-semibold text-[#1E293B] block">{act.description}</span>
                                <span className="text-[10px] text-[#64748B]">Recorded by {act.actor_name}</span>
                              </div>
                              <span className="text-[10px] text-[#94A3B8] whitespace-nowrap">{act.created_at}</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-[#94A3B8] italic p-3 bg-[#F8FAFC] rounded-lg border border-[#E2E8F0]">
                          No security or workflow audit events recorded for this employee.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-[#F8FAFC] border-t border-[#E2E8F0] flex items-center justify-between">
          <span className="text-[11px] text-[#64748B]">
            Authoritative Profile • ISO 27001 Access Governed
          </span>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-[#17202A] hover:bg-[#2C3E50] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
          >
            Close Profile
          </button>
        </div>
      </div>
    </div>
  );
};
