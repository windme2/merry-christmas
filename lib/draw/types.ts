export type Participant = {
  id: string; // internal uid
  code: string; // employee / ticket ID from the sheet
  name: string;
  position?: string;
  dept: string;
};

export type Match = {
  drawerId: string;
  giverId: string;
  at: string;
};

/** one-shot sound effects that can be put on any moment of the draw */
export type SoundId =
  | "none"
  | "chime"
  | "cymbal"
  | "sparkle"
  | "applause"
  | "cheer"
  | "ding"
  | "custom";
/** continuous sound while the names spin */
export type SpinSoundId =
  "none" | "track" | "drumroll" | "ticker" | "custom";
/** moments of the draw a one-shot sound can be assigned to */
export type SoundCue = "start" | "reveal" | "confirm";
export type SoundSettings = Record<SoundCue, SoundId> & { spin: SpinSoundId };

export type Settings = {
  muted: boolean;
  sounds: SoundSettings;
  /** bumped when the default sounds change, to move saved settings onto them once */
  soundsVersion?: number;
  /** file names of the user's own sounds per cue (the audio itself lives in IndexedDB) */
  soundFiles?: Partial<Record<SoundCue | "spin", string>>;
  /** @deprecated single reveal sound of an earlier version — moved into `sounds.reveal` */
  winSound?: SoundId;
  volume: number; // 0..1
  eventTitle: string;
  eventSubtitle: string;
};

export type PendingDraw = {
  startedAt: number;
  durationMs: number;
  drawerId: string;
  giverId: string;
};

export type AppState = {
  version: 1;
  participants: Participant[];
  matches: Match[];
  settings: Settings;
  activeDrawerId: string | null;
  pending: PendingDraw | null;
};
