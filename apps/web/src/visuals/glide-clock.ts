/**
 * One animation-frame loop for every glide on screen. Each frame works out all gliding values and
 * React renders them together, before that frame is painted. With a frame request per shape, React
 * rendered the updates in a later task and sometimes merged two frames into one, so a glide
 * skipped a step now and then; and twenty shapes meant twenty frame callbacks.
 */
import { flushSync } from "react-dom";

/** Runs each frame with the frame's time; returns false when its glide is done */
export type GlideTick = (now: number) => boolean;

const ticks = new Set<GlideTick>();
let frame = 0;

function loop(now: number): void {
  frame = 0;
  const running = [...ticks];
  flushSync(() => {
    for (const tick of running) if (!tick(now)) ticks.delete(tick);
  });
  if (ticks.size) frame = requestAnimationFrame(loop);
}

/** Starts calling `tick` every frame; returns the function that stops it */
export function startGlide(tick: GlideTick): () => void {
  ticks.add(tick);
  if (!frame) frame = requestAnimationFrame(loop);
  return () => {
    ticks.delete(tick);
    if (!ticks.size && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };
}
