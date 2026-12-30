export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/+$/, "") || "http://127.0.0.1:8090";

const TOKEN_KEY = "finagent_access_token";
const USER_KEY = "finagent_user";

export interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  profile_image_url?: string | null;
}

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setAuthSession(token: string, user: UserProfile) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function getStoredUser(): UserProfile | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as UserProfile;
  } catch {
    return null;
  }
}

export function clearAuthSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function formatVND(amount: number): string {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(amount || 0);
}

export function formatAssetPrice(price: number, currency: string): string {
  if (currency === "VND") {
    return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(price) + " ₫";
  }
  if (currency === "PTS") {
    return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(price);
  }
  return "$" + new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(price);
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/v1${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new Error("Không thể kết nối tới máy chủ backend. Vui lòng kiểm tra server đang chạy.");
  }

  const json = await res.json().catch(() => null);
  if (!res.ok || (json && json.ok === false)) {
    const msg =
      json?.error?.message ||
      json?.detail ||
      `Yêu cầu thất bại (HTTP ${res.status})`;
    if (res.status === 401 && typeof window !== "undefined") {
      clearAuthSession();
    }
    throw new Error(msg);
  }
  return (json?.data ?? json) as T;
}

export async function downloadExcelFile(path: string, filename: string) {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/v1${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error("Không thể xuất tệp Excel. Vui lòng thử lại.");
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export interface AgentSSECallbacks {
  onStep?: (step: { stage: string; label: string; subquestions?: string[]; tool?: string }) => void;
  onToken?: (chunk: string) => void;
  onDone?: (meta: {
    message_id: string;
    conversation_title: string;
    model: string;
    tokens: number;
    response_time_ms: number;
    tools_used: string[];
    mutated_entities: string[];
  }) => void;
}

export async function streamAgentChat(
  conversationId: string,
  message: string,
  modelName: string,
  callbacks: AgentSSECallbacks
) {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/v1/agent/conversations/${conversationId}/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ message, model_name: modelName }),
  });

  if (!res.ok || !res.body) {
    throw new Error("Không thể kết nối luồng AI Agent.");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() || "";

    for (const block of blocks) {
      let eventType = "message";
      let dataLine = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) {
          eventType = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLine += line.slice(5).trim();
        }
      }
      if (!dataLine) continue;
      try {
        const parsed = JSON.parse(dataLine);
        if (eventType === "step") callbacks.onStep?.(parsed);
        else if (eventType === "token") callbacks.onToken?.(parsed.chunk || "");
        else if (eventType === "done") callbacks.onDone?.(parsed);
      } catch {
        // ignore malformed chunk
      }
    }
  }
}
