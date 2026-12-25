import React from "react";

/**
 * The Christmas decorations. Each is an empty, aria-hidden element that takes no clicks and no room, so it moves nothing. The original artwork
 * is in public/christmas and is drawn by app/globals.css in the Christmas colour theme only. In any other theme these are display: none and no
 * picture is fetched.
 */
export function FestiveLights() {
  return <div aria-hidden="true" data-festive="lights" className="festive-lights" />;
}

/** The snowman beside a page heading. `className` places it, inside a relative parent. */
export function FestiveSnowman({ className }: { className: string }) {
  return <span aria-hidden="true" data-festive="snowman" className={`festive-snowman ${className}`} />;
}

// Direction in degrees, distance px, size px. Fixed numbers, so every burst is the same.
const flakes = [
  [-168, 90, 16], [-150, 130, 12], [-135, 84, 20], [-120, 140, 14], [-106, 100, 18], [-92, 150, 12], [-78, 96, 20], [-64, 138, 14],
  [-48, 88, 18], [-32, 132, 12], [-14, 94, 16], [-160, 170, 10], [-112, 176, 10], [-70, 180, 10], [-24, 172, 10],
] as const;

/** One short burst of snow for a correct answer. It runs once, for a second and a half, and only with Effects on and no reduced motion. */
export function SnowBurst() {
  return (
    <span aria-hidden="true" data-festive="burst" className="festive-burst">
      {flakes.map(([angle, distance, size], index) => (
        <span
          key={index}
          style={{
            width: size, height: size,
            "--x": `${Math.round(Math.cos((angle * Math.PI) / 180) * distance)}px`,
            "--y": `${Math.round(Math.sin((angle * Math.PI) / 180) * distance)}px`,
          } as React.CSSProperties}
        />
      ))}
    </span>
  );
}
