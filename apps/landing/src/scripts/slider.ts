// Browser binding of the slider (#29). Without JS the first slide is visible and controls stay hidden.
// The state logic lives in `lib/slider.ts` (unit tested).
import { createSlider } from "../lib/slider.ts";

export function mountSliders(doc: Document = document) {
  for (const root of doc.querySelectorAll<HTMLElement>("[data-slider]")) mount(root);
}

function mount(root: HTMLElement) {
  const slides = [...root.querySelectorAll<HTMLElement>("[data-slide]")];
  const controls = root.querySelector<HTMLElement>("[data-controls]");
  const live = root.querySelector<HTMLElement>("[data-slides]");
  const toggle = root.querySelector<HTMLButtonElement>("[data-toggle]");
  const dots = [...root.querySelectorAll<HTMLButtonElement>("[data-go]")];
  // Visual position on narrow screens, where the dot buttons do not fit at touch-target size
  const counter = root.querySelector<HTMLElement>("[data-count]");
  if (slides.length < 2 || !controls || !live || !toggle) return;

  const render = ({ index, playing }: { index: number; playing: boolean }) => {
    slides.forEach((s, i) => (s.hidden = i !== index));
    dots.forEach((d, i) =>
      i === index ? d.setAttribute("aria-current", "true") : d.removeAttribute("aria-current"),
    );
    if (counter) counter.textContent = `${index + 1} / ${slides.length}`;
    toggle.setAttribute("aria-label", (playing ? toggle.dataset.labelPause : toggle.dataset.labelPlay) ?? "");
    toggle.dataset.playing = String(playing);
    root.dataset.playing = String(playing);
    // Do not announce while auto-rotating; announce the new slide when the user drives it
    live.setAttribute("aria-live", playing ? "off" : "polite");
  };

  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const slider = createSlider({ count: slides.length, reducedMotion: motion.matches, onChange: render });

  root.querySelector("[data-prev]")?.addEventListener("click", () => slider.prev());
  root.querySelector("[data-next]")?.addEventListener("click", () => slider.next());
  dots.forEach((d, i) => d.addEventListener("click", () => slider.go(i)));
  toggle.addEventListener("click", () => slider.toggle());
  root.addEventListener("mouseenter", () => slider.hover(true));
  root.addEventListener("mouseleave", () => slider.hover(false));
  // Keyboard focus stops rotation (a mouse click is not :focus-visible)
  root.addEventListener("focusin", (e) => {
    if (e.target instanceof HTMLElement && e.target.matches(":focus-visible")) slider.focusEntered();
  });
  controls.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") slider.prev();
    else if (e.key === "ArrowRight") slider.next();
    else return;
    e.preventDefault();
  });
  motion.addEventListener("change", (e) => slider.reducedMotionChanged(e.matches));

  render(slider.state());
  controls.hidden = false;
}
