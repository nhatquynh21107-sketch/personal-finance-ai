"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ExternalLink,
  Newspaper,
  Plus,
  Search,
  Sparkles,
  Star,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import { apiFetch, formatAssetPrice } from "@/lib/api";

interface AssetSummary {
  symbol: string;
  name: string;
  asset_type: string;
  exchange: string;
  currency: string;
  sector?: string | null;
  current_price: number;
  prev_close: number;
  change: number;
  change_pct: number;
  volume: number;
}

interface AssetDetail extends AssetSummary {
  description?: string | null;
  open_price: number;
  day_high: number;
  day_low: number;
  market_cap?: number | null;
  pe_ratio?: number | null;
  week_52_high: number;
  week_52_low: number;
  returns: Record<string, number>;
  history: Array<{ date: string; open: number; high: number; low: number; close: number; volume: number }>;
  forecast: {
    model: string;
    horizon_days: number;
    signal: string;
    expected_return_pct: number;
    points: Array<{ date: string; p10: number; p50: number; p90: number }>;
  };
}

interface NewsItem {
  id: string;
  title: string;
  source: string;
  published_ago: string;
  category: string;
  symbols: string[];
  summary: string;
  url: string;
}

interface WatchlistEntry extends AssetSummary {
  id: string;
  starred: boolean;
}

const TIMEFRAMES = ["1D", "5D", "1M", "3M", "YTD", "1Y", "5Y"];

export default function MarketTab({ refreshSignal }: { refreshSignal: number }) {
  const [ticker, setTicker] = useState<AssetSummary[]>([]);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [trends, setTrends] = useState<{ top_gainers_vn: AssetSummary[]; top_losers_vn: AssetSummary[] }>({
    top_gainers_vn: [],
    top_losers_vn: [],
  });
  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>([]);

  const [selectedSymbol, setSelectedSymbol] = useState("AAPL");
  const [rangeKey, setRangeKey] = useState("1M");
  const [showForecast, setShowForecast] = useState(true);
  const [detail, setDetail] = useState<AssetDetail | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [suggestions, setSuggestions] = useState<AssetSummary[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const [removeTarget, setRemoveTarget] = useState<WatchlistEntry | null>(null);

  const loadWatchlist = useCallback(async () => {
    try {
      const wl = await apiFetch<{ items: WatchlistEntry[] }>("/watchlist");
      setWatchlist(wl.items);
    } catch {
      // ignore
    }
  }, []);

  const loadStaticMarket = useCallback(async () => {
    try {
      const [t, n, tr] = await Promise.all([
        apiFetch<AssetSummary[]>("/market/ticker"),
        apiFetch<NewsItem[]>("/market/news"),
        apiFetch<{ top_gainers_vn: AssetSummary[]; top_losers_vn: AssetSummary[] }>("/market/trends"),
      ]);
      setTicker(t);
      setNews(n);
      setTrends(tr);
    } catch {
      // ignore
    }
  }, []);

  const loadDetail = useCallback(async (sym: string, rng: string) => {
    try {
      const d = await apiFetch<AssetDetail>(`/market/assets/${encodeURIComponent(sym)}?range=${rng}`);
      setDetail(d);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadStaticMarket();
    loadWatchlist();
  }, [loadStaticMarket, loadWatchlist, refreshSignal]);

  useEffect(() => {
    loadDetail(selectedSymbol, rangeKey);
  }, [loadDetail, selectedSymbol, rangeKey]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch<AssetSummary[]>(`/market/search?q=${encodeURIComponent(q)}`);
        setSuggestions(res);
      } catch {
        setSuggestions([]);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  async function handleAddWatchlist(symbol: string) {
    await apiFetch("/watchlist", {
      method: "POST",
      body: JSON.stringify({ symbol }),
    }).catch(() => {});
    await loadWatchlist();
  }

  async function handleToggleStar(item: WatchlistEntry) {
    await apiFetch(`/watchlist/${item.id}/star`, {
      method: "PATCH",
      body: JSON.stringify({ starred: !item.starred }),
    }).catch(() => {});
    await loadWatchlist();
  }

  async function confirmRemoveWatchlist() {
    if (!removeTarget) return;
    await apiFetch(`/watchlist/${removeTarget.id}`, { method: "DELETE" }).catch(() => {});
    setRemoveTarget(null);
    await loadWatchlist();
  }

  const combinedChartData = useMemo(() => {
    if (!detail) return [];
    const hist = detail.history.map((h) => ({
      date: h.date.slice(5),
      close: h.close,
      p50: null as number | null,
      p90: null as number | null,
      p10: null as number | null,
    }));
    if (!showForecast || !detail.forecast?.points?.length) {
      return hist;
    }
    const lastClose = detail.history[detail.history.length - 1]?.close ?? detail.current_price;
    if (hist.length > 0) {
      hist[hist.length - 1].p50 = lastClose;
      hist[hist.length - 1].p90 = lastClose;
      hist[hist.length - 1].p10 = lastClose;
    }
    const fc = detail.forecast.points.map((p) => ({
      date: p.date.slice(5),
      close: null as number | null,
      p50: p.p50,
      p90: p.p90,
      p10: p.p10,
    }));
    return [...hist, ...fc];
  }, [detail, showForecast]);

  const inWatchlist = watchlist.some((w) => w.symbol === selectedSymbol);

  return (
    <div className="space-y-5">
      {/* Live Ticker Strip */}
      <div className="bg-white rounded-2xl border border-slate-200/80 py-2.5 overflow-hidden shadow-xs">
        <div className="animate-ticker flex items-center gap-3 px-3">
          {[...ticker, ...ticker].map((item, idx) => {
            const up = item.change_pct >= 0;
            return (
              <button
                key={`${item.symbol}-${idx}`}
                type="button"
                onClick={() => setSelectedSymbol(item.symbol)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs transition shrink-0 cursor-pointer ${
                  selectedSymbol === item.symbol
                    ? "border-violet-400 bg-violet-50"
                    : "border-slate-100 bg-slate-50/70 hover:border-slate-300"
                }`}
              >
                <span className="font-bold text-slate-900">{item.symbol}</span>
                <span className="text-slate-700 font-medium">
                  {formatAssetPrice(item.current_price, item.currency)}
                </span>
                <span className={`font-semibold ${up ? "text-emerald-600" : "text-red-600"}`}>
                  {up ? "+" : ""}
                  {item.change_pct}%
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3-Column Market Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left Column: Financial News */}
        <div className="xl:col-span-3 bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-3 h-fit">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
            <Newspaper className="w-4 h-4 text-violet-600" />
            <h3 className="font-bold text-sm text-slate-900">Tin tức tài chính mới nhất</h3>
          </div>
          <div className="space-y-3">
            {news.map((item) => (
              <a
                key={item.id}
                href={item.url}
                target="_blank"
                rel="noreferrer"
                className="block p-3 rounded-xl border border-slate-100 hover:border-violet-200 hover:bg-violet-50/30 transition group"
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-violet-50 text-violet-700">
                    {item.category}
                  </span>
                  <span className="text-[11px] text-slate-400">{item.published_ago}</span>
                </div>
                <h4 className="text-xs font-semibold text-slate-900 group-hover:text-violet-700 leading-snug line-clamp-2">
                  {item.title}
                </h4>
                <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{item.summary}</p>
                <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
                  <span>{item.source}</span>
                  <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100 text-violet-600" />
                </div>
              </a>
            ))}
          </div>
        </div>

        {/* Center Column: Autocomplete Search + Asset Detail + Chart + Forecast */}
        <div className="xl:col-span-6 space-y-5">
          {/* Search Bar */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-4 top-3.5" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm kiếm mã cổ phiếu, crypto, hàng hóa (VD: AAPL, FPT, VCB, BTC, Vàng)..."
              className="w-full pl-11 pr-4 py-3 rounded-2xl bg-white border border-slate-200 text-sm shadow-xs focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500"
            />
            {showSuggestions && suggestions.length > 0 && (
              <div className="absolute z-30 mt-1.5 w-full bg-white rounded-2xl border border-slate-200 shadow-lg overflow-hidden">
                {suggestions.map((s) => (
                  <button
                    key={s.symbol}
                    type="button"
                    onMouseDown={() => {
                      setSelectedSymbol(s.symbol);
                      setSearchQuery("");
                      setShowSuggestions(false);
                    }}
                    className="w-full px-4 py-2.5 flex items-center justify-between hover:bg-violet-50 text-left transition cursor-pointer"
                  >
                    <div>
                      <div className="font-bold text-sm text-slate-900">
                        {s.symbol}{" "}
                        <span className="text-xs font-normal text-slate-400">({s.exchange})</span>
                      </div>
                      <div className="text-xs text-slate-500">{s.name}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs font-semibold text-slate-900">
                        {formatAssetPrice(s.current_price, s.currency)}
                      </div>
                      <div
                        className={`text-[11px] font-semibold ${
                          s.change_pct >= 0 ? "text-emerald-600" : "text-red-600"
                        }`}
                      >
                        {s.change_pct >= 0 ? "+" : ""}
                        {s.change_pct}%
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Asset Detail Card */}
          {detail && (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-2xl font-bold text-slate-900">{detail.symbol}</h2>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
                      {detail.exchange}
                    </span>
                    {detail.sector && (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-violet-50 text-violet-700">
                        {detail.sector}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-slate-500 mt-0.5">{detail.name}</p>
                </div>

                <button
                  type="button"
                  onClick={() => handleAddWatchlist(detail.symbol)}
                  disabled={inWatchlist}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    inWatchlist
                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                      : "bg-violet-600 hover:bg-violet-700 text-white"
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  {inWatchlist ? "Đã trong Watchlist" : "Danh sách theo dõi"}
                </button>
              </div>

              {/* Price + Timeframes */}
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <div className="text-3xl font-bold text-slate-900">
                    {formatAssetPrice(detail.current_price, detail.currency)}
                  </div>
                  <div
                    className={`inline-flex items-center gap-1 text-sm font-semibold mt-1 ${
                      detail.change_pct >= 0 ? "text-emerald-600" : "text-red-600"
                    }`}
                  >
                    {detail.change_pct >= 0 ? (
                      <TrendingUp className="w-4 h-4" />
                    ) : (
                      <TrendingDown className="w-4 h-4" />
                    )}
                    {detail.change >= 0 ? "+" : ""}
                    {detail.change} ({detail.change_pct >= 0 ? "+" : ""}
                    {detail.change_pct}%)
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {TIMEFRAMES.map((tf) => (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => setRangeKey(tf)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                        rangeKey === tf
                          ? "bg-violet-600 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {tf}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setShowForecast((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                      showForecast
                        ? "border-violet-500 bg-violet-50 text-violet-700"
                        : "border-slate-200 text-slate-500"
                    }`}
                  >
                    <Sparkles className="w-3 h-3" />
                    Dự báo TFT 5D
                  </button>
                </div>
              </div>

              {/* Price + Forecast Chart */}
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={combinedChartData}>
                    <defs>
                      <linearGradient id="priceFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#7c3aed" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#7c3aed" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#64748b" }} />
                    <YAxis
                      domain={["auto", "auto"]}
                      tick={{ fontSize: 11, fill: "#64748b" }}
                      width={62}
                    />
                    <Tooltip contentStyle={{ borderRadius: 12, borderColor: "#e2e8f0", fontSize: 12 }} />
                    <Area
                      type="monotone"
                      dataKey="close"
                      name="Giá đóng cửa"
                      stroke="#7c3aed"
                      strokeWidth={2.5}
                      fill="url(#priceFill)"
                      connectNulls
                    />
                    {showForecast && (
                      <>
                        <Area
                          type="monotone"
                          dataKey="p90"
                          name="Biên trên P90"
                          stroke="#10b981"
                          strokeDasharray="3 3"
                          fill="#10b981"
                          fillOpacity={0.08}
                          connectNulls
                        />
                        <Line
                          type="monotone"
                          dataKey="p50"
                          name="Dự báo trung vị P50"
                          stroke="#059669"
                          strokeWidth={2.5}
                          strokeDasharray="5 4"
                          dot={{ r: 3 }}
                          connectNulls
                        />
                        <Line
                          type="monotone"
                          dataKey="p10"
                          name="Biên dưới P10"
                          stroke="#f59e0b"
                          strokeWidth={1.5}
                          strokeDasharray="3 3"
                          dot={false}
                          connectNulls
                        />
                      </>
                    )}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>

              {/* TFT Forecast Summary Banner */}
              {showForecast && detail.forecast && (
                <div className="rounded-xl bg-gradient-to-r from-violet-50 to-emerald-50/70 border border-violet-200/70 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-semibold text-violet-800">{detail.forecast.model}:</span>{" "}
                    <span className="text-slate-700 font-medium">{detail.forecast.signal}</span>
                  </div>
                  <div className="font-semibold text-emerald-700">
                    Kỳ vọng 5 ngày: {detail.forecast.expected_return_pct >= 0 ? "+" : ""}
                    {detail.forecast.expected_return_pct}%
                  </div>
                </div>
              )}

              {/* Market Stats Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="text-[11px] text-slate-500">Giá mở cửa</div>
                  <div className="font-semibold text-sm text-slate-900 mt-0.5">
                    {formatAssetPrice(detail.open_price, detail.currency)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="text-[11px] text-slate-500">Đóng cửa trước</div>
                  <div className="font-semibold text-sm text-slate-900 mt-0.5">
                    {formatAssetPrice(detail.prev_close, detail.currency)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="text-[11px] text-slate-500">Cao / Thấp ngày</div>
                  <div className="font-semibold text-xs text-slate-900 mt-1">
                    {detail.day_high.toLocaleString()} / {detail.day_low.toLocaleString()}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="text-[11px] text-slate-500">Biên độ 52 tuần</div>
                  <div className="font-semibold text-xs text-slate-900 mt-1">
                    {detail.week_52_low.toLocaleString()} – {detail.week_52_high.toLocaleString()}
                  </div>
                </div>
              </div>

              {/* Returns 1M / 3M / 6M / 1Y */}
              <div className="grid grid-cols-4 gap-2">
                {(["1M", "3M", "6M", "1Y"] as const).map((period) => {
                  const val = detail.returns[period] ?? 0;
                  return (
                    <div key={period} className="rounded-xl border border-slate-100 p-2.5 text-center">
                      <div className="text-[11px] text-slate-400">Hiệu suất {period}</div>
                      <div
                        className={`text-sm font-bold mt-0.5 ${
                          val >= 0 ? "text-emerald-600" : "text-red-600"
                        }`}
                      >
                        {val >= 0 ? "+" : ""}
                        {val}%
                      </div>
                    </div>
                  );
                })}
              </div>

              {detail.description && (
                <p className="text-xs text-slate-500 leading-relaxed pt-1 border-t border-slate-100">
                  {detail.description}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Right Column: My Watchlist + Top Gainers & Losers VN */}
        <div className="xl:col-span-3 space-y-5">
          {/* My Watchlist */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-bold text-sm text-slate-900">My Watchlist</h3>
              <span className="text-[11px] text-slate-400">{watchlist.length} mã</span>
            </div>

            {watchlist.length === 0 ? (
              <div className="text-xs text-slate-400 py-4 text-center">
                Chưa có mã theo dõi. Chọn cổ phiếu rồi nhấn &ldquo;+ Danh sách theo dõi&rdquo;.
              </div>
            ) : (
              <div className="space-y-2">
                {watchlist.map((item) => {
                  const up = item.change_pct >= 0;
                  return (
                    <div
                      key={item.id}
                      onClick={() => setSelectedSymbol(item.symbol)}
                      className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 cursor-pointer transition ${
                        selectedSymbol === item.symbol
                          ? "border-violet-400 bg-violet-50/50"
                          : "border-slate-100 hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleStar(item);
                          }}
                          title="Đánh dấu ưu tiên"
                          className="p-1 rounded hover:bg-amber-50 cursor-pointer"
                        >
                          <Star
                            className={`w-3.5 h-3.5 ${
                              item.starred ? "fill-amber-400 text-amber-400" : "text-slate-300"
                            }`}
                          />
                        </button>
                        <div className="min-w-0">
                          <div className="font-bold text-xs text-slate-900">{item.symbol}</div>
                          <div className="text-[11px] text-slate-400 truncate">{item.name}</div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          <div className="text-xs font-semibold text-slate-900">
                            {formatAssetPrice(item.current_price, item.currency)}
                          </div>
                          <div className={`text-[11px] font-semibold ${up ? "text-emerald-600" : "text-red-600"}`}>
                            {up ? "+" : ""}
                            {item.change_pct}%
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRemoveTarget(item);
                          }}
                          title="Xóa khỏi Watchlist"
                          className="p-1 rounded text-slate-300 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Top Gainers VN */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-2.5">
            <h3 className="font-bold text-sm text-emerald-700 flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4" />
              Top Tăng VN
            </h3>
            {trends.top_gainers_vn.map((g) => (
              <button
                key={g.symbol}
                type="button"
                onClick={() => setSelectedSymbol(g.symbol)}
                className="w-full flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-slate-50 text-left cursor-pointer"
              >
                <div>
                  <div className="text-xs font-bold text-slate-900">{g.symbol}</div>
                  <div className="text-[11px] text-slate-400 truncate max-w-[130px]">{g.name}</div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-semibold text-slate-900">
                    {formatAssetPrice(g.current_price, g.currency)}
                  </div>
                  <div className="text-[11px] font-semibold text-emerald-600">
                    {g.change_pct >= 0 ? "+" : ""}
                    {g.change_pct}%
                  </div>
                </div>
              </button>
            ))}
          </div>

          {/* Top Losers VN */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-2.5">
            <h3 className="font-bold text-sm text-red-600 flex items-center gap-1.5">
              <TrendingDown className="w-4 h-4" />
              Top Giảm VN
            </h3>
            {trends.top_losers_vn.map((l) => (
              <button
                key={l.symbol}
                type="button"
                onClick={() => setSelectedSymbol(l.symbol)}
                className="w-full flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-slate-50 text-left cursor-pointer"
              >
                <div>
                  <div className="text-xs font-bold text-slate-900">{l.symbol}</div>
                  <div className="text-[11px] text-slate-400 truncate max-w-[130px]">{l.name}</div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-semibold text-slate-900">
                    {formatAssetPrice(l.current_price, l.currency)}
                  </div>
                  <div className="text-[11px] font-semibold text-red-600">
                    {l.change_pct >= 0 ? "+" : ""}
                    {l.change_pct}%
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Confirm Remove Watchlist Item */}
      {removeTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-xl border border-slate-200 p-5 space-y-4">
            <h3 className="font-bold text-slate-900">Xóa khỏi danh sách theo dõi</h3>
            <p className="text-sm text-slate-600">
              Bạn có chắc chắn muốn bỏ theo dõi mã{" "}
              <span className="font-semibold text-slate-900">{removeTarget.symbol}</span> không?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRemoveTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-sm font-medium hover:bg-slate-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={confirmRemoveWatchlist}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-medium cursor-pointer"
              >
                Xóa
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
