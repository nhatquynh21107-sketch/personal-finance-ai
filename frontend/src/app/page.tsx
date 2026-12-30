"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Calendar,
  LayoutDashboard,
  LogOut,
  Menu,
  Newspaper,
  RotateCcw,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";
import AIAgentDrawer from "@/components/AIAgentDrawer";
import FinanceTab from "@/components/FinanceTab";
import MarketTab from "@/components/MarketTab";
import {
  apiFetch,
  clearAuthSession,
  formatVND,
  getStoredUser,
  getToken,
  UserProfile,
} from "@/lib/api";

type TabId = "dashboard" | "income" | "expense" | "market";

interface DashboardSummary {
  start_date: string;
  end_date: string;
  total_balance: number;
  total_income: number;
  total_expense: number;
  cashflow_series: Array<{ date: string; income: number; expense: number }>;
  recent_transactions: Array<{
    id: string;
    type: "income" | "expense";
    icon: string;
    title: string;
    amount: number;
    date: string;
    note?: string | null;
  }>;
  expense_breakdown: Array<{ name: string; amount: number }>;
  income_breakdown: Array<{ name: string; amount: number }>;
}

const PIE_COLORS = ["#7c3aed", "#10b981", "#f59e0b", "#ef4444", "#3b82f6", "#ec4899"];

function defaultDateRange() {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - 30);
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
  };
}

export default function HomeApp() {
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [ready, setReady] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>("dashboard");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [logoutConfirm, setLogoutConfirm] = useState(false);
  const [refreshSignal, setRefreshSignal] = useState(0);

  const initRange = useMemo(() => defaultDateRange(), []);
  const [startDate, setStartDate] = useState(initRange.start);
  const [endDate, setEndDate] = useState(initRange.end);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [dashError, setDashError] = useState<string | null>(null);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      router.replace("/auth");
      return;
    }
    const stored = getStoredUser();
    if (stored) setUser(stored);
    apiFetch<UserProfile>("/auth/me")
      .then((profile) => {
        setUser(profile);
        setReady(true);
      })
      .catch(() => {
        clearAuthSession();
        router.replace("/auth");
      });
  }, [router]);

  const loadDashboard = useCallback(async (s: string, e: string) => {
    setDashError(null);
    try {
      const data = await apiFetch<DashboardSummary>(
        `/dashboard/summary?start_date=${s}&end_date=${e}`
      );
      setSummary(data);
    } catch (err) {
      setDashError(err instanceof Error ? err.message : "Không thể tải báo cáo tổng quan.");
    }
  }, []);

  useEffect(() => {
    if (ready) {
      loadDashboard(startDate, endDate);
    }
  }, [ready, loadDashboard, startDate, endDate, refreshSignal]);

  function handleFilterSubmit(e: FormEvent) {
    e.preventDefault();
    if (!startDate || !endDate) {
      setDashError("Vui lòng chọn đầy đủ ngày bắt đầu và ngày kết thúc.");
      return;
    }
    if (startDate > endDate) {
      setDashError("Ngày bắt đầu không được lớn hơn ngày kết thúc.");
      return;
    }
    loadDashboard(startDate, endDate);
  }

  function handleResetFilter() {
    const def = defaultDateRange();
    setStartDate(def.start);
    setEndDate(def.end);
    loadDashboard(def.start, def.end);
  }

  async function handleSeedDemo() {
    await apiFetch("/auth/demo-seed", { method: "POST" }).catch(() => {});
    setRefreshSignal((n) => n + 1);
  }

  function handleLogout() {
    clearAuthSession();
    router.replace("/auth");
  }

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500 text-sm">
        Đang khởi tạo không gian tài chính...
      </div>
    );
  }

  const overviewPie = summary
    ? [
        { name: "Số dư ròng", value: Math.max(0, summary.total_balance), color: "#7c3aed" },
        { name: "Tổng chi tiêu", value: Math.max(0, summary.total_expense), color: "#ef4444" },
        { name: "Tổng thu nhập", value: Math.max(0, summary.total_income), color: "#10b981" },
      ]
    : [];

  const navItems: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "dashboard", label: "Trang chủ", icon: LayoutDashboard },
    { id: "income", label: "Thu nhập", icon: ArrowUpCircle },
    { id: "expense", label: "Chi tiêu", icon: ArrowDownCircle },
    { id: "market", label: "Tin tức & Thị trường", icon: Newspaper },
  ];

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 flex-col bg-white border-r border-slate-200/80 p-5 justify-between sticky top-0 h-screen">
        <div>
          <div className="flex items-center gap-3 px-2 mb-8">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-600 flex items-center justify-center text-white shadow-sm">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-base text-slate-900 leading-tight">FinAgent AI</div>
              <div className="text-[11px] text-slate-400">Quản lý tài chính thông minh</div>
            </div>
          </div>

          {/* User Profile Card */}
          <div className="mb-6 p-3 rounded-2xl bg-slate-50 border border-slate-100 flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-violet-100 text-violet-700 font-bold text-sm flex items-center justify-center shrink-0">
              {user?.full_name?.slice(0, 1).toUpperCase() || "U"}
            </div>
            <div className="min-w-0">
              <div className="font-semibold text-sm text-slate-900 truncate">{user?.full_name}</div>
              <div className="text-[11px] text-slate-500 truncate">{user?.email}</div>
            </div>
          </div>

          <nav className="space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ${
                    active
                      ? "bg-violet-600 text-white shadow-sm shadow-violet-600/20"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        <button
          type="button"
          onClick={() => setLogoutConfirm(true)}
          className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-slate-500 hover:bg-red-50 hover:text-red-600 transition cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Đăng xuất
        </button>
      </aside>

      {/* Mobile Topbar + Drawer */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="lg:hidden bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between sticky top-0 z-30">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-violet-600 text-white flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
            <span className="font-bold text-slate-900">FinAgent AI</span>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen((v) => !v)}
            className="p-2 rounded-lg hover:bg-slate-100"
          >
            {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </header>

        {mobileNavOpen && (
          <div className="lg:hidden bg-white border-b border-slate-200 px-4 py-3 space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium ${
                    activeTab === item.id ? "bg-violet-600 text-white" : "text-slate-600"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {item.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setLogoutConfirm(true)}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium text-red-600"
            >
              <LogOut className="w-4 h-4" />
              Đăng xuất
            </button>
          </div>
        )}

        {/* Main Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeTab === "dashboard" && (
            <div className="space-y-6">
              {/* Dashboard Header + Date Filter */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl font-bold text-slate-900">
                    Báo cáo & Thống kê Tài chính Cá nhân
                  </h1>
                  <p className="text-sm text-slate-500 mt-0.5">
                    Xin chào <span className="font-medium text-slate-800">{user?.full_name}</span> — theo dõi dòng tiền thu chi và xu hướng tiết kiệm của bạn.
                  </p>
                </div>

                <form onSubmit={handleFilterSubmit} className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="bg-transparent focus:outline-none text-slate-700"
                    />
                    <span className="text-slate-400">→</span>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="bg-transparent focus:outline-none text-slate-700"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    Áp dụng
                  </button>
                  <button
                    type="button"
                    onClick={handleResetFilter}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-medium cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Đặt lại
                  </button>
                </form>
              </div>

              {dashError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                  {dashError}
                </div>
              )}

              {/* Empty-state helper for brand new accounts */}
              {summary && summary.total_income === 0 && summary.total_expense === 0 && (
                <div className="rounded-2xl bg-violet-50 border border-violet-200 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-sm text-violet-900">
                    <Sparkles className="w-5 h-5 text-violet-600" />
                    <span>Bạn chưa có giao dịch nào trong 30 ngày qua. Bạn muốn tạo nhanh dữ liệu mẫu để trải nghiệm không?</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleSeedDemo}
                    className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    Khởi tạo dữ liệu mẫu
                  </button>
                </div>
              )}

              {/* 3 KPI Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs flex items-center gap-4">
                  <div className="w-13 h-13 rounded-2xl bg-violet-100 text-violet-700 flex items-center justify-center shrink-0">
                    <Wallet className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="text-xs font-medium text-slate-500">Tổng số dư</div>
                    <div className="text-2xl font-bold text-slate-900 mt-0.5">
                      {formatVND(summary?.total_balance ?? 0)}
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs flex items-center gap-4">
                  <div className="w-13 h-13 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                    <TrendingUp className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="text-xs font-medium text-slate-500">Tổng thu nhập</div>
                    <div className="text-2xl font-bold text-emerald-600 mt-0.5">
                      {formatVND(summary?.total_income ?? 0)}
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs flex items-center gap-4">
                  <div className="w-13 h-13 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                    <TrendingDown className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="text-xs font-medium text-slate-500">Tổng chi tiêu</div>
                    <div className="text-2xl font-bold text-red-600 mt-0.5">
                      {formatVND(summary?.total_expense ?? 0)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Row 2: Dual Area Chart (Income vs Expense) + Financial Overview Donut */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
                  <h3 className="font-bold text-slate-900">Tương quan giữa thu nhập và chi tiêu</h3>
                  <p className="text-xs text-slate-500 mb-4">Biến động dòng tiền theo ngày trong khoảng thời gian đã chọn</p>
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={summary?.cashflow_series || []}>
                        <defs>
                          <linearGradient id="incGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#10b981" stopOpacity={0.25} />
                            <stop offset="95%" stopColor="#10b981" stopOpacity={0.01} />
                          </linearGradient>
                          <linearGradient id="expGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#ef4444" stopOpacity={0.22} />
                            <stop offset="95%" stopColor="#ef4444" stopOpacity={0.01} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                        <XAxis
                          dataKey="date"
                          tickFormatter={(d) => String(d).slice(5)}
                          tick={{ fontSize: 11, fill: "#64748b" }}
                        />
                        <YAxis
                          tickFormatter={(v) => `${Math.round(v / 1000)}k`}
                          tick={{ fontSize: 11, fill: "#64748b" }}
                        />
                        <Tooltip
                          formatter={(v: number, name: string) => [
                            formatVND(v),
                            name === "income" ? "Thu nhập" : "Chi tiêu",
                          ]}
                          contentStyle={{ borderRadius: 12, borderColor: "#e2e8f0" }}
                        />
                        <Area
                          type="monotone"
                          dataKey="income"
                          name="income"
                          stroke="#10b981"
                          strokeWidth={2.5}
                          fill="url(#incGrad)"
                        />
                        <Area
                          type="monotone"
                          dataKey="expense"
                          name="expense"
                          stroke="#ef4444"
                          strokeWidth={2.5}
                          fill="url(#expGrad)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs flex flex-col justify-between">
                  <div>
                    <h3 className="font-bold text-slate-900">Tổng quan tài chính</h3>
                    <p className="text-xs text-slate-500">Tỷ trọng số dư, thu nhập & chi tiêu</p>
                  </div>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={overviewPie}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={56}
                          outerRadius={82}
                          paddingAngle={3}
                        >
                          {overviewPie.map((entry, index) => (
                            <Cell key={index} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(v: number) => formatVND(v)} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="flex flex-wrap justify-center gap-3 text-xs">
                    {overviewPie.map((item) => (
                      <div key={item.name} className="flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="text-slate-600">{item.name}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Row 3: Recent Transactions + Expense Breakdown + Income Breakdown */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Recent Transactions */}
                <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-bold text-slate-900">Giao dịch gần đây</h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab("expense")}
                      className="text-xs font-medium text-violet-600 hover:underline cursor-pointer"
                    >
                      Xem tất cả
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {(summary?.recent_transactions || []).slice(0, 6).map((tx) => (
                      <div
                        key={tx.id}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50/70 border border-slate-100"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-9 h-9 rounded-xl bg-white border border-slate-100 flex items-center justify-center text-base">
                            {tx.icon}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 truncate">{tx.title}</div>
                            <div className="text-[11px] text-slate-400">{tx.date}</div>
                          </div>
                        </div>
                        <span
                          className={`text-xs font-bold shrink-0 ${
                            tx.type === "income" ? "text-emerald-600" : "text-red-600"
                          }`}
                        >
                          {tx.type === "income" ? "+" : "-"}
                          {formatVND(tx.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Expense Breakdown BarChart */}
                <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
                  <h3 className="font-bold text-slate-900 mb-1">Chi tiêu theo danh mục</h3>
                  <p className="text-xs text-slate-500 mb-4">Các khoản chi lớn nhất trong kỳ</p>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={summary?.expense_breakdown || []} layout="vertical">
                        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                        <XAxis
                          type="number"
                          tickFormatter={(v) => `${Math.round(v / 1000)}k`}
                          tick={{ fontSize: 11, fill: "#64748b" }}
                        />
                        <YAxis
                          type="category"
                          dataKey="name"
                          width={96}
                          tick={{ fontSize: 11, fill: "#334155" }}
                        />
                        <Tooltip formatter={(v: number) => [formatVND(v), "Chi tiêu"]} />
                        <Bar dataKey="amount" fill="#7c3aed" radius={[0, 6, 6, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Income Breakdown PieChart */}
                <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
                  <h3 className="font-bold text-slate-900 mb-1">Cơ cấu nguồn thu nhập</h3>
                  <p className="text-xs text-slate-500 mb-4">Tỷ trọng từng nguồn thu trong kỳ</p>
                  <div className="h-52">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={summary?.income_breakdown || []}
                          dataKey="amount"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={46}
                          outerRadius={76}
                          paddingAngle={3}
                        >
                          {(summary?.income_breakdown || []).map((_e, idx) => (
                            <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(v: number) => formatVND(v)} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="flex flex-wrap justify-center gap-2.5 text-xs mt-2">
                    {(summary?.income_breakdown || []).slice(0, 4).map((item, idx) => (
                      <div key={item.name} className="flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                        />
                        <span className="text-slate-600">{item.name}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "income" && (
            <FinanceTab
              kind="income"
              refreshSignal={refreshSignal}
              onChanged={() => setRefreshSignal((n) => n + 1)}
            />
          )}

          {activeTab === "expense" && (
            <FinanceTab
              kind="expense"
              refreshSignal={refreshSignal}
              onChanged={() => setRefreshSignal((n) => n + 1)}
            />
          )}

          {activeTab === "market" && <MarketTab refreshSignal={refreshSignal} />}
        </main>
      </div>

      {/* Floating Plan-and-Solve AI Agent Drawer */}
      <AIAgentDrawer
        onDataMutated={() => {
          setRefreshSignal((n) => n + 1);
        }}
      />

      {/* Logout Confirmation Modal */}
      {logoutConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-xl border border-slate-200 p-5 space-y-4">
            <h3 className="font-bold text-slate-900">Xác nhận đăng xuất</h3>
            <p className="text-sm text-slate-600">
              Bạn có chắc chắn muốn đăng xuất khỏi tài khoản FinAgent AI không?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLogoutConfirm(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-sm font-medium hover:bg-slate-50 cursor-pointer"
              >
                Không
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium cursor-pointer"
              >
                Có, đăng xuất
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
