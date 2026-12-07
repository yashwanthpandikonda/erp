import React, { useState, useEffect } from 'react';
import { 
  Target, X, Check, AlertCircle, Loader2, History, 
  Calendar, Award, UserCheck, Shield 
} from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import { useAuth } from '../../context/AuthContext';

export interface EditAdmissionTargetModalProps {
  isOpen: boolean;
  onClose: () => void;
  preselectedUserId?: number | string | null;
  onTargetUpdated?: () => void;
}

export const EditAdmissionTargetModal: React.FC<EditAdmissionTargetModalProps> = ({
  isOpen,
  onClose,
  preselectedUserId,
  onTargetUpdated,
}) => {
  const { user } = useAuth();
  const [loading, setLoading] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [selectedUserId, setSelectedUserId] = useState<number | null>(
    preselectedUserId ? Number(preselectedUserId) : null
  );
  const [employeeInfo, setEmployeeInfo] = useState<{
    user_name: string;
    employee_code: string;
  } | null>(null);

  // String state allows complete clearing, Backspace, Ctrl+A, and replacement typing
  const [dailyTarget, setDailyTarget] = useState<string>('0');
  const [weeklyTarget, setWeeklyTarget] = useState<string>('0');
  const [monthlyTarget, setMonthlyTarget] = useState<string>('0');
  const [changeReason, setChangeReason] = useState<string>('Performance review & target adjustment');

  const [historyList, setHistoryList] = useState<any[]>([]);

  useEffect(() => {
    if (preselectedUserId) {
      setSelectedUserId(Number(preselectedUserId));
    }
  }, [preselectedUserId]);

  const loadUserData = async (uid: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.getUserAdmissionTargets(uid);
      setEmployeeInfo({
        user_name: res.user_name,
        employee_code: res.employee_code,
      });
      setDailyTarget(String(res.daily_target ?? 0));
      setWeeklyTarget(String(res.weekly_target ?? 0));
      setMonthlyTarget(String(res.monthly_target ?? 0));

      // Fetch audit history
      try {
        const hist = await apiClient.getTargetHistory({ entity_id: uid, target_type: 'INDIVIDUAL' });
        setHistoryList(hist || []);
      } catch (_) {
        setHistoryList([]);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load employee targets.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && selectedUserId) {
      loadUserData(selectedUserId);
      setSuccessMsg(null);
      setError(null);
    }
  }, [isOpen, selectedUserId]);

  if (!isOpen) return null;

  // Input change handler permitting empty state during typing and digits only
  const handleInputChange = (setter: React.Dispatch<React.SetStateAction<string>>) => (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const val = e.target.value;
    // Allow empty string (when user backspaces or clears) or digits only
    if (val === '' || /^\d+$/.test(val)) {
      setter(val);
      setError(null);
    }
  };

  const validateTarget = (val: string, label: string): number | null => {
    const trimmed = val.trim();
    if (trimmed === '') {
      setError(`Please enter a valid ${label} target (0 or greater). Field cannot be left blank.`);
      return null;
    }
    if (!/^\d+$/.test(trimmed)) {
      setError(`${label} target must be a non-negative whole number without decimals or symbols.`);
      return null;
    }
    const num = parseInt(trimmed, 10);
    if (isNaN(num) || num < 0) {
      setError(`${label} target must be 0 or greater.`);
      return null;
    }
    return num;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserId) {
      setError('Please select an employee.');
      return;
    }

    const dVal = validateTarget(dailyTarget, 'Daily');
    if (dVal === null) return;

    const wVal = validateTarget(weeklyTarget, 'Weekly');
    if (wVal === null) return;

    const mVal = validateTarget(monthlyTarget, 'Monthly');
    if (mVal === null) return;

    setSaving(true);
    setError(null);
    setSuccessMsg(null);

    try {
      await apiClient.updateUserAdmissionTargets(selectedUserId, {
        daily_target: dVal,
        weekly_target: wVal,
        monthly_target: mVal,
        change_reason: changeReason.trim() || 'Target allocation update',
      });

      setSuccessMsg('Admission targets updated successfully and recorded in audit history.');
      if (onTargetUpdated) {
        onTargetUpdated();
      }
      setTimeout(() => {
        onClose();
      }, 1000);
    } catch (err: any) {
      setError(err.message || 'Failed to update admission targets.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl border border-[#D5D9DC] w-full max-w-xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E5E9EC] bg-gradient-to-r from-[#17202A] to-[#1E3048] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-500/20 border border-blue-400/30 flex items-center justify-center">
              <Target className="w-5 h-5 text-blue-300" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white tracking-tight">
                Edit Admission Targets
              </h2>
              <p className="text-xs text-blue-200/80">
                {employeeInfo
                  ? `${employeeInfo.user_name} (${employeeInfo.employee_code})`
                  : 'Configure Individual Daily, Weekly & Monthly Targets'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-5">
          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-[#5C6670]">
              <Loader2 className="w-7 h-7 animate-spin text-[#005B94]" />
              <span className="text-xs">Loading target configuration...</span>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Target Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Daily */}
                <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-[#1E293B]">
                    <span>Daily Target</span>
                    <span className="text-[10px] uppercase tracking-wider text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded font-bold">Day</span>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={dailyTarget}
                    onChange={handleInputChange(setDailyTarget)}
                    placeholder="0"
                    className="w-full px-3 py-2 text-base font-bold text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all text-center"
                  />
                  <p className="text-[10px] text-[#64748B] text-center">Admissions per day</p>
                </div>

                {/* Weekly */}
                <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-[#1E293B]">
                    <span>Weekly Target</span>
                    <span className="text-[10px] uppercase tracking-wider text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded font-bold">Week</span>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={weeklyTarget}
                    onChange={handleInputChange(setWeeklyTarget)}
                    placeholder="0"
                    className="w-full px-3 py-2 text-base font-bold text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all text-center"
                  />
                  <p className="text-[10px] text-[#64748B] text-center">Admissions per week</p>
                </div>

                {/* Monthly */}
                <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-[#1E293B]">
                    <span>Monthly Target</span>
                    <span className="text-[10px] uppercase tracking-wider text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded font-bold">Month</span>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={monthlyTarget}
                    onChange={handleInputChange(setMonthlyTarget)}
                    placeholder="0"
                    className="w-full px-3 py-2 text-base font-bold text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all text-center"
                  />
                  <p className="text-[10px] text-[#64748B] text-center">Admissions per month</p>
                </div>
              </div>

              {/* Change Reason */}
              <div>
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                  Revision Reason / Audit Note
                </label>
                <input
                  type="text"
                  required
                  value={changeReason}
                  onChange={(e) => setChangeReason(e.target.value)}
                  placeholder="e.g. Monthly performance realignment or Q2 ramp"
                  className="w-full px-3 py-2 text-xs text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                />
              </div>

              {/* Recent History */}
              {historyList.length > 0 && (
                <div className="pt-2 border-t border-[#E2E8F0]">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#475569] mb-2">
                    <History className="w-3.5 h-3.5 text-[#64748B]" />
                    <span>Recent Target Modification History</span>
                  </div>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                    {historyList.slice(0, 5).map((h) => (
                      <div
                        key={h.id}
                        className="p-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[11px] flex items-center justify-between"
                      >
                        <div>
                          <span className="font-semibold text-[#1E293B]">
                            {h.period_type}: {h.old_target !== null ? `${h.old_target} → ` : ''}{h.new_target}
                          </span>
                          <span className="text-[#64748B] block text-[10px]">
                            By {h.changed_by_name} • {h.change_reason || 'Revision'}
                          </span>
                        </div>
                        <span className="text-[10px] text-[#94A3B8]">
                          {h.created_at ? new Date(h.created_at).toLocaleDateString('en-IN') : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Buttons */}
              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-semibold text-[#64748B] hover:text-[#1E293B] hover:bg-[#F1F5F9] rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#005B94] hover:bg-[#004775] disabled:opacity-50 rounded-xl shadow-xs transition-all cursor-pointer"
                >
                  {saving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving Targets...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Save Admission Targets</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
