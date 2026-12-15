import { version } from "react";

const modern = parseInt(version, 10) >= 19;

/** Props that make an element inert on React 18 (string attribute) and 19 (boolean). */
export function inertAttr(on = true): Record<string, unknown> {
  if (!on) return {};
  return modern ? { inert: true } : { inert: "" };
}
