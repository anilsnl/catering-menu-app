// Çalışanlar (#16) ve Çalışanlarım (#25) ekranlarının saf mantığı. Kurallar veritabanında (kontenjan
// trigger'ı, RLS, `employee_login_conflicts`); burası yalnızca deneyim. Tam telefon numarası hiçbir
// yerde tutulmaz (ADR 0002): çalışanın telefonundan yalnızca son 4 hane bilinir.

/** `employees` satırı (listede kullanılan kolonlar). */
export type Employee = {
  id: string;
  firm_id: string;
  first_name: string;
  last_name: string;
  phone_last4: string;
  is_active: boolean;
  anonymized_at: string | null;
  created_at: string;
};

/** Seçili firma ve kontenjanı. */
export type FirmInfo = { id: string; name: string; quota: number | null };

/** `employee_login_conflicts` satırı: aynı firmada aynı soyad + son 4 hane (ikisi de giriş yapamaz). */
export type Conflict = {
  last_name_key: string | null;
  phone_last4: string | null;
  employee_ids: string[] | null;
};

export type StatusFilter = "active" | "inactive" | "all";

const TR_FROM = "çÇğĞıIİiöÖşŞüÜâÂîÎûÛ";
const TR_TO = "cCgGiIIiOOsSuUaAiIuU";

/**
 * Veritabanındaki `normalize_name` ile aynı anahtar: Türkçe harfler ASCII'ye, boşluklar sadeleşir,
 * büyük harf. Giriş anahtarı karşılaştırması ve arama bunu kullanır.
 */
export function normalizeName(text: string): string {
  let out = "";
  for (const ch of text) {
    const i = TR_FROM.indexOf(ch);
    out += i >= 0 ? TR_TO[i] : ch;
  }
  return out.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toUpperCase();
}

/** Aramanın her kelimesi ad + soyadda ya da son 4 hanede geçer mi (Türkçe karakter duyarsız). */
export function matchesSearch(e: Pick<Employee, "first_name" | "last_name" | "phone_last4">, query: string) {
  const words = normalizeName(query).split(" ").filter(Boolean);
  if (words.length === 0) return true;
  const hay = `${normalizeName(`${e.first_name} ${e.last_name}`)} ${e.phone_last4}`;
  return words.every((w) => hay.includes(w));
}

export function filterEmployees<E extends Employee>(
  list: readonly E[],
  { status, query }: { status: StatusFilter; query: string },
): E[] {
  return list.filter(
    (e) =>
      (status === "all" || (status === "active" ? e.is_active : !e.is_active)) && matchesSearch(e, query),
  );
}

/** Soyad, sonra ad; dilin alfabesiyle (tr: C < Ç < D). */
export function sortEmployees<E extends Employee>(list: readonly E[], locale: string): E[] {
  const c = new Intl.Collator(locale, { sensitivity: "base" });
  return [...list].sort(
    (a, b) =>
      c.compare(a.last_name, b.last_name) ||
      c.compare(a.first_name, b.first_name) ||
      a.id.localeCompare(b.id),
  );
}

/** Menü girişindeki anahtarın görünümü: `YILMAZ · 4521`; eksik kısım maskeli. */
export function loginKey(lastName: string, last4: string, locale: string): string {
  const name = lastName.trim().replace(/\s+/g, " ").toLocaleUpperCase(locale);
  return `${name || "…"} · ${/^\d{4}$/.test(last4) ? last4 : "••••"}`;
}

/** Telefon yalnızca son 4 haneyle bilinir: `•••• 45 21`. */
export const maskedPhone = (last4: string) => `•••• ${last4.slice(0, 2)} ${last4.slice(2)}`;

/** Çakışma satırlarını çalışan kimliğine eşler. */
export function conflictsById(conflicts: readonly Conflict[]): Map<string, Conflict> {
  const map = new Map<string, Conflict>();
  for (const c of conflicts) for (const id of c.employee_ids ?? []) map.set(id, c);
  return map;
}

/** Formda yazılan anahtar, firmadaki başka bir aktif çalışanınkiyle aynı mı. */
export function keyTwins(
  list: readonly Employee[],
  input: { lastName: string; last4: string },
  exceptId?: string,
): Employee[] {
  if (!/^\d{4}$/.test(input.last4) || !input.lastName.trim()) return [];
  const key = normalizeName(input.lastName);
  return list.filter(
    (e) =>
      e.is_active && e.id !== exceptId && e.phone_last4 === input.last4 && normalizeName(e.last_name) === key,
  );
}

export type EmployeeForm = { firstName: string; lastName: string; last4: string };
export type EmployeeFormErrors = { firstName: boolean; lastName: boolean; last4: boolean };
export type EmployeeInput = { first_name: string; last_name: string; phone_last4: string };

/** Sunucudaki kısıtlarla aynı: ad ve soyad 1–80 karakter, son 4 hane tam 4 rakam. */
export function validateEmployeeForm(
  form: EmployeeForm,
): { ok: true; value: EmployeeInput } | { ok: false; errors: EmployeeFormErrors } {
  const first = form.firstName.trim().replace(/\s+/g, " ");
  const last = form.lastName.trim().replace(/\s+/g, " ");
  const last4 = form.last4.trim();
  const errors: EmployeeFormErrors = {
    firstName: first.length < 1 || first.length > 80,
    lastName: last.length < 1 || last.length > 80,
    last4: !/^\d{4}$/.test(last4),
  };
  if (errors.firstName || errors.lastName || errors.last4) return { ok: false, errors };
  return { ok: true, value: { first_name: first, last_name: last, phone_last4: last4 } };
}

/** Kontenjan doluluğu. Kontenjan bilinmiyorsa `null`. */
export function quotaState(active: number, quota: number | null | undefined) {
  if (typeof quota !== "number") return null;
  const remaining = Math.max(0, quota - active);
  return {
    full: remaining === 0,
    remaining,
    percent: quota > 0 ? Math.min(100, Math.round((active / quota) * 100)) : 100,
  };
}

const E = "admin.employees.errors.";

/** Postgres hatası (`hint`, `code`) → sözlük anahtarı. Kontenjan aşımı trigger'dan `quota_exceeded` ile gelir. */
export function errorKey(error: unknown): string {
  const e = (error ?? {}) as { hint?: string | null; code?: string };
  if (e.hint === "quota_exceeded") return `${E}quota_exceeded`;
  if (e.code === "42501") return `${E}forbidden`;
  if (e.code === "23514" || e.code === "22023" || e.code === "22001") return `${E}invalid`;
  return `${E}generic`;
}

/** Tarih, tenant saat diliminde `YYYY-MM-DD`. */
function dayIn(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export type LastSelection = { kind: "today" | "yesterday" | "earlier" | "never" };

/** Son seçim işleminin tenant saat dilimine göre günü: bugün / dün / daha önce / hiç. */
export function lastSelection(iso: string | null | undefined, now: Date, timeZone: string): LastSelection {
  if (!iso) return { kind: "never" };
  const day = dayIn(new Date(iso), timeZone);
  const today = dayIn(now, timeZone);
  if (day === today) return { kind: "today" };
  const [y, m, d] = today.split("-").map(Number) as [number, number, number];
  const yesterday = new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
  return { kind: day === yesterday ? "yesterday" : "earlier" };
}
