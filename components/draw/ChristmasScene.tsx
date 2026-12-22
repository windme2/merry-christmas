import type { PendingDraw } from "@/lib/draw/types";
import WinterCharacters from "./WinterCharacters";
import DrawTree from "./DrawTree";

// Stagger the flakes across the whole sky, including the first frame.
const flakes = Array.from({ length: 104 }, (_, i) => {
  const depth = (i * 0.75487766) % 1;
  const duration = 19 - depth * 11;
  return {
    left: `${(i * 61.8034) % 100}%`,
    width: `${1.1 + depth ** 3 * 3.6}px`,
    opacity: 0.19 + depth * 0.33,
    animationDuration: `${duration}s`,
    animationDelay: `-${duration * ((i * 0.4323 + i ** 2 * 0.1237) % 1)}s`,
  };
});

export default function ChristmasScene({ draw, revealed }: {
  draw: PendingDraw | null;
  revealed: boolean;
}) {
  return (
    <>
      <div className="winter" aria-hidden>
        <WinterCharacters />
        <DrawTree draw={draw} revealed={revealed} />
      </div>
      <div className="snowfall" aria-hidden>
        {flakes.map((style, i) => <i key={i} style={style} />)}
      </div>
    </>
  );
}
