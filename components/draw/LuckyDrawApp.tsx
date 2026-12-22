"use client";

import { loadSoundFiles } from "@/lib/draw/soundFiles";
import { AnimatePresence } from "framer-motion";
import { use, useEffect, useState } from "react";
import { browser } from "react-dom";
import { engine } from "@/lib/draw/audio";
import { useAppState } from "@/lib/draw/store";
import Backstage from "./Backstage";
import HallOfFame from "./HallOfFame";
import Stage from "./Stage";

type View = "stage" | "admin";

export default function LuckyDrawApp() {
  use(
    browser(
      "Event data lives in localStorage and the draw uses Web Audio — both browser-only.",
    ),
  );

  const [state, setState, saveError] = useAppState();
  const [view, setView] = useState<View>(() =>
    window.location.hash === "#admin" ? "admin" : "stage",
  );
  const [hall, setHall] = useState(false);

  // sync #admin hash so the backstage can be bookmarked / opened in a second tab
  useEffect(() => {
    const want = view === "admin" ? "#admin" : "";
    if (window.location.hash !== want)
      history.replaceState(null, "", want || window.location.pathname);
  }, [view]);
  useEffect(() => {
    const onHash = () =>
      setView(window.location.hash === "#admin" ? "admin" : "stage");
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    engine.setMuted(state.settings.muted);
    engine.setVolume(state.settings.volume);
  }, [state.settings.muted, state.settings.volume]);

  // the user's own sound files live in IndexedDB; hand them to the audio engine once
  useEffect(() => {
    engine.loadTrack();
    void loadSoundFiles().then((files) =>
      files.forEach((data, cue) => engine.setCustom(cue, data)),
    );
  }, []);

  // unlock Web Audio on the very first interaction, so the first rev is never silent
  useEffect(() => {
    const unlock = () => {
      if (!engine.ready) engine.ensure();
    };
    const evs = ["click", "keydown", "touchend"] as const;
    evs.forEach((ev) => window.addEventListener(ev, unlock, true));
    return () =>
      evs.forEach((ev) => window.removeEventListener(ev, unlock, true));
  }, []);

  return (
    <>
      {view === "stage" ? (
        <Stage
          state={state}
          setState={setState}
          active={!hall}
          onOpenAdmin={() => setView("admin")}
          onOpenHall={() => setHall(true)}
        />
      ) : (
        <Backstage
          state={state}
          setState={setState}
          onBack={() => setView("stage")}
        />
      )}
      <AnimatePresence>
        {hall && view === "stage" && (
          <HallOfFame state={state} onClose={() => setHall(false)} />
        )}
      </AnimatePresence>
      {saveError && (
        <div className="fixed bottom-3 left-1/2 z-[90] -translate-x-1/2 rounded-lg border-[3px] border-ink bg-redline px-4 py-2 font-semibold text-cream shadow-sticker">
          {saveError}
        </div>
      )}
    </>
  );
}
