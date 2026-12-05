import { describe, expect, it } from "vitest";
import { createSlider, type SliderState, type Timers } from "./slider.ts";

/** Elle ilerletilen sahte zamanlayıcı. */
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
  it("otomatik geçer (6 sn) ve başa döner", () => {
    const { s, t } = setup(3);
    expect(s.state()).toEqual({ index: 0, playing: true, count: 3 });
    expect(t.interval()).toBe(6000);
    t.tick();
    t.tick();
    expect(s.state().index).toBe(2);
    t.tick();
    expect(s.state().index).toBe(0);
  });

  it("prefers-reduced-motion: otomatik geçiş hiç başlamaz; elle gezinme çalışır", () => {
    const { s, t } = setup(3, true);
    expect(s.state().playing).toBe(false);
    expect(t.running()).toBe(false);
    s.next();
    expect(s.state().index).toBe(1);
    expect(t.running()).toBe(false);
  });

  it("hareket azaltma sonradan açılırsa geçiş durur", () => {
    const { s, t } = setup(3);
    s.reducedMotionChanged(true);
    expect(s.state().playing).toBe(false);
    expect(t.running()).toBe(false);
  });

  it("tek slaytta oynatma yok", () => {
    const { s, t } = setup(1);
    expect(s.state().playing).toBe(false);
    s.play();
    s.next();
    expect(s.state()).toEqual({ index: 0, playing: false, count: 1 });
    expect(t.running()).toBe(false);
  });

  it("durdur / oynat; klavye odağı girince durur ve kendiliğinden başlamaz", () => {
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

  it("fare üzerindeyken askıya alınır, çıkınca devam eder", () => {
    const { s, t } = setup(4);
    s.hover(true);
    expect(t.running()).toBe(false);
    expect(s.state().playing).toBe(true);
    s.hover(false);
    expect(t.running()).toBe(true);
  });

  it("önceki / sonraki / noktaya git; sınır dışı yok sayılır", () => {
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
