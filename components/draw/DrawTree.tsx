"use client";

import { useEffect, useRef } from "react";
import { engine } from "@/lib/draw/audio";
import { DRAW_DURATION_MS, FLIGHT_DURATION_MS } from "@/lib/draw/exchange";
import type { PendingDraw } from "@/lib/draw/types";

const TAU = Math.PI * 2;
// Local coordinates match the central 800 pixels of the 1672 × 941 stage.
const CENTER = 400;
const TOP = 192;
const BASE = 706;
const FLIGHT = FLIGHT_DURATION_MS / DRAW_DURATION_MS;
const TURNS = 3;
const STEPS = TURNS * 400;

// Silhouette in the same 800 × 941 coordinates as the lights. Only the rear
// half of the orbit is masked so a spark can pass behind individual boughs.
const TREE = `
  M400 131 L416 175 L464 176 L424 203 L439 247 L400 224
  L445 263 L433 279 L475 309 L496 359 L482 364
  L521 412 L518 438 L550 459 L532 467 L576 521
  L554 534 L591 572 L576 580 L620 597 L612 612
  L638 653 L630 663 L654 690 L674 720 L703 826
  L118 826 L139 725 L170 654 L181 641 L174 634
  L211 600 L195 588 L220 563 L201 550 L239 522
  L227 488 L261 463 L259 438 L296 398 L283 385
  L319 349 L329 319 L348 303 L350 276 L371 254
  L400 224 L361 247 L374 203 L337 176 L383 175 Z`;

function smoothStep(value: number) {
  const x = Math.max(0, Math.min(1, value));
  return x * x * (3 - 2 * x);
}

function helix(t: number) {
  const angle = TAU * TURNS * t;
  const radius = (348 - 276 * t) * smoothStep((1 - t) / 0.1);
  const depth = Math.cos(angle);
  const z = radius * depth;
  return {
    x: CENTER + radius * Math.sin(angle),
    y: BASE - (BASE - TOP) * t + z * 0.13,
    z,
    // Blend between layers only near the turning points, outside the tree.
    front: smoothStep((depth + 0.16) / 0.32),
  };
}

// Account for foreshortening on the sides. A little depth in the distance
// keeps the spark rounding each bend without a sharp change in direction.
const spiral = Array.from({ length: STEPS + 1 }, (_, i) => helix(i / STEPS));
const distance = [0];
for (let i = 1; i <= STEPS; i++) {
  const a = spiral[i - 1];
  const b = spiral[i];
  const step = Math.hypot(b.x - a.x, b.y - a.y, (b.z - a.z) * 0.42, 1.6);
  // Spend less time out of sight, with a gradual change of pace at each turn.
  distance.push(distance[i - 1] + step * (0.64 + 0.36 * b.front));
}

function heightAt(progress: number) {
  const target = progress * distance[STEPS];
  let left = 0;
  let right = STEPS;
  while (right - left > 1) {
    const mid = (left + right) >> 1;
    if (distance[mid] < target) left = mid;
    else right = mid;
  }
  return (left + (target - distance[left]) / (distance[right] - distance[left])) / STEPS;
}

function lightSprite() {
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = 128;
  const ctx = sprite.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.09, "#fffce5");
  g.addColorStop(0.16, "#ffe388");
  g.addColorStop(0.3, "#ffac27a6");
  g.addColorStop(0.53, "#ff850031");
  g.addColorStop(1, "#ff830000");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return sprite;
}

export default function DrawTree({ draw, revealed }: { draw: PendingDraw | null; revealed: boolean }) {
  const rear = useRef<HTMLCanvasElement>(null);
  const front = useRef<HTMLCanvasElement>(null);
  const garland = useRef<HTMLCanvasElement>(null);
  const start = draw?.startedAt;
  const duration = draw?.durationMs;

  useEffect(() => {
    const near = front.current?.getContext("2d");
    const trail = garland.current?.getContext("2d");
    const far = rear.current?.getContext("2d");
    if (!near || !trail || !far) return;
    const outside = new Path2D(TREE);
    outside.rect(0, 0, 800, 941);
    far.save();
    far.clip(outside, "evenodd");
    far.globalCompositeOperation = "lighter";
    const sprite = lightSprite();
    const spinning = start !== undefined && duration !== undefined && !revealed;
    // Anchor once to the saved draw, then use the frame clock for sub-millisecond motion.
    const origin = performance.now() - (start === undefined ? 0 : Date.now() - start);
    trail.globalCompositeOperation = "lighter";
    near.globalCompositeOperation = "lighter";
    let painted = 0;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const glow = (ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, alpha: number) => {
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
    };
    const orbitGlow = (front: number, x: number, y: number, radius: number, alpha: number) => {
      if (front > 0) glow(near, x, y, radius, alpha * front);
      if (front < 1) glow(far, x, y, radius, alpha * (1 - front));
    };
    let frame = 0;
    let last = -Infinity;
    const tick = (now: number) => {
      const progress = spinning ? Math.min(1, Math.max(0, (now - origin) / duration)) : 0;
      const flight = Math.min(1, progress / FLIGHT);
      const t = revealed ? 1 : heightAt(flight);
      const still = reduced.matches;
      if (spinning || !still) frame = requestAnimationFrame(tick);
      if (now <= last || (!spinning && now - last < 50)) return;
      last = now;
      if (spinning) engine.setProgress(flight);
      near.clearRect(0, 0, 800, 941);

      // Strings of fairy lights come to life in the wake of the climbing spark.
      for (let i = 0; i < 94; i++) {
        const h = (i + 0.5) / 94;
        const x = CENTER + (0.5 - ((i * 0.618) % 1)) * (456 - 396 * h);
        const y = 715 - 456 * h;
        const blink = still ? 0.7 : 0.56 + 0.44 * Math.sin(now * 0.0028 + i * 8.5);
        glow(near, x, y, 11 + blink * 12, Math.max(0.18 + blink * 0.77, smoothStep((t - h) * 30)));
      }
      if (spinning && !still) {
        far.clearRect(0, 0, 800, 941);
        // The completed garland lives on its own canvas. Paint each bulb just once.
        while (painted <= STEPS * t) {
          const p = spiral[painted];
          if (p.front > 0) {
            glow(trail, p.x, p.y, 7, 0.14 * p.front);
            if (painted % 11 === 0) glow(trail, p.x, p.y, 19, p.front);
          }
          painted++;
        }

        const fade = 1 - smoothStep((progress - FLIGHT) / (1 - FLIGHT));
        trail.canvas.style.opacity = String(fade);
        // Each tail particle follows its own depth, even while the head is hidden.
        for (let i = 0; i < 108; i++) {
          const lag = i / 108;
          const previous = flight - lag * (0.5 / TURNS);
          if (previous < 0) break;
          const p = helix(heightAt(previous));
          const strength = fade * (1 - lag) * (0.7 + 0.3 * p.front);
          orbitGlow(p.front, p.x, p.y, 19 - lag * 11, strength * 0.65);
          const spread = 5 + lag * 34;
          orbitGlow(p.front, p.x + Math.cos(i * 37) * spread, p.y + Math.sin(i * 8.42) * spread,
            6 + i % 10, strength);
        }
        if (t < 1) {
          const head = helix(t);
          orbitGlow(head.front, head.x, head.y, 88, 0.8 + 0.2 * head.front);
        }
      }
      if (t >= 1) {
        const lit = revealed || still ? 1 : smoothStep((progress - FLIGHT) / (1 - FLIGHT));
        glow(near, CENTER, TOP, 88 + 97 * lit, 1);
      }
    };
    const restart = () => {
      cancelAnimationFrame(frame);
      last = -Infinity;
      far.clearRect(0, 0, 800, 941);
      trail.clearRect(0, 0, 800, 941);
      painted = 0;
      tick(performance.now());
    };
    restart();
    reduced.addEventListener("change", restart);
    return () => {
      cancelAnimationFrame(frame);
      far.restore();
      reduced.removeEventListener("change", restart);
    };
  }, [start, duration, revealed]);

  return (
    <div className="draw-tree" aria-hidden>
      <canvas width="800" height="941" ref={rear} />
      <canvas width="800" height="941" ref={garland} />
      <canvas width="800" height="941" ref={front} />
    </div>
  );
}
