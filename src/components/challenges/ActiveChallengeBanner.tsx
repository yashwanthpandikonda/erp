import React, { useState, useEffect } from 'react';
import { Flame, Clock, IndianRupee, Target, ChevronRight, CheckCircle2 } from 'lucide-react';
import { apiClient } from '../../services/apiClient';

interface SingleChallengeCardProps {
  challenge: any;
  onNavigateToChallenges?: () => void;
}

const SingleChallengeCard: React.FC<SingleChallengeCardProps> = ({
  challenge,
  onNavigateToChallenges,
}) => {
  const [remainingSeconds, setRemainingSeconds] = useState<number>(() => {
    if (challenge.end_time) {
      const diff = Math.floor((new Date(challenge.end_time).getTime() - Date.now()) / 1000);
      return Math.max(0, diff);
    }
    return challenge.time_remaining_seconds || 0;
  });

  useEffect(() => {
    if (remainingSeconds <= 0) return;
    const timer = setInterval(() => {
      setRemainingSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [remainingSeconds]);

  const hours = Math.floor(remainingSeconds / 3600);
  const minutes = Math.floor((remainingSeconds % 3600) / 60);
  const seconds = remainingSeconds % 60;
  const timeString = `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;

  const isCompleted = challenge.is_completed;
  const progressPct = challenge.progress_percentage || 0;

  return (
    <div className="bg-white rounded-2xl border border-amber-300/80 shadow-xs hover:shadow-md transition-all p-4 flex flex-col justify-between gap-3 relative overflow-hidden bg-gradient-to-br from-amber-50/40 via-white to-white">
      {/* Top Tag & Title */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-900 text-[10px] font-bold border border-amber-300">
            <Flame className="w-3 h-3 text-amber-600 fill-amber-500 animate-pulse" />
            Active Sprint
          </span>
          <span className="text-[11px] font-bold text-amber-900 font-mono">
            ₹{challenge.reward_amount?.toLocaleString('en-IN')}
          </span>
        </div>

        <h3 className="text-sm font-bold text-[#0F172A] tracking-tight uppercase line-clamp-1">
          {challenge.title}
        </h3>
        <p className="text-[11px] text-[#64748B] mt-0.5">
          Created by: <strong className="text-[#334155]">{challenge.creator_name || 'Admin'}</strong>
        </p>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="p-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
          <span className="text-[10px] text-[#64748B] block font-medium">Target</span>
          <span className="font-bold text-[#0F172A] text-xs mt-0.5 block">
            {challenge.required_admissions} Admissions
          </span>
        </div>
        <div className="p-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
          <span className="text-[10px] text-[#64748B] block font-medium">Progress</span>
          <span className="font-bold text-[#0F172A] text-xs mt-0.5 block font-mono">
            {challenge.completed_admissions} / {challenge.required_admissions}
          </span>
        </div>
      </div>

      {/* Progress Bar */}
      <div>
        <div className="w-full bg-[#E2E8F0] h-2 rounded-full overflow-hidden">
          <div
            className="bg-gradient-to-r from-amber-500 to-orange-500 h-full rounded-full transition-all duration-500"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[10px] text-[#64748B] mt-1 font-medium">
          <span>{isCompleted ? 'Target Achieved!' : `${challenge.remaining_admissions || 0} remaining`}</span>
          <span className="flex items-center gap-1 font-mono font-bold text-amber-900">
            <Clock className="w-3 h-3 text-amber-600" />
            {remainingSeconds > 0 ? timeString : 'Ended'}
          </span>
        </div>
      </div>

      {/* Action Footer */}
      <div className="pt-2 border-t border-[#F1F5F9] flex items-center justify-between">
        <span className="text-[10px] font-semibold text-[#64748B]">
          Reward: <strong className="text-amber-800 font-bold">₹{challenge.reward_amount?.toLocaleString('en-IN')}</strong>
        </span>
        {onNavigateToChallenges && (
          <button
            onClick={onNavigateToChallenges}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-[#005B94] hover:bg-blue-50 border border-blue-200 rounded-lg transition-colors cursor-pointer"
          >
            <span>View Challenge</span>
            <ChevronRight className="w-3 h-3" />
          </button>
        )}
      </div>
    </div>
  );
};

export interface ActiveChallengeBannerProps {
  onNavigateToChallenges?: () => void;
}

export const ActiveChallengeBanner: React.FC<ActiveChallengeBannerProps> = ({
  onNavigateToChallenges,
}) => {
  const [challenges, setChallenges] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let mounted = true;
    const fetchActive = async () => {
      try {
        const res = await apiClient.getActiveMyChallenge();
        if (mounted && res && res.has_active_challenge) {
          const list = res.active_challenges && res.active_challenges.length > 0
            ? res.active_challenges
            : res.challenge ? [res.challenge] : [];
          setChallenges(list);
        } else if (mounted) {
          setChallenges([]);
        }
      } catch (err) {
        // Silently skip
      } finally {
        if (mounted) setLoading(false);
      }
    };

    fetchActive();
    return () => {
      mounted = false;
    };
  }, []);

  if (loading || challenges.length === 0) return null;

  return (
    <div className="animate-in fade-in duration-200">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {challenges.map((c) => (
          <SingleChallengeCard
            key={c.id}
            challenge={c}
            onNavigateToChallenges={onNavigateToChallenges}
          />
        ))}
      </div>
    </div>
  );
};
