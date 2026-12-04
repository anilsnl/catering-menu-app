// Bileşenlerin saf yardımcıları. Renk hesapları @cma/config/color'dan (tek kaynak).
export { contrastRatio, textOn } from "@cma/config/color";

/** Sınıf adlarını birleştirir; boş değerleri atar. */
export function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(" ");
}

/** Ad ve soyadın baş harfleri, dilin büyük harf kuralıyla (tr: i → İ, ı → I). */
export function initials(name: string, locale?: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0]?.[0] ?? "";
  const last = words.length > 1 ? (words.at(-1)?.[0] ?? "") : "";
  return (first + last).toLocaleUpperCase(locale);
}

/** Avatar zeminleri: sistem paleti. Yazı rengi zemine göre `textOn` ile seçilir. */
export const AVATAR_COLORS = [
  "#0A84FF",
  "#30D158",
  "#BF5AF2",
  "#FF9F0A",
  "#40C8E0",
  "#FF375F",
  "#5E5CE6",
  "#64D2FF",
] as const;

/** Ada göre sabit avatar rengi (aynı kişi her ekranda aynı renk). */
export function avatarColor(name: string): string {
  let h = 0;
  for (const ch of name) h = (h * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length] as string;
}

/** Yalnızca ASCII rakamlar, en fazla `length` hane. */
export function cleanDigits(value: string, length: number): string {
  return value.replace(/[^0-9]/g, "").slice(0, length);
}

/** Stepper'ın bir sonraki değeri; sınırların dışına çıkmaz. */
export function stepValue(
  value: number,
  direction: 1 | -1,
  { min = -Infinity, max = Infinity, step = 1 }: { min?: number; max?: number; step?: number },
): number {
  return Math.min(max, Math.max(min, value + direction * step));
}
