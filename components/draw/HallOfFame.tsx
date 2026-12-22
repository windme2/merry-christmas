"use client";

import { motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { DEFAULT_STATE } from "@/lib/draw/store";
import type { AppState } from "@/lib/draw/types";

export default function HallOfFame({ state, onClose }: { state: AppState; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  const { matches } = state;
  const people = new Map(state.participants.map((p) => [p.id, p]));

  return (
    <motion.dialog
      ref={dialog}
      aria-labelledby="hall-title"
      className="draw-hall"
      initial={reduceMotion ? false : { opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={reduceMotion ? undefined : { opacity: 0 }}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header>
        <div>
          <p className="draw-hall-kicker">{state.settings.eventTitle.trim() || DEFAULT_STATE.settings.eventTitle}</p>
          <h2 id="hall-title">ผลจับฉลาก</h2>
        </div>
        <div className="draw-hall-meta">
          <p className="draw-hall-count">
            <b>{matches.length.toLocaleString("th-TH")}</b>
            <span>คน</span>
          </p>
          <button type="button" className="draw-tool" onClick={onClose} aria-label="ปิดผลจับฉลาก">
            <X size={22} />
          </button>
        </div>
      </header>

      <div className="draw-hall-body">
        {matches.length === 0 ? (
          <p className="draw-hall-empty">ยังไม่มีผลจับฉลากที่ยืนยันแล้ว</p>
        ) : (
          <ol className="draw-hall-grid">
            {matches.map(({ drawerId, giverId }, i) => {
              const drawer = people.get(drawerId);
              const giver = people.get(giverId);
              return (
                <motion.li
                  key={drawerId}
                  className="draw-hall-card"
                  initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(i, 24) * 0.025, duration: 0.3 }}
                >
                  <span className="draw-hall-label">คนจับฉลาก</span>
                  <strong>{drawer?.name}</strong>
                  <div className="draw-hall-prize">
                    <div>
                      <span className="draw-hall-label">ได้ของขวัญจาก</span>
                      <p>{giver?.name}</p>
                    </div>
                  </div>
                </motion.li>
              );
            })}
          </ol>
        )}
      </div>
    </motion.dialog>
  );
}
