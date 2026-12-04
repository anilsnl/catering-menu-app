// Kütüphane araması: Türkçe karakter ve büyük/küçük harf duyarsız ("IZMIR" → "İzmir köfte").

const MAP: Record<string, string> = {
  ç: "c",
  ğ: "g",
  ı: "i",
  ö: "o",
  ş: "s",
  ü: "u",
  â: "a",
  î: "i",
  û: "u",
};

export function foldTr(s: string): string {
  return s
    .toLocaleLowerCase("tr")
    .replace(/[çğıöşüâîû]/g, (c) => MAP[c] ?? c)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Sorgunun her kelimesi metinlerin (ör. yemeğin tüm dillerdeki adı) birinde geçer mi. */
export function matchesQuery(texts: readonly string[], query: string): boolean {
  const words = foldTr(query).split(" ").filter(Boolean);
  if (words.length === 0) return true;
  const hay = texts.map(foldTr);
  return words.every((w) => hay.some((h) => h.includes(w)));
}
