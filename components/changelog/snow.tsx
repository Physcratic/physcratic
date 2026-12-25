import React from "react";
import { Snowflake } from "lucide-react";
import { SnowLayer } from "@/components/snow-layer";

// left %, size px, drift px, fall seconds, wait seconds. Fixed numbers, so every showing is the same.
const flakes = [
  [4, 5, 10, 3.6, 0.1], [11, 14, -12, 4.4, 0.9], [18, 4, 14, 3.2, 1.7], [25, 6, -8, 3.9, 0.4], [32, 4, 12, 3.4, 2.2],
  [39, 18, 16, 4.6, 0.2], [46, 5, -10, 3.5, 1.3], [53, 4, 8, 3.1, 0.6], [60, 6, -14, 4.1, 2], [67, 14, 10, 4.3, 1.5],
  [73, 4, -8, 3.3, 0.3], [79, 5, 12, 3.7, 1], [85, 18, -16, 4.7, 0.7], [91, 4, 8, 3.2, 1.9], [96, 6, -12, 3.8, 0.5],
] as const;

/** A pine green heading with a few seconds of snow over it and a drift along its lower edge. Reduced motion and Effects Off hide all of it (globals.css).
 *  It is the site's one snow layer, so the Christmas theme's page snow stops while this is open. */
export function Snow() {
  return (
    <SnowLayer>
      {flakes.map(([left, size, drift, fall, wait]) => (
        <span
          key={left}
          className="changelog-flake"
          style={{ left: `${left}%`, width: size, height: size, animationDuration: `${fall}s`, animationDelay: `${wait}s`, "--drift": `${drift}px` } as React.CSSProperties}
        >
          {size > 10 ? <Snowflake className="size-full" strokeWidth={2} /> : <span className="block size-full rounded-full bg-current" />}
        </span>
      ))}
      <svg viewBox="0 0 440 24" preserveAspectRatio="none" className="absolute inset-x-0 -bottom-px h-5 w-full fill-card">
        <path d="M0 13C36 3 70 5 108 12s70 8 110 0 74-11 116-3 72 8 106-1v16H0Z" />
      </svg>
    </SnowLayer>
  );
}
