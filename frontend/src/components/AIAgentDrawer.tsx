"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Cpu,
  MessageSquarePlus,
  Send,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { apiFetch, streamAgentChat } from "@/lib/api";

interface ConversationItem {
  id: string;
  title: string;
  model_name: string;
  updated_at?: string;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  metadata?: {
    model?: string;
    tokens?: number;
    response_time_ms?: number;
    tools_used?: string[];
  } | null;
}

interface LiveStep {
  stage: string;
  label: string;
}

const SUGGESTED_PROMPTS = [
  "Thêm khoản chi 50000 vào danh mục ăn uống cho tôi nhé",
  "Tôi nên đầu tư 100 triệu vào cổ phiếu Apple không?",
  "Tổng quan tình hình thu chi 30 ngày qua của tôi",
  "Phân tích cổ phiếu FPT và tin tức mới nhất",
];

const MODEL_OPTIONS = [
  { value: "gemini-2.5-flash", label: "Gemini 2.5 Flash (Nhanh)" },
  { value: "gemini-2.5-flash-lite", label: "Gemini 2.5 Flash Lite" },
  { value: "gemini-2.0-flash", label: "Gemini 2.0 Flash" },
];

function renderInlineMarkdown(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code key={idx} className="px-1.5 py-0.5 rounded bg-slate-100 text-violet-700 text-xs font-mono">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={idx} className="italic text-slate-600">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function FormattedMessage({ content }: { content: string }) {
  const lines = content.split("\n");
  return (
    <div className="space-y-1.5">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={idx} className="h-1" />;
        if (line.startsWith("### ")) {
          return (
            <h4 key={idx} className="font-bold text-slate-900 text-sm pt-1">
              {renderInlineMarkdown(line.slice(4))}
            </h4>
          );
        }
        if (line.startsWith("## ")) {
          return (
            <h3 key={idx} className="font-bold text-slate-900 text-[15px] pt-1">
              {renderInlineMarkdown(line.slice(3))}
            </h3>
          );
        }
        if (line.startsWith("- ") || line.startsWith("* ")) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="text-violet-600 mt-0.5">•</span>
              <span className="flex-1">{renderInlineMarkdown(line.slice(2))}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineMarkdown(line)}</p>;
      })}
    </div>
  );
}

export default function AIAgentDrawer({
  onDataMutated,
}: {
  onDataMutated: (entities: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [modelName, setModelName] = useState("gemini-2.5-flash");
  const [streaming, setStreaming] = useState(false);
  const [liveSteps, setLiveSteps] = useState<LiveStep[]>([]);
  const [streamingText, setStreamingText] = useState("");
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      loadConversations();
    }
  }, [open]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingText, liveSteps]);

  async function loadConversations() {
    try {
      const list = await apiFetch<ConversationItem[]>("/agent/conversations");
      setConversations(list);
      if (list.length > 0 && !activeConvId) {
        setActiveConvId(list[0].id);
        loadMessages(list[0].id);
      }
    } catch {
      // ignore if unauthenticated
    }
  }

  async function loadMessages(convId: string) {
    try {
      const list = await apiFetch<ChatMessage[]>(`/agent/conversations/${convId}/messages`);
      setMessages(list);
    } catch {
      setMessages([]);
    }
  }

  async function createNewConversation(): Promise<string | null> {
    try {
      const conv = await apiFetch<ConversationItem>("/agent/conversations", {
        method: "POST",
        body: JSON.stringify({ title: "Cuộc trò chuyện mới", model_name: modelName }),
      });
      setConversations((prev) => [conv, ...prev]);
      setActiveConvId(conv.id);
      setMessages([]);
      return conv.id;
    } catch {
      return null;
    }
  }

  async function handleDeleteConversation(convId: string) {
    await apiFetch(`/agent/conversations/${convId}`, { method: "DELETE" }).catch(() => {});
    const next = conversations.filter((c) => c.id !== convId);
    setConversations(next);
    if (activeConvId === convId) {
      if (next.length > 0) {
        setActiveConvId(next[0].id);
        loadMessages(next[0].id);
      } else {
        setActiveConvId(null);
        setMessages([]);
      }
    }
  }

  async function sendPrompt(textToSend: string) {
    const trimmed = textToSend.trim();
    if (!trimmed || streaming) return;

    let convId = activeConvId;
    if (!convId) {
      convId = await createNewConversation();
      if (!convId) return;
    }

    const tempUserMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: trimmed,
    };
    setMessages((prev) => [...prev, tempUserMsg]);
    setInput("");
    setStreaming(true);
    setLiveSteps([]);
    setStreamingText("");

    let accText = "";
    try {
      await streamAgentChat(convId, trimmed, modelName, {
        onStep: (step) => {
          setLiveSteps((prev) => [...prev, { stage: step.stage, label: step.label }]);
        },
        onToken: (chunk) => {
          accText += chunk;
          setStreamingText(accText);
        },
        onDone: (meta) => {
          setMessages((prev) => [
            ...prev,
            {
              id: meta.message_id,
              role: "assistant",
              content: accText,
              metadata: {
                model: meta.model,
                tokens: meta.tokens,
                response_time_ms: meta.response_time_ms,
                tools_used: meta.tools_used,
              },
            },
          ]);
          setStreamingText("");
          setLiveSteps([]);
          setConversations((prev) =>
            prev.map((c) => (c.id === convId ? { ...c, title: meta.conversation_title } : c))
          );
          if (meta.mutated_entities && meta.mutated_entities.length > 0) {
            onDataMutated(meta.mutated_entities);
          }
        },
      });
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: err instanceof Error ? err.message : "Đã xảy ra lỗi khi gọi AI Agent.",
        },
      ]);
      setStreamingText("");
      setLiveSteps([]);
    } finally {
      setStreaming(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    sendPrompt(input);
  }

  return (
    <>
      {/* Floating Action Button */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Mở trợ lý AI Agent"
          className="fixed bottom-6 right-6 z-40 flex items-center gap-2.5 px-5 py-3.5 rounded-full bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white shadow-xl shadow-violet-600/30 transition-all hover:scale-105 cursor-pointer"
        >
          <Sparkles className="w-5 h-5" />
          <span className="font-semibold text-sm">Trợ lý AI Agent</span>
        </button>
      )}

      {/* Slide-over Drawer */}
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/25 backdrop-blur-[2px]">
          <div className="w-full max-w-xl bg-white h-full shadow-2xl flex flex-col border-l border-slate-200">
            {/* Header */}
            <div className="px-5 py-4 bg-gradient-to-r from-violet-700 to-indigo-700 text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
                  <Bot className="w-5 h-5" />
                </div>
                <div>
                  <div className="font-semibold text-sm">Trợ lý Tài chính AI Agent</div>
                  <div className="text-[11px] text-violet-200">
                    Plan-and-Solve • Tool Registry • Streaming SSE
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/15 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Toolbar: Conversation Switcher & Model Selector */}
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={createNewConversation}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-medium cursor-pointer"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                Mới
              </button>

              <select
                value={activeConvId || ""}
                onChange={(e) => {
                  const id = e.target.value;
                  setActiveConvId(id);
                  if (id) loadMessages(id);
                }}
                className="flex-1 min-w-[140px] text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700"
              >
                {conversations.length === 0 && <option value="">Chưa có hội thoại</option>}
                {conversations.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>

              {activeConvId && (
                <button
                  type="button"
                  onClick={() => handleDeleteConversation(activeConvId)}
                  title="Xóa hội thoại này"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}

              <select
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                className="text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700"
              >
                {MODEL_OPTIONS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Message Thread */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/50">
              {messages.length === 0 && !streaming && (
                <div className="py-6 space-y-4">
                  <div className="text-center space-y-1.5">
                    <div className="w-12 h-12 rounded-2xl bg-violet-100 text-violet-700 flex items-center justify-center mx-auto">
                      <Sparkles className="w-6 h-6" />
                    </div>
                    <h3 className="font-semibold text-slate-900">Tôi có thể giúp gì cho tài chính của bạn?</h3>
                    <p className="text-xs text-slate-500 max-w-sm mx-auto">
                      AI Agent có thể tự động thêm thu/chi, phân tích dòng tiền 30 ngày, tra cứu cổ phiếu và dự báo 5 ngày.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    {SUGGESTED_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => sendPrompt(prompt)}
                        className="text-left text-xs px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 hover:border-violet-400 hover:bg-violet-50/40 text-slate-700 transition cursor-pointer"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      msg.role === "user"
                        ? "bg-violet-600 text-white rounded-br-sm whitespace-pre-wrap"
                        : "bg-white border border-slate-200 text-slate-800 rounded-bl-sm shadow-xs"
                    }`}
                  >
                    {msg.role === "assistant" ? (
                      <FormattedMessage content={msg.content} />
                    ) : (
                      <div>{msg.content}</div>
                    )}
                    {msg.role === "assistant" && msg.metadata && (
                      <div className="mt-2.5 pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                        {msg.metadata.tools_used && msg.metadata.tools_used.length > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-50 text-violet-700 font-medium">
                            <Wrench className="w-3 h-3" />
                            {msg.metadata.tools_used.join(", ")}
                          </span>
                        )}
                        {msg.metadata.model && (
                          <span className="inline-flex items-center gap-1">
                            <Cpu className="w-3 h-3" />
                            {msg.metadata.model}
                          </span>
                        )}
                        {msg.metadata.response_time_ms !== undefined && (
                          <span>{msg.metadata.response_time_ms}ms</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {/* Live Plan-and-Solve Steps */}
              {streaming && (
                <div className="space-y-2.5">
                  {liveSteps.length > 0 && (
                    <div className="rounded-xl bg-violet-50/80 border border-violet-200/80 p-3 space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-violet-700">
                        Tiến trình Plan-and-Solve
                      </div>
                      {liveSteps.map((s, idx) => (
                        <div key={idx} className="flex items-center gap-2 text-xs text-slate-700">
                          <CheckCircle2 className="w-3.5 h-3.5 text-violet-600 shrink-0" />
                          <span>{s.label}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {streamingText && (
                    <div className="max-w-[88%] rounded-2xl rounded-bl-sm bg-white border border-slate-200 px-4 py-3 text-sm text-slate-800 shadow-xs">
                      <FormattedMessage content={streamingText} />
                      <span className="inline-block w-1.5 h-4 bg-violet-500 ml-1 animate-pulse align-middle" />
                    </div>
                  )}
                </div>
              )}

              <div ref={bottomRef} />
            </div>

            {/* Composer */}
            <form onSubmit={handleSubmit} className="p-3.5 bg-white border-t border-slate-200 flex items-center gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="VD: Thêm khoản chi 50000 vào danh mục ăn uống..."
                disabled={streaming}
                className="flex-1 px-4 py-2.5 rounded-xl bg-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:bg-white border border-transparent focus:border-violet-400"
              />
              <button
                type="submit"
                disabled={streaming || !input.trim()}
                className="p-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white transition cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
