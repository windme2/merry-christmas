"use client";

import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

type Ask = {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  /** user must type this word to enable the confirm button */
  typeToConfirm?: string;
};

/** Promise-based confirmation dialog: `if (await ask({...})) doIt()` */
export function useConfirm(): [ReactNode, (a: Ask) => Promise<boolean>] {
  const [req, setReq] = useState<Ask | null>(null);
  const [typed, setTyped] = useState("");
  const resolver = useRef<((v: boolean) => void) | null>(null);

  const ask = useCallback((a: Ask) => {
    resolver.current?.(false);
    setTyped("");
    setReq(a);
    return new Promise<boolean>((res) => {
      resolver.current = res;
    });
  }, []);

  const close = useCallback((v: boolean) => {
    resolver.current?.(v);
    resolver.current = null;
    setReq(null);
  }, []);

  useEffect(() => {
    if (!req) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [req, close]);

  const ok = !req?.typeToConfirm || typed.trim().toUpperCase() === req.typeToConfirm.toUpperCase();

  const node = (
    <AnimatePresence>
      {req && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="bs-overlay"
          onPointerDown={(e) => e.target === e.currentTarget && close(false)}
        >
          <motion.div
            initial={{ scale: 0.98, y: 12 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.98, y: 12 }}
            role="alertdialog"
            className="bs-dialog max-w-md p-6"
          >
            <div className="flex items-start gap-3">
              {req.danger && (
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--bs-danger-soft)] text-[var(--bs-danger)]">
                  <AlertTriangle className="size-5" />
                </span>
              )}
              <div>
                <h3 className="text-lg font-semibold">{req.title}</h3>
                <div className="mt-1 text-sm leading-relaxed bs-muted">{req.message}</div>
              </div>
            </div>
            {req.typeToConfirm && (
              <label className="mt-5 block text-sm bs-muted">
                พิมพ์ <b className="font-semibold text-[var(--bs-danger)]">{req.typeToConfirm}</b> เพื่อยืนยัน
                <input
                  autoFocus
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && ok && close(true)}
                  className="bs-input mt-1.5"
                />
              </label>
            )}
            <div className="mt-6 flex justify-end gap-2">
              <button onClick={() => close(false)} className="bs-btn bs-btn-ghost">
                ยกเลิก
              </button>
              <button
                autoFocus={!req.typeToConfirm}
                disabled={!ok}
                onClick={() => close(true)}
                className={`bs-btn ${req.danger ? "bs-btn-danger-solid" : "bs-btn-primary"}`}
              >
                {req.confirmLabel ?? "ยืนยัน"}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return [node, ask];
}
