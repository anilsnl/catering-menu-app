// State of the accessible slider (#29, WAI-ARIA carousel pattern). DOM-free; the binding lives in
// `scripts/slider.ts`. Rules:
// - Auto-rotation runs only with more than one slide and when the user does not prefer reduced motion.
// - When keyboard focus enters the slider, rotation stops and does not restart until the user presses Play.
// - Rotation is suspended while the pointer hovers (the playing state does not change).
// - Turning on reduced motion later stops rotation.

export type Timers = {
  set: (fn: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
};

export type SliderOptions = {
  count: number;
  reducedMotion: boolean;
  /** Defaults to 6 s */
  interval?: number;
  onChange: (state: SliderState) => void;
  timers?: Timers;
};

export type SliderState = { index: number; playing: boolean; count: number };

export type Slider = {
  state: () => SliderState;
  next: () => void;
  prev: () => void;
  go: (index: number) => void;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  /** Pointer hover: suspend / resume */
  hover: (inside: boolean) => void;
  /** Keyboard focus entered the slider */
  focusEntered: () => void;
  reducedMotionChanged: (reduce: boolean) => void;
  destroy: () => void;
};

const defaultTimers: Timers = {
  set: (fn, ms) => setInterval(fn, ms),
  clear: (h) => clearInterval(h as ReturnType<typeof setInterval>),
};

export function createSlider(options: SliderOptions): Slider {
  const { count, interval = 6000, onChange, timers = defaultTimers } = options;
  let index = 0;
  let reduce = options.reducedMotion;
  let playing = count > 1 && !reduce;
  let hovering = false;
  let handle: unknown = null;

  const emit = () => onChange({ index, playing, count });
  const stop = () => {
    if (handle !== null) timers.clear(handle);
    handle = null;
  };
  const schedule = () => {
    stop();
    if (playing && !hovering && count > 1) handle = timers.set(() => move(1), interval);
  };
  const move = (delta: number) => {
    if (count < 2) return;
    index = (index + delta + count) % count;
    emit();
  };

  const api: Slider = {
    state: () => ({ index, playing, count }),
    next: () => {
      move(1);
      schedule(); // restart the interval after a manual move
    },
    prev: () => {
      move(-1);
      schedule();
    },
    go: (i) => {
      if (i < 0 || i >= count || i === index) return;
      index = i;
      emit();
      schedule();
    },
    play: () => {
      if (count < 2 || playing) return;
      playing = true;
      emit();
      schedule();
    },
    pause: () => {
      if (!playing) return;
      playing = false;
      stop();
      emit();
    },
    toggle: () => (playing ? api.pause() : api.play()),
    hover: (inside) => {
      hovering = inside;
      schedule();
    },
    focusEntered: () => api.pause(),
    reducedMotionChanged: (r) => {
      reduce = r;
      if (reduce) api.pause();
    },
    destroy: stop,
  };
  schedule();
  return api;
}
