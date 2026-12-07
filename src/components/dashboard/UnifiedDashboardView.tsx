import React, { useCallback, useState, useEffect, useMemo } from 'react';
import { 
  Search, RefreshCw, AlertCircle, ArrowUpRight, ChevronRight, 
  Clock, CheckCircle2, ChevronDown, Plus 
} from 'lucide-react';
import { 
  apiClient, 
  DashboardOverviewResponse, 
  DashboardStatCard, 
  DashboardTableRow, 
  DashboardNeedsAttentionItem, 
  DashboardRankingRow 
} from '../../services/apiClient';
import { useAuth } from '../../context/AuthContext';
import { TodayEarningsAndTargetCards } from './TodayEarningsAndTargetCards';
import { ActiveChallengeBanner } from '../challenges/ActiveChallengeBanner';
import { getISTGreeting } from '../../utils/dateUtils';
import { reportingPeriodLabel } from '../../utils/reportingPeriods';

interface UnifiedDashboardViewProps {
  onNavigate: (route: string) => void;
  onSelectApplication?: (id: string) => void;
  onOpenQuickAdd?: () => void;
}

export const UnifiedDashboardView: React.FC<UnifiedDashboardViewProps> = ({
  onNavigate,
  onSelectApplication,
  onOpenQuickAdd,
}) => {
  const { user } = useAuth();

  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<DashboardOverviewResponse | null>(null);

  // Filters
  const [period, setPeriod] = useState<string>('ALL');
  const [selectedScope, setSelectedScope] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showAllBreakdownBars, setShowAllBreakdownBars] = useState<boolean>(false);

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params: any = { period };
      if (user.role === 'SUPER_ADMIN') {
        if (selectedScope !== 'ALL') {
          params.branch_id = selectedScope;
        }
      } else {
        if (selectedScope !== 'ALL') {
          params.team_id = selectedScope;
        }
      }

      const res = await apiClient.getDashboardOverview(params);
      setData(res);
    } catch (err: any) {
      console.error('Failed to load dashboard overview:', err);
      setError(err.message || 'Unable to load dashboard data. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [period, selectedScope, user.role]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  // Client-side search filtering on the main table rows
  const filteredTableRows = useMemo(() => {
    if (!data?.main_table?.rows) return [];
    if (!searchQuery.trim()) return data.main_table.rows;
    const q = searchQuery.toLowerCase().trim();
    return data.main_table.rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        (r.code && r.code.toLowerCase().includes(q)) ||
        (r.tl_name && r.tl_name.toLowerCase().includes(q))
    );
  }, [data, searchQuery]);

  // Loading skeleton state
  if (loading && !data) {
    return (
      <div className="space-y-5 animate-pulse font-sans">
        {/* Top bar skeleton */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2">
          <div className="space-y-2">
            <div className="h-6 w-32 bg-[#E3E5E0] rounded-sm"></div>
            <div className="h-4 w-48 bg-[#E3E5E0] rounded-sm"></div>
          </div>
          <div className="flex gap-2">
            <div className="h-9 w-44 bg-[#E3E5E0] rounded-md"></div>
            <div className="h-9 w-32 bg-[#E3E5E0] rounded-md"></div>
          </div>
        </div>

        {/* 4 Cards skeleton */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white border border-[#E3E5E0] rounded-[10px] p-4">
              <div className="h-3 w-20 bg-[#E3E5E0] rounded-sm mb-3"></div>
              <div className="h-7 w-24 bg-[#E3E5E0] rounded-sm mb-2"></div>
              <div className="h-3 w-16 bg-[#E3E5E0] rounded-sm"></div>
            </div>
          ))}
        </div>

        {/* Chart panels skeleton */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 h-72 bg-white border border-[#E3E5E0] rounded-[10px] p-4"></div>
          <div className="h-72 bg-white border border-[#E3E5E0] rounded-[10px] p-4"></div>
        </div>
      </div>
    );
  }

  // Error state with retry
  if (error && !data) {
    return (
      <div className="bg-white border border-[#E3E5E0] rounded-[10px] p-8 text-center max-w-lg mx-auto my-12 space-y-4 shadow-[0_1px_3px_rgba(0,0,0,0.04)] font-sans">
        <div className="w-12 h-12 rounded-full bg-[#FBEBEA] text-[#A8271F] flex items-center justify-center mx-auto">
          <AlertCircle className="w-6 h-6" />
        </div>
        <div>
          <h2 className="text-base font-semibold text-[#17202A]">Unable to load dashboard</h2>
          <p className="text-xs text-[#5C6670] mt-1">{error}</p>
        </div>
        <button
          onClick={fetchDashboard}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#13283A] text-white text-xs font-semibold rounded-md hover:bg-[#1F3A56] transition-colors cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const { cards, monthly_trend, breakdown_bars, main_table, needs_attention, ranking } = data!;

  return (
    <div className="space-y-4 sm:space-y-5 text-[#17202A] font-sans pb-10">
      {/* ------------------------------------------------------------- */}
      {/* 1. Navy Welcome Banner (Consistent with TL dashboard)         */}
      {/* ------------------------------------------------------------- */}
      <div className="bg-[#13283A] text-white p-5 sm:p-6 rounded-xl shadow-[0_1px_3px_rgba(0,0,0,0.04)] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#1F3A56] text-white uppercase tracking-wider">
              {user.role === 'SUPER_ADMIN' ? 'Super Administrator' : user.role === 'BRANCH_ADMIN' ? 'Branch Admin' : user.role === 'ASSISTANT_MANAGER' ? 'Assistant Manager' : 'Manager'}
            </span>
            <span className="text-xs text-[#D1D5DB]">
              {user.role === 'SUPER_ADMIN' ? 'Company HQ' : (user.branchName || `${user.branchId} Branch`)}
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white mt-1">
            {getISTGreeting()}, {user.name}
          </h1>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            {data?.scope_subtitle || 'Operational performance & admission governance overview'}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="text-right text-xs text-[#9CA3AF]">
            <span className="block text-white font-medium">Last updated</span>
            <span>{data?.updated_at || 'Just now'} IST</span>
          </div>
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 1.5 Today's Earnings and Admission Target Section            */}
      {/* Excluded completely for Super Admin & Branch Admin            */}
      {/* ------------------------------------------------------------- */}
      {user.role !== 'SUPER_ADMIN' && user.role !== 'BRANCH_ADMIN' && (
        <TodayEarningsAndTargetCards
          onNavigateEarnings={() => onNavigate('/reports')}
          onNavigateTargets={() => onNavigate('/teams')}
          userRole={user.role}
        />
      )}

      {/* ------------------------------------------------------------- */}
      {/* 1.6 Compact Challenge Card(s) on Home for Participating Roles */}
      {/* ------------------------------------------------------------- */}
      {(user.role === 'MANAGER' || user.role === 'ASSISTANT_MANAGER') && (
        <ActiveChallengeBanner onNavigateToChallenges={() => onNavigate('/challenges')} />
      )}

      {/* ------------------------------------------------------------ */}
      {/* A. TOP BAR                                                   */}
      {/* ------------------------------------------------------------ */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4 pb-1">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#17202A]">Overview</h1>
          <p className="text-xs text-[#5C6670] mt-0.5">
            {data?.scope_subtitle || 'Updated just now'}
          </p>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-2.5">
          {/* Search box */}
          <div className="relative w-full sm:w-52">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#5C6670]" />
            <input
              type="text"
              placeholder="Search..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#E3E5E0] rounded-md text-[#17202A] placeholder-[#5C6670] focus:outline-hidden focus:border-[#13283A] transition-colors"
            />
          </div>

          {/* Period Filter */}
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            aria-label="Period Filter"
            className="px-2.5 py-1.5 text-xs bg-white border border-[#E3E5E0] rounded-md text-[#17202A] font-medium focus:outline-hidden focus:border-[#13283A] cursor-pointer"
          >
            {['ALL', 'THIS_MONTH', 'LAST_MONTH', 'THIS_YEAR', ...((data?.periods_available || []).filter(
              (value) => /^\d{4}-\d{2}$/.test(value)
                && value !== data?.periods_available?.[1]
                && value !== data?.periods_available?.[2],
            ))].map((value) => (
              <option key={value} value={value}>{reportingPeriodLabel(value)}</option>
            ))}
          </select>

          {/* Scope Filter */}
          <select
            value={selectedScope}
            onChange={(e) => setSelectedScope(e.target.value)}
            aria-label="Scope Filter"
            className="px-2.5 py-1.5 text-xs bg-white border border-[#E3E5E0] rounded-md text-[#17202A] font-medium focus:outline-hidden focus:border-[#13283A] cursor-pointer max-w-[160px] truncate"
          >
            {data?.scope_options?.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* ------------------------------------------------------------ */}
      {/* B. ROW OF 4 NUMBER CARDS                                     */}
      {/* ------------------------------------------------------------ */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        {cards?.map((card) => {
          const isGood = card.change_type === 'positive';
          const isBad = card.change_type === 'negative';
          const isAmber = card.change_type === 'amber';

          return (
            <div
              key={card.id}
              className="bg-white border border-[#E3E5E0] rounded-[10px] p-4 sm:p-5 shadow-[0_1px_3px_rgba(0,0,0,0.04)] flex flex-col justify-between"
            >
              <div>
                <div className="text-xs font-medium text-[#5C6670]">{card.label}</div>
                <div className="text-2xl sm:text-3xl font-bold tracking-tight text-[#17202A] my-1 tabular-nums">
                  {card.value !== null && card.value !== undefined ? card.value : '—'}
                </div>
              </div>

              <div>
                <div
                  className={`text-[11px] font-semibold flex items-center gap-1 ${
                    isGood
                      ? 'text-[#1E7344]'
                      : isBad
                      ? 'text-[#A8271F]'
                      : isAmber
                      ? 'text-[#9A5B00]'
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

      {/* ------------------------------------------------------------ */}
      {/* C. TWO PANELS SIDE BY SIDE: LINE CHART & BARS                */}
      {/* ------------------------------------------------------------ */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Left: Applications and admissions line chart */}
        <div className="lg:col-span-2 bg-white border border-[#E3E5E0] rounded-[10px] p-4 sm:p-5 shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-[#17202A]">Applications and admissions</h2>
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

          {/* SVG Line Chart */}
          <div className="w-full h-52 sm:h-56 relative pt-2">
            {monthly_trend && monthly_trend.length > 0 ? (
              <svg viewBox="0 0 540 180" className="w-full h-full overflow-visible">
                {/* Grid Lines */}
                <line x1="40" y1="20" x2="520" y2="20" stroke="#EFEFEA" strokeDasharray="3 3" />
                <line x1="40" y1="70" x2="520" y2="70" stroke="#EFEFEA" strokeDasharray="3 3" />
                <line x1="40" y1="120" x2="520" y2="120" stroke="#EFEFEA" strokeDasharray="3 3" />
                <line x1="40" y1="155" x2="520" y2="155" stroke="#E3E5E0" />

                {(() => {
                  const maxVal = Math.max(
                    ...monthly_trend.map((m) => Math.max(m.applications, m.admissions)),
                    10
                  );
                  const xStep = 480 / Math.max(monthly_trend.length - 1, 1);
                  const getY = (v: number) => 155 - (v / maxVal) * 125;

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

                  const lastApp = appPoints[appPoints.length - 1];
                  const lastAdm = admPoints[admPoints.length - 1];

                  return (
                    <>
                      {/* Area fills */}
                      <path
                        d={`${appPath} L ${lastApp.x} 155 L 40 155 Z`}
                        fill="#13283A"
                        fillOpacity="0.04"
                      />
                      <path
                        d={`${admPath} L ${lastAdm.x} 155 L 40 155 Z`}
                        fill="#C98A24"
                        fillOpacity="0.08"
                      />

                      {/* Lines */}
                      <path
                        d={appPath}
                        fill="none"
                        stroke="#13283A"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        d={admPath}
                        fill="none"
                        stroke="#C98A24"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />

                      {/* Latest value points & badges */}
                      <circle cx={lastApp.x} cy={lastApp.y} r="3.5" fill="#13283A" />
                      <text
                        x={lastApp.x - 4}
                        y={lastApp.y - 8}
                        fontSize="10"
                        fontWeight="600"
                        fill="#13283A"
                        textAnchor="end"
                      >
                        {lastApp.val} apps
                      </text>

                      <circle cx={lastAdm.x} cy={lastAdm.y} r="3.5" fill="#C98A24" />
                      <text
                        x={lastAdm.x - 4}
                        y={lastAdm.y + 14}
                        fontSize="10"
                        fontWeight="600"
                        fill="#C98A24"
                        textAnchor="end"
                      >
                        {lastAdm.val} adm
                      </text>

                      {/* X axis month labels */}
                      {appPoints.map((p, idx) => (
                        <text
                          key={idx}
                          x={p.x}
                          y="172"
                          fontSize="10"
                          fill="#5C6670"
                          textAnchor="middle"
                        >
                          {p.month}
                        </text>
                      ))}
                    </>
                  );
                })()}
              </svg>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-[#5C6670]">
                No admissions yet for this period
              </div>
            )}
          </div>
        </div>

        {/* Right: Admissions by branch or team horizontal gold bars */}
        <div className="bg-white border border-[#E3E5E0] rounded-[10px] p-4 sm:p-5 shadow-[0_1px_3px_rgba(0,0,0,0.04)] flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-[#17202A]">{breakdown_bars?.title}</h2>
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
                      style={{ width: `${Math.max(item.percentage, item.count > 0 ? 3 : 0)}%` }}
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

          {/* Two summary lines underneath */}
          <div className="mt-4 pt-3 border-t border-[#EFEFEA] space-y-1.5 text-xs text-[#5C6670]">
            <div>
              Best conversion:{' '}
              <strong className="text-[#17202A]">
                {breakdown_bars?.best_conversion?.name || '—'}{' '}
                {breakdown_bars?.best_conversion?.rate ? `(${breakdown_bars.best_conversion.rate})` : ''}
              </strong>
            </div>
            <div>
              Most waiting approvals:{' '}
              <strong className="text-[#17202A]">
                {breakdown_bars?.most_waiting_approvals?.name || 'None'}{' '}
                {breakdown_bars?.most_waiting_approvals?.count
                  ? `(${breakdown_bars.most_waiting_approvals.count})`
                  : ''}
              </strong>
            </div>
          </div>
        </div>
      </div>

      {/* ------------------------------------------------------------ */}
      {/* D. MAIN TABLE PANEL WITH FOOTER TOTAL ROW                    */}
      {/* ------------------------------------------------------------ */}
      <div className="bg-white border border-[#E3E5E0] rounded-[10px] shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
        <div className="p-4 sm:px-5 sm:py-4 border-b border-[#E3E5E0] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#17202A]">{main_table?.title}</h2>
          {main_table?.manage_teams_link && (
            <button
              onClick={() => onNavigate(main_table.manage_teams_link!)}
              className="text-xs font-medium text-[#13283A] hover:text-[#C98A24] transition-colors cursor-pointer"
            >
              Manage teams →
            </button>
          )}
        </div>

        {/* Laptop & Desktop Table View */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#F3F4F1] border-b border-[#E3E5E0] text-[#5C6670]">
                <th className="py-2.5 px-4 font-semibold">{main_table?.type === 'BRANCHES' ? 'Branch' : 'Team'}</th>
                {main_table?.type === 'TEAMS' && <th className="py-2.5 px-4 font-semibold">Team leader</th>}
                {main_table?.type === 'TEAMS' && <th className="py-2.5 px-4 font-semibold">Callers</th>}
                <th className="py-2.5 px-4 font-semibold text-right">Applications</th>
                <th className="py-2.5 px-4 font-semibold text-right">Admissions</th>
                <th className="py-2.5 px-4 font-semibold text-right">Conversion</th>
                <th className="py-2.5 px-4 font-semibold text-right">Cancelled</th>
                <th className="py-2.5 px-4 font-semibold text-right">Waiting approval</th>
                {user.role !== 'MANAGER' && <th className="py-2.5 px-4 font-semibold text-right">Incentives earned</th>}
                {user.role !== 'MANAGER' && <th className="py-2.5 px-4 font-semibold text-right">Admissions vs target</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEFEA]">
              {filteredTableRows.length > 0 ? (
                filteredTableRows.map((row) => (
                  <tr key={row.id} className="hover:bg-[#F3F4F1] transition-colors">
                    <td className="py-3 px-4 font-semibold text-[#17202A]">
                      {row.name}
                      {row.code && <span className="text-[10px] text-[#5C6670] font-mono ml-1.5">{row.code}</span>}
                    </td>
                    {main_table?.type === 'TEAMS' && (
                      <td className="py-3 px-4 text-[#5C6670]">{row.tl_name || 'Not assigned'}</td>
                    )}
                    {main_table?.type === 'TEAMS' && (
                      <td className="py-3 px-4 text-[#5C6670] tabular-nums">{row.caller_count ?? '—'}</td>
                    )}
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
                    {user.role !== 'MANAGER' && (
                      <td className="py-3 px-4 text-right tabular-nums font-medium text-[#17202A]">
                        {row.incentives_earned !== undefined && row.incentives_earned !== null
                          ? `₹${Math.round(row.incentives_earned).toLocaleString('en-IN')}`
                          : '—'}
                      </td>
                    )}
                    {user.role !== 'MANAGER' && (
                      <td className="py-3 px-4 text-right tabular-nums text-[#5C6670]">
                        {row.target_text || 'Target not set'}
                      </td>
                    )}
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={user.role === 'MANAGER' ? 7 : 9}
                    className="py-6 text-center text-xs text-[#5C6670]"
                  >
                    No matching records found
                  </td>
                </tr>
              )}
            </tbody>
            {/* Total Footer Row */}
            {main_table?.footer && (
              <tfoot>
                <tr className="bg-[#F3F4F1] border-t-2 border-[#E3E5E0] font-bold text-[#17202A]">
                  <td className="py-3 px-4">{main_table.footer.label}</td>
                  {main_table?.type === 'TEAMS' && <td className="py-3 px-4 text-[#5C6670]">—</td>}
                  {main_table?.type === 'TEAMS' && <td className="py-3 px-4 text-[#5C6670]">—</td>}
                  <td className="py-3 px-4 text-right tabular-nums">{main_table.footer.applications}</td>
                  <td className="py-3 px-4 text-right tabular-nums">{main_table.footer.admissions}</td>
                  <td className="py-3 px-4 text-right tabular-nums">{main_table.footer.conversion_rate || '—'}</td>
                  <td className="py-3 px-4 text-right tabular-nums">{main_table.footer.cancelled}</td>
                  <td className="py-3 px-4 text-right tabular-nums text-[#9A5B00]">{main_table.footer.waiting}</td>
                  {user.role !== 'MANAGER' && (
                    <td className="py-3 px-4 text-right tabular-nums">
                      {main_table.footer.incentives_earned !== undefined && main_table.footer.incentives_earned !== null
                        ? `₹${Math.round(main_table.footer.incentives_earned).toLocaleString('en-IN')}`
                        : '—'}
                    </td>
                  )}
                  {user.role !== 'MANAGER' && (
                    <td className="py-3 px-4 text-right tabular-nums text-[#5C6670]">
                      {main_table.footer.target_text || '—'}
                    </td>
                  )}
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Phone Width Responsive Cards: Tables become cards */}
        <div className="md:hidden divide-y divide-[#EFEFEA] p-2">
          {filteredTableRows.map((row) => (
            <div key={row.id} className="p-3 space-y-2">
              <div className="flex items-center justify-between font-bold text-xs text-[#17202A]">
                <span>{row.name}</span>
                <span className="text-[#1E7344] font-semibold">{row.conversion_rate || '—'}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px] text-[#5C6670]">
                <div>Apps: <strong className="text-[#17202A]">{row.applications}</strong></div>
                <div>Admissions: <strong className="text-[#17202A]">{row.admissions}</strong></div>
                <div>Cancelled: <strong className="text-[#17202A]">{row.cancelled}</strong></div>
                <div>Waiting: <strong className="text-[#9A5B00]">{row.waiting}</strong></div>
                {user.role !== 'MANAGER' && row.incentives_earned !== undefined && (
                  <div className="col-span-2">
                    Earned: <strong className="text-[#17202A]">₹{Math.round(row.incentives_earned).toLocaleString('en-IN')}</strong>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ------------------------------------------------------------ */}
      {/* E. TWO PANELS SIDE BY SIDE: NEEDS ATTENTION & RANKING        */}
      {/* ------------------------------------------------------------ */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Left: Needs attention */}
        <div className="bg-white border border-[#E3E5E0] rounded-[10px] p-4 sm:p-5 shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
          <h2 className="text-sm font-semibold text-[#17202A] mb-3">Needs attention</h2>
          <div className="divide-y divide-[#EFEFEA]">
            {needs_attention && needs_attention.length > 0 ? (
              needs_attention.map((item) => (
                <div key={item.id} className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <span
                      className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                        item.status_type === 'red'
                          ? 'bg-[#FBEBEA] text-[#A8271F] border border-[#FBEBEA]'
                          : item.status_type === 'blue'
                          ? 'bg-[#E5EBF1] text-[#13283A] border border-[#E5EBF1]'
                          : 'bg-[#FBF1E1] text-[#9A5B00] border border-[#FBF1E1]'
                      }`}
                    >
                      {item.status_badge}
                    </span>
                    <div className="text-xs font-semibold text-[#17202A]">{item.what}</div>
                    <div className="text-[11px] text-[#5C6670]">{item.detail}</div>
                  </div>
                  <button
                    onClick={() => onNavigate(item.action_route)}
                    className="shrink-0 text-xs font-semibold text-[#13283A] hover:text-[#C98A24] transition-colors cursor-pointer pt-1"
                  >
                    {item.action_label} →
                  </button>
                </div>
              ))
            ) : (
              <div className="py-6 text-center text-xs text-[#5C6670]">All operational queues are clear</div>
            )}
          </div>
        </div>

        {/* Right: Ranking table */}
        <div className="bg-white border border-[#E3E5E0] rounded-[10px] p-4 sm:p-5 shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
          <h2 className="text-sm font-semibold text-[#17202A] mb-3">{ranking?.title}</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#E3E5E0] text-[#5C6670]">
                  {ranking?.columns?.map((col, idx) => (
                    <th key={idx} className={`pb-2 font-semibold ${idx > 0 ? 'text-right' : ''}`}>
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEFEA]">
                {ranking?.rows && ranking.rows.length > 0 ? (
                  ranking.rows.map((r, i) => (
                    <tr key={r.id || i} className="hover:bg-[#F3F4F1] transition-colors">
                      <td className="py-2.5 font-semibold text-[#17202A]">
                        <div>{r.title}</div>
                        {r.subtitle && <div className="text-[10px] text-[#5C6670] font-normal">{r.subtitle}</div>}
                      </td>
                      <td className="py-2.5 text-right tabular-nums text-[#5C6670]">{r.applications}</td>
                      <td className="py-2.5 text-right tabular-nums font-semibold text-[#17202A]">{r.admissions}</td>
                      {r.earned !== undefined && r.earned !== null ? (
                        <td className="py-2.5 text-right tabular-nums font-medium text-[#17202A]">{r.earned}</td>
                      ) : (
                        <td className="py-2.5 text-right tabular-nums text-[#1E7344] font-medium">
                          {r.conversion || '—'}
                        </td>
                      )}
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={ranking?.columns?.length || 4} className="py-6 text-center text-xs text-[#5C6670]">
                      No rankings available
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
