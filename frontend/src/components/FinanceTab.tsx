"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Calendar,
  Download,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import { apiFetch, downloadExcelFile, formatVND } from "@/lib/api";

interface FinanceItem {
  id: string;
  icon: string;
  source?: string;
  category?: string;
  amount: number;
  date: string;
  note?: string | null;
}

const INCOME_ICONS = ["💼", "💻", "📈", "🎁", "🏦", "💰", "🏢", "🪙"];
const EXPENSE_ICONS = ["🍜", "🏠", "⚡", "🛵", "🛍️", "📚", "☕", "🏥", "🎬", "🧾"];

function defaultDateRange() {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - 30);
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
  };
}

export default function FinanceTab({
  kind,
  refreshSignal,
  onChanged,
}: {
  kind: "income" | "expense";
  refreshSignal: number;
  onChanged: () => void;
}) {
  const isIncome = kind === "income";
  const endpoint = isIncome ? "/incomes" : "/expenses";
  const labelText = isIncome ? "Thu nhập" : "Chi tiêu";
  const fieldLabel = isIncome ? "Nguồn thu nhập" : "Danh mục chi tiêu";
  const icons = isIncome ? INCOME_ICONS : EXPENSE_ICONS;

  const initRange = useMemo(() => defaultDateRange(), []);
  const [startDate, setStartDate] = useState(initRange.start);
  const [endDate, setEndDate] = useState(initRange.end);
  const [items, setItems] = useState<FinanceItem[]>([]);
  const [totalAmount, setTotalAmount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<FinanceItem | null>(null);
  const [formIcon, setFormIcon] = useState(icons[0]);
  const [formLabel, setFormLabel] = useState("");
  const [formAmount, setFormAmount] = useState("");
  const [formDate, setFormDate] = useState(initRange.end);
  const [formNote, setFormNote] = useState("");
  const [saving, setSaving] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<FinanceItem | null>(null);

  const loadData = useCallback(
    async (s: string, e: string) => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch<{
          items: FinanceItem[];
          total_amount: number;
        }>(`${endpoint}?start_date=${s}&end_date=${e}`);
        setItems(res.items);
        setTotalAmount(res.total_amount);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Không thể tải dữ liệu.");
      } finally {
        setLoading(false);
      }
    },
    [endpoint]
  );

  useEffect(() => {
    loadData(startDate, endDate);
  }, [loadData, refreshSignal, startDate, endDate]);

  function handleApplyFilter(e: FormEvent) {
    e.preventDefault();
    if (!startDate || !endDate) {
      setError("Vui lòng chọn đầy đủ ngày bắt đầu và ngày kết thúc.");
      return;
    }
    if (startDate > endDate) {
      setError("Ngày bắt đầu không được lớn hơn ngày kết thúc.");
      return;
    }
    loadData(startDate, endDate);
  }

  function handleResetFilter() {
    const def = defaultDateRange();
    setStartDate(def.start);
    setEndDate(def.end);
    loadData(def.start, def.end);
  }

  function openCreateModal() {
    setEditingItem(null);
    setFormIcon(icons[0]);
    setFormLabel("");
    setFormAmount("");
    setFormDate(new Date().toISOString().slice(0, 10));
    setFormNote("");
    setModalOpen(true);
  }

  function openEditModal(item: FinanceItem) {
    setEditingItem(item);
    setFormIcon(item.icon || icons[0]);
    setFormLabel((isIncome ? item.source : item.category) || "");
    setFormAmount(String(item.amount));
    setFormDate(item.date);
    setFormNote(item.note || "");
    setModalOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    const numericAmount = Number(formAmount);
    if (!formLabel.trim() || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError("Vui lòng nhập đầy đủ tên mục và số tiền lớn hơn 0.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = isIncome
        ? { icon: formIcon, source: formLabel.trim(), amount: numericAmount, date: formDate, note: formNote.trim() || null }
        : { icon: formIcon, category: formLabel.trim(), amount: numericAmount, date: formDate, note: formNote.trim() || null };

      if (editingItem) {
        await apiFetch(`${endpoint}/${editingItem.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch(endpoint, {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      await loadData(startDate, endDate);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể lưu giao dịch.");
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await apiFetch(`${endpoint}/${deleteTarget.id}`, { method: "DELETE" });
      setDeleteTarget(null);
      await loadData(startDate, endDate);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể xóa giao dịch.");
    }
  }

  async function handleExportExcel() {
    try {
      await downloadExcelFile(
        `${endpoint}/export?start_date=${startDate}&end_date=${endDate}`,
        isIncome ? "Income_details.xlsx" : "Expense_details.xlsx"
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể xuất file Excel.");
    }
  }

  // Group by date ascending for charts
  const chartData = useMemo(() => {
    const byDate: Record<string, number> = {};
    for (const item of items) {
      byDate[item.date] = (byDate[item.date] || 0) + item.amount;
    }
    return Object.entries(byDate)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([d, amount]) => ({ date: d.slice(5), fullDate: d, amount }));
  }, [items]);

  const accentHex = isIncome ? "#7c3aed" : "#ef4444";

  return (
    <div className="space-y-6">
      {/* Top Header + Filter */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Quản lý {labelText}</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Tổng {labelText.toLowerCase()} trong khoảng chọn:{" "}
            <span className={`font-semibold ${isIncome ? "text-emerald-600" : "text-red-600"}`}>
              {formatVND(totalAmount)}
            </span>{" "}
            ({items.length} giao dịch)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <form onSubmit={handleApplyFilter} className="flex flex-wrap items-center gap-2">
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
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer"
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

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Thêm {labelText.toLowerCase()}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Charts Row: Bar Chart + Line Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <h3 className="font-semibold text-slate-900 mb-1">Biểu đồ cột {labelText.toLowerCase()}</h3>
          <p className="text-xs text-slate-500 mb-4">Phân bổ {labelText.toLowerCase()} theo ngày</p>
          <div className="h-64">
            {chartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                Chưa có dữ liệu trong khoảng thời gian này
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="date" tick={{ fontSize: 12, fill: "#64748b" }} />
                  <YAxis
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    tickFormatter={(v) => `${Math.round(v / 1000)}k`}
                  />
                  <Tooltip
                    formatter={(v: number) => [formatVND(v), labelText]}
                    contentStyle={{ borderRadius: 12, borderColor: "#e2e8f0" }}
                  />
                  <Bar dataKey="amount" fill={accentHex} radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <h3 className="font-semibold text-slate-900 mb-1">Xu hướng {labelText.toLowerCase()}</h3>
          <p className="text-xs text-slate-500 mb-4">Biến động theo chuỗi thời gian</p>
          <div className="h-64">
            {chartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                Chưa có dữ liệu trong khoảng thời gian này
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="date" tick={{ fontSize: 12, fill: "#64748b" }} />
                  <YAxis
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    tickFormatter={(v) => `${Math.round(v / 1000)}k`}
                  />
                  <Tooltip
                    formatter={(v: number) => [formatVND(v), labelText]}
                    contentStyle={{ borderRadius: 12, borderColor: "#e2e8f0" }}
                  />
                  <Line
                    type="monotone"
                    dataKey="amount"
                    stroke={accentHex}
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: accentHex }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Transactions List Card + Excel Download */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-slate-900">Danh sách {labelText.toLowerCase()}</h3>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Tải xuống (.xlsx)
          </button>
        </div>

        {loading ? (
          <div className="py-10 text-center text-sm text-slate-400">Đang tải dữ liệu...</div>
        ) : items.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">
            Chưa có khoản {labelText.toLowerCase()} nào. Nhấn &ldquo;+ Thêm {labelText.toLowerCase()}&rdquo; hoặc nhờ AI Agent thêm giúp bạn.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {items.map((item) => {
              const title = (isIncome ? item.source : item.category) || labelText;
              return (
                <div
                  key={item.id}
                  className="group flex items-center justify-between p-3.5 rounded-xl border border-slate-100 hover:border-violet-200 hover:bg-slate-50/70 transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-slate-100 flex items-center justify-center text-xl shrink-0">
                      {item.icon || (isIncome ? "💰" : "🛍️")}
                    </div>
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-900 truncate">{title}</div>
                      <div className="text-xs text-slate-500">
                        {item.date} {item.note ? `• ${item.note}` : ""}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="hidden group-hover:flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        title="Chỉnh sửa"
                        className="p-1.5 rounded-lg hover:bg-violet-100 text-slate-500 hover:text-violet-700 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(item)}
                        title="Xóa"
                        className="p-1.5 rounded-lg hover:bg-red-100 text-slate-500 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold ${
                        isIncome ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-600"
                      }`}
                    >
                      {isIncome ? "+" : "-"}
                      {formatVND(item.amount)}
                      {isIncome ? (
                        <TrendingUp className="w-3.5 h-3.5" />
                      ) : (
                        <TrendingDown className="w-3.5 h-3.5" />
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">
                {editingItem ? `Chỉnh sửa ${labelText.toLowerCase()}` : `Thêm ${labelText.toLowerCase()} mới`}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Chọn biểu tượng</label>
                <div className="flex flex-wrap gap-2">
                  {icons.map((ic) => (
                    <button
                      key={ic}
                      type="button"
                      onClick={() => setFormIcon(ic)}
                      className={`w-9 h-9 rounded-xl text-lg flex items-center justify-center border transition cursor-pointer ${
                        formIcon === ic
                          ? "border-violet-600 bg-violet-50 ring-2 ring-violet-500/20"
                          : "border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      {ic}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">{fieldLabel}</label>
                <input
                  type="text"
                  required
                  value={formLabel}
                  onChange={(e) => setFormLabel(e.target.value)}
                  placeholder={isIncome ? "VD: Lương tháng, Freelance..." : "VD: Ăn uống, Thuê nhà..."}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Số tiền (VND)</label>
                  <input
                    type="number"
                    required
                    min={1}
                    step="any"
                    value={formAmount}
                    onChange={(e) => setFormAmount(e.target.value)}
                    placeholder="500000"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Ngày giao dịch</label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Ghi chú (tùy chọn)</label>
                <input
                  type="text"
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  placeholder="Mô tả ngắn..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-sm font-medium hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
                >
                  {saving ? "Đang lưu..." : editingItem ? "Cập nhật" : "Lưu giao dịch"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-xl border border-slate-200 p-5 space-y-4">
            <h3 className="font-bold text-slate-900">Xác nhận xóa giao dịch</h3>
            <p className="text-sm text-slate-600">
              Bạn có chắc chắn muốn xóa khoản{" "}
              <span className="font-semibold text-slate-900">
                {(isIncome ? deleteTarget.source : deleteTarget.category) || labelText}
              </span>{" "}
              ({formatVND(deleteTarget.amount)}) không?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-sm font-medium hover:bg-slate-50 cursor-pointer"
              >
                Không
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-medium cursor-pointer"
              >
                Xóa ngay
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
