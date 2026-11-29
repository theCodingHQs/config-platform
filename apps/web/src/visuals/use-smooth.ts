/**
 * Glides a node's numbers to their new values instead of jumping: a cart moving along its rail as
 * the position tag updates, a level rising. Only numbers glide; everything else changes at once.
 *
 * One glide runs at a time. The same destination arriving again leaves it running (it used to
 * start over, easing in from rest each time, so a rising level kept catching); a new destination
 * mid-glide carries on from where the value is, without slowing to a stop first. Every glide on
 * screen advances on one shared frame clock (glide-clock), rendered before each frame is painted.
 */
import { useEffect, useRef, useState } from "react";
import type { ResolvedProps } from "./shapes";
import { startGlide } from "./glide-clock";

/** From rest: speeds up, then slows into place */
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
/** Already moving: starts at speed and slows into place */
const easeOut = (t: number) => 1 - (1 - t) ** 3;

interface Glide {
  from: ResolvedProps;
  to: ResolvedProps;
  keys: string[];
  start: number;
  ease: (t: number) => number;
  stop: () => void;
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** The numbers in `target` that differ from `from` (and can glide: both are numbers) */
const movingKeys = (from: ResolvedProps, target: ResolvedProps) => Object.keys(target).filter((k) => isNum(target[k]) && isNum(from[k]) && from[k] !== target[k]);

/** Every number in `a` and `b` is the same */
const sameNumbers = (a: ResolvedProps, b: ResolvedProps) => {
  for (const k of Object.keys(b)) if (isNum(b[k]) && a[k] !== b[k]) return false;
  for (const k of Object.keys(a)) if (isNum(a[k]) && a[k] !== b[k]) return false;
  return true;
};

export function useSmooth(target: ResolvedProps, ms: number | undefined): ResolvedProps {
  const [shown, setShown] = useState(target);
  const shownRef = useRef(target);
  shownRef.current = shown;
  const glide = useRef<Glide | null>(null);

  useEffect(() => {
    if (!ms || typeof requestAnimationFrame === "undefined") return;
    const running = glide.current;
    if (running && sameNumbers(running.to, target)) {
      // Heading to the same numbers: keep going; anything else new (a colour) shows from the next frame
      running.to = target;
      return;
    }
    running?.stop();
    const from = shownRef.current;
    const keys = movingKeys(from, target);
    if (!keys.length) {
      glide.current = null;
      setShown(target);
      return;
    }
    const next: Glide = { from, to: target, keys, start: performance.now(), ease: running ? easeOut : easeInOut, stop: () => {} };
    glide.current = next;
    next.stop = startGlide((now) => {
      if (glide.current !== next) return false;
      const t = Math.min(1, Math.max(0, (now - next.start) / ms));
      const k = next.ease(t);
      const frame: ResolvedProps = { ...next.to };
      for (const key of next.keys) frame[key] = (next.from[key] as number) + ((next.to[key] as number) - (next.from[key] as number)) * k;
      setShown(frame);
      if (t < 1) return true;
      glide.current = null;
      return false;
    });
  }, [target, ms]);

  // Stop a glide still under way when the node goes
  useEffect(
    () => () => {
      glide.current?.stop();
      glide.current = null;
    },
    [],
  );

  return ms ? shown : target;
}
