"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileAudio,
  FileSpreadsheet,
  Gift,
  Ellipsis,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  Trash2,
  Trophy,
  Upload,
  Users,
  Play,
  Volume2,
  X,
} from "lucide-react";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { engine } from "@/lib/draw/audio";
import {
  downloadTemplate,
  exportParticipants,
  exportMatches,
  mergeParticipantImport,
  parseParticipantFile,
  type ImportPreview,
} from "@/lib/draw/excel";
import {
  DEFAULT_STATE,
  demoParticipants,
  uid,
  type SetState,
} from "@/lib/draw/store";
import type {
  AppState,
  Participant,
  SoundCue,
  SoundId,
  SpinSoundId,
} from "@/lib/draw/types";
import { deleteSoundFile, saveSoundFile } from "@/lib/draw/soundFiles";
import { useConfirm } from "./ConfirmDialog";
import {
  DRAW_DURATION_MS,
  normalizeParticipantCode,
} from "@/lib/draw/exchange";

type Tab = "participants" | "results" | "settings";
type Ask = ReturnType<typeof useConfirm>[1];
type PageProps = { state: AppState; setState: SetState; ask: Ask };

const timeOf = (iso: string) =>
  `${new Date(iso).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })} น.`;

/* ================================ SHELL ================================ */

export default function Backstage({
  state,
  setState,
  onBack,
}: {
  state: AppState;
  setState: SetState;
  onBack: () => void;
}) {
  const [tab, setTab] = useState<Tab>("participants");
  const [dialog, ask] = useConfirm();

  const nav: { id: Tab; label: string; icon: ReactNode; count?: number }[] = [
    {
      id: "participants",
      label: "ผู้ร่วมงาน",
      icon: <Users className="size-[18px]" />,
      count: state.participants.length,
    },
    {
      id: "results",
      label: "ผลจับฉลาก",
      icon: <Trophy className="size-[18px]" />,
      count: state.matches.length,
    },
    {
      id: "settings",
      label: "ตั้งค่า",
      icon: <Settings2 className="size-[18px]" />,
    },
  ];

  return (
    <main className="bs flex h-dvh w-full flex-col overflow-hidden md:flex-row">
      <aside className="bs-side grid w-full shrink-0 grid-cols-[1fr_auto] items-center gap-x-2 p-2 md:flex md:w-60 md:flex-col md:items-stretch md:p-3">
        <div className="flex items-center gap-2.5 px-2 py-2 md:pb-5">
          <span className="grid size-8 place-items-center rounded-lg bg-[var(--bs-accent)] text-[var(--bs-on-accent)]">
            <Trophy className="size-4" />
          </span>
          <div className="leading-tight">
            <p className="text-sm font-semibold">
              {DEFAULT_STATE.settings.eventTitle}
            </p>
            <p className="text-xs bs-muted">Lucky Draw</p>
          </div>
        </div>
        <nav className="col-span-2 grid grid-cols-3 gap-0.5 md:flex md:flex-col">
          {nav.map((n) => (
            <button
              key={n.id}
              className="bs-nav"
              aria-current={tab === n.id ? "page" : undefined}
              onClick={() => setTab(n.id)}
            >
              {n.icon}
              {n.label}
              {n.count !== undefined && (
                <span className="bs-count">{n.count}</span>
              )}
            </button>
          ))}
        </nav>
        <button
          onClick={onBack}
          className="bs-btn bs-btn-primary col-start-2 row-start-1 md:mt-auto md:w-full"
        >
          <ArrowLeft /> กลับหน้าเวที
        </button>
      </aside>

      <motion.div
        layoutScroll
        className="bs-scroll min-h-0 min-w-0 flex-1 overflow-y-auto"
      >
        <div className="mx-auto max-w-6xl px-3 py-5 sm:px-6 lg:px-8 lg:py-8">
          {tab === "participants" && (
            <ParticipantsPage state={state} setState={setState} ask={ask} />
          )}
          {tab === "results" && <ResultsPage state={state} />}
          {tab === "settings" && (
            <SettingsPage state={state} setState={setState} ask={ask} />
          )}
        </div>
      </motion.div>
      {dialog}
    </main>
  );
}

function PageHeader({
  title,
  desc,
  children,
}: {
  title: string;
  desc?: string;
  children?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="bs-h1">{title}</h1>
        {desc && <p className="mt-1 text-sm bs-muted">{desc}</p>}
      </div>
      {children && (
        <div className="flex flex-wrap items-center gap-2">{children}</div>
      )}
    </header>
  );
}

function IconBtn({
  children,
  onClick,
  title,
  danger,
  disabled,
}: {
  children: ReactNode;
  onClick: () => void;
  title: string;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className={`bs-icon ${danger ? "is-danger" : ""}`}
    >
      {children}
    </button>
  );
}

/** small "⋯" overflow menu for secondary actions */
function Menu({
  items,
  compact = false,
  label = "ตัวเลือกเพิ่มเติม",
}: {
  compact?: boolean;
  label?: string;
  items: {
    label: string;
    icon: ReactNode;
    onClick: () => void;
    danger?: boolean;
    disabled?: boolean;
  }[];
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (
        event.target !== menu.current &&
        menu.current?.matches(":popover-open")
      )
        menu.current.hidePopover();
    };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  const positionMenu = (panel: HTMLDivElement) => {
    const anchor = trigger.current?.getBoundingClientRect();
    if (!anchor) return;
    const gap = 6;
    const edge = 8;
    const below = window.innerHeight - anchor.bottom - gap - edge;
    const above = anchor.top - gap - edge;
    const showAbove = below < panel.scrollHeight && above > below;
    panel.style.maxHeight = `${Math.max(0, showAbove ? above : below)}px`;
    panel.style.left = `${Math.max(edge, anchor.right - panel.offsetWidth)}px`;
    panel.style.top = `${showAbove ? anchor.top - gap - panel.offsetHeight : anchor.bottom + gap}px`;
  };

  return (
    <div>
      <button
        ref={trigger}
        type="button"
        className={compact ? "bs-icon" : "bs-btn w-10 px-0"}
        aria-label={label}
        aria-expanded={open}
        popoverTarget={id}
      >
        <Ellipsis />
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        className="bs-card bs-menu"
        onToggle={(event) => {
          const shown = event.newState === "open";
          if (shown) positionMenu(event.currentTarget);
          setOpen(shown);
        }}
      >
        {items.map((it) => (
          <button
            key={it.label}
            type="button"
            disabled={it.disabled}
            onClick={() => {
              menu.current?.hidePopover();
              it.onClick();
            }}
            className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm transition enabled:hover:bg-[var(--bs-hover)] disabled:opacity-40 [&_svg]:size-4 ${
              it.danger ? "text-[var(--bs-danger)]" : ""
            }`}
          >
            {it.icon}
            {it.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  hint,
}: {
  label: string;
  value: number;
  hint?: string;
}) {
  return (
    <div className="bs-card px-4 py-3">
      <p className="text-xs bs-muted">{label}</p>
      <p className="num mt-0.5 text-2xl font-semibold">
        {value.toLocaleString("th-TH")}
      </p>
      {hint && <p className="text-xs text-[var(--bs-subtle)]">{hint}</p>}
    </div>
  );
}

function Empty({
  icon,
  title,
  desc,
  children,
}: {
  icon: ReactNode;
  title: string;
  desc?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <span className="mb-3 grid size-11 place-items-center rounded-full bg-[var(--bs-surface-2)] bs-muted [&_svg]:size-5">
        {icon}
      </span>
      <p className="font-medium">{title}</p>
      {desc && <p className="mt-1 max-w-sm text-sm bs-muted">{desc}</p>}
      {children && (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {children}
        </div>
      )}
    </div>
  );
}

/* ================================ PARTICIPANTS ================================ */

type Filter = "all" | "eligible" | "drawn";
const PAGE = 10;
const FILTERS: [Filter, string][] = [
  ["all", "ทั้งหมด"],
  ["eligible", "ยังไม่ได้จับ"],
  ["drawn", "จับแล้ว"],
];

function ParticipantsPage({ state, setState, ask }: PageProps) {
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(0);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({
    code: "",
    name: "",
    position: "",
    dept: "",
  });
  const [editing, setEditing] = useState<Participant | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const drawn = useMemo(
    () => new Set(state.matches.map((m) => m.drawerId)),
    [state.matches],
  );
  const locked = !!state.pending || drawn.size > 0;

  const handleFile = async (f: File | undefined) => {
    if (!f || locked) return;
    setError(null);
    try {
      const p = await parseParticipantFile(f);
      if (p.rows.length === 0)
        throw new Error("ไม่พบรายชื่อ ตรวจสอบว่าชีตมีคอลัมน์ชื่อ");
      setPreview(p);
    } catch (e) {
      setError(e instanceof Error ? e.message : "อ่านไฟล์นี้ไม่ได้");
    }
  };

  const applyImport = async (mode: "append" | "replace") => {
    if (!preview) return;
    if (mode === "replace" && state.participants.length > 0) {
      const ok = await ask({
        title: "แทนที่รายชื่อทั้งหมด?",
        message: `รายชื่อเดิม ${state.participants.length} คน จะถูกแทนด้วย ${preview.rows.length} คนจาก “${preview.fileName}”`,
        confirmLabel: "แทนที่",
        danger: true,
      });
      if (!ok) return;
    }
    setState((s) => mergeParticipantImport(s, preview, mode));
    setPreview(null);
    setPage(0);
  };

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return state.participants.filter((p) => {
      if (
        filter === "eligible" &&
        (drawn.has(p.id) || state.pending?.drawerId === p.id)
      )
        return false;
      if (filter === "drawn" && !drawn.has(p.id)) return false;
      return (
        !term ||
        `${p.code} ${p.name} ${p.position ?? ""} ${p.dept}`
          .toLowerCase()
          .includes(term)
      );
    });
  }, [q, filter, drawn, state.participants, state.pending]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const cur = Math.min(page, pages - 1);
  const rows = filtered.slice(cur * PAGE, cur * PAGE + PAGE);

  const addParticipant = () => {
    const name = draft.name.trim();
    if (!name) return;
    let code = draft.code.trim();
    let added = false;
    setState((s) => {
      const existing = new Set(
        s.participants.map((p) => normalizeParticipantCode(p.code)),
      );
      if (code && existing.has(normalizeParticipantCode(code))) return s;
      if (!code) {
        let sequence = s.participants.length + 1;
        do code = `M${String(sequence++).padStart(4, "0")}`;
        while (existing.has(normalizeParticipantCode(code)));
      }
      added = true;
      return {
        ...s,
        participants: [
          {
            id: uid(),
            code,
            name,
            position: draft.position.trim(),
            dept: draft.dept.trim(),
          },
          ...s.participants,
        ],
      };
    });
    if (!added) {
      setError(`รหัส “${code}” มีอยู่แล้ว`);
      return;
    }
    setError(null);
    setDraft({ code: "", name: "", position: "", dept: "" });
    setPage(0);
  };

  const saveEdit = () => {
    if (!editing || !editing.name.trim()) return;
    const code = editing.code.trim();
    if (
      code &&
      state.participants.some(
        (p) =>
          p.id !== editing.id &&
          normalizeParticipantCode(p.code) === normalizeParticipantCode(code),
      )
    ) {
      setError(`รหัส “${code}” มีอยู่แล้ว`);
      return;
    }
    setError(null);
    setState((s) => ({
      ...s,
      participants: s.participants.map((p) =>
        p.id === editing.id
          ? {
              ...editing,
              code,
              name: editing.name.trim(),
              position: editing.position?.trim(),
              dept: editing.dept.trim(),
            }
          : p,
      ),
    }));
    setEditing(null);
  };

  const remove = async (p: Participant) => {
    const ok = await ask({
      title: "ลบรายชื่อ?",
      message: `ลบ ${p.name} (${p.code}) ออกจากรายชื่อ?`,
      confirmLabel: "ลบ",
      danger: true,
    });
    if (ok)
      setState((s) => ({
        ...s,
        participants: s.participants.filter((x) => x.id !== p.id),
      }));
  };

  const clearAll = async () => {
    const ok = await ask({
      title: "ลบรายชื่อทั้งหมด?",
      message: "ลบผู้ร่วมงานทุกคนออกจากรายชื่อ",
      confirmLabel: "ลบทั้งหมด",
      danger: true,
      typeToConfirm: "DELETE",
    });
    if (ok) setState((s) => ({ ...s, participants: [], pending: null }));
  };

  const loadDemo = async () => {
    if (
      state.participants.length &&
      !(await ask({
        title: "เพิ่มข้อมูลตัวอย่าง?",
        message:
          "เพิ่มรายชื่อตัวอย่างต่อท้ายรายชื่อปัจจุบัน โดยข้ามรหัสที่มีอยู่แล้ว",
        confirmLabel: "เพิ่มตัวอย่าง",
      }))
    )
      return;
    setState((s) => {
      const existing = new Set(
        s.participants.map((p) => normalizeParticipantCode(p.code)),
      );
      const extras = demoParticipants().filter(
        (p) => !existing.has(normalizeParticipantCode(p.code)),
      );
      return { ...s, participants: [...s.participants, ...extras] };
    });
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!locked) setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void handleFile(e.dataTransfer.files[0]);
      }}
    >
      <input
        ref={fileRef}
        type="file"
        accept=".xlsx,.xls,.csv,.txt"
        className="hidden"
        onChange={(e) => {
          void handleFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      <PageHeader
        title="ผู้ร่วมงาน"
        desc="เพิ่มผู้ร่วมงานอย่างน้อย 3 คนจาก Excel หรือเพิ่มทีละคน ทุกคนนำของขวัญมาคนละ 1 ชิ้น"
      >
        <Menu
          items={[
            {
              label: "ดาวน์โหลดไฟล์ตัวอย่าง",
              icon: <FileSpreadsheet />,
              onClick: downloadTemplate,
            },
            {
              label: "ส่งออกรายชื่อ (.xlsx)",
              icon: <Download />,
              onClick: () => exportParticipants(state.participants),
              disabled: !state.participants.length,
            },
            {
              label: "เพิ่มข้อมูลตัวอย่าง",
              icon: <Plus />,
              onClick: () => void loadDemo(),
              disabled: locked,
            },
            {
              label: "ลบรายชื่อทั้งหมด",
              icon: <Trash2 />,
              onClick: () => void clearAll(),
              danger: true,
              disabled: locked || !state.participants.length,
            },
          ]}
        />
        <button
          className="bs-btn"
          disabled={locked}
          onClick={() => setAdding((a) => !a)}
        >
          <Plus /> เพิ่มรายชื่อ
        </button>
        <button
          className="bs-btn bs-btn-primary"
          disabled={locked}
          onClick={() => fileRef.current?.click()}
        >
          <Upload /> นำเข้า Excel
        </button>
      </PageHeader>

      <div className="mb-6 grid grid-cols-3 gap-3">
        <Stat label="ผู้ร่วมงานทั้งหมด" value={state.participants.length} />
        <Stat
          label="ยังไม่ได้จับ"
          value={
            state.participants.length - drawn.size - Number(!!state.pending)
          }
        />
        <Stat label="ยืนยันแล้ว" value={drawn.size} />
      </div>
      {locked && (
        <p className="mb-4 text-sm bs-muted">
          ล็อกรายชื่อเมื่อเริ่มจับฉลาก หากต้องการเริ่มใหม่
          ให้ส่งออกผลแล้วล้างผลจับฉลากในหน้าตั้งค่า
        </p>
      )}

      {error && (
        <div className="bs-alert mb-4" role="alert">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span className="flex-1">{error}</span>
          <button
            className="bs-icon -my-1.5 -mr-2 size-7"
            aria-label="ปิด"
            onClick={() => setError(null)}
          >
            <X />
          </button>
        </div>
      )}

      <AnimatePresence initial={false}>
        {adding && !locked && (
          <motion.form
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
            onSubmit={(e) => {
              e.preventDefault();
              addParticipant();
            }}
          >
            <div className="bs-card mb-4 grid items-end gap-3 p-4 sm:grid-cols-2 xl:grid-cols-[1.2fr_1fr_1fr_8rem_auto]">
              <label>
                <span className="bs-label">ชื่อ-นามสกุล *</span>
                <input
                  autoFocus
                  className="bs-input"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </label>
              <label>
                <span className="bs-label">ตำแหน่ง</span>
                <input
                  className="bs-input"
                  value={draft.position}
                  onChange={(e) =>
                    setDraft({ ...draft, position: e.target.value })
                  }
                />
              </label>
              <label>
                <span className="bs-label">ฝ่าย / สายงาน</span>
                <input
                  className="bs-input"
                  value={draft.dept}
                  onChange={(e) => setDraft({ ...draft, dept: e.target.value })}
                />
              </label>
              <label>
                <span className="bs-label">รหัส (ไม่บังคับ)</span>
                <input
                  className="bs-input"
                  value={draft.code}
                  onChange={(e) => setDraft({ ...draft, code: e.target.value })}
                />
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="bs-btn bs-btn-ghost"
                  onClick={() => setAdding(false)}
                >
                  ปิด
                </button>
                <button
                  disabled={!draft.name.trim()}
                  className="bs-btn bs-btn-primary"
                >
                  เพิ่ม
                </button>
              </div>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      <section
        className={`bs-card overflow-hidden ${dragging ? "ring-2 ring-[var(--bs-accent)]" : ""}`}
      >
        {state.participants.length === 0 ? (
          <div className="p-4">
            <button
              className={`bs-drop w-full ${dragging ? "is-over" : ""}`}
              disabled={locked}
              onClick={() => fileRef.current?.click()}
            >
              <Empty
                icon={<Upload />}
                title="ลากไฟล์ Excel มาวาง หรือคลิกเพื่อเลือกไฟล์"
                desc="รองรับ .xlsx .xls .csv · คอลัมน์: รหัส, ชื่อ, แผนก/ชื่อเล่น"
              />
            </button>
            <div className="mt-3 flex justify-center gap-2">
              <button
                className="bs-btn bs-btn-sm bs-btn-ghost"
                onClick={downloadTemplate}
              >
                <FileSpreadsheet /> ไฟล์ตัวอย่าง
              </button>
              <button
                className="bs-btn bs-btn-sm bs-btn-ghost"
                onClick={() => void loadDemo()}
              >
                <Plus /> ใช้ข้อมูลตัวอย่าง
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3 border-b border-[var(--bs-border)] p-3">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--bs-subtle)]" />
                <input
                  className="bs-input pl-9"
                  placeholder="ค้นหารหัส ชื่อ หรือแผนก"
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setPage(0);
                  }}
                />
              </div>
              <div className="bs-seg" role="group" aria-label="กรองสถานะ">
                {FILTERS.map(([id, label]) => (
                  <button
                    key={id}
                    aria-pressed={filter === id}
                    onClick={() => {
                      setFilter(id);
                      setPage(0);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="bs-table bs-stack">
                <thead>
                  <tr>
                    <th>ชื่อ</th>
                    <th>ตำแหน่ง</th>
                    <th>ฝ่าย / สายงาน</th>
                    <th>สถานะ</th>
                    <th className="w-24" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) =>
                    !locked && editing?.id === p.id ? (
                      <tr key={p.id} className="is-edit">
                        <td className="py-2" data-c="name">
                          <input
                            autoFocus
                            aria-label="ชื่อ"
                            className="bs-input h-9"
                            value={editing.name}
                            onChange={(e) =>
                              setEditing({ ...editing, name: e.target.value })
                            }
                            onKeyDown={(e) => e.key === "Enter" && saveEdit()}
                          />
                          <input
                            className="bs-input mt-1 h-9"
                            aria-label="รหัส"
                            placeholder="รหัส (ไม่บังคับ)"
                            value={editing.code}
                            onChange={(e) =>
                              setEditing({ ...editing, code: e.target.value })
                            }
                          />
                        </td>
                        <td className="py-2" data-c="pos">
                          <input
                            aria-label="ตำแหน่ง"
                            className="bs-input h-9"
                            value={editing.position ?? ""}
                            onChange={(e) =>
                              setEditing({
                                ...editing,
                                position: e.target.value,
                              })
                            }
                            onKeyDown={(e) => e.key === "Enter" && saveEdit()}
                          />
                        </td>
                        <td className="py-2" data-c="dept">
                          <input
                            aria-label="ฝ่าย / สายงาน"
                            className="bs-input h-9"
                            value={editing.dept}
                            onChange={(e) =>
                              setEditing({ ...editing, dept: e.target.value })
                            }
                            onKeyDown={(e) => e.key === "Enter" && saveEdit()}
                          />
                        </td>
                        <td data-c="status" />
                        <td data-c="act">
                          <div className="flex justify-end gap-1">
                            <IconBtn title="บันทึก" onClick={saveEdit}>
                              <Check />
                            </IconBtn>
                            <IconBtn
                              title="ยกเลิก"
                              onClick={() => setEditing(null)}
                            >
                              <X />
                            </IconBtn>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      <tr key={p.id}>
                        <td className="font-medium wrap-anywhere" data-c="name">
                          {p.name}
                          <div className="text-xs bs-muted">{p.code}</div>
                        </td>
                        <td className="max-w-72 wrap-anywhere bs-muted" data-c="pos">
                          {p.position || "—"}
                        </td>
                        <td className="max-w-64 wrap-anywhere bs-muted" data-c="dept">
                          {p.dept || "—"}
                        </td>
                        <td className="max-w-[260px]" data-c="status">
                          {state.pending?.drawerId === p.id ? (
                            <span className="bs-badge is-live">รอยืนยัน</span>
                          ) : drawn.has(p.id) ? (
                            <span className="bs-badge is-won">จับแล้ว</span>
                          ) : (
                            <span className="bs-badge is-ok">ยังไม่ได้จับ</span>
                          )}
                        </td>
                        <td data-c="act">
                          <div className="flex justify-end gap-1">
                            <IconBtn
                              disabled={locked}
                              title="แก้ไข"
                              onClick={() => setEditing(p)}
                            >
                              <Pencil />
                            </IconBtn>
                            <IconBtn
                              disabled={locked}
                              title="ลบ"
                              danger
                              onClick={() => void remove(p)}
                            >
                              <Trash2 />
                            </IconBtn>
                          </div>
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
              {filtered.length === 0 && (
                <Empty
                  icon={<Search />}
                  title="ไม่พบรายชื่อ"
                  desc="ลองเปลี่ยนคำค้นหาหรือตัวกรอง"
                />
              )}
            </div>

            {filtered.length > 0 && (
              <div className="border-t border-[var(--bs-border)] px-4 py-3">
                <Pager
                  page={cur}
                  pages={pages}
                  total={filtered.length}
                  onPage={setPage}
                />
              </div>
            )}
          </>
        )}
      </section>

      <AnimatePresence>
        {preview && !locked && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="bs-overlay"
          >
            <motion.div
              initial={{ y: 16, scale: 0.98 }}
              animate={{ y: 0, scale: 1 }}
              className="bs-dialog flex max-h-[88vh] max-w-3xl flex-col p-6"
            >
              <h3 className="text-lg font-semibold">ตรวจสอบก่อนนำเข้า</h3>
              <p className="mt-1 text-sm bs-muted">
                <b className="font-medium text-[var(--bs-text)]">
                  {preview.fileName}
                </b>{" "}
                · พบ {preview.rows.length} รายชื่อ
                {preview.skippedEmpty > 0 &&
                  ` · ข้ามแถวว่าง ${preview.skippedEmpty} แถว`}
                {preview.duplicateCodes > 0 &&
                  ` · รหัสซ้ำ ${preview.duplicateCodes} รายการ (ข้ามแถวที่ซ้ำ)`}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <span className="bs-badge">รหัส ← {preview.mapping.id}</span>
                <span className="bs-badge">ชื่อ ← {preview.mapping.name}</span>
                <span className="bs-badge">
                  ตำแหน่ง ← {preview.mapping.position}
                </span>
                <span className="bs-badge">
                  ฝ่าย / สายงาน ← {preview.mapping.dept}
                </span>
                {!preview.headerFound && (
                  <span className="bs-badge is-live">
                    ไม่พบแถวหัวตาราง — ใช้ลำดับคอลัมน์แทน
                  </span>
                )}
              </div>
              <div className="bs-scroll mt-4 min-h-0 flex-1 overflow-auto rounded-lg border border-[var(--bs-border)]">
                <table className="bs-table text-sm">
                  <thead className="sticky top-0 bg-[var(--bs-surface)]">
                    <tr>
                      <th className="w-12">#</th>
                      <th>ชื่อ</th>
                      <th>ตำแหน่ง</th>
                      <th>ฝ่าย / สายงาน</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.slice(0, 200).map((r, i) => (
                      <tr key={r.id}>
                        <td className="num bs-muted">{i + 1}</td>
                        <td className="font-medium wrap-anywhere">{r.name}</td>
                        <td className="max-w-72 wrap-anywhere bs-muted">
                          {r.position || "—"}
                        </td>
                        <td className="bs-muted">{r.dept}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {preview.rows.length > 200 && (
                  <p className="p-3 text-center text-sm bs-muted">
                    …และอีก {preview.rows.length - 200} รายชื่อ
                  </p>
                )}
              </div>
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <button
                  onClick={() => setPreview(null)}
                  className="bs-btn bs-btn-ghost"
                >
                  ยกเลิก
                </button>
                {state.participants.length > 0 && (
                  <button
                    onClick={() => void applyImport("append")}
                    className="bs-btn"
                  >
                    เพิ่มต่อท้าย (ข้ามรหัสที่มีแล้ว)
                  </button>
                )}
                <button
                  onClick={() => void applyImport("replace")}
                  className="bs-btn bs-btn-primary"
                >
                  {state.participants.length > 0
                    ? "แทนที่ทั้งหมด"
                    : `นำเข้า ${preview.rows.length} รายชื่อ`}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Pager({
  page,
  pages,
  total,
  onPage,
  size = PAGE,
  unit = "รายชื่อ",
}: {
  page: number;
  pages: number;
  total: number;
  onPage: (p: number) => void;
  size?: number;
  unit?: string;
}) {
  // 1 … 4 5 [6] 7 8 … 20
  const nums: (number | "…")[] = [];
  for (let i = 0; i < pages; i++) {
    if (i === 0 || i === pages - 1 || Math.abs(i - page) <= 1) nums.push(i);
    else if (nums[nums.length - 1] !== "…") nums.push("…");
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="num text-sm bs-muted">
        {page * size + 1}–{Math.min(total, (page + 1) * size)} จาก {total}{" "}
        {unit}
      </p>
      {pages > 1 && (
        <div className="flex items-center gap-1">
          <IconBtn
            title="หน้าก่อน"
            disabled={page === 0}
            onClick={() => onPage(page - 1)}
          >
            <ChevronLeft />
          </IconBtn>
          {nums.map((n, i) =>
            n === "…" ? (
              <span
                key={`gap${i}`}
                className="w-6 text-center text-sm text-[var(--bs-subtle)]"
              >
                …
              </span>
            ) : (
              <button
                key={n}
                aria-current={n === page ? "page" : undefined}
                onClick={() => onPage(n)}
                className={`num h-8 min-w-8 rounded-md px-2 text-sm transition ${
                  n === page
                    ? "bg-[var(--bs-accent-soft)] font-semibold text-[var(--bs-accent-strong)]"
                    : "bs-muted hover:bg-[var(--bs-hover)] hover:text-[var(--bs-text)]"
                }`}
              >
                {n + 1}
              </button>
            ),
          )}
          <IconBtn
            title="หน้าถัดไป"
            disabled={page >= pages - 1}
            onClick={() => onPage(page + 1)}
          >
            <ChevronRight />
          </IconBtn>
        </div>
      )}
    </div>
  );
}

function ResultsPage({ state }: Pick<PageProps, "state">) {
  const people = new Map(state.participants.map((p) => [p.id, p]));
  const person = (id: string) => {
    const p = people.get(id);
    return (
      <>
        {p?.name}
        <div className="bs-muted text-xs">
          {[p?.code, p?.dept].filter(Boolean).join(" · ")}
        </div>
      </>
    );
  };
  return (
    <>
      <PageHeader
        title="ผลจับฉลาก"
        desc={`ยืนยันแล้ว ${state.matches.length} จาก ${people.size} คน`}
      >
        <button
          className="bs-btn bs-btn-primary"
          disabled={!state.matches.length}
          onClick={() => exportMatches(state)}
        >
          <Download /> ส่งออก Excel
        </button>
      </PageHeader>
      <div className="bs-card overflow-x-auto">
        {!state.matches.length ? (
          <Empty icon={<Gift />} title="ยังไม่มีผลจับฉลากที่ยืนยันแล้ว" />
        ) : (
          <table className="bs-table bs-stack bs-stack-results">
            <thead>
              <tr>
                <th>ลำดับ</th>
                <th>คนจับฉลาก</th>
                <th>ได้ของขวัญจาก</th>
                <th>เวลายืนยัน</th>
              </tr>
            </thead>
            <tbody>
              {state.matches.map((m, i) => (
                <tr key={m.drawerId}>
                  <td data-c="no">{i + 1}</td>
                  <td data-c="drawer" data-label="คนจับฉลาก">
                    {person(m.drawerId)}
                  </td>
                  <td data-c="giver" data-label="ได้ของขวัญจาก">
                    {person(m.giverId)}
                  </td>
                  <td data-c="time" className="whitespace-nowrap">
                    {timeOf(m.at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

const SOUND_LABELS: Record<SoundId, string> = {
  none: "ไม่มีเสียง",
  chime: "ระฆัง + เชียร์",
  cymbal: "กลองฉาบ + เชียร์",
  sparkle: "ประกายวิบวับ",
  applause: "ปรบมือ",
  cheer: "เสียงเชียร์",
  ding: "ติ๊งต่อง",
  custom: "ไฟล์เสียงของฉัน…",
};
const SOUND_IDS = Object.keys(SOUND_LABELS) as SoundId[];

const SPIN_LABELS: Record<SpinSoundId, string> = {
  track: "เพลงคริสต์มาส",
  drumroll: "กลองรัว",
  ticker: "วงล้อติ๊กๆ",
  custom: "ไฟล์เสียงของฉัน… (เล่นวน)",
  none: "ไม่มีเสียง",
};
const SPIN_IDS = Object.keys(SPIN_LABELS) as SpinSoundId[];

const CUES: { cue: SoundCue | "spin"; title: string; desc: string }[] = [
  { cue: "start", title: "ตอนกดสุ่ม", desc: "ทันทีที่กดปุ่มสุ่ม" },
  {
    cue: "spin",
    title: "ระหว่างไฟวิ่งรอบต้นไม้",
    desc: "ดังต่อเนื่องจนไฟถึงดาวบนยอด",
  },
  {
    cue: "reveal",
    title: "ตอนประกาศผล",
    desc: "เมื่อดาวสว่างและแสดงชื่อเจ้าของของขวัญ",
  },
  { cue: "confirm", title: "ตอนยืนยันผล", desc: "ตอนกดยืนยันและบันทึกผล" },
];

/** choose / replace / remove the user's own file for one sound cue */
function SoundFilePicker({
  cue,
  name,
  onChange,
}: {
  cue: string;
  name?: string;
  onChange: (name: string | undefined) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const pick = async (file: File) => {
    setError("");
    if (file.size > 15 * 1024 * 1024) return setError("ไฟล์ใหญ่เกิน 15 MB");
    try {
      const data = await file.arrayBuffer();
      const decoded = await engine.decodeFile(data).catch(() => null);
      if (!decoded || decoded.duration <= 0) {
        setError("อ่านไฟล์เสียงนี้ไม่ได้ กรุณาเลือกไฟล์เสียงที่เล่นได้");
        return;
      }
      await saveSoundFile(cue, data);
      engine.setCustom(cue, data, decoded);
      onChange(file.name);
    } catch {
      setError("บันทึกไฟล์ไม่สำเร็จ");
    }
  };
  return (
    <div className="flex w-full items-center gap-2 rounded-lg bg-[var(--bs-surface-2)] px-3 py-2 text-sm">
      <FileAudio className="size-4 shrink-0 text-[var(--bs-muted)]" />
      <span className={`min-w-0 flex-1 truncate ${name ? "" : "bs-muted"}`}>
        {error || name || "ยังไม่ได้เลือกไฟล์ (mp3, wav, m4a, ogg)"}
      </span>
      <input
        ref={input}
        type="file"
        accept="audio/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void pick(f);
          e.target.value = "";
        }}
      />
      <button
        className="bs-btn bs-btn-sm h-7"
        onClick={() => input.current?.click()}
      >
        <Upload /> {name ? "เปลี่ยนไฟล์" : "เลือกไฟล์"}
      </button>
      {name && (
        <IconBtn
          title="ลบไฟล์นี้"
          danger
          onClick={async () => {
            try {
              await deleteSoundFile(cue);
              engine.setCustom(cue, null);
              onChange(undefined);
            } catch {
              setError("ลบไฟล์เสียงไม่สำเร็จ");
            }
          }}
        >
          <X />
        </IconBtn>
      )}
    </div>
  );
}

function previewSpin(
  preview: ReturnType<typeof engine.createPreview>,
  mode: SpinSoundId,
  duration: number,
) {
  preview.spinStart(mode);
  const t0 = performance.now();
  const step = () => {
    const t = Math.min(1, (performance.now() - t0) / duration);
    preview.setProgress(t);
    if (t < 1) frame = requestAnimationFrame(step);
  };
  let frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
}

/* ================================ SETTINGS ================================ */

function Row({
  title,
  desc,
  children,
}: {
  title: string;
  desc?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
      <div className="min-w-[220px] flex-1">
        <p className="font-medium">{title}</p>
        {desc && <p className="mt-0.5 text-sm bs-muted">{desc}</p>}
      </div>
      {children}
    </div>
  );
}

function Switch({
  on,
  onChange,
  label,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className="bs-switch"
      onClick={() => onChange(!on)}
    />
  );
}

function SettingsPage({ state, setState, ask }: PageProps) {
  const st = state.settings;
  const [playing, setPlaying] = useState<string | null>(null);
  const stopPreview = useRef<(() => void) | null>(null);
  useEffect(() => () => stopPreview.current?.(), []);

  const playPreview = (cue: SoundCue | "spin") => {
    stopPreview.current?.();
    if (playing === cue) {
      stopPreview.current = null;
      setPlaying(null);
      return;
    }
    const preview = engine.createPreview(st.volume);
    const cancelFrame =
      cue === "spin"
        ? previewSpin(preview, st.sounds.spin, DRAW_DURATION_MS)
        : null;
    if (cue !== "spin") preview.play(st.sounds[cue], 0.05, true, cue);
    setPlaying(cue);
    const timeout = setTimeout(
      () => {
        stopPreview.current?.();
        stopPreview.current = null;
        setPlaying(null);
      },
      cue === "spin" ? DRAW_DURATION_MS : 4500,
    );
    stopPreview.current = () => {
      clearTimeout(timeout);
      cancelFrame?.();
      preview.dispose();
    };
  };
  const set = (patch: Partial<AppState["settings"]>) =>
    setState((s) => ({ ...s, settings: { ...s.settings, ...patch } }));

  return (
    <>
      <PageHeader title="ตั้งค่า" desc="เสียง กติกาการจับ และข้อมูลงาน" />
      <div className="grid items-start gap-x-6 lg:grid-cols-2">
        <div>
          <h2 className="bs-h2 mb-2">เสียง</h2>
          <section className="bs-card mb-8 divide-y divide-[var(--bs-border)]">
            <Row
              title="เปิดเสียง"
              desc="ควบคุมเฉพาะเสียงบนเวที เสียงทดลองตั้งค่าได้แยกกัน"
            >
              <Switch
                label="เปิดเสียง"
                on={!st.muted}
                onChange={(v) => set({ muted: !v })}
              />
            </Row>
            <Row title="ระดับเสียง">
              <div className="flex w-64 items-center gap-3">
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={st.volume}
                  onChange={(e) => set({ volume: Number(e.target.value) })}
                  className="bs-range"
                  aria-label="ระดับเสียง"
                />
                <span className="num w-10 text-right text-sm bs-muted">
                  {Math.round(st.volume * 100)}%
                </span>
              </div>
            </Row>
          </section>

          <h2 className="bs-h2 mb-1">เสียงแต่ละช่วง</h2>
          <p className="mb-3 text-sm bs-muted">
            เลือกเสียงให้แต่ละจังหวะของการจับ แล้วกด ▶ เพื่อฟังตัวอย่าง
          </p>
          {st.muted && (
            <div className="bs-alert mb-3 flex items-center justify-between gap-3">
              <span>
                เสียงบนเวทีปิดอยู่ · ปุ่ม ▶ ยังฟังตัวอย่างได้
                แต่ตอนจับจริงจะเงียบ
              </span>
              <button
                className="bs-btn bs-btn-sm"
                onClick={() => set({ muted: false })}
              >
                เปิดเสียง
              </button>
            </div>
          )}
          <section className="bs-card mb-8 divide-y divide-[var(--bs-border)]">
            {CUES.map(({ cue, title, desc }) => {
              const spin = cue === "spin";
              const value = st.sounds[cue];
              return (
                <div
                  key={cue}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3"
                >
                  <div className="min-w-[160px] flex-1">
                    <p className="font-medium">{title}</p>
                    <p className="text-sm bs-muted">{desc}</p>
                  </div>
                  <select
                    className="bs-input bs-select h-9 w-48"
                    aria-label={`เสียง${title}`}
                    value={value}
                    onChange={(e) =>
                      set({ sounds: { ...st.sounds, [cue]: e.target.value } })
                    }
                  >
                    {spin
                      ? SPIN_IDS.map((id) => (
                          <option key={id} value={id}>
                            {SPIN_LABELS[id]}
                          </option>
                        ))
                      : SOUND_IDS.map((id) => (
                          <option key={id} value={id}>
                            {SOUND_LABELS[id]}
                          </option>
                        ))}
                  </select>
                  <IconBtn
                    title={`ฟังเสียง${title}`}
                    disabled={value === "none"}
                    onClick={() => playPreview(cue)}
                  >
                    {playing === cue ? (
                      <Volume2 className="animate-pulse text-[var(--bs-accent)]" />
                    ) : (
                      <Play />
                    )}
                  </IconBtn>
                  {value === "custom" && (
                    <SoundFilePicker
                      cue={cue}
                      name={st.soundFiles?.[cue]}
                      onChange={(name) =>
                        setState((s) => ({
                          ...s,
                          settings: {
                            ...s.settings,
                            soundFiles: {
                              ...s.settings.soundFiles,
                              [cue]: name,
                            },
                          },
                        }))
                      }
                    />
                  )}
                </div>
              );
            })}
            <div className="flex justify-end px-5 py-3">
              <button
                className="bs-btn bs-btn-sm"
                onClick={() =>
                  set({ sounds: { ...DEFAULT_STATE.settings.sounds } })
                }
              >
                <RotateCcw /> ใช้ค่าเริ่มต้น
              </button>
            </div>
          </section>
        </div>
        <div>
          <h2 className="bs-h2 mb-2">ข้อมูลงาน</h2>
          <section className="bs-card mb-8 space-y-4 p-5">
            <label className="block">
              <span className="bs-label">ชื่องานบนเวที</span>
              <input
                className="bs-input"
                value={st.eventTitle}
                onChange={(e) => set({ eventTitle: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="bs-label">คำบรรยาย</span>
              <input
                className="bs-input"
                value={st.eventSubtitle}
                onChange={(e) => set({ eventSubtitle: e.target.value })}
              />
            </label>
          </section>

          <h2 className="bs-h2 mb-2">กติกาการจับฉลาก</h2>
          <p className="bs-card mb-8 p-4 text-sm">
            ใช้ผู้ร่วมงานอย่างน้อย 3 คน แต่ละคนจับได้ของขวัญ 1 ชิ้น
            โดยไม่มีใครได้ของตัวเองหรือแลกกันสองคน
          </p>

          <h2 className="bs-h2 mb-2 text-[var(--bs-danger)]">โซนอันตราย</h2>
          <section className="bs-card divide-y divide-[var(--bs-border)] border-[#dc3b2f33]">
            <Row
              title="ล้างผลจับฉลาก"
              desc="ลบผลทั้งหมดและเก็บรายชื่อไว้สำหรับรอบใหม่"
            >
              <button
                onClick={async () => {
                  const ok = await ask({
                    title: "ล้างผลจับฉลากทั้งหมด?",
                    message:
                      "ลบผลทั้งหมดรวมถึงรายการที่รอยืนยัน และเก็บรายชื่อไว้สำหรับรอบใหม่",
                    confirmLabel: "ล้างผลจับฉลาก",
                    danger: true,
                    typeToConfirm: "CLEAR",
                  });
                  if (ok)
                    setState((s) => ({
                      ...s,
                      matches: [],
                      activeDrawerId: null,
                      pending: null,
                    }));
                }}
                className="bs-btn bs-btn-danger"
              >
                ล้างผลจับฉลาก
              </button>
            </Row>
            <Row
              title="รีเซ็ตงานทั้งหมด"
              desc="ลบทุกอย่างในเบราว์เซอร์นี้ ส่งออกผลจับฉลากไว้ก่อน"
            >
              <button
                onClick={async () => {
                  const ok = await ask({
                    title: "รีเซ็ตงานทั้งหมด?",
                    message:
                      "ลบรายชื่อ ผลจับฉลาก และการตั้งค่าทั้งหมดในเบราว์เซอร์นี้ ส่งออกผลจับฉลากไว้ก่อน!",
                    confirmLabel: "รีเซ็ตทั้งหมด",
                    danger: true,
                    typeToConfirm: "RESET",
                  });
                  if (ok) setState(() => DEFAULT_STATE);
                }}
                className="bs-btn bs-btn-danger-solid"
              >
                รีเซ็ตทั้งหมด
              </button>
            </Row>
          </section>
        </div>
      </div>
    </>
  );
}
