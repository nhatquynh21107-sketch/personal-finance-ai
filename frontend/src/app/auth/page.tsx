"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, KeyRound, Lock, Mail, Sparkles, User, Wallet } from "lucide-react";
import { apiFetch, setAuthSession, UserProfile } from "@/lib/api";

type AuthMode = "login" | "register" | "forgot" | "reset";

export default function AuthPage() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      if (mode === "login") {
        const res = await apiFetch<{ access_token: string; user: UserProfile }>("/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
        setAuthSession(res.access_token, res.user);
        router.replace("/");
      } else if (mode === "register") {
        const res = await apiFetch<{ access_token: string; user: UserProfile }>("/auth/register", {
          method: "POST",
          body: JSON.stringify({ full_name: fullName, email, password }),
        });
        setAuthSession(res.access_token, res.user);
        // Auto-seed realistic demo data for first-time user experience
        await apiFetch("/auth/demo-seed", { method: "POST" }).catch(() => {});
        router.replace("/");
      } else if (mode === "forgot") {
        const res = await apiFetch<{ message: string; demo_reset_token: string }>(
          "/auth/forgot-password",
          {
            method: "POST",
            body: JSON.stringify({ email }),
          }
        );
        setResetToken(res.demo_reset_token);
        setInfo(`${res.message} Mã demo: ${res.demo_reset_token}`);
        setMode("reset");
      } else if (mode === "reset") {
        const res = await apiFetch<{ message: string }>("/auth/reset-password", {
          method: "POST",
          body: JSON.stringify({ email, reset_token: resetToken, new_password: password }),
        });
        setInfo(res.message);
        setPassword("");
        setMode("login");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Có lỗi xảy ra.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-violet-50/40 to-indigo-50/60 flex items-center justify-center p-4">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-2 bg-white rounded-3xl shadow-xl shadow-violet-950/5 border border-slate-200/80 overflow-hidden">
        {/* Left brand showcase */}
        <div className="hidden lg:flex flex-col justify-between p-10 bg-gradient-to-br from-violet-700 via-purple-700 to-indigo-800 text-white relative overflow-hidden">
          <div className="absolute -top-20 -right-20 w-72 h-72 rounded-full bg-white/10 blur-3xl" />
          <div className="absolute -bottom-24 -left-16 w-80 h-80 rounded-full bg-indigo-400/20 blur-3xl" />

          <div className="relative z-10 flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/15 backdrop-blur flex items-center justify-center border border-white/20">
              <Wallet className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="font-bold text-lg tracking-tight">FinAgent AI</div>
              <div className="text-xs text-violet-200">Personal Finance & Market Intelligence</div>
            </div>
          </div>

          <div className="relative z-10 space-y-5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-xs font-medium">
              <Sparkles className="w-3.5 h-3.5" />
              Plan-and-Solve AI Agent + TFT Forecast
            </div>
            <h1 className="text-3xl font-bold leading-tight">
              Quản lý thu chi thông minh & phân tích thị trường trong một nền tảng
            </h1>
            <p className="text-sm text-violet-100/90 leading-relaxed">
              Theo dõi dòng tiền trực quan, xuất báo cáo Excel, cập nhật chứng khoán Việt Nam & quốc tế kèm dự báo định lượng 5 ngày và trợ lý AI tự động ghi nhận giao dịch.
            </p>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <div className="rounded-2xl bg-white/10 backdrop-blur p-4 border border-white/15">
                <div className="text-xs text-violet-200">Quản lý thu chi</div>
                <div className="text-lg font-semibold mt-1">Biểu đồ & Excel</div>
              </div>
              <div className="rounded-2xl bg-white/10 backdrop-blur p-4 border border-white/15">
                <div className="text-xs text-violet-200">AI Agent</div>
                <div className="text-lg font-semibold mt-1">Plan-and-Solve SSE</div>
              </div>
            </div>
          </div>

          <div className="relative z-10 text-xs text-violet-200/80">
            Đồ án Hệ thống Phân tích & Quản lý Tài chính Cá nhân sử dụng AI Agent
          </div>
        </div>

        {/* Right form */}
        <div className="p-8 sm:p-10 flex flex-col justify-center">
          <div className="flex items-center gap-2.5 lg:hidden mb-6">
            <div className="w-9 h-9 rounded-xl bg-violet-600 flex items-center justify-center text-white">
              <Wallet className="w-5 h-5" />
            </div>
            <span className="font-bold text-lg text-slate-900">FinAgent AI</span>
          </div>

          <div className="mb-6">
            <h2 className="text-2xl font-bold text-slate-900">
              {mode === "login" && "Chào mừng trở lại"}
              {mode === "register" && "Tạo tài khoản mới"}
              {mode === "forgot" && "Quên mật khẩu"}
              {mode === "reset" && "Đặt lại mật khẩu"}
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              {mode === "login" && "Đăng nhập để quản lý tài chính cá nhân và danh mục theo dõi."}
              {mode === "register" && "Khởi tạo tài khoản miễn phí kèm dữ liệu mẫu 30 ngày để trải nghiệm ngay."}
              {mode === "forgot" && "Nhập email đã đăng ký để nhận mã đặt lại mật khẩu."}
              {mode === "reset" && "Nhập mã xác thực và mật khẩu mới của bạn."}
            </p>
          </div>

          {(mode === "login" || mode === "register") && (
            <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className={`py-2 text-sm font-medium rounded-lg transition ${
                  mode === "login" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                Đăng nhập
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setError(null);
                }}
                className={`py-2 text-sm font-medium rounded-lg transition ${
                  mode === "register" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                Đăng ký
              </button>
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}
          {info && (
            <div className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800">
              {info}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Họ và tên</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Nguyễn Văn A"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Email</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ban@example.com"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500"
                />
              </div>
            </div>

            {mode === "reset" && (
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Mã xác thực</label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    required
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    placeholder="Nhập mã đặt lại mật khẩu"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500"
                  />
                </div>
              </div>
            )}

            {mode !== "forgot" && (
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  {mode === "reset" ? "Mật khẩu mới" : "Mật khẩu"}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Tối thiểu 6 ký tự"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white font-medium text-sm flex items-center justify-center gap-2 transition shadow-sm shadow-violet-600/20 cursor-pointer"
            >
              {loading
                ? "Đang xử lý..."
                : mode === "login"
                ? "Đăng nhập"
                : mode === "register"
                ? "Tạo tài khoản & Bắt đầu"
                : mode === "forgot"
                ? "Tạo mã đặt lại mật khẩu"
                : "Xác nhận đổi mật khẩu"}
              {!loading && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>

          <div className="mt-5 text-center text-sm text-slate-500">
            {mode === "login" ? (
              <button
                type="button"
                onClick={() => {
                  setMode("forgot");
                  setError(null);
                  setInfo(null);
                }}
                className="text-violet-600 hover:text-violet-700 font-medium cursor-pointer"
              >
                Quên mật khẩu?
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                  setInfo(null);
                }}
                className="text-violet-600 hover:text-violet-700 font-medium cursor-pointer"
              >
                Quay lại đăng nhập
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
