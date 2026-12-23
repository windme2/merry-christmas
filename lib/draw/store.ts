"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AppState, Match, Participant } from "./types";

const KEY = "merry-christmas-exchange:v1";
// Read older installations without deleting their original snapshots.
const LEGACY_EXCHANGE_KEY = "fti-christmas-exchange:v1";
const LEGACY_DRAW_KEY = "fti-christmas-draw:v1";

export const DEFAULT_STATE: AppState = {
  version: 1,
  participants: [],
  matches: [],
  settings: {
    muted: false,
    soundsVersion: 3,
    sounds: {
      start: "sparkle",
      spin: "track",
      reveal: "chime",
      confirm: "ding",
    },
    volume: 0.5,
    eventTitle: "Merry Christmas",
    eventSubtitle: "Lucky Draw",
  },
  activeDrawerId: null,
  pending: null,
};

export function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto)
    return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function parse(raw: string | null): AppState | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<AppState>;
    if (!data || typeof data !== "object") return null;
    const settings = { ...DEFAULT_STATE.settings, ...data.settings };
    if (typeof settings.eventTitle !== "string") settings.eventTitle = DEFAULT_STATE.settings.eventTitle;
    if (typeof settings.eventSubtitle !== "string") settings.eventSubtitle = DEFAULT_STATE.settings.eventSubtitle;
    if (/^FTI(?: Christmas)?$/i.test(settings.eventTitle.trim()))
      settings.eventTitle = DEFAULT_STATE.settings.eventTitle;
    settings.sounds = {
      ...DEFAULT_STATE.settings.sounds,
      ...data.settings?.sounds,
    };
    if (settings.winSound && !data.settings?.sounds)
      settings.sounds.reveal = settings.winSound;
    delete settings.winSound;
    // Version 3: the song plays on through the reveal instead of the bell and cheer.
    if ((data.settings?.soundsVersion ?? 0) < 3) {
      if (settings.sounds.reveal === "chime") settings.sounds.reveal = "none";
      settings.soundsVersion = 3;
    }
    const text = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");
    settings.eventTitle = settings.eventTitle.slice(0, 100);
    settings.eventSubtitle = settings.eventSubtitle.slice(0, 200);
    if (typeof settings.muted !== "boolean") settings.muted = DEFAULT_STATE.settings.muted;
    settings.volume = Number.isFinite(settings.volume)
      ? Math.min(1, Math.max(0, settings.volume))
      : DEFAULT_STATE.settings.volume;
    const p = data.pending;
    const pending =
      p && typeof p === "object" && typeof p.drawerId === "string" && typeof p.giverId === "string"
      && Number.isFinite(p.startedAt) && Number.isFinite(p.durationMs) && p.durationMs > 0 && p.durationMs <= 60000
        ? { drawerId: p.drawerId, giverId: p.giverId, startedAt: p.startedAt, durationMs: p.durationMs }
        : null;
    const participants: Participant[] = (Array.isArray(data.participants) ? data.participants : [])
      .filter((p): p is Participant => !!p && typeof p === "object" && typeof p.id === "string" && typeof p.name === "string")
      .map((p) => ({ id: text(p.id), code: text(p.code), name: text(p.name), position: text(p.position), dept: text(p.dept) }));
    const matches: Match[] = (Array.isArray(data.matches) ? data.matches : [])
      .filter((m): m is Match => !!m && typeof m.drawerId === "string" && typeof m.giverId === "string")
      .map((m) => ({ drawerId: m.drawerId, giverId: m.giverId, at: text(m.at) }));
    return {
      ...DEFAULT_STATE,
      ...data,
      settings,
      participants,
      matches,
      pending,
      activeDrawerId: typeof data.activeDrawerId === "string" ? data.activeDrawerId : null,
      version: 1,
    };
  } catch {
    return null;
  }
}

function readStoredState() {
  try {
    const stored = localStorage.getItem(KEY) ?? localStorage.getItem(LEGACY_EXCHANGE_KEY);
    if (stored !== null) return stored;
    // Reuse the old guest list and sound choices without changing the prize draw.
    const legacy = parse(localStorage.getItem(LEGACY_DRAW_KEY));
    return legacy && JSON.stringify({
      ...DEFAULT_STATE, participants: legacy.participants, settings: legacy.settings,
    });
  } catch {
    return null;
  }
}

export type SetState = (updater: (s: AppState) => AppState) => AppState;

/** Persist local edits only and always apply them to the latest available snapshot. */
export function useAppState(): [AppState, SetState, string | null] {
  const [initial] = useState(() => {
    const stored = readStoredState();
    return { stored, state: parse(stored) ?? DEFAULT_STATE };
  });
  const current = useRef(initial);
  const [state, setRaw] = useState(initial.state);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => {
      const stored = readStoredState();
      if (current.current.stored === stored) return;
      const next = parse(stored) ?? DEFAULT_STATE;
      current.current = { stored, state: next };
      setRaw(next);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === KEY || event.key === null) sync();
    };
    window.addEventListener("storage", onStorage);
    sync();
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const setState = useCallback<SetState>((updater) => {
    const stored = readStoredState();
    const before = stored === current.current.stored
      ? current.current.state
      : parse(stored) ?? DEFAULT_STATE;
    let next = updater(before);
    if (next.participants !== before.participants) {
      // A second tab may have started a draw while an import or edit was open.
      if (next !== DEFAULT_STATE && (before.pending || before.matches.length)) next = before;
      else if (next.activeDrawerId && !next.participants.some((p) => p.id === next.activeDrawerId))
        next = { ...next, activeDrawerId: null };
    }
    current.current = { stored, state: next };
    setRaw(next);
    if (next === before) return next;
    try {
      const serialized = JSON.stringify(next);
      localStorage.setItem(KEY, serialized);
      current.current.stored = serialized;
      setSaveError(null);
    } catch {
      setSaveError("บันทึกข้อมูลในเบราว์เซอร์ไม่ได้ กรุณาส่งออกผลจับฉลากทันที");
    }
    return next;
  }, []);
  return [state, setState, saveError];
}

export function randInt(max: number): number {
  if (max <= 1) return 0;
  const buf = new Uint32Array(1);
  const limit = Math.floor(0xffffffff / max) * max;
  let x: number;
  do {
    crypto.getRandomValues(buf);
    x = buf[0];
  } while (x >= limit);
  return x % max;
}

/* ---------- demo data ---------- */

const DEMO_NAMES = [
  ["James Anderson", "Accounting", "Manager"],
  ["Emily Johnson", "Marketing"],
  ["Daniel Thompson", "IT"],
  ["Olivia Martinez", "HR"],
  ["Ethan Brown", "Sales"],
  ["Sophia Davis", "Purchasing"],
  ["Liam Wilson", "Logistics"],
  ["Isabella Moore", "Finance"],
  ["Noah Taylor", "Production"],
  ["Ava Clark", "QA"],
  ["Michael Carter", "Engineering"],
  ["Sarah Nguyen", "Design", "Designer"],
  ["Benjamin Lee", "IT"],
  ["Charlotte Walker", "Sales"],
  ["Lucas Harris", "Maintenance"],
  ["Amelia Young", "Accounting"],
  ["David Kim", "Sales"],
  ["Grace Robinson", "Marketing"],
  ["Henry Scott", "Production"],
  ["Mia Turner", "HR"],
];

export function demoParticipants(): Participant[] {
  return DEMO_NAMES.map(([name, dept, position], i) => ({
    id: uid(),
    code: `DEMO-${String(i + 1).padStart(2, "0")}`,
    name,
    position,
    dept,
  }));
}
