import React, { useCallback, useState, useEffect } from 'react';
import { 
  Users, Clock, AlertTriangle, Plus, Eye, 
  CheckCircle2, ArrowRight, ShieldCheck, GraduationCap, 
  TrendingUp, Calendar, AlertCircle, ChevronRight, RefreshCw, Search
} from 'lucide-react';
import { apiClient, DashboardOverviewResponse } from '../../services/apiClient';
import { useAuth } from '../../context/AuthContext';
import { TodayEarningsAndTargetCards } from './TodayEarningsAndTargetCards';
import { ActiveChallengeBanner } from '../challenges/ActiveChallengeBanner';
import { getISTGreeting } from '../../utils/dateUtils';
import { reportingPeriodLabel } from '../../utils/reportingPeriods';

interface TLDashboardProps {
  onNavigate: (route: string) => void;
  onSelectApplication: (id: string) => void;
  onOpenQuickAdd: () => void;
}

export const TLDashboard: React.FC<TLDashboardProps> = ({
  onNavigate,
  onSelectApplication,
  onOpenQuickAdd,
}) => {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showAllBreakdownBars, setShowAllBreakdownBars] = useState<boolean>(false);
  const [showAllCallers, setShowAllCallers] = useState<boolean>(false);
  const [showAllRanking, setShowAllRanking] = useState<boolean>(false);

  const fetchTLDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.getDashboardOverview({ period });
      setData(res);
    } catch (err: any) {
      console.error('Failed to load TL dashboard:', err);
      setError(err.message || 'Unable to load team dashboard.');
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    fetchTLDashboard();
  }, [fetchTLDashboard]);

  const filteredCallers = (data?.main_table?.rows || []).filter((c) => {
    if (!searchQuery.trim()) return true;
    return c.name.toLowerCase().includes(searchQuery.toLowerCase().trim());
  });

  if (loading && !data) {
    return (
      <div className="space-y-4 font-sans animate-pulse">
        <div className="h-28 bg-[#13283A] rounded-xl p-6" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-[#E3E5E0] rounded-[10px]" />
          ))}
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-white border border-[#E3E5E0] rounded-[10px] p-8 text-center max-w-md mx-auto my-12 space-y-3 font-sans">
        <AlertCircle className="w-8 h-8 text-[#A8271F] mx-auto" />
        <h2 className="text-sm font-bold text-[#17202A]">Unable to load team overview</h2>
        <p className="text-xs text-[#5C6670]">{error}</p>
        <button
          onClick={fetchTLDashboard}
          className="px-4 py-2 bg-[#13283A] text-white text-xs font-semibold rounded-md hover:bg-[#1F3A56] transition-colors cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const { cards, monthly_trend, breakdown_bars, main_table, needs_attention, ranking } = data!;

  return (
    <div className="space-y-4 sm:space-y-5 font-sans text-[#17202A] pb-12">
      {/* ------------------------------------------------------------- */}
      {/* 1. Navy Header (Good morning, [Name] + [Team] team · N callers)*/}
      {/* ------------------------------------------------------------- */}
      <div className="bg-[#13283A] text-white p-5 sm:p-6 rounded-xl shadow-[0_1px_3px_rgba(0,0,0,0.04)] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#1F3A56] text-white uppercase tracking-wider">
              Team Leader
            </span>
            <span className="text-xs text-[#D1D5DB]">
              {user.branchName || 'Regional Branch'}
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white mt-1">
            {getISTGreeting()}, {user.name}
          </h1>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            {data?.scope_subtitle || 'Team overview · strictly counts only'}
          </p>
        </div>

        {/* Top Controls & Period */}
        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="px-3 py-1.5 text-xs bg-[#1F3A56] border border-white/10 rounded-md text-white font-medium focus:outline-hidden cursor-pointer"
          >
            {['ALL', 'THIS_MONTH', 'LAST_MONTH', 'THIS_YEAR', ...((data?.periods_available || []).filter(
              (value) => /^\d{4}-\d{2}$/.test(value)
                && value !== data?.periods_available?.[1]
                && value !== data?.periods_available?.[2],
            ))].map((value) => (
              <option key={value} value={value}>{reportingPeriodLabel(value)}</option>
            ))}
          </select>

          <button
            onClick={() => onNavigate('/approvals')}
            className="px-3.5 py-1.5 bg-[#C98A24] hover:bg-[#C98A24]/90 text-white text-xs font-bold rounded-md shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Review queue</span>
          </button>

          <button
            onClick={onOpenQuickAdd}
            className="px-3.5 py-1.5 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded-md transition-colors cursor-pointer flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add referral</span>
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
        onNavigateTargets={() => onNavigate('/applications')}
        userRole="TEAM_LEADER"
      />

      {/* ------------------------------------------------------------- */}
      {/* 2. 2x2 Number Cards: Waiting on me · Team apps · Team adm · Can */}
      {/* ------------------------------------------------------------- */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {cards?.map((card) => {
          const isAmber = card.change_type === 'amber';
          const isGood = card.change_type === 'positive';
          const isBad = card.change_type === 'negative';

          return (
            <div
              key={card.id}
              onClick={() => {
                if (card.id === 'waiting_on_me') onNavigate('/approvals');
                else if (card.id === 'applications' || card.id === 'admissions') onNavigate('/applications');
              }}
              className="bg-white border border-[#E3E5E0] rounded-[10px] p-4 shadow-[0_1px_3px_rgba(0,0,0,0.04)] flex flex-col justify-between hover:border-[#13283A]/30 transition-colors cursor-pointer text-left"
            >
              <div>
                <span className="text-xs font-medium text-[#5C6670]">{card.label}</span>
                <div className="text-2xl sm:text-3xl font-bold tracking-tight text-[#17202A] my-1 tabular-nums">
                  {card.value ?? '—'}
                </div>
              </div>

              <div>
                <div
                  className={`text-[11px] font-semibold flex items-center gap-1 ${
                    isAmber
                      ? 'text-[#9A5B00]'
                      : isGood
                      ? 'text-[#1E7344]'
                      : isBad
                      ? 'text-[#A8271F]'
                      : 'text-[#5C6670]'
                  }`}
                >
                  <span>{card.change_vs_last_month}</span>
                </div>
                <div className="text-[11px] text-[#5C6670] mt-0.5 truncate">{card.note}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 3. Visuals: Line Chart & Admissions by Caller Gold Bars       */}
      {/* ------------------------------------------------------------- */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Left: Monthly Trend */}
        <div className="lg:col-span-2 bg-white border border-[#E3E5E0] rounded-[10px] p-4 sm:p-5 shadow-[0_1px_3px_rgba(0,0,0,0.04)] text-left">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-[#17202A]">Team monthly progress</h2>
            <div className="flex items-center gap-3 text-xs text-[#5C6670]">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#13283A]" />
                <span>Applications</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#C98A24]" />
                <span>Admissions</span>
              </span>
            </div>
          </div>

          <div className="w-full h-48 sm:h-52 relative pt-2">
            {monthly_trend && monthly_trend.length > 0 ? (
              <svg viewBox="0 0 540 170" className="w-full h-full overflow-visible">
                <line x1="40" y1="20" x2="520" y2="20" stroke="#EFEFEA" strokeDasharray="3 3" />
                <line x1="40" y1="70" x2="520" y2="70" stroke="#EFEFEA" strokeDasharray="3 3" />
                <line x1="40" y1="120" x2="520" y2="120" stroke="#EFEFEA" strokeDasharray="3 3" />
                <line x1="40" y1="145" x2="520" y2="145" stroke="#E3E5E0" />

                {(() => {
                  const maxVal = Math.max(
                    ...monthly_trend.map((m) => Math.max(m.applications, m.admissions)),
                    5
                  );
                  const xStep = 480 / Math.max(monthly_trend.length - 1, 1);
                  const getY = (v: number) => 145 - (v / maxVal) * 115;

                  const appPoints = monthly_trend.map((m, idx) => ({
                    x: 40 + idx * xStep,
                    y: getY(m.applications),
                    val: m.applications,
                    month: m.month,
                  }));

                  const admPoints = monthly_trend.map((m, idx) => ({
                    x: 40 + idx * xStep,
                    y: getY(m.admissions),
                    val: m.admissions,
                    month: m.month,
                  }));

                  const appPath = appPoints.reduce(
                    (acc, p, idx) => (idx === 0 ? `M ${p.x} ${p.y}` : `${acc} L ${p.x} ${p.y}`),
                    ''
                  );
                  const admPath = admPoints.reduce(
                    (acc, p, idx) => (idx === 0 ? `M ${p.x} ${p.y}` : `${acc} L ${p.x} ${p.y}`),
                    ''
                  );

                  return (
                    <>
                      <path d={appPath} fill="none" stroke="#13283A" strokeWidth="2.5" strokeLinecap="round" />
                      <path d={admPath} fill="none" stroke="#C98A24" strokeWidth="2.5" strokeLinecap="round" />
                      {appPoints.map((p, i) => (
                        <text key={i} x={p.x} y="162" fontSize="10" fill="#5C6670" textAnchor="middle">
                          {p.month}
                        </text>
                      ))}
                    </>
                  );
                })()}
              </svg>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-[#5C6670]">
                No historical records
              </div>
            )}
          </div>
        </div>

        {/* Right: Admissions by Caller Gold Bars */}
        <div className="bg-white border border-[#E3E5E0] rounded-[10px] p-4 sm:p-5 shadow-[0_1px_3px_rgba(0,0,0,0.04)] flex flex-col justify-between text-left">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-[#17202A]">{breakdown_bars?.title || 'Admissions by caller'}</h2>
              {breakdown_bars?.items && breakdown_bars.items.length > 5 && (
                <span className="text-[11px] text-[#5C6670]">
                  {showAllBreakdownBars ? `Showing all ${breakdown_bars.items.length}` : `Showing 5 of ${breakdown_bars.items.length}`}
                </span>
              )}
            </div>
            <div className="space-y-3 pt-1">
              {(showAllBreakdownBars ? breakdown_bars?.items || [] : (breakdown_bars?.items || []).slice(0, 5)).map((item) => (
                <div key={item.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-medium">
                    <span className="text-[#17202A] truncate pr-2">{item.name}</span>
                    <span className="text-[#17202A] font-semibold tabular-nums">{item.count}</span>
                  </div>
                  <div className="h-1.5 w-full bg-[#EFEFEA] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#C98A24] rounded-full transition-all duration-300"
                      style={{ width: `${Math.max(item.percentage, item.count > 0 ? 5 : 0)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {breakdown_bars?.items && breakdown_bars.items.length > 5 && (
              <button
                type="button"
                onClick={() => setShowAllBreakdownBars(!showAllBreakdownBars)}
                className="mt-3.5 text-xs font-semibold text-[#1F3A56] hover:text-[#13283A] flex items-center gap-1 transition-colors cursor-pointer py-1"
              >
                <span>{showAllBreakdownBars ? 'Show Less' : `Show More (${breakdown_bars.items.length - 5} more)`}</span>
                <span className="text-[10px]">{showAllBreakdownBars ? '▲' : '▼'}</span>
              </button>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-[#EFEFEA] space-y-1 text-xs text-[#5C6670]">
            <div>
              Best conversion: <strong className="text-[#17202A]">{breakdown_bars?.best_conversion?.name || '—'} ({breakdown_bars?.best_conversion?.rate || '—'})</strong>
            </div>
            <div>
              Most waiting approvals: <strong className="text-[#17202A]">{breakdown_bars?.most_waiting_approvals?.name || 'None'} ({breakdown_bars?.most_waiting_approvals?.count ?? 0})</strong>
            </div>
          </div>
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 4. Team Callers Table (Counts ONLY, NO MONEY/₹)               */}
      {/* ------------------------------------------------------------- */}
      <div className="bg-white border border-[#E3E5E0] rounded-[10px] shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden text-left">
        <div className="p-4 sm:px-5 sm:py-3.5 border-b border-[#E3E5E0] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#17202A]">{main_table?.title || 'Team callers'}</h2>
            <p className="text-[11px] text-[#5C6670]">Operational volume and conversion metrics (strictly counts)</p>
          </div>
          <div className="relative w-44">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#5C6670]" />
            <input
              type="text"
              placeholder="Search caller..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-7 pr-2.5 py-1 text-xs bg-[#F3F4F1] border border-[#E3E5E0] rounded-md text-[#17202A] focus:outline-hidden"
            />
          </div>
        </div>

        {/* Laptop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#F3F4F1] border-b border-[#E3E5E0] text-[#5C6670]">
                <th className="py-2.5 px-4 font-semibold">Caller</th>
                <th className="py-2.5 px-4 font-semibold text-right">Applications</th>
                <th className="py-2.5 px-4 font-semibold text-right">Admissions</th>
                <th className="py-2.5 px-4 font-semibold text-right">Conversion</th>
                <th className="py-2.5 px-4 font-semibold text-right">Cancelled</th>
                <th className="py-2.5 px-4 font-semibold text-right">Waiting approval</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEFEA]">
              {(showAllCallers ? filteredCallers : filteredCallers.slice(0, 5)).map((row) => (
                <tr key={row.id} className="hover:bg-[#F3F4F1] transition-colors">
                  <td className="py-3 px-4 font-semibold text-[#17202A]">{row.name}</td>
                  <td className="py-3 px-4 text-right tabular-nums text-[#17202A]">{row.applications}</td>
                  <td className="py-3 px-4 text-right tabular-nums font-semibold text-[#17202A]">{row.admissions}</td>
                  <td className="py-3 px-4 text-right tabular-nums">
                    {row.conversion_rate !== '—' && row.conversion_rate ? (
                      <span className="inline-flex items-center gap-1.5 justify-end">
                        <span className="w-12 h-1.5 bg-[#EFEFEA] rounded-full overflow-hidden">
                          <span
                            className="block h-full bg-[#1E7344] rounded-full"
                            style={{ width: `${Math.min(parseFloat(row.conversion_rate), 100)}%` }}
                          />
                        </span>
                        <span className="font-medium text-[#17202A]">{row.conversion_rate}</span>
                      </span>
                    ) : (
                      <span className="text-[#5C6670]">—</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums text-[#5C6670]">{row.cancelled}</td>
                  <td className="py-3 px-4 text-right tabular-nums text-[#9A5B00] font-medium">{row.waiting}</td>
                </tr>
              ))}
            </tbody>
            {main_table?.footer && (
              <tfoot>
                <tr className="bg-[#F3F4F1] border-t-2 border-[#E3E5E0] font-bold text-[#17202A]">
                  <td className="py-3 px-4">{main_table.footer.label}</td>
                  <td className="py-3 px-4 text-right tabular-nums">{main_table.footer.applications}</td>
                  <td className="py-3 px-4 text-right tabular-nums">{main_table.footer.admissions}</td>
                  <td className="py-3 px-4 text-right tabular-nums">{main_table.footer.conversion_rate || '—'}</td>
                  <td className="py-3 px-4 text-right tabular-nums text-[#5C6670]">{main_table.footer.cancelled}</td>
                  <td className="py-3 px-4 text-right tabular-nums text-[#9A5B00]">{main_table.footer.waiting}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-[#EFEFEA] p-2">
          {(showAllCallers ? filteredCallers : filteredCallers.slice(0, 5)).map((row) => (
            <div key={row.id} className="p-3 space-y-1.5">
              <div className="flex items-center justify-between font-bold text-xs text-[#17202A]">
                <span>{row.name}</span>
                <span className="text-[#1E7344]">{row.conversion_rate || '—'}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px] text-[#5C6670]">
                <div>Apps: <strong className="text-[#17202A]">{row.applications}</strong></div>
                <div>Admissions: <strong className="text-[#17202A]">{row.admissions}</strong></div>
                <div>Cancelled: <strong className="text-[#17202A]">{row.cancelled}</strong></div>
                <div>Waiting: <strong className="text-[#9A5B00]">{row.waiting}</strong></div>
              </div>
            </div>
          ))}
        </div>

        {filteredCallers.length > 5 && (
          <div className="p-3 border-t border-[#EFEFEA] bg-[#F9FAF9] flex items-center justify-between">
            <span className="text-xs text-[#5C6670]">
              Showing {showAllCallers ? filteredCallers.length : 5} of {filteredCallers.length} callers
            </span>
            <button
              type="button"
              onClick={() => setShowAllCallers(!showAllCallers)}
              className="text-xs font-semibold text-[#1F3A56] hover:text-[#13283A] flex items-center gap-1 transition-colors cursor-pointer py-1 px-2.5 rounded bg-white border border-[#E3E5E0] shadow-2xs hover:bg-[#F3F4F1]"
            >
              <span>{showAllCallers ? 'Show Less' : `Show More (+${filteredCallers.length - 5} more)`}</span>
              <span className="text-[10px]">{showAllCallers ? '▲' : '▼'}</span>
            </button>
          </div>
        )}
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 5. Needs Attention & Leaderboard                              */}
      {/* ------------------------------------------------------------- */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-left">
        {/* Needs attention */}
        <div className="bg-white border border-[#E3E5E0] rounded-[10px] p-4 sm:p-5 shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
          <h2 className="text-sm font-semibold text-[#17202A] mb-3">Needs your attention</h2>
          <div className="divide-y divide-[#EFEFEA]">
            {needs_attention && needs_attention.length > 0 ? (
              needs_attention.map((item) => (
                <div key={item.id} className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <span
                      className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                        item.status_type === 'red'
                          ? 'bg-[#FBEBEA] text-[#A8271F]'
                          : 'bg-[#FBF1E1] text-[#9A5B00]'
                      }`}
                    >
                      {item.status_badge}
                    </span>
                    <div className="text-xs font-semibold text-[#17202A]">{item.what}</div>
                    <div className="text-[11px] text-[#5C6670]">{item.detail}</div>
                  </div>
                  <button
                    onClick={() => onNavigate(item.action_route)}
                    className="shrink-0 text-xs font-semibold text-[#13283A] hover:text-[#C98A24] cursor-pointer pt-1"
                  >
                    {item.action_label} →
                  </button>
                </div>
              ))
            ) : (
              <div className="py-6 text-center text-xs text-[#5C6670]">All team operational queues are clear</div>
            )}
          </div>
        </div>

        {/* Callers Ranking (Counts only) */}
        <div className="bg-white border border-[#E3E5E0] rounded-[10px] p-4 sm:p-5 shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-[#17202A]">{ranking?.title || 'Callers by admissions'}</h2>
            {ranking?.rows && ranking.rows.length > 5 && (
              <span className="text-[11px] text-[#5C6670]">
                {showAllRanking ? `Showing all ${ranking.rows.length}` : `Showing 5 of ${ranking.rows.length}`}
              </span>
            )}
          </div>
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#E3E5E0] text-[#5C6670]">
                <th className="pb-2 font-semibold">Caller</th>
                <th className="pb-2 font-semibold text-right">Apps</th>
                <th className="pb-2 font-semibold text-right">Admissions</th>
                <th className="pb-2 font-semibold text-right">Conversion</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEFEA]">
              {(showAllRanking ? ranking?.rows || [] : (ranking?.rows || []).slice(0, 5)).map((r, i) => (
                <tr key={i} className="hover:bg-[#F3F4F1]">
                  <td className="py-2 font-semibold text-[#17202A]">{r.title}</td>
                  <td className="py-2 text-right tabular-nums text-[#5C6670]">{r.applications}</td>
                  <td className="py-2 text-right tabular-nums font-semibold text-[#17202A]">{r.admissions}</td>
                  <td className="py-2 text-right tabular-nums text-[#1E7344] font-medium">{r.conversion}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {ranking?.rows && ranking.rows.length > 5 && (
            <button
              type="button"
              onClick={() => setShowAllRanking(!showAllRanking)}
              className="mt-3 text-xs font-semibold text-[#1F3A56] hover:text-[#13283A] flex items-center gap-1 transition-colors cursor-pointer py-1"
            >
              <span>{showAllRanking ? 'Show Less' : `Show More (${ranking.rows.length - 5} more)`}</span>
              <span className="text-[10px]">{showAllRanking ? '▲' : '▼'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
