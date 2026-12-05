// Erişilebilir slider'ın durumu (#29, WAI-ARIA carousel deseni). DOM'dan bağımsız; bağlama
// `scripts/slider.ts`'te. Kurallar:
// - Otomatik geçiş yalnızca birden fazla slayt varsa ve kullanıcı hareket azaltmayı istemiyorsa.
// - Klavye odağı slider'a girince geçiş durur ve kullanıcı "Oynat"a basmadıkça başlamaz.
// - Fare üzerindeyken geçiş askıya alınır (oynatma durumu değişmez).
// - Hareket azaltma tercihi sonradan açılırsa geçiş durur.

export type Timers = {
  set: (fn: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
};

export type SliderOptions = {
  count: number;
  reducedMotion: boolean;
  /** Varsayılan 6 sn */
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
  /** Fare üzerinde: askıya al / devam et */
  hover: (inside: boolean) => void;
  /** Klavye odağı slider'a girdi */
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
      schedule(); // elle geçişten sonra süre baştan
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
