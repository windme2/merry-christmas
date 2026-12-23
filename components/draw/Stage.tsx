"use client";

import confetti from "canvas-confetti";
import { AnimatePresence, motion } from "framer-motion";
import {
  Gift,
  Sparkles,
  Check,
  ChevronsLeft,
  ChevronsRight,
  Maximize,
  Minimize,
  Settings2,
  Trophy,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  type CSSProperties,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { engine } from "@/lib/draw/audio";
import {
  DEFAULT_STATE,
  demoParticipants,
  randInt,
  type SetState,
} from "@/lib/draw/store";
import type {
  AppState,
  PendingDraw,
  SoundSettings,
} from "@/lib/draw/types";
import { availableGivers, DRAW_DURATION_MS } from "@/lib/draw/exchange";
import ParticipantPicker from "./ParticipantPicker";
import ChristmasScene from "./ChristmasScene";

function samePending(left: PendingDraw | null, right: PendingDraw | null) {
  return left === right || !!left && !!right &&
    left.startedAt === right.startedAt &&
    left.drawerId === right.drawerId && left.giverId === right.giverId;
}

const CONFETTI = ["#91c9ff", "#fff5c3", "#ffd27a", "#ffffff", "#cf1937"];

function celebrate(sounds: SoundSettings) {
  engine.play(sounds.reveal, 0.14, true, "reveal");
  const sideBurst = {
    colors: CONFETTI,
    disableForReducedMotion: true,
    zIndex: 45,
    particleCount: 90,
    spread: 36,
    startVelocity: Math.min(56, Math.max(24, window.innerWidth * 0.055)),
  };
  confetti({ ...sideBurst, angle: 73, origin: { x: 0.02, y: 0.78 } });
  confetti({ ...sideBurst, angle: 107, origin: { x: 0.98, y: 0.78 } });
  return () => confetti.reset();
}

/** Script font only has Latin letters: Thai (or other) text uses the plain UI font, long text a smaller script. */
function nameClass(text: string) {
  if (/[^\u0000-\u024f]/.test(text)) return " custom";
  return text.length > 12 ? " long" : "";
}

/** Tick times (ms after start) of the name reel: quick at first, slowing to a stop. */
function reelSchedule(durationMs: number) {
  const end = Math.max(1200, durationMs - 300);
  const times: number[] = [];
  for (let t = 0; t < end; t += 70 + (t / end) ** 2 * 330) times.push(t);
  return times;
}

const REEL_SPAN = 3;

/** Horizontal slot reel: names slide past a lit frame and land on the real result. */
function NameReel({ names, giverName, startedAt, durationMs }: {
  names: string[];
  giverName: string;
  startedAt: number;
  durationMs: number;
}) {
  const times = useMemo(() => reelSchedule(durationMs), [durationMs]);
  const order = useMemo(() => {
    const pool = names.filter((n) => n !== giverName);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = randInt(i + 1);
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.length ? pool : [giverName];
  }, [names, giverName]);
  const last = times.length - 1;
  const [idx, setIdx] = useState(() => {
    const elapsed = Date.now() - startedAt;
    return Math.min(last, Math.max(0, times.filter((t) => t <= elapsed).length - 1));
  });
  useEffect(() => {
    const elapsed = Date.now() - startedAt;
    const timers: ReturnType<typeof setTimeout>[] = [];
    times.forEach((t, k) => {
      if (t > elapsed) timers.push(setTimeout(() => setIdx(k), t - elapsed));
    });
    return () => timers.forEach(clearTimeout);
  }, [startedAt, times]);

  const gap = idx < last ? times[idx + 1] - times[idx] : 400;
  const nameAt = (k: number) =>
    k === last ? giverName : order[((k % order.length) + order.length) % order.length];
  const items = [];
  for (let k = idx - REEL_SPAN; k <= idx + REEL_SPAN; k++) {
    const d = k - idx;
    const dist = Math.abs(d);
    items.push(
      <div
        key={k}
        className="name-reel-item"
        style={{
          transform: `translateX(calc(var(--w) * ${d}))`,
          filter: `blur(${Math.min(dist, 2) * 2.4}px)`,
          opacity: dist === 0 ? 1 : Math.max(0.2, 0.8 - dist * 0.25),
        }}
      >
        <span>{nameAt(k)}</span>
      </div>,
    );
  }
  return (
    <div className="name-reel" aria-hidden="true" style={{ "--dur": `${gap}ms` } as CSSProperties}>
      <div className="name-reel-frame" />
      <div className="name-reel-track">{items}</div>
      <ChevronsRight className="name-reel-chev left" />
      <ChevronsLeft className="name-reel-chev right" />
    </div>
  );
}

export default function Stage({
  state,
  setState,
  active,
  onOpenAdmin,
  onOpenHall,
}: {
  state: AppState;
  setState: SetState;
  active: boolean;
  onOpenAdmin: () => void;
  onOpenHall: () => void;
}) {
  const stateRef = useRef(state);
  useLayoutEffect(() => {
    stateRef.current = state;
  }, [state]);
  const [finishedAt, setFinishedAt] = useState<number | null>(null);
  const ownDraw = useRef<number | null>(null);
  /** the draw whose spinning sound this tab started; the song may play on until the draw is confirmed */
  const spinOwner = useRef<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [pointerEnabled, setPointerEnabled] = useState(false);
  const pending = state.pending;
  const drawn = new Set(state.matches.map((m) => m.drawerId));
  const remaining = state.participants.filter((p) => !drawn.has(p.id));
  const drawer = remaining.find((p) => p.id === (pending?.drawerId ?? state.activeDrawerId));
  const giver = pending && state.participants.find((p) => p.id === pending.giverId);
  const needsSetup = state.participants.length < 3;
  const rollNames = useMemo(
    () => state.participants.filter((p) => p.id !== drawer?.id).map((p) => p.name),
    [state.participants, drawer?.id],
  );

  // All stage tabs and reloads use the same reveal time. Only the initiator plays sound.
  const revealed = !!pending && pending.startedAt === finishedAt;
  const phase = !pending ? "idle" : revealed ? "revealed" : "drawing";
  const startedAt = pending?.startedAt;
  const durationMs = pending?.durationMs;
  useEffect(() => {
    if (startedAt === undefined || !durationMs) return;
    const delay = Math.max(0, startedAt + durationMs - Date.now());
    let stopCelebration: (() => void) | undefined;
    const timer = setTimeout(() => {
      setFinishedAt(startedAt);
      if (ownDraw.current === startedAt) {
        engine.spinFinish();
        stopCelebration = celebrate(stateRef.current.settings.sounds);
        ownDraw.current = null;
      }
    }, delay);
    return () => {
      clearTimeout(timer);
      stopCelebration?.();
      if (spinOwner.current === startedAt) {
        spinOwner.current = null;
        engine.spinStop(0.6);
      }
    };
  }, [startedAt, durationMs]);

  useEffect(() => {
    const onFs = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  const startDraw = () => {
    if (!active || !drawer || pending) return;
    let started = false;
    const committed = setState((current) => {
      if (current.pending || current.activeDrawerId !== drawer.id) return current;
      const pool = availableGivers(current, drawer.id);
      if (!pool.length) return current;
      const giverId = pool[randInt(pool.length)].id;
      started = true;
      return {
        ...current,
        pending: { drawerId: drawer.id, giverId, startedAt: Date.now(), durationMs: DRAW_DURATION_MS },
      };
    });
    if (!started || !committed.pending) {
      if (!committed.pending) setToast("กรุณาตรวจสอบรายชื่อและรหัสผู้ร่วมงานซ้ำ");
      return;
    }
    setPointerEnabled(false);
    ownDraw.current = committed.pending.startedAt;
    spinOwner.current = committed.pending.startedAt;
    engine.spinStart(committed.settings.sounds.spin);
    engine.play(committed.settings.sounds.start, 0, false, "start");
  };

  const onPointerKey = useEffectEvent((event: KeyboardEvent) => {
    if (!active || !pointerEnabled || !drawer || pending || needsSetup ||
      event.defaultPrevented || event.repeat || event.isComposing ||
      event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    if (!["PageDown", "ArrowRight", "ArrowDown", "Enter", " "].includes(event.key)) return;
    const target = event.target;
    if (document.querySelector(".person-menu")) return;
    if (target instanceof HTMLElement) {
      if (target.closest("input:not([type=checkbox]), textarea, select, [contenteditable], .stage-tools, dialog")) return;
      if (event.key === " " && target.matches("input[type=checkbox]")) return;
    }
    event.preventDefault();
    startDraw();
  });

  useEffect(() => {
    if (!pointerEnabled) return;
    const onKey = (event: KeyboardEvent) => onPointerKey(event);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pointerEnabled]);

  const confirmMatch = () => {
    if (!active || !revealed || !pending) return;
    const { drawerId, giverId } = pending;
    let saved = false;
    const committed = setState((current) => {
      if (!samePending(pending, current.pending)) return current;
      if (!availableGivers(current, drawerId).some((p) => p.id === giverId)) return current;
      saved = true;
      return {
        ...current,
        matches: [...current.matches, { drawerId, giverId, at: new Date().toISOString() }],
        pending: null,
        activeDrawerId: null,
      };
    });
    if (saved) engine.play(committed.settings.sounds.confirm, 0, false, "confirm");
    else setToast("ยืนยันไม่ได้ กรุณาตรวจสอบผลจับฉลาก");
  };

  const loadDemo = () => {
    setState((s) => s.participants.length ? s : { ...s, participants: demoParticipants() });
  };

  const toggleFs = () => {
    if (document.fullscreenElement)
      void document.exitFullscreen().catch(() => {});
    else void document.documentElement.requestFullscreen?.().catch(() => {});
  };

  const eventTitle = state.settings.eventTitle.trim() || DEFAULT_STATE.settings.eventTitle;
  // The title is split around the tree: first word on the left, the rest on the right.
  const [titleLeft, ...titleRest] = eventTitle.split(/\s+/);
  const [leftText, rightText] = titleRest.length ? [titleLeft, titleRest.join(" ")] : ["", eventTitle];

  return (
    <main className="stage" data-phase={phase}>
      <ChristmasScene draw={pending} revealed={revealed} />
      <section className="stage-frame" aria-label={`${eventTitle} Lucky Draw`}>
        <header className="event-heading">
          <h1>
            {leftText && (
              <span className={`event-name greeting${nameClass(leftText)}`}>{leftText}</span>
            )}{" "}
            <span className={`event-name occasion${nameClass(rightText)}`}>
              {rightText}
            </span>
          </h1>
          {state.settings.eventSubtitle && <p>{state.settings.eventSubtitle}</p>}
        </header>

        <div className="stage-console" aria-live="polite">
          {needsSetup ? (
            <div className="stage-setup">
              {state.participants.length > 0 && <span>ต้องมีผู้ร่วมงานอย่างน้อย 3 คน</span>}
              <div className="exchange-controls">
                <button type="button" className="glow-btn" onClick={onOpenAdmin}>
                  <Gift /> ตั้งค่ารายชื่อ
                </button>
                {!state.participants.length && (
                  <button type="button" className="ghost-btn" onClick={loadDemo}>โหลดข้อมูลตัวอย่าง</button>
                )}
              </div>
            </div>
          ) : phase === "drawing" ? (
            <div className="drawing-status">
              <span><Sparkles /> กำลังจับฉลากให้ {drawer?.name}</span>
              {startedAt !== undefined && !!durationMs && !!giver && (
                <NameReel names={rollNames} giverName={giver.name} startedAt={startedAt} durationMs={durationMs} />
              )}
            </div>
          ) : revealed && drawer && giver ? (
            <div className="single-winner">
              <span>{drawer.name} จับได้ของขวัญจาก</span>
              <strong>{giver.name}</strong>
              <button type="button" className="glow-btn" onClick={confirmMatch}>
                <Check /> ยืนยันผล
              </button>
            </div>
          ) : !remaining.length ? (
            <div className="exchange-controls">
              <span className="stage-status">จับครบทั้ง {drawn.size} คนแล้ว</span>
              <button type="button" className="glow-btn" onClick={onOpenHall}>ดูผลจับฉลาก</button>
            </div>
          ) : (
            <div className="exchange-controls draw-controls">
              <div className="draw-action">
                <button type="button" className="glow-btn" disabled={!active || !drawer || !!pending || !pointerEnabled} onClick={startDraw}>
                  สุ่มรางวัล
                </button>
                <label className="pointer-toggle" title="ติ๊กเพื่อเปิด Pointer ก่อน จึงจะกดสุ่มรางวัลได้">
                  <input type="checkbox" aria-label="ใช้ Pointer สำหรับการจับครั้งนี้"
                    checked={pointerEnabled} onChange={(event) => setPointerEnabled(event.target.checked)}
                    onClick={(event) => { if (event.detail) event.currentTarget.blur(); }} />
                </label>
              </div>
              <ParticipantPicker people={remaining} selected={drawer} onPick={(id) =>
                setState((s) => s.pending || s.matches.some((m) => m.drawerId === id)
                  || !s.participants.some((p) => p.id === id) ? s : { ...s, activeDrawerId: id })
              } />
            </div>
          )}
        </div>
      </section>

      <nav className="stage-tools" aria-label="เครื่องมือ">
        <button
          type="button"
          disabled={phase === "drawing"}
          onClick={onOpenAdmin}
          title="ตั้งค่างาน"
          aria-label="ตั้งค่างาน"
        >
          <Settings2 />
        </button>
        <button
          type="button"
          disabled={phase === "drawing"}
          onClick={onOpenHall}
          title="ผลจับฉลาก"
          aria-label="ผลจับฉลาก"
        >
          <Trophy />
        </button>
        <button
          type="button"
          onClick={() =>
            setState((s) => ({
              ...s,
              settings: { ...s.settings, muted: !s.settings.muted },
            }))
          }
          title={state.settings.muted ? "เปิดเสียง" : "ปิดเสียง"}
          aria-label={state.settings.muted ? "เปิดเสียง" : "ปิดเสียง"}
        >
          {state.settings.muted ? <VolumeX /> : <Volume2 />}
        </button>
        <button
          type="button"
          onClick={toggleFs}
          title={fullscreen ? "ออกจากเต็มจอ" : "เต็มจอ"}
          aria-label={fullscreen ? "ออกจากเต็มจอ" : "เต็มจอ"}
        >
          {fullscreen ? <Minimize /> : <Maximize />}
        </button>
      </nav>

      <AnimatePresence>
        {toast && (
          <motion.div
            className="stage-toast"
            role="status"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
