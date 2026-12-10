import { BarChart3, RefreshCw, Trash2, Search, X, SlidersHorizontal, Trophy, Phone, TrendingUp, Download, Mail, Loader2, CalendarDays, MousePointerClick, ChevronUp, ChevronDown, ExternalLink, FileText, FileSpreadsheet, FileType2 } from 'lucide-react';
import { useEffect, useState, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import MultiEmailInput from '@/components/shared/MultiEmailInput';
import { getAnalysisReports, clearAllCallAnalysis, sendExecutiveReportEmail, getWeightConfig, getManagerDashboard, downloadBlob, getSheetsUrl } from '@/lib/api';
import { useAuth } from '@/lib/AuthContext';
import ExecutiveCompareControl from '@/components/shared/ExecutiveCompareControl';
import ExecReportAnalytics from '@/components/shared/ExecReportAnalytics';
import ScheduleDrawer from '@/components/voice/ScheduleDrawer';
import { toast } from 'sonner';
import { DEFAULT_SCORE_FILTERS, DIMENSIONS, OUTCOME_OPTIONS, SCORE_CHIP_OPTIONS, SCORE_DIMENSION_FILTERS, getLeadType } from '@/components/callQuality/callQualityUtils';
import { AnimatedCount, ColFilter, Leaderboard, TrendChart } from '@/components/callQuality/CallQualityParts';
import { CallRow } from '@/components/callQuality/CallRow';

const todayStr = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time

export default function CallQualityDashboard() {
  
  const { user } = useAuth();
  const isAdmin = user?.role === 'super_admin' || user?.role === 'tenant_admin';
  const [searchParams] = useSearchParams();
  const dashView = searchParams.get('view') === 'analytics' ? 'analytics' : 'calls';

  const [calls, setCalls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(() => searchParams.get('callId') || '');
  const [dateFilter, setDateFilter] = useState(() => searchParams.get('callId') ? '' : todayStr());
  const [typeFilter, setTypeFilter] = useState('all');
  const [outcomeFilter, setOutcomeFilter] = useState('all');
  const [executiveFilter, setExecutiveFilter] = useState('all');
  const [leadFilter, setLeadFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [subCategoryFilter, setSubCategoryFilter] = useState('all');
  const [sort, setSort] = useState('newest');
  const [showFilters, setShowFilters] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [scoreFilters, setScoreFilters] = useState(DEFAULT_SCORE_FILTERS);
  const [pendingScoreFilters, setPendingScoreFilters] = useState(DEFAULT_SCORE_FILTERS);
  const [weights, setWeights] = useState(null);
  const [scorecards, setScorecards] = useState([]);
  const [sheetsUrl, setSheetsUrl] = useState(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedCalls, setSelectedCalls] = useState([]);
  const [selectEmails, setSelectEmails] = useState([]);
  const selectEmailsInputRef = useRef(null);
  const [selectEmailOpen, setSelectEmailOpen] = useState(false);
  const [selectSending, setSelectSending] = useState(false);

  const toggleCall = (audioId) => {
    if (!audioId) return;
    setSelectedCalls((prev) =>
      prev.includes(audioId) ? prev.filter((id) => id !== audioId) : [...prev, audioId],
    );
  };

  const toggleSelectAll = () => {
    const visibleIds = filteredCalls.map((c) => c.audio_id).filter(Boolean);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedCalls.includes(id));
    setSelectedCalls(allSelected ? [] : visibleIds);
  };

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedCalls([]);
  };

  const downloadSelectedReports = () => {
    const selected = calls.filter((c) => selectedCalls.includes(c.audio_id));
    if (!selected.length) { toast.error('No calls selected'); return; }
    const header = [
      'Call ID', 'Executive', 'Date', 'Overall Score', 'Outcome',
      'Introduction', 'Probing', 'Script Adherence', 'Active Listening',
      'Fumble', 'Call Closing', 'Objection Handling', 'Site Visit Persuasion',
    ];
    const rows = selected.map((c) => [
      c.recording_id || c.audio_id,
      c.username || '',
      c.start_time ? new Date(c.start_time).toLocaleDateString('en-IN') : '',
      c.overall_score ?? '',
      c.outcome_category || '',
      c.introduction_score ?? '',
      c.probing_effectiveness ?? '',
      c.adherence_script_product_knowledge_score ?? '',
      c.actively_listening_responding_score ?? '',
      c.fumble_score ?? '',
      c.call_closing_quality ?? '',
      c.objection_handling_score ?? '',
      c.value_proposition_score ?? '',
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `call_report_${Date.now()}.csv`);
    toast.success(`${selected.length} call${selected.length !== 1 ? 's' : ''} downloaded`);
    exitSelectMode();
  };

  const sendSelectedReports = async () => {
    const finalEmails = selectEmailsInputRef.current?.flush() ?? selectEmails;
    if (!finalEmails.length) { toast.error('Add at least one recipient'); return; }
    setSelectSending(true);
    try {
      await Promise.all(
        selectedCalls.flatMap((audioId) =>
          finalEmails.map((to) => sendExecutiveReportEmail(audioId, { to_email: to }))
        )
      );
      toast.success(`Report sent to ${finalEmails.length} recipient${finalEmails.length > 1 ? 's' : ''}`);
      setSelectEmailOpen(false);
      setSelectEmails([]);
      exitSelectMode();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to send report');
    } finally {
      setSelectSending(false);
    }
  };

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await getAnalysisReports();
      setCalls(Array.isArray(data) ? data : data.analyses || []);
    } catch {
      toast.error('Failed to load analysis data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  useEffect(() => {
    getWeightConfig()
      .then(({ data }) => setWeights(data))
      .catch(() => setWeights(null));
  }, []);

  useEffect(() => {
    getManagerDashboard()
      .then(({ data }) => setScorecards(data?.executive_scorecards || []))
      .catch(() => setScorecards([]));
  }, []);

  useEffect(() => {
    getSheetsUrl()
      .then(({ data }) => setSheetsUrl(data.url))
      .catch(() => {});
  }, []);

  const spreadsheetId = sheetsUrl?.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/)?.[1] ?? null;
  const exportSheetUrl = (fmt) => `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?format=${fmt}`;

  const filteredCalls = useMemo(() => {
    let list = calls;

    // Date filter — uses start_time when available, falls back to created_at
    if (dateFilter) {
      list = list.filter((c) => {
        const raw = c.start_time || c.created_at;
        if (!raw) return false;
        return new Date(raw).toLocaleDateString('en-CA') === dateFilter;
      });
    }

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((c) =>
        (c.username || '').toLowerCase().includes(q) ||
        (c.recording_id || c.audio_id || '').toLowerCase().includes(q)
      );
    }
    if (executiveFilter !== 'all') list = list.filter((c) => c.username === executiveFilter);
    if (typeFilter !== 'all') {
      list = list.filter((c) => !!c.is_monologue === (typeFilter === 'monologue'));
    }
    if (outcomeFilter !== 'all') list = list.filter((c) => c.outcome_category === outcomeFilter);
    if (leadFilter !== 'all') list = list.filter((c) => getLeadType(c.outcome_category) === leadFilter);
    if (categoryFilter !== 'all') list = list.filter((c) => c.category === categoryFilter);
    if (subCategoryFilter !== 'all') list = list.filter((c) => c.sub_category === subCategoryFilter);
    // Score dimension filters
    const dimMap = {
      overall:          'overall_score',
      introduction:     'introduction_score',
      probing:          'probing_effectiveness',
      adherence:        'adherence_script_product_knowledge_score',
      listening:        'actively_listening_responding_score',
      fumble:           'fumble_score',
      closing:          'call_closing_quality',
      objection:        'objection_handling_score',
      value_proposition:'value_proposition_score',
    };
    Object.entries(scoreFilters).forEach(([dim, min]) => {
      if (min > 0) {
        const field = dimMap[dim];
        list = list.filter((c) => (c[field] ?? 0) >= min);
      }
    });
    const _date = (c) => new Date(c.start_time || c.created_at || 0).getTime();
    if (sort === 'newest') return [...list].sort((a, b) => _date(b) - _date(a));
    if (sort === 'oldest') return [...list].sort((a, b) => _date(a) - _date(b));
    if (sort === 'score_desc') return [...list].sort((a, b) => (b.overall_score ?? -1) - (a.overall_score ?? -1));
    if (sort === 'score_asc') return [...list].sort((a, b) => (a.overall_score ?? 101) - (b.overall_score ?? 101));
    return list;
  }, [calls, dateFilter, search, executiveFilter, typeFilter, outcomeFilter, leadFilter, categoryFilter, subCategoryFilter, scoreFilters, sort]);

  const filteredStats = useMemo(() => {
    const completed = filteredCalls.filter((c) => c.overall_score != null);
    return {
      total: filteredCalls.length,
      avg: completed.length
        ? Math.round(completed.reduce((s, c) => s + c.overall_score, 0) / completed.length)
        : null,
      monologues: filteredCalls.filter((c) => c.is_monologue).length,
    };
  }, [filteredCalls]);

  // ── Leaderboard: top 3 performers by avg overall score ──────────────────
  const topPerformers = useMemo(() => {
    const byUser = {};
    calls.forEach((c) => {
      if (!c.username || c.overall_score == null) return;
      if (!byUser[c.username]) byUser[c.username] = { scores: [], dimTotals: {}, dimCounts: {} };
      byUser[c.username].scores.push(c.overall_score);
      DIMENSIONS.forEach(({ key, label }) => {
        if (c[key] != null) {
          byUser[c.username].dimTotals[label] = (byUser[c.username].dimTotals[label] || 0) + c[key];
          byUser[c.username].dimCounts[label] = (byUser[c.username].dimCounts[label] || 0) + 1;
        }
      });
    });
    return Object.entries(byUser)
      .map(([name, { scores, dimTotals, dimCounts }]) => {
        const avg = Math.round(scores.reduce((s, v) => s + v, 0) / scores.length);
        const topDimension = Object.entries(dimTotals)
          .map(([label, total]) => ({ label, avg: total / dimCounts[label] }))
          .sort((a, b) => b.avg - a.avg)[0]?.label || null;
        return { name, avg, callCount: scores.length, topDimension };
      })
      .sort((a, b) => b.avg - a.avg)
      .slice(0, 3);
  }, [calls]);

  // ── Needs Review: lowest-scoring executive (min 1 call), for the highlights bar ──
  const needsReviewPerformer = useMemo(() => {
    const byUser = {};
    calls.forEach((c) => {
      if (!c.username || c.overall_score == null) return;
      if (!byUser[c.username]) byUser[c.username] = [];
      byUser[c.username].push(c.overall_score);
    });
    const entries = Object.entries(byUser).map(([name, scores]) => ({
      name,
      avg: Math.round(scores.reduce((s, v) => s + v, 0) / scores.length),
      callCount: scores.length,
    }));
    if (!entries.length) return null;
    return entries.sort((a, b) => a.avg - b.avg)[0];
  }, [calls]);

  // ── 14-day daily average score trend, independent of active filters ──────
  const trendSeries = useMemo(() => {
    const byDay = {};
    calls.forEach((c) => {
      if (c.overall_score == null) return;
      const raw = c.start_time || c.created_at;
      if (!raw) return;
      const key = new Date(raw).toLocaleDateString('en-CA');
      if (!byDay[key]) byDay[key] = [];
      byDay[key].push(c.overall_score);
    });
    return Object.entries(byDay)
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-7)
      .map(([day, scores]) => ({
        label: new Date(day).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
        avgScore: Math.round(scores.reduce((s, v) => s + v, 0) / scores.length),
      }));
  }, [calls]);

  // ── Trend %: this week's avg score vs the prior week ─────────────────────
  const scoreTrend = useMemo(() => {
    const now = Date.now();
    const DAY = 86400000;
    const thisWeek = [];
    const lastWeek = [];
    calls.forEach((c) => {
      if (c.overall_score == null) return;
      const raw = c.start_time || c.created_at;
      if (!raw) return;
      const age = now - new Date(raw).getTime();
      if (age >= 0 && age < 7 * DAY) thisWeek.push(c.overall_score);
      else if (age >= 7 * DAY && age < 14 * DAY) lastWeek.push(c.overall_score);
    });
    if (!thisWeek.length || !lastWeek.length) return null;
    const avgThis = thisWeek.reduce((s, v) => s + v, 0) / thisWeek.length;
    const avgLast = lastWeek.reduce((s, v) => s + v, 0) / lastWeek.length;
    if (avgLast === 0) return null;
    return Math.round(((avgThis - avgLast) / avgLast) * 1000) / 10;
  }, [calls]);

  const categoryList = useMemo(() => {
    const vals = calls.map(c => c.category).filter(Boolean);
    return Array.from(new Set(vals)).sort();
  }, [calls]);

  const subCategoryList = useMemo(() => {
    const vals = calls
      .filter(c => categoryFilter === 'all' || c.category === categoryFilter)
      .map(c => c.sub_category)
      .filter(Boolean);
    return Array.from(new Set(vals)).sort();
  }, [calls, categoryFilter]);

  const activeScoreFilterCount = Object.values(scoreFilters).filter((v) => v > 0).length;
  const today = todayStr();
  const totalActiveFilters =
    (dateFilter && dateFilter !== today ? 1 : 0) +
    (search ? 1 : 0) +
    (executiveFilter !== 'all' ? 1 : 0) +
    (typeFilter !== 'all' ? 1 : 0) +
    (outcomeFilter !== 'all' ? 1 : 0) +
    (leadFilter !== 'all' ? 1 : 0) +
    (categoryFilter !== 'all' ? 1 : 0) +
    (subCategoryFilter !== 'all' ? 1 : 0) +
    (sort !== 'newest' ? 1 : 0) +
    activeScoreFilterCount;
  const hasFilters = totalActiveFilters > 0;

  // Count of filters that live inside the "Filters" drawer specifically (badge on the button)
  const panelFilterCount =
    activeScoreFilterCount +
    (categoryFilter !== 'all' ? 1 : 0) +
    (subCategoryFilter !== 'all' ? 1 : 0);

  // Removable chips shown below the search bar for every currently-applied filter
  const activeFilterChips = useMemo(() => {
    const chips = [];
    if (dateFilter && dateFilter !== today) {
      chips.push({ key: 'date', label: `Date: ${new Date(dateFilter).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}`, onRemove: () => setDateFilter(today) });
    }
    if (search) chips.push({ key: 'search', label: `Search: "${search}"`, onRemove: () => setSearch('') });
    if (executiveFilter !== 'all') chips.push({ key: 'exec', label: `Executive: ${executiveFilter}`, onRemove: () => setExecutiveFilter('all') });
    if (typeFilter !== 'all') chips.push({ key: 'type', label: `Type: ${typeFilter === 'monologue' ? 'Monologue' : 'Dialogue'}`, onRemove: () => setTypeFilter('all') });
    if (outcomeFilter !== 'all') chips.push({ key: 'outcome', label: `Outcome: ${outcomeFilter}`, onRemove: () => setOutcomeFilter('all') });
    if (leadFilter !== 'all') chips.push({ key: 'lead', label: `Lead: ${leadFilter[0].toUpperCase()}${leadFilter.slice(1)}`, onRemove: () => setLeadFilter('all') });
    if (categoryFilter !== 'all') chips.push({ key: 'category', label: `Category: ${categoryFilter}`, onRemove: () => { setCategoryFilter('all'); setSubCategoryFilter('all'); } });
    if (subCategoryFilter !== 'all') chips.push({ key: 'subcategory', label: `Sub Category: ${subCategoryFilter}`, onRemove: () => setSubCategoryFilter('all') });
    SCORE_DIMENSION_FILTERS.forEach(({ dim, label }) => {
      const min = scoreFilters[dim];
      if (min > 0) {
        chips.push({
          key: `score-${dim}`,
          label: `${label}: ${min}+`,
          onRemove: () => {
            setScoreFilters((p) => ({ ...p, [dim]: 0 }));
            setPendingScoreFilters((p) => ({ ...p, [dim]: 0 }));
          },
        });
      }
    });
    return chips;
  }, [dateFilter, today, search, executiveFilter, typeFilter, outcomeFilter, leadFilter, categoryFilter, subCategoryFilter, scoreFilters]);

  const clearAll = () => {
    setDateFilter(today);
    setSearch(''); setExecutiveFilter('all'); setTypeFilter('all');
    setOutcomeFilter('all'); setLeadFilter('all'); setSort('newest');
    setCategoryFilter('all'); setSubCategoryFilter('all');
    setScoreFilters(DEFAULT_SCORE_FILTERS);
    setPendingScoreFilters(DEFAULT_SCORE_FILTERS);
  };

  return (
    <div className="space-y-6">

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[0.62rem] font-semibold uppercase tracking-[0.22em] text-[#F87217]">Executive Analytics</p>
          <h1 className="mt-1 font-['Outfit'] text-[28px] font-semibold leading-tight tracking-tight text-foreground">Call Quality Dashboard</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {dashView === 'calls' && <>
            <Button size="sm" onClick={load} disabled={loading} className="bg-card text-foreground/80 border border-border hover:bg-muted shadow-sm">
              <RefreshCw className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </Button>
            {topPerformers.length > 0 && (
              <Button
                size="sm"
                className={`gap-2 ${showLeaderboard ? 'bg-[#1a2a6c] hover:bg-[#141f52]' : 'bg-[#F87217] hover:bg-[#C2560E]'} text-white shadow-sm`}
                onClick={() => setShowLeaderboard((p) => !p)}
              >
                <Trophy className="w-4 h-4" />
                {showLeaderboard ? 'Hide Leaderboard' : 'Top Performers'}
              </Button>
            )}
          </>}
{dashView === 'calls' && isAdmin && (
            <Button
              variant="outline" size="sm"
              className="border-red-300 text-red-500 hover:bg-red-50 hover:border-red-400"
              onClick={async () => {
                if (!window.confirm('Delete ALL call analysis records and clear Google Sheets? This cannot be undone.')) return;
                try {
                  await clearAllCallAnalysis();
                  toast.success('All call analysis data cleared');
                  load();
                } catch {
                  toast.error('Failed to clear data');
                }
              }}
            >
              <Trash2 className="w-4 h-4 mr-2" /> Clear All
            </Button>
          )}
        </div>
      </div>

      {/* Leaderboard */}
      {/* Analytics view */}
      {dashView === 'analytics' && <ExecReportAnalytics />}

      {dashView === 'calls' && <>
      {topPerformers.length > 0 && (
        <Leaderboard performers={topPerformers} open={showLeaderboard} onOpenChange={setShowLeaderboard} />
      )}

      {/* KPI cards */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-xs font-medium uppercase tracking-wider text-[#5F5E5A]">Call Quality Overview</h2>
          <span className="text-xs text-[#5F5E5A]">
            {dateFilter ? new Date(dateFilter).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'All dates'}
          </span>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-card border-l-4 border-[#F5A623] rounded-xl p-4 shadow-[0_2px_12px_rgba(0,0,0,0.06)] flex flex-col justify-between transition-all duration-300 hover:-translate-y-0.5 hover:shadow-xl">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#5F5E5A] uppercase tracking-wider">Calls Analysed</span>
              <div className="w-7 h-7 rounded-full bg-[#F5A623]/10 text-[#F5A623] flex items-center justify-center shrink-0">
                <BarChart3 className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-3">
              <h3 className="text-[32px] leading-tight font-medium text-foreground tabular-nums"><AnimatedCount value={filteredStats.total} /></h3>
              <span className="mt-2 inline-block px-2.5 py-1 rounded-full text-[11px] font-medium bg-[#F5A623]/10 text-[#F5A623]">Calls evaluated by LLM</span>
            </div>
          </div>

          {/* Quality Score — accent card, highest priority metric */}
          <div className="bg-gradient-to-br from-[#1D9E75] to-[#167A5B] border-l-4 border-white/20 rounded-xl p-4 shadow-[0_4px_16px_rgba(29,158,117,0.25)] flex flex-col justify-between transition-all duration-300 hover:-translate-y-0.5 hover:shadow-xl">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-white/75 uppercase tracking-wider">Quality Score</span>
              <div className="w-7 h-7 rounded-full bg-card/15 text-white flex items-center justify-center shrink-0">
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-3">
              <h3 className="text-[32px] leading-tight font-medium text-white tabular-nums">
                {filteredStats.avg != null ? <><AnimatedCount value={filteredStats.avg} />/100</> : '—'}
              </h3>
              <span className="mt-2 inline-block px-2.5 py-1 rounded-full text-[11px] font-medium bg-card/15 text-white">
                Target: 75/100
              </span>
            </div>
          </div>

          <div className="bg-card border-l-4 border-[#D85A30] rounded-xl p-4 shadow-[0_2px_12px_rgba(0,0,0,0.06)] flex flex-col justify-between transition-all duration-300 hover:-translate-y-0.5 hover:shadow-xl">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#5F5E5A] uppercase tracking-wider">Issues Detected</span>
              <div className="w-7 h-7 rounded-full bg-[#D85A30]/10 text-[#D85A30] flex items-center justify-center shrink-0">
                <Phone className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-3">
              <h3 className="text-[32px] leading-tight font-medium text-foreground tabular-nums"><AnimatedCount value={filteredStats.monologues} /></h3>
              <span className="mt-2 inline-block px-2.5 py-1 rounded-full text-[11px] font-medium bg-[#D85A30]/10 text-[#D85A30]">Monologues (agent spoke 85%+)</span>
            </div>
          </div>

          <div className={`bg-card border-l-4 ${scoreTrend == null ? 'border-border' : scoreTrend >= 0 ? 'border-[#639922]' : 'border-[#D85A30]'} rounded-xl p-4 shadow-[0_2px_12px_rgba(0,0,0,0.06)] flex flex-col justify-between transition-all duration-300 hover:-translate-y-0.5 hover:shadow-xl`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#5F5E5A] uppercase tracking-wider">Trend vs Last Week</span>
              <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${scoreTrend == null ? 'bg-muted text-muted-foreground' : scoreTrend >= 0 ? 'bg-[#639922]/10 text-[#639922]' : 'bg-[#D85A30]/10 text-[#D85A30]'}`}>
                <TrendingUp className={`w-4 h-4 ${scoreTrend != null && scoreTrend < 0 ? 'rotate-180' : ''}`} />
              </div>
            </div>
            <div className="mt-3">
              <h3 className="text-[32px] leading-tight font-medium text-foreground tabular-nums">
                {scoreTrend == null ? '—' : `${scoreTrend > 0 ? '+' : ''}${scoreTrend}%`}
              </h3>
              <span className={`mt-2 inline-block px-2.5 py-1 rounded-full text-[11px] font-medium ${scoreTrend == null ? 'bg-muted text-muted-foreground' : scoreTrend >= 0 ? 'bg-[#639922]/10 text-[#639922]' : 'bg-[#D85A30]/10 text-[#D85A30]'}`}>
                {scoreTrend == null ? 'Not enough data yet' : 'Avg score, week over week'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Trend chart + Quick insights — side by side, chart left-aligned */}
      <div className="flex flex-col lg:flex-row gap-4 items-stretch">
        <Card className="flex-[3] min-w-0">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2 font-medium justify-start text-left">
              <TrendingUp className="w-4 h-4 text-[#F5A623]" /> Quality Score Trend
              <span className="text-xs font-normal text-[#5F5E5A]">— last 7 days with data</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <TrendChart data={trendSeries} />
          </CardContent>
        </Card>

        {(topPerformers[0] || needsReviewPerformer) && (
          <div className="flex flex-col gap-3 lg:flex-[2] lg:min-w-0">
            {topPerformers[0] && (
              <div className="flex-1 flex items-center gap-3 rounded-xl border border-[#639922]/25 bg-[#639922]/15 px-4 py-3">
                <span className="text-lg">⚡</span>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-[#639922]">Top Performer</p>
                  <p className="text-sm font-semibold text-foreground truncate">
                    {topPerformers[0].name} — {topPerformers[0].avg} pts avg ({topPerformers[0].callCount} call{topPerformers[0].callCount !== 1 ? 's' : ''})
                  </p>
                </div>
                <Button size="sm" variant="outline" className="border-[#639922]/40 text-[#639922] hover:bg-[#639922]/10 shrink-0" onClick={() => setShowLeaderboard((v) => !v)}>
                  {showLeaderboard ? 'Hide' : 'View'}
                </Button>
              </div>
            )}
            {needsReviewPerformer && needsReviewPerformer.avg < 60 && (
              <div className="flex-1 flex items-center gap-3 rounded-xl border border-[#D85A30]/25 bg-[#D85A30]/15 px-4 py-3">
                <span className="text-lg">🚨</span>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-[#D85A30]">Needs Review</p>
                  <p className="text-sm font-semibold text-foreground truncate">
                    {needsReviewPerformer.name} — {needsReviewPerformer.avg} pts avg ({needsReviewPerformer.callCount} call{needsReviewPerformer.callCount !== 1 ? 's' : ''})
                  </p>
                </div>
                <Button
                  size="sm" variant="outline" className="border-[#D85A30]/40 text-[#D85A30] hover:bg-[#D85A30]/10 shrink-0"
                  onClick={() => setExecutiveFilter((v) => v === needsReviewPerformer.name ? 'all' : needsReviewPerformer.name)}
                >
                  {executiveFilter === needsReviewPerformer.name ? 'Clear Filter' : 'Filter'}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Filter bar — compact top row */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[12rem] flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search by executive name or recording ID…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 bg-[hsl(var(--surface-2))] border-border rounded-lg"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className={`flex items-center gap-1.5 h-9 px-3 rounded-lg border text-sm transition-colors ${
              dateFilter
                ? 'bg-[#F87217]/10 border-[#F87217]/40 text-[#F87217]'
                : 'bg-[hsl(var(--surface-2))] border-border text-foreground'
            }`}>
              <CalendarDays className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
              <input
                type="date"
                value={dateFilter}
                max={today}
                onChange={(e) => setDateFilter(e.target.value)}
                className="bg-transparent outline-none text-sm cursor-pointer w-[130px]"
              />
              {dateFilter && (
                <button
                  onClick={() => setDateFilter('')}
                  className="ml-1 text-[10px] font-bold text-[#F87217] hover:underline"
                >
                  Clear
                </button>
              )}
            </div>
            <div className={`flex items-center h-9 rounded-lg shadow-sm border overflow-hidden ${showFilters ? 'bg-[#F87217] border-[#F87217]' : 'bg-card border-border'}`}>
              <button
                onClick={() => setShowFilters(true)}
                className={`flex items-center gap-2 px-3 h-full text-sm font-medium transition-colors ${showFilters ? 'text-white' : 'text-foreground/80 hover:bg-muted'}`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Filters
                {panelFilterCount > 0 && (
                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none ${showFilters ? 'bg-card/20 text-white' : 'bg-[#F87217] text-white'}`}>
                    {panelFilterCount}
                  </span>
                )}
              </button>
              {panelFilterCount > 0 && (
                <button
                  onClick={() => {
                    setPendingScoreFilters(DEFAULT_SCORE_FILTERS);
                    setScoreFilters(DEFAULT_SCORE_FILTERS);
                    setCategoryFilter('all');
                    setSubCategoryFilter('all');
                  }}
                  title="Clear these filters"
                  aria-label="Clear filters"
                  className={`flex items-center justify-center w-8 h-full border-l transition-colors ${
                    showFilters
                      ? 'border-white/20 text-white/80 hover:bg-card/10 hover:text-white'
                      : 'border-border text-muted-foreground hover:bg-muted hover:text-muted-foreground'
                  }`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <Button
              size="sm"
              className={`h-9 gap-2 rounded-lg shadow-sm ${selectMode ? 'bg-[#F87217] text-white hover:bg-[#C2560E]' : 'bg-card text-foreground/80 border border-border hover:bg-muted'}`}
              onClick={() => selectMode ? exitSelectMode() : setSelectMode(true)}
            >
              <MousePointerClick className="w-4 h-4" />
              {selectMode
                ? `${selectedCalls.length} selected`
                : 'Select'}
            </Button>
            <ExecutiveCompareControl scorecards={scorecards} />
            {sheetsUrl && (
              <>
                <a href={sheetsUrl} target="_blank" rel="noopener noreferrer">
                  <Button size="sm" className="h-9 gap-2 rounded-lg shadow-sm bg-card text-foreground/80 border border-border hover:bg-muted">
                    <ExternalLink className="w-3.5 h-3.5" /> Open Sheet
                  </Button>
                </a>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button size="sm" className="h-9 gap-2 rounded-lg shadow-sm bg-card text-foreground/80 border border-border hover:bg-muted">
                      <Download className="w-3.5 h-3.5" /> Export
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-48 p-1.5" align="end">
                    {[
                      { fmt: 'pdf', label: 'PDF', icon: FileText },
                      { fmt: 'xlsx', label: 'Excel', icon: FileSpreadsheet },
                      { fmt: 'csv', label: 'CSV', icon: FileType2 },
                    ].map(({ fmt, label, icon: Icon }) => (
                      <a key={fmt} href={exportSheetUrl(fmt)} target="_blank" rel="noopener noreferrer">
                        <button className="w-full flex items-center gap-2 px-2.5 py-1.5 text-sm rounded-md hover:bg-[hsl(var(--surface-2))] text-left">
                          <Icon className="w-4 h-4 text-muted-foreground" /> {label}
                        </button>
                      </a>
                    ))}
                  </PopoverContent>
                </Popover>
              </>
            )}
          </div>
        </div>

        {/* Active filter chips */}
        {activeFilterChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {activeFilterChips.map((chip) => (
              <span
                key={chip.key}
                className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full text-xs font-medium bg-[#F87217]/8 text-[#F87217] border border-[#F87217]/20"
              >
                {chip.label}
                <button
                  onClick={chip.onRemove}
                  className="p-0.5 rounded-full hover:bg-[#F87217]/15 transition-colors"
                  aria-label={`Remove ${chip.label} filter`}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
            {hasFilters && (
              <button onClick={clearAll} className="text-xs font-semibold text-[#F87217] hover:underline px-1">
                Clear all
              </button>
            )}
          </div>
        )}
      </div>

      {/* Filters slide-over drawer */}
      <ScheduleDrawer
        open={showFilters}
        onOpenChange={setShowFilters}
        title="Filters"
        subtitle={panelFilterCount > 0 ? `${panelFilterCount} active` : 'Refine the calls shown below'}
      >
        <div className="flex flex-col h-full">
          <div className="flex-1 space-y-6">
            {/* Call Quality Scores section */}
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground mb-3">Call Quality Scores</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-4">
                {SCORE_DIMENSION_FILTERS.map(({ dim, label }) => (
                  <div key={dim}>
                    <p className="text-[11px] text-muted-foreground mb-1.5">{label}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {SCORE_CHIP_OPTIONS.map(({ label: cl, value: cv }) => {
                        const active = pendingScoreFilters[dim] === cv;
                        return (
                          <button
                            key={cv}
                            onClick={() => setPendingScoreFilters((p) => ({ ...p, [dim]: cv }))}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                              active
                                ? 'bg-[#F87217] border-[#F87217] text-white'
                                : 'bg-card border-border text-muted-foreground hover:bg-[hsl(var(--surface-2))]'
                            }`}
                          >
                            {cl}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Lead Category section */}
            <div className="pt-5 border-t border-border">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground mb-3">Lead Category</p>
              <div className="grid grid-cols-1 gap-4">
                <div>
                  <p className="text-[11px] text-muted-foreground mb-1.5">Category</p>
                  <Select value={categoryFilter} onValueChange={(v) => { setCategoryFilter(v); setSubCategoryFilter('all'); }}>
                    <SelectTrigger className="h-8 text-xs bg-[hsl(var(--surface-2))] border-border rounded-lg">
                      <SelectValue placeholder="All Categories" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Categories</SelectItem>
                      {categoryList.map((v) => (
                        <SelectItem key={v} value={v}>{v}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground mb-1.5">Sub Category</p>
                  <Select value={subCategoryFilter} onValueChange={setSubCategoryFilter}>
                    <SelectTrigger className="h-8 text-xs bg-[hsl(var(--surface-2))] border-border rounded-lg">
                      <SelectValue placeholder="All Sub Categories" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Sub Categories</SelectItem>
                      {subCategoryList.map((v) => (
                        <SelectItem key={v} value={v}>{v}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          </div>

          {/* Sticky footer actions — pinned to the bottom of the drawer, not the page */}
          <div className="sticky bottom-0 -mx-5 -mb-5 mt-6 px-5 py-4 bg-card border-t border-border flex items-center gap-2">
            <Button
              size="sm"
              className="flex-1 bg-[#F87217] hover:bg-[#C2560E] rounded-lg"
              onClick={() => { setScoreFilters({ ...pendingScoreFilters }); setShowFilters(false); }}
            >
              Apply Filters
            </Button>
            <Button
              size="sm" variant="outline" className="rounded-lg"
              onClick={() => { setPendingScoreFilters(DEFAULT_SCORE_FILTERS); setScoreFilters(DEFAULT_SCORE_FILTERS); setCategoryFilter('all'); setSubCategoryFilter('all'); }}
            >
              Reset
            </Button>
          </div>
        </div>
      </ScheduleDrawer>

      {/* Table */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
          <CardTitle className="text-base flex items-center gap-2">
            <BarChart3 className="w-4 h-4" /> Analysed Calls
            {hasFilters && (
              <span className="text-xs font-normal text-muted-foreground ml-1">
                ({filteredCalls.length} of {calls.length})
              </span>
            )}
          </CardTitle>

          {selectMode && selectedCalls.length > 0 && (
            <div className="flex items-center gap-3 rounded-xl border border-border bg-[hsl(var(--surface-2))] px-4 py-2">
              <Button size="sm" variant="outline" className="gap-2" onClick={downloadSelectedReports}>
                <Download className="w-4 h-4" /> Download Report
              </Button>
              <Button size="sm" variant="outline" className="gap-2" onClick={() => setSelectEmailOpen(true)}>
                <Mail className="w-4 h-4" /> Send via Mail
              </Button>
              <button
                onClick={exitSelectMode}
                className="ml-1 p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-border transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="py-12 text-center text-muted-foreground text-sm">Loading…</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-muted-foreground text-xs uppercase tracking-wide">
                    <th className="pl-4 py-3 w-8">
                      {selectMode && (
                        <Checkbox
                          checked={filteredCalls.length > 0 && filteredCalls.every((c) => selectedCalls.includes(c.audio_id))}
                          onCheckedChange={toggleSelectAll}
                        />
                      )}
                    </th>
                    <th className="px-4 py-3 text-left">Executive</th>
                    <th className="px-4 py-3 text-left">
                      <button
                        className="flex items-center gap-0.5 group"
                        onClick={() => setSort(s => s === 'newest' ? 'oldest' : 'newest')}
                      >
                        Time
                        <span className="flex flex-col ml-1">
                          <ChevronUp className={`w-3 h-3 -mb-1 ${sort === 'oldest' ? 'text-[#F87217]' : 'text-muted-foreground/40 group-hover:text-muted-foreground'}`} />
                          <ChevronDown className={`w-3 h-3 ${sort === 'newest' ? 'text-[#F87217]' : 'text-muted-foreground/40 group-hover:text-muted-foreground'}`} />
                        </span>
                      </button>
                    </th>
                    <th className="px-4 py-3 text-left">
                      <ColFilter label="Type" value={typeFilter} onChange={setTypeFilter}
                        options={[{ label: 'All', value: 'all' }, { label: 'Dialogue', value: 'dialogue' }, { label: 'Monologue', value: 'monologue' }]} />
                    </th>
                    <th className="px-4 py-3 text-left">
                      <ColFilter label="Lead" value={leadFilter} onChange={setLeadFilter}
                        options={[{ label: 'All', value: 'all' }, { label: 'Hot', value: 'hot' }, { label: 'Warm', value: 'warm' }, { label: 'Cold', value: 'cold' }]} />
                    </th>
                    <th className="px-4 py-3 text-left">
                      <ColFilter label="Outcome" value={outcomeFilter} onChange={setOutcomeFilter}
                        options={[{ label: 'All', value: 'all' }, ...OUTCOME_OPTIONS.map(o => ({ label: o, value: o }))]} />
                    </th>
                    <th className="px-4 py-3 text-left min-w-[180px]">
                      <button
                        className="flex items-center gap-0.5 group"
                        onClick={() => setSort(s => s === 'score_desc' ? 'score_asc' : 'score_desc')}
                      >
                        Score
                        <span className="flex flex-col ml-1">
                          <ChevronUp className={`w-3 h-3 -mb-1 ${sort === 'score_asc' ? 'text-[#F87217]' : 'text-muted-foreground/40 group-hover:text-muted-foreground'}`} />
                          <ChevronDown className={`w-3 h-3 ${sort === 'score_desc' ? 'text-[#F87217]' : 'text-muted-foreground/40 group-hover:text-muted-foreground'}`} />
                        </span>
                      </button>
                    </th>
                    {isAdmin && <th className="px-4 py-3 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {calls.length === 0 ? (
                    <tr><td colSpan={99} className="py-12 text-center text-muted-foreground text-sm">No analysed calls yet. Upload a recording to get started.</td></tr>
                  ) : filteredCalls.length === 0 ? (
                    <tr><td colSpan={99} className="py-12 text-center text-muted-foreground text-sm">No calls match the current filters.</td></tr>
                  ) : filteredCalls.map((call, i) => (
                    <CallRow key={call.audio_id || i} call={call} isAdmin={isAdmin} onRefresh={load} onDelete={(id) => setCalls(prev => prev.filter(c => c.audio_id !== id))} weights={weights} selectMode={selectMode} isSelected={selectedCalls.includes(call.audio_id)} onToggle={toggleCall} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Email dialog for selected executives */}
      <Dialog open={selectEmailOpen} onOpenChange={(v) => { setSelectEmailOpen(v); if (!v) setSelectEmails([]); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#F87217]" />
              Send report via email
            </DialogTitle>
            <p className="text-xs text-muted-foreground pt-1">{selectedCalls.length} call{selectedCalls.length !== 1 ? 's' : ''} selected</p>
          </DialogHeader>
          <div className="space-y-3">
            <MultiEmailInput ref={selectEmailsInputRef} emails={selectEmails} onChange={setSelectEmails} />
            <p className="text-[11px] text-muted-foreground">Press Enter or comma to add each address.</p>
            <Button onClick={sendSelectedReports} disabled={selectSending} className="w-full">
              {selectSending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Mail className="w-4 h-4 mr-2" />}
              Send{selectEmails.length > 1 ? ` (${selectEmails.length})` : ''}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      </>}
    </div>
  );
}
