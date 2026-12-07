import React, { useState, useEffect, useMemo } from 'react';
import { 
  Plus, Check, ArrowRight, Clock, AlertTriangle, AlertCircle, 
  ChevronRight, MoreVertical, RefreshCw, Search, Phone, ExternalLink
} from 'lucide-react';
import { apiClient, DashboardOverviewResponse } from '../../services/apiClient';
import { useAuth } from '../../context/AuthContext';
import { TodayEarningsAndTargetCards } from '../dashboard/TodayEarningsAndTargetCards';
import { ActiveChallengeBanner } from '../challenges/ActiveChallengeBanner';
import { getISTGreeting } from '../../utils/dateUtils';

interface CallerHomeViewProps {
  onNavigate: (route: string) => void;
  onSelectApplication: (id: string) => void;
  onOpenQuickAdd: () => void;
}

export const CallerHomeView: React.FC<CallerHomeViewProps> = ({
  onNavigate,
  onSelectApplication,
  onOpenQuickAdd,
}) => {
  const { user } = useAuth();
  const [dashboardData, setDashboardData] = useState<DashboardOverviewResponse | null>(null);
  const [applications, setApplications] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filter chips: All · Waiting · In progress · Seat paid · Enrolled · Cancelled
  const [activeChip, setActiveChip] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeMenuId, setActiveMenuId] = useState<string | number | null>(null);

  const fetchCallerData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [dash, apps] = await Promise.all([
        apiClient.getDashboardOverview(),
        apiClient.listApplications(),
      ]);
      setDashboardData(dash);
      setApplications(apps || []);
    } catch (err: any) {
      console.error('Failed to load caller data:', err);
      setError(err.message || 'Unable to load caller home data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCallerData();
  }, []);

  // Filtered applications list
  const filteredApps = useMemo(() => {
    let list = applications;

    if (activeChip === 'WAITING') {
      list = list.filter((a) => a.review_status === 'PENDING_REVIEW');
    } else if (activeChip === 'IN_PROGRESS') {
      list = list.filter((a) => a.review_status === 'APPROVED' && !a.is_cancelled && !a.current_stage?.toLowerCase().includes('final') && !a.current_stage?.toLowerCase().includes('enrolled'));
    } else if (activeChip === 'SEAT_PAID') {
      list = list.filter((a) => a.current_stage?.toLowerCase().includes('seat') || a.current_stage?.toLowerCase().includes('initial'));
    } else if (activeChip === 'ENROLLED') {
      list = list.filter((a) => a.current_stage?.toLowerCase().includes('final') || a.current_stage?.toLowerCase().includes('enrolled'));
    } else if (activeChip === 'CANCELLED') {
      list = list.filter((a) => a.is_cancelled || a.lifecycle_status === 'CANCELLED');
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (a) =>
          (a.student_name && a.student_name.toLowerCase().includes(q)) ||
          (a.app_no && a.app_no.toLowerCase().includes(q)) ||
          (a.college_name && a.college_name.toLowerCase().includes(q))
      );
    }

    return list;
  }, [applications, activeChip, searchQuery]);

  if (loading && !dashboardData) {
    return (
      <div className="space-y-4 font-sans animate-pulse max-w-xl mx-auto">
        <div className="h-32 bg-[#13283A] rounded-2xl" />
        <div className="grid grid-cols-2 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-[#E3E5E0] rounded-[10px]" />
          ))}
        </div>
      </div>
    );
  }

  if (error && !dashboardData) {
    return (
      <div className="bg-white border border-[#E3E5E0] rounded-[10px] p-8 text-center max-w-sm mx-auto my-12 space-y-3 font-sans">
        <AlertCircle className="w-8 h-8 text-[#A8271F] mx-auto" />
        <h2 className="text-sm font-bold text-[#17202A]">Unable to load data</h2>
        <p className="text-xs text-[#5C6670]">{error}</p>
        <button
          onClick={fetchCallerData}
          className="px-4 py-2 bg-[#13283A] text-white text-xs font-semibold rounded-md hover:bg-[#1F3A56] transition-colors cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const cards = dashboardData?.cards || [];

  return (
    <div className="space-y-5 font-sans text-[#17202A] pb-16 w-full max-w-[1920px] mx-auto text-left">
      {/* ------------------------------------------------------------- */}
      {/* 1. Navy Header (Greeting, [Name] + context)                    */}
      {/* ------------------------------------------------------------- */}
      <div className="bg-[#13283A] text-white p-5 rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.04)] space-y-3">
        <div className="flex items-start justify-between">
          <div>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#1F3A56] text-white uppercase tracking-wider">
              Telecaller Operations
            </span>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white mt-1">
              {getISTGreeting()}, {user.name}
            </h1>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              {dashboardData?.scope_subtitle || 'Hyderabad · NIAT Admissions Team'}
            </p>
          </div>

          <button
            onClick={onOpenQuickAdd}
            className="px-3.5 py-2 bg-[#C98A24] hover:bg-[#C98A24]/90 text-white text-xs font-bold rounded-lg shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>+ Add student</span>
          </button>
        </div>

        {/* Quick action strip for mobile */}
        <div className="flex items-center gap-2 pt-2 border-t border-white/10 text-xs">
          <button
            onClick={() => onNavigate('/caller/referrals')}
            className="text-[#D1D5DB] hover:text-white font-medium flex items-center gap-1 cursor-pointer"
          >
            <span>My students ({applications.length})</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <span className="text-white/20">·</span>
          <button
            onClick={() => onNavigate('/caller/earnings')}
            className="text-[#C98A24] hover:underline font-bold flex items-center gap-1 cursor-pointer"
          >
            <span>My earnings</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 1.25 Active Challenge Countdown & Progress Banner            */}
      {/* ------------------------------------------------------------- */}
      <ActiveChallengeBanner onNavigateToChallenges={() => onNavigate('/challenges')} />

      {/* ------------------------------------------------------------- */}
      {/* 1.5 Today's Earnings and Admission Target Section            */}
      {/* ------------------------------------------------------------- */}
      <TodayEarningsAndTargetCards
        onNavigateEarnings={() => onNavigate('/caller/earnings')}
        onNavigateTargets={() => onNavigate('/caller/referrals')}
        userRole="CALLER"
      />

      {/* ------------------------------------------------------------- */}
      {/* 2. Amber Notice Banner (if follow-ups needed)                */}
      {/* ------------------------------------------------------------- */}
      {dashboardData?.needs_attention && dashboardData.needs_attention.length > 0 && (
        <div className="p-3.5 bg-[#FBF1E1] border border-[#9A5B00]/20 rounded-xl flex items-start justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-[#9A5B00] shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-[#17202A] block">
                {dashboardData.needs_attention[0].what}
              </span>
              <span className="text-[11px] text-[#5C6670] mt-0.5 block">
                {dashboardData.needs_attention[0].detail}
              </span>
            </div>
          </div>
          <button
            onClick={() => onNavigate(dashboardData.needs_attention[0].action_route)}
            className="text-xs font-bold text-[#9A5B00] hover:underline shrink-0 cursor-pointer pt-0.5"
          >
            {dashboardData.needs_attention[0].action_label} →
          </button>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 3. 4 Number Cards: Students · Admissions · Waiting · Earned   */}
      {/* ------------------------------------------------------------- */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((card) => {
          const isGold = card.id === 'incentives_earned';
          const isAmber = card.change_type === 'amber';

          return (
            <div
              key={card.id}
              onClick={() => {
                if (card.id === 'incentives_earned') onNavigate('/caller/earnings');
                else onNavigate('/caller/referrals');
              }}
              className="bg-white border border-[#E3E5E0] rounded-[10px] p-4 shadow-[0_1px_3px_rgba(0,0,0,0.04)] flex flex-col justify-between hover:border-[#13283A]/30 transition-colors cursor-pointer"
            >
              <div>
                <span className="text-xs font-medium text-[#5C6670]">{card.label}</span>
                <div
                  className={`text-2xl font-bold tracking-tight my-1 tabular-nums ${
                    isGold ? 'text-[#C98A24]' : 'text-[#17202A]'
                  }`}
                >
                  {card.value ?? '—'}
                </div>
              </div>

              <div>
                <span
                  className={`text-[11px] font-semibold block ${
                    isGold
                      ? 'text-[#C98A24]'
                      : isAmber
                      ? 'text-[#9A5B00]'
                      : 'text-[#1E7344]'
                  }`}
                >
                  {card.change_vs_last_month}
                </span>
                <span className="text-[11px] text-[#5C6670] truncate block mt-0.5">
                  {card.note}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 4. Filter Chips: All · Waiting · In prog · Seat · Enrolled    */}
      {/* ------------------------------------------------------------- */}
      <div className="space-y-3 pt-2">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#17202A]">My students</h2>
          <span className="text-xs text-[#5C6670] tabular-nums">
            Showing {filteredApps.length} of {applications.length}
          </span>
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#5C6670]" />
          <input
            type="text"
            placeholder="Search by student name or App ID..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-[#E3E5E0] rounded-lg text-[#17202A] placeholder-[#5C6670] focus:outline-hidden focus:border-[#13283A] transition-colors shadow-2xs"
          />
        </div>

        {/* Scrollable Filter Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs no-scrollbar">
          {[
            { id: 'ALL', label: 'All' },
            { id: 'WAITING', label: 'Waiting approval' },
            { id: 'IN_PROGRESS', label: 'In progress' },
            { id: 'SEAT_PAID', label: 'Seat paid' },
            { id: 'ENROLLED', label: 'Enrolled' },
            { id: 'CANCELLED', label: 'Cancelled' },
          ].map((chip) => (
            <button
              key={chip.id}
              onClick={() => setActiveChip(chip.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                activeChip === chip.id
                  ? 'bg-[#13283A] text-white shadow-xs'
                  : 'bg-white border border-[#E3E5E0] text-[#5C6670] hover:text-[#17202A]'
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 5. Student Cards List (Responsive Enterprise Grid)            */}
      {/* ------------------------------------------------------------- */}
      <div>
        {filteredApps.length === 0 ? (
          <div className="bg-white border border-[#E3E5E0] rounded-[10px] p-10 text-center space-y-2">
            <Check className="w-8 h-8 text-[#1E7344] mx-auto" />
            <div className="text-xs font-bold text-[#17202A]">No students found</div>
            <p className="text-[11px] text-[#5C6670]">
              No applications match the selected filter chips or search criteria.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredApps.slice(0, 30).map((app) => {
              const isWaiting = app.review_status === 'PENDING_REVIEW';
              const isCancelled = app.is_cancelled || app.lifecycle_status === 'CANCELLED';

              return (
                <div
                  key={app.id}
                  onClick={() => onSelectApplication(String(app.id))}
                  className="p-4 bg-white border border-[#E3E5E0] hover:border-[#13283A]/30 rounded-xl shadow-[0_1px_3px_rgba(0,0,0,0.04)] transition-all cursor-pointer space-y-3"
                >
                {/* Top: Student name + App ID + Menu */}
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-bold text-[#5C6670]">
                        {app.app_no}
                      </span>
                      {isWaiting && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#FBF1E1] text-[#9A5B00]">
                          Pending review
                        </span>
                      )}
                      {isCancelled && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#FBEBEA] text-[#A8271F]">
                          Cancelled
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-[#17202A] mt-1">
                      {app.student_name}
                    </h3>
                    <div className="text-xs text-[#5C6670] mt-0.5">
                      {app.college_name} · {app.course_name || 'Course'}
                    </div>
                  </div>

                  <div className="relative">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveMenuId(activeMenuId === app.id ? null : app.id);
                      }}
                      className="p-1 rounded-md text-[#5C6670] hover:text-[#17202A] hover:bg-[#F3F4F1] cursor-pointer"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>

                    {activeMenuId === app.id && (
                      <div className="absolute right-0 top-7 z-20 w-44 bg-white border border-[#E3E5E0] rounded-lg shadow-lg py-1 text-xs">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveMenuId(null);
                            onSelectApplication(String(app.id));
                          }}
                          className="w-full px-3 py-1.5 text-left text-[#17202A] hover:bg-[#F3F4F1] font-medium"
                        >
                          See details
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveMenuId(null);
                            onSelectApplication(String(app.id));
                          }}
                          className="w-full px-3 py-1.5 text-left text-[#A8271F] hover:bg-[#F3F4F1] font-medium"
                        >
                          Report cancellation
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveMenuId(null);
                            onSelectApplication(String(app.id));
                          }}
                          className="w-full px-3 py-1.5 text-left text-[#13283A] hover:bg-[#F3F4F1] font-medium"
                        >
                          Request change
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Middle: Stage & Progress */}
                <div className="pt-2 border-t border-[#EFEFEA] flex items-center justify-between text-xs">
                  <div>
                    <span className="text-[#5C6670] text-[11px] block">Current stage</span>
                    <span className="font-semibold text-[#17202A] mt-0.5 block">
                      {app.current_stage || 'Application submitted'}
                    </span>
                  </div>

                  {/* Main Action Button */}
                  <div>
                    {isWaiting ? (
                      <span className="px-3 py-1.5 bg-[#F3F4F1] text-[#5C6670] text-xs font-semibold rounded-md border border-[#E3E5E0] inline-block">
                        Waiting for approval
                      </span>
                    ) : (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectApplication(String(app.id));
                        }}
                        className="px-3 py-1.5 bg-[#13283A] hover:bg-[#1F3A56] text-white text-xs font-semibold rounded-md transition-colors cursor-pointer"
                      >
                        Update stage →
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          </div>
        )}
      </div>
    </div>
  );
};
