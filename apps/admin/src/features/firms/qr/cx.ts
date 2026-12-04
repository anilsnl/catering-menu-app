/** Sınıf adlarını birleştirir (boşları atar). */
export const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(" ");
