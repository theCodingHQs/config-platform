import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useSmooth } from '../src/visuals/use-smooth';
import { sameResolved } from '../src/visuals/same-resolved';

/** Animation frames driven by hand: `advance(ms)` moves the clock and runs one frame */
let now = 0;
let queue: Array<{ id: number; cb: FrameRequestCallback }> = [];
let nextId = 1;
const advance = (ms: number) =>
  act(() => {
    now += ms;
    const due = queue;
    queue = [];
    for (const f of due) f.cb(now);
  });

beforeEach(() => {
  now = 0;
  queue = [];
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    const id = nextId++;
    queue.push({ id, cb });
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    queue = queue.filter((f) => f.id !== id);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

describe('smooth values (useSmooth)', () => {
  it('keeps gliding when the same target arrives again (live data for other shapes re-sends it)', () => {
    const { result, rerender } = renderHook(({ target }) => useSmooth(target, 1000), { initialProps: { target: { level: 0, fill: '#0EA5E9' } as Record<string, string | number> } });
    rerender({ target: { level: 60, fill: '#0EA5E9' } });
    advance(300);
    advance(100);
    const before = result.current.level as number;
    // A new object with the same numbers: it used to restart the glide from rest, so the level kept catching
    rerender({ target: { level: 60, fill: '#0EA5E9' } });
    advance(100);
    expect(result.current.level).toBeCloseTo(60 * easeInOut(0.5), 5);
    expect(result.current.level as number).toBeGreaterThan(before);
    advance(500);
    expect(result.current.level).toBe(60);
  });

  it('a new target mid-glide carries on from where the value is, without slowing to a stop first', () => {
    const { result, rerender } = renderHook(({ target }) => useSmooth(target, 1000), { initialProps: { target: { level: 0 } as Record<string, number> } });
    rerender({ target: { level: 60 } });
    advance(250);
    advance(250);
    const mid = result.current.level as number;
    const step = mid - (60 * easeInOut(0.25));
    rerender({ target: { level: 100 } });
    advance(50);
    const next = result.current.level as number;
    // Moving on at once and in the same direction, at least about as fast as it was going
    expect(next).toBeGreaterThan(mid);
    expect((next - mid) / 50).toBeGreaterThan((step / 250) * 0.5);
    advance(1000);
    expect(result.current.level).toBe(100);
  });

  it('other changes (a colour) show at once while the numbers keep gliding', () => {
    const { result, rerender } = renderHook(({ target }) => useSmooth(target, 1000), { initialProps: { target: { level: 0, fill: 'blue' } as Record<string, string | number> } });
    rerender({ target: { level: 60, fill: 'blue' } });
    advance(200);
    rerender({ target: { level: 60, fill: 'red' } });
    advance(100);
    expect(result.current.fill).toBe('red');
    expect(result.current.level as number).toBeLessThan(60);
  });
});

describe('the shared glide clock', () => {
  it('advances every glide on one frame request, each frame rendering all of them together', () => {
    const a = renderHook(({ target }) => useSmooth(target, 1000), { initialProps: { target: { level: 0 } as Record<string, number> } });
    const b = renderHook(({ target }) => useSmooth(target, 1000), { initialProps: { target: { x: 0 } as Record<string, number> } });
    a.rerender({ target: { level: 60 } });
    b.rerender({ target: { x: 100 } });
    // One frame callback for both (it was one per shape)
    expect(queue).toHaveLength(1);
    advance(500);
    expect(a.result.current.level).toBeCloseTo(30, 5);
    expect(b.result.current.x).toBeCloseTo(50, 5);
    expect(queue).toHaveLength(1);
    advance(600);
    expect([a.result.current.level, b.result.current.x]).toEqual([60, 100]);
    // Nothing left to glide: no more frame requests
    expect(queue).toHaveLength(0);
  });
});

describe('a node worked out again', () => {
  it('counts as the same when nothing in it changed', () => {
    const a = { attrs: { x: 1, fill: '#fff' }, problems: {}, rulesOn: [true], effects: [{ type: 'blink' as const, speed: 1 }] };
    expect(sameResolved(a, { attrs: { x: 1, fill: '#fff' }, problems: {}, rulesOn: [true], effects: [{ type: 'blink', speed: 1 }] })).toBe(true);
    expect(sameResolved(a, { ...a, attrs: { x: 2, fill: '#fff' } })).toBe(false);
    expect(sameResolved(a, { ...a, rulesOn: [false] })).toBe(false);
    expect(sameResolved(a, { ...a, effects: [] })).toBe(false);
  });
});
