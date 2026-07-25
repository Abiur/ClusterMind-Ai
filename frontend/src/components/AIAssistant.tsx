import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import { endpoints, type ChatStep } from "../lib/api";
import { playOpenSound, playCloseSound, playNotifySound, playSendSound } from "../lib/useSoundEffects";

/**
 * A dedicated top-level DOM node, appended directly to <body>, that the
 * assistant portals into. This used to portal straight into document.body,
 * which *should* be safe, but any ancestor anywhere in the app picking up a
 * CSS `transform`/`filter`/`perspective`/`contain` (even transiently, e.g. a
 * route-transition animation) creates a new containing block for
 * `position: fixed` descendants and can silently reposition/clip a
 * fixed-position element mounted inside it. Owning our own body-level node
 * with zero size and no inherited styles removes that whole class of bug —
 * the launcher/panel's `position: fixed` is guaranteed to resolve against
 * the real viewport, not some incidental ancestor.
 */
function useAssistantPortalRoot() {
  const [node] = useState(() => {
    const el = document.createElement("div");
    el.id = "cm-ai-assistant-root";
    return el;
  });
  useEffect(() => {
    document.body.appendChild(node);
    return () => {
      if (node.parentNode) node.parentNode.removeChild(node);
    };
  }, [node]);
  return node;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  steps?: ChatStep[];
  suggestions?: string[];
  isError?: boolean;
  ts: number;
}

const STARTER_SUGGESTIONS = [
  "What GPUs are idle?",
  "Show queue status",
  "How much RAM for a 7B LLM?",
  "Submit a job",
];

let idCounter = 0;
const nextId = () => `m${Date.now()}-${idCounter++}`;

const makeWelcome = (): ChatMessage => ({
  id: "welcome",
  role: "assistant",
  text: "Hi, I'm the ClusterMind AI Assistant. Ask me about the cluster, or tell me to submit/cancel a job — all in plain English, no typing forms needed.",
  suggestions: STARTER_SUGGESTIONS,
  ts: Date.now(),
});

function formatTime(ts: number) {
  return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/**
 * Floating AI Assistant — a small rule-based (no external LLM) conversational
 * agent that sits on every page. It hits the local /chat endpoint, which
 * answers from the SAME live cluster data and agents the rest of the app
 * uses, and can actually submit/cancel jobs on your behalf.
 *
 * Launcher lives bottom-right, and the panel opens upward from it, so it
 * reads as a familiar chat-widget affordance and never collides with the
 * topbar or sidebar controls.
 */
export default function AIAssistant() {
  const portalRoot = useAssistantPortalRoot();
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([makeWelcome()]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [unread, setUnread] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  // Session-only mute toggle — deliberately NOT persisted (no browser
  // storage support inside artifacts), so it resets to unmuted each visit.
  const [muted, setMuted] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  useEffect(() => {
    if (open && !minimized) setTimeout(() => inputRef.current?.focus(), 50);
  }, [open, minimized]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, thinking]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) {
        setOpen(false);
        if (!mutedRef.current) playCloseSound();
      }
      // Ctrl/Cmd + / toggles the assistant from anywhere in the app.
      if ((e.metaKey || e.ctrlKey) && e.key === "/") {
        e.preventDefault();
        setOpen((o) => !o);
        setMinimized(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  async function send(rawText: string) {
    const text = rawText.trim();
    if (!text || thinking) return;
    setMessages((m) => [...m, { id: nextId(), role: "user", text, ts: Date.now() }]);
    setInput("");
    setThinking(true);
    if (!mutedRef.current) playSendSound();
    try {
      const res = await endpoints.chat(text);
      const data = res.data;
      setMessages((m) => [
        ...m,
        {
          id: nextId(),
          role: "assistant",
          text: data.reply,
          steps: data.steps,
          suggestions: data.suggestions,
          ts: Date.now(),
        },
      ]);
      if (!mutedRef.current) playNotifySound();
      if (!open || minimized) setUnread((u) => u + 1);
      if (data.action === "job_submitted" || data.action === "job_cancelled") {
        queryClient.invalidateQueries({ queryKey: ["dashboard"] });
        queryClient.invalidateQueries({ queryKey: ["gpus"] });
        queryClient.invalidateQueries({ queryKey: ["jobs"] });
        queryClient.invalidateQueries({ queryKey: ["logs"] });
      }
    } catch (err: any) {
      const status = err?.response?.status;
      let friendly = "Hmm, I couldn't reach the assistant service just now — please try again in a moment.";
      if (status === 404) {
        friendly =
          "The assistant endpoint isn't responding (404). If you just updated the app, restart the backend server so it picks up the new /chat route.";
      } else if (status && status >= 500) {
        friendly = "The assistant hit an internal error processing that. Try rephrasing, or ask something simpler first.";
      } else if (err?.response?.data?.detail && typeof err.response.data.detail === "string" && err.response.data.detail !== "Not Found") {
        friendly = err.response.data.detail;
      } else if (err?.code === "ERR_NETWORK" || !err?.response) {
        friendly = "Can't connect to the backend right now — is it running?";
      }
      setMessages((m) => [
        ...m,
        {
          id: nextId(),
          role: "assistant",
          text: friendly,
          isError: true,
          ts: Date.now(),
        },
      ]);
      if (!mutedRef.current) playNotifySound();
      if (!open || minimized) setUnread((u) => u + 1);
    } finally {
      setThinking(false);
    }
  }

  function toggleOpen() {
    setOpen((o) => {
      const next = !o;
      if (!mutedRef.current) (next ? playOpenSound : playCloseSound)();
      if (next) {
        setMinimized(false);
        setUnread(0);
      }
      return next;
    });
  }

  function clearChat() {
    setMessages([makeWelcome()]);
  }

  async function copyMessage(m: ChatMessage) {
    try {
      await navigator.clipboard.writeText(m.text);
      setCopiedId(m.id);
      setTimeout(() => setCopiedId((c) => (c === m.id ? null : c)), 1400);
    } catch {
      // Clipboard not available — silently ignore, non-critical feature.
    }
  }

  return createPortal(
    <>
      {/* Floating launcher button — rendered via a portal directly onto
          document.body so it always positions relative to the viewport,
          even if some page wraps it in a transformed/filtered/overflow:hidden
          container. Pinned bottom-right on every page, admin or operator,
          mobile or desktop. */}
      <button
        onClick={toggleOpen}
        aria-label={open ? "Close AI Assistant" : "Open AI Assistant"}
        className={`cm-ai-launcher fixed z-[9999] flex items-center justify-center rounded-full shadow-lg btn-interactive transition-transform duration-200 hover:scale-105 ${
          !open ? (unread > 0 ? "ai-launcher-bounce" : "ai-launcher-idle") : ""
        }`}
        style={{
          bottom: "calc(env(safe-area-inset-bottom, 0px) + 24px)",
          right: "calc(env(safe-area-inset-right, 0px) + 24px)",
          width: 58,
          height: 58,
          background: open ? "#1c1f24" : "linear-gradient(150deg, #7c5cff, #22d3ee)",
          border: "1px solid rgba(255,255,255,0.12)",
          boxShadow: open ? "0 4px 18px rgba(0,0,0,0.4)" : "0 6px 26px rgba(124,92,255,0.5)",
        }}
      >
        <span className="material-symbols-outlined text-[26px]" style={{ color: open ? "#a794ff" : "#0b0c0e" }}>
          {open ? "close" : "smart_toy"}
        </span>
        {!open && unread > 0 && (
          <span
            className="absolute -top-1 -right-1 rounded-full flex items-center justify-center font-label-xs"
            style={{
              minWidth: 18,
              height: 18,
              padding: "0 4px",
              background: "#ff5470",
              border: "2px solid #0b0c0e",
              fontSize: 9,
              color: "#fff",
            }}
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
        {!open && unread === 0 && (
          <span
            className="absolute -top-0.5 -right-0.5 rounded-full"
            style={{ width: 12, height: 12, background: "#3ddc84", border: "2px solid #0b0c0e" }}
          />
        )}
      </button>

      {/* Chat panel stays mounted (so it can animate OUT, not just in) and is
          toggled purely via opacity/scale/pointer-events — smooth scale+fade
          both directions instead of popping away on close. */}
      <div
        className="cm-ai-panel fixed z-[9999] card-surface rounded-lg shadow-2xl flex flex-col overflow-hidden"
        style={{
          bottom: "calc(env(safe-area-inset-bottom, 0px) + 92px)",
          right: "calc(env(safe-area-inset-right, 0px) + 24px)",
          left: "auto",
          width: 420,
          maxWidth: "calc(100vw - 2rem)",
          height: minimized ? 56 : 600,
          maxHeight: "calc(100vh - 12rem)",
          transformOrigin: "bottom right",
          opacity: open ? 1 : 0,
          transform: open ? "scale(1) translateY(0)" : "scale(0.92) translateY(12px)",
          pointerEvents: open ? "auto" : "none",
          visibility: open ? "visible" : "hidden",
          transition:
            "height 0.2s ease, opacity 0.22s cubic-bezier(0.16,1,0.3,1), transform 0.22s cubic-bezier(0.16,1,0.3,1), visibility 0.22s",
        }}
        role="dialog"
        aria-label="AI Assistant chat"
        aria-hidden={!open}
      >
        {/* Header */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-outline-variant shrink-0">
          <span
            className="flex items-center justify-center rounded-full shrink-0"
            style={{ width: 28, height: 28, background: "linear-gradient(150deg, #7c5cff, #22d3ee)" }}
          >
            <span className="material-symbols-outlined text-[16px]" style={{ color: "#0b0c0e" }}>
              smart_toy
            </span>
          </span>
          <div className="flex-1 min-w-0">
            <p className="font-label-sm text-[13px] text-on-surface leading-tight">AI Assistant</p>
            <p className="font-label-xs text-[9px] text-on-surface-variant/60 leading-tight">
              Local rule-based agent · no external API
            </p>
          </div>
          <button
            onClick={() => setMuted((m) => !m)}
            className="text-on-surface-variant/60 hover:text-on-surface transition-colors"
            aria-label={muted ? "Unmute sound effects" : "Mute sound effects"}
            title={muted ? "Unmute sound effects" : "Mute sound effects"}
          >
            <span className="material-symbols-outlined text-[17px]">
              {muted ? "volume_off" : "volume_up"}
            </span>
          </button>
          <button
            onClick={clearChat}
            className="text-on-surface-variant/60 hover:text-on-surface transition-colors"
            aria-label="Clear conversation"
            title="Clear conversation"
          >
            <span className="material-symbols-outlined text-[17px]">delete_sweep</span>
          </button>
          <button
            onClick={() => setMinimized((m) => !m)}
            className="text-on-surface-variant/60 hover:text-on-surface transition-colors"
            aria-label={minimized ? "Expand" : "Minimize"}
            title={minimized ? "Expand" : "Minimize"}
          >
            <span className="material-symbols-outlined text-[17px]">
              {minimized ? "expand_more" : "expand_less"}
            </span>
          </button>
          <button
            onClick={() => {
              setOpen(false);
              if (!mutedRef.current) playCloseSound();
            }}
            className="text-on-surface-variant/60 hover:text-on-surface transition-colors"
            aria-label="Close"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        {!minimized && (
          <>
            {/* Messages */}
            <div ref={listRef} className="flex-1 overflow-y-auto px-3 py-3 flex flex-col gap-3">
              {messages.map((m) => (
                <ChatBubble
                  key={m.id}
                  message={m}
                  onSuggestion={send}
                  onCopy={copyMessage}
                  copied={copiedId === m.id}
                />
              ))}
              {thinking && <ThinkingBubble />}
            </div>

            {/* Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                send(input);
              }}
              className="flex items-center gap-2 px-3 py-3 border-t border-outline-variant shrink-0"
            >
              <input
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about the cluster, or submit a job…"
                className="flex-1 bg-transparent outline-none font-label-sm text-[12.5px] placeholder:text-on-surface-variant/50 text-on-surface border border-outline-variant rounded px-3 py-2"
              />
              <button
                type="submit"
                disabled={thinking || !input.trim()}
                className="flex items-center justify-center rounded bg-primary text-on-primary disabled:opacity-40 btn-interactive shrink-0"
                style={{ width: 34, height: 34 }}
                aria-label="Send"
              >
                <span className="material-symbols-outlined text-[16px]">send</span>
              </button>
            </form>
          </>
        )}
      </div>
    </>,
    portalRoot
  );
}

function ChatBubble({
  message,
  onSuggestion,
  onCopy,
  copied,
}: {
  message: ChatMessage;
  onSuggestion: (text: string) => void;
  onCopy: (m: ChatMessage) => void;
  copied: boolean;
}) {
  const isUser = message.role === "user";
  return (
    <div className={`flex flex-col ${isUser ? "items-end" : "items-start"} group ai-msg-in`}>
      <div
        className="max-w-[85%] rounded-lg px-3 py-2 font-label-sm text-[12.5px] leading-relaxed relative"
        style={{
          background: isUser ? "linear-gradient(150deg, #7c5cff, #6a4ee8)" : "rgba(255,255,255,0.04)",
          color: isUser ? "#fff" : message.isError ? "#ff9b9b" : "var(--color-on-surface)",
          border: isUser ? "none" : "1px solid rgba(255,255,255,0.06)",
        }}
      >
        {message.steps && message.steps.length > 0 && (
          <div className="mb-2 flex flex-col gap-1 pb-2 border-b border-white/10">
            {message.steps.map((s, i) => (
              <div key={i} className="flex items-start gap-1.5">
                <span className="material-symbols-outlined text-[12px] mt-0.5" style={{ color: "#3ddc84" }}>
                  check_circle
                </span>
                <span className="font-label-xs text-[10px] text-on-surface-variant/70">
                  <b className="text-on-surface-variant">{s.label}:</b> {s.detail}
                </span>
              </div>
            ))}
          </div>
        )}
        {message.text}
        {!isUser && (
          <button
            onClick={() => onCopy(message)}
            className="absolute -right-1 -bottom-1 translate-y-full mt-1 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1 font-label-xs text-[9px] text-on-surface-variant/50 hover:text-on-surface"
            aria-label="Copy message"
          >
            <span className="material-symbols-outlined text-[12px]">
              {copied ? "check" : "content_copy"}
            </span>
            {copied ? "Copied" : "Copy"}
          </button>
        )}
      </div>
      <span className="font-label-xs text-[8px] text-on-surface-variant/35 mt-1 px-0.5">
        {formatTime(message.ts)}
      </span>
      {message.suggestions && message.suggestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-1.5">
          {message.suggestions.map((s) => (
            <button
              key={s}
              onClick={() => onSuggestion(s)}
              className="font-label-xs text-[10px] px-2.5 py-1 rounded-full border border-outline-variant text-on-surface-variant hover:text-on-surface hover:border-on-surface-variant transition-colors"
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ThinkingBubble() {
  return (
    <div className="flex items-start">
      <div
        className="rounded-lg px-3 py-2.5 flex items-center gap-1"
        style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }}
      >
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="rounded-full"
            style={{
              width: 5,
              height: 5,
              background: "#a794ff",
              animation: "ai-blink 1s ease-in-out infinite",
              animationDelay: `${i * 0.15}s`,
            }}
          />
        ))}
      </div>
    </div>
  );
}
