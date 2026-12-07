import React, { useState, useEffect } from 'react';
import { IndianRupee, Target, Award, TrendingUp, Calendar, Loader2 } from 'lucide-react';
import { apiClient } from '../../services/apiClient';

interface TodayEarningsAndTargetCardsProps {
  onNavigateEarnings?: () => void;
  onNavigateTargets?: () => void;
  userRole?: string;
}

export const TodayEarningsAndTargetCards: React.FC<TodayEarningsAndTargetCardsProps> = ({
  onNavigateEarnings,
  onNavigateTargets,
  userRole,
}) => {
  const isExcludedRole = userRole === 'SUPER_ADMIN' || userRole === 'BRANCH_ADMIN';
  const [periodType, setPeriodType] = useState<'DAILY' | 'WEEKLY' | 'MONTHLY'>('MONTHLY');
  const [data, setData] = useState<{
    todays_earnings: { amount: number; currency: string; qualifying_admissions: number; label: string };
    admission_target: { target: number; configured: boolean; completed: number; remaining: number; percentage: number; period_type: string; label: string };
  } | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const fetchSummary = async (period: 'DAILY' | 'WEEKLY' | 'MONTHLY') => {
    try {
      const res = await apiClient.getTargetSummary(period);
      if (res && res.todays_earnings) {
        setData(res);
      }
    } catch (err) {
      console.error('Failed to load target summary:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isExcludedRole) return;
    fetchSummary(periodType);
  }, [periodType, isExcludedRole]);

  if (isExcludedRole) {
    return null;
  }

  const earnings = data?.todays_earnings || {
    amount: 0,
    currency: 'INR',
    qualifying_admissions: 0,
    label: "Today's Earning",
  };

  const target = data?.admission_target || {
    target: 0,
    configured: false,
    completed: 0,
    remaining: 0,
    percentage: 0,
    period_type: periodType,
    label: `${periodType.charAt(0) + periodType.slice(1).toLowerCase()} Target`,
  };

  const formattedAmount = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(earnings.amount);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {/* ------------------------------------------------------------- */}
      {/* Card A: Today's Earning in INR                                */}
      {/* ------------------------------------------------------------- */}
      <div 
        onClick={onNavigateEarnings}
        className="bg-white border border-[#E3E5E0] hover:border-[#C98A24]/50 rounded-2xl p-5 shadow-[0_1px_3px_rgba(0,0,0,0.04)] transition-all cursor-pointer relative overflow-hidden group flex flex-col justify-between"
      >
        <div className="flex items-start justify-between">
          <div className="space-y-1">
            <span className="text-xs font-semibold text-[#5C6670] uppercase tracking-wider block">
              {earnings.label || "Today's Earning"}
            </span>
            <div className="text-3xl font-extrabold text-[#C98A24] tracking-tight tabular-nums mt-1">
              {loading ? (
                <span className="inline-block w-28 h-8 bg-[#F3F4F1] animate-pulse rounded-md" />
              ) : (
                formattedAmount
              )}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#FBF1E1] text-[#C98A24] flex items-center justify-center shrink-0 shadow-2xs group-hover:scale-105 transition-transform">
            <Award className="w-5 h-5" />
          </div>
        </div>

        <div className="pt-4 border-t border-[#F3F4F1] flex items-center justify-between text-xs mt-4">
          <span className="text-[#5C6670] font-medium flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#1E7344]" />
            <span>{earnings.qualifying_admissions} qualifying admission{earnings.qualifying_admissions === 1 ? '' : 's'} today (IST)</span>
          </span>
          {onNavigateEarnings && (
            <span className="text-[#1F3A56] font-bold group-hover:underline">
              View breakdown →
            </span>
          )}
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* Card B: Admission Target & Progress Bar                       */}
      {/* ------------------------------------------------------------- */}
      <div 
        onClick={onNavigateTargets}
        className="bg-white border border-[#E3E5E0] hover:border-[#1F3A56]/50 rounded-2xl p-5 shadow-[0_1px_3px_rgba(0,0,0,0.04)] transition-all cursor-pointer relative overflow-hidden group flex flex-col justify-between"
      >
        <div className="flex items-start justify-between">
          <div className="space-y-1 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[#5C6670] uppercase tracking-wider block">
                Admission Target
              </span>
              <div 
                onClick={(e) => e.stopPropagation()} 
                className="inline-flex rounded-lg bg-[#F3F4F1] p-0.5 text-[10px] font-semibold border border-[#E3E5E0]"
              >
                {(['DAILY', 'WEEKLY', 'MONTHLY'] as const).map((p) => (
                  <button
                    key={p}
                    onClick={() => setPeriodType(p)}
                    className={`px-2 py-0.5 rounded-md transition-colors ${
                      periodType === p ? 'bg-white text-[#17202A] shadow-2xs font-bold' : 'text-[#5C6670] hover:text-[#17202A]'
                    }`}
                  >
                    {p === 'DAILY' ? 'Day' : p === 'WEEKLY' ? 'Week' : 'Month'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-3xl font-extrabold text-[#17202A] tracking-tight tabular-nums">
                {target.completed}
              </span>
              <span className="text-sm font-semibold text-[#5C6670]">
                {target.configured ? `/ ${target.target} completed` : 'Target not configured'}
              </span>
            </div>
          </div>

          <div className="w-10 h-10 rounded-xl bg-[#E7F3EC] text-[#1E7344] flex items-center justify-center shrink-0 shadow-2xs group-hover:scale-105 transition-transform">
            <Target className="w-5 h-5" />
          </div>
        </div>

        {/* Do not imply a target or progress when no approved target is configured. */}
        {target.configured && target.target > 0 && <div className="space-y-2 mt-4 pt-2">
          <div className="w-full bg-[#E3E5E0] h-2.5 rounded-full overflow-hidden">
            <div 
              className="bg-[#1E7344] h-full transition-all duration-500 rounded-full" 
              style={{ width: `${Math.min(100, Math.max(3, target.percentage))}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-xs text-[#5C6670] pt-1">
            <span>
              <strong>{target.remaining}</strong> more needed to hit target
            </span>
            <span className="font-bold text-[#1E7344] tabular-nums">
              {target.percentage}%
            </span>
          </div>
        </div>}
      </div>
    </div>
  );
};
