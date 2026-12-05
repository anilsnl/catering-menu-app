// Slider'ın tarayıcı bağlaması (#29). JS yoksa ilk slayt görünür, denetimler gizli kalır.
// Durum mantığı `lib/slider.ts`'te (birim testli).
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
  if (slides.length < 2 || !controls || !live || !toggle) return;

  const render = ({ index, playing }: { index: number; playing: boolean }) => {
    slides.forEach((s, i) => (s.hidden = i !== index));
    dots.forEach((d, i) =>
      i === index ? d.setAttribute("aria-current", "true") : d.removeAttribute("aria-current"),
    );
    toggle.setAttribute("aria-label", (playing ? toggle.dataset.labelPause : toggle.dataset.labelPlay) ?? "");
    toggle.dataset.playing = String(playing);
    root.dataset.playing = String(playing);
    // Kendiliğinden dönerken duyurma; kullanıcı yönetirken yeni slaytı duyur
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
  // Klavye odağı girince geçiş durur (fareyle tıklama :focus-visible değildir)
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
