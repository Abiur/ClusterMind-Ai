import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { NAV_ITEMS } from "./Sidebar";
import { useTheme } from "../lib/useTheme";
import { logout } from "../lib/useAuth";

interface CommandItem {
  id: string;
  label: string;
  hint?: string;
  icon: string;
  group: "Navigate" | "Actions";
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export default function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const navigate = useNavigate();
  const { isLight, toggle } = useTheme();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const items: CommandItem[] = useMemo(
    () => [
      ...NAV_ITEMS.map((n) => ({
        id: `nav-${n.to}`,
        label: n.label,
        hint: n.to,
        icon: n.icon,
        group: "Navigate" as const,
        run: () => navigate(n.to),
      })),
      {
        id: "action-new-job",
        label: "Submit a new job",
        hint: "opens Scheduler",
        icon: "rocket_launch",
        group: "Actions",
        run: () => navigate("/scheduler"),
      },
      {
        id: "action-admin",
        label: "Open Admin Console",
        hint: "manage operators & GPUs",
        icon: "admin_panel_settings",
        group: "Actions",
        run: () => navigate("/admin/login"),
      },
      {
        id: "action-theme",
        label: isLight ? "Switch to dark mode" : "Switch to light mode",
        icon: isLight ? "dark_mode" : "light_mode",
        group: "Actions",
        run: toggle,
      },
      {
        id: "action-logout",
        label: "Log out",
        icon: "logout",
        group: "Actions",
        run: () => {
          logout();
          navigate("/login", { replace: true });
        },
      },
    ],
    [navigate, isLight, toggle]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) => i.label.toLowerCase().includes(q) || i.hint?.toLowerCase().includes(q)
    );
  }, [items, query]);

  // Escape-to-close and up/down/enter navigation only — the ⌘K/Ctrl+K
  // *open* shortcut is owned by AppLayout since it holds the `open` state.
  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIdx(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  useEffect(() => {
    const el = listRef.current?.querySelector(`[data-idx="${activeIdx}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [activeIdx]);

  if (!open) return null;

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const item = filtered[activeIdx];
      if (item) {
        item.run();
        onClose();
      }
    }
  }

  let runningIdx = -1;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center pt-[12vh] px-4"
      style={{ background: "rgba(8,9,10,0.6)", backdropFilter: "blur(2px)" }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-lg card-surface rounded-lg shadow-2xl overflow-hidden animate-[palette-in_0.15s_ease-out]"
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-outline-variant">
          <span className="material-symbols-outlined text-[18px] text-on-surface-variant">search</span>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a page or run an action..."
            className="flex-1 bg-transparent outline-none font-label-sm text-[13px] placeholder:text-on-surface-variant/50 text-on-surface"
          />
          <kbd className="font-label-xs text-[9px] px-1.5 py-0.5 rounded border border-outline-variant text-on-surface-variant/60">
            ESC
          </kbd>
        </div>

        <div ref={listRef} className="max-h-[50vh] overflow-y-auto py-2">
          {filtered.length === 0 && (
            <p className="px-4 py-6 text-center font-label-xs text-[10px] text-on-surface-variant/50 uppercase">
              No matches
            </p>
          )}
          {(["Navigate", "Actions"] as const).map((group) => {
            const groupItems = filtered.filter((i) => i.group === group);
            if (groupItems.length === 0) return null;
            return (
              <div key={group} className="mb-1">
                <div className="px-4 py-1 font-label-xs text-[8px] uppercase tracking-widest text-on-surface-variant/40">
                  {group}
                </div>
                {groupItems.map((item) => {
                  runningIdx += 1;
                  const idx = runningIdx;
                  const isActive = idx === activeIdx;
                  return (
                    <button
                      key={item.id}
                      data-idx={idx}
                      onMouseEnter={() => setActiveIdx(idx)}
                      onClick={() => {
                        item.run();
                        onClose();
                      }}
                      className={`w-full flex items-center gap-3 px-4 py-2 text-left transition-colors ${
                        isActive ? "bg-surface-container-high" : "hover:bg-surface-container"
                      }`}
                    >
                      <span
                        className="material-symbols-outlined text-[17px]"
                        style={{ color: isActive ? "var(--color-accent)" : undefined }}
                      >
                        {item.icon}
                      </span>
                      <span className="font-label-sm text-[12px] text-on-surface flex-1">{item.label}</span>
                      {item.hint && (
                        <span className="font-label-xs text-[9px] text-on-surface-variant/40">{item.hint}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
