import { describe, expect, it } from "vitest";
import { createSlider, type SliderState, type Timers } from "./slider.ts";

/** Fake timers advanced by hand. */
function fakeTimers() {
  let active: { fn: () => void; ms: number } | null = null;
  const timers: Timers = {
    set: (fn, ms) => (active = { fn, ms }),
    clear: () => (active = null),
  };
  return { timers, tick: () => active?.fn(), running: () => active !== null, interval: () => active?.ms };
}

function setup(count: number, reducedMotion = false) {
  const t = fakeTimers();
  const states: SliderState[] = [];
  const s = createSlider({ count, reducedMotion, timers: t.timers, onChange: (x) => states.push(x) });
  return { s, t, states };
}

describe("slider", () => {
  it("auto-rotates every 6 s and wraps around", () => {
    const { s, t } = setup(3);
    expect(s.state()).toEqual({ index: 0, playing: true, count: 3 });
    expect(t.interval()).toBe(6000);
    t.tick();
    t.tick();
    expect(s.state().index).toBe(2);
    t.tick();
    expect(s.state().index).toBe(0);
  });

  it("never auto-rotates with prefers-reduced-motion; manual navigation still works", () => {
    const { s, t } = setup(3, true);
    expect(s.state().playing).toBe(false);
    expect(t.running()).toBe(false);
    s.next();
    expect(s.state().index).toBe(1);
    expect(t.running()).toBe(false);
  });

  it("stops rotating when reduced motion is turned on later", () => {
    const { s, t } = setup(3);
    s.reducedMotionChanged(true);
    expect(s.state().playing).toBe(false);
    expect(t.running()).toBe(false);
  });

  it("does not play with a single slide", () => {
    const { s, t } = setup(1);
    expect(s.state().playing).toBe(false);
    s.play();
    s.next();
    expect(s.state()).toEqual({ index: 0, playing: false, count: 1 });
    expect(t.running()).toBe(false);
  });

  it("pauses and plays; keyboard focus pauses and it does not resume on its own", () => {
    const { s, t } = setup(4);
    s.toggle();
    expect(s.state().playing).toBe(false);
    expect(t.running()).toBe(false);
    s.toggle();
    expect(s.state().playing).toBe(true);
    s.focusEntered();
    expect(s.state().playing).toBe(false);
    s.hover(false);
    expect(t.running()).toBe(false);
  });

  it("suspends while hovered and resumes on leave", () => {
    const { s, t } = setup(4);
    s.hover(true);
    expect(t.running()).toBe(false);
    expect(s.state().playing).toBe(true);
    s.hover(false);
    expect(t.running()).toBe(true);
  });

  it("goes to previous, next and a given dot; ignores out-of-range indices", () => {
    const { s, states } = setup(4);
    s.prev();
    expect(s.state().index).toBe(3);
    s.go(1);
    expect(s.state().index).toBe(1);
    s.go(9);
    s.go(1);
    expect(states.map((x) => x.index)).toEqual([3, 1]);
  });
});
