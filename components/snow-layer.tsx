import React from "react";

/** The snow itself is drawn in app/globals.css. This is only the empty layer it is drawn on. It is hidden from assistive technology and takes no clicks. */
export function SnowLayer() {
  return <div aria-hidden="true" data-testid="christmas-snow" className="christmas-snow" />;
}
