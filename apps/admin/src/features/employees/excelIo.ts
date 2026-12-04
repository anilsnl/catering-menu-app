// Excel dosya işlemleri (#17). `@cma/excel` yalnızca burada ve yalnızca tembel yüklenir
// (`await import("@cma/excel")`): kütüphaneler ilk yüke girmez (`pnpm check:budget`).
import type { useTranslation } from "@cma/i18n/react";
import tenant from "virtual:tenant";
import {
  exportRows,
  parseEmployeeSheet,
  problemRows,
  sheet,
  type HeaderAliases,
  type ImportGroups,
  type ParseResult,
} from "./excel.ts";
import type { Employee } from "./logic.ts";

type I18n = ReturnType<typeof useTranslation>["i18n"];
type TFunction = ReturnType<typeof useTranslation>["t"];

const K = "admin.employees.excel.";

/** Şablon ve dışa aktarma tenant'ın varsayılan dilinde yazılır (#17). */
const tenantT = (i18n: I18n) => i18n.getFixedT(tenant.i18n.defaultLocale);

const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: tenant.timezone, dateStyle: "short" }).format(new Date());

/** Başlık eşleri: tenant'ın bütün dillerindeki sütun adları ve sözlükteki eş anlamlılar (`a|b|c`). */
export function headerAliases(i18n: I18n): HeaderAliases {
  const out: Required<HeaderAliases> = { firstName: [], lastName: [], phone: [], fullName: [] };
  for (const locale of tenant.i18n.locales) {
    const t = i18n.getFixedT(locale);
    for (const key of ["firstName", "lastName", "phone"] as const) {
      out[key].push(t(`${K}columns.${key}`), ...t(`${K}aliases.${key}`).split("|"));
    }
    out.phone.push(t(`${K}columns.last4`));
    out.fullName.push(...t(`${K}aliases.fullName`).split("|"));
  }
  return out;
}

/** Boş şablon: Ad, Soyad, Telefon (tenant'ın varsayılan dilinde). */
export async function downloadTemplate(i18n: I18n): Promise<void> {
  const t = tenantT(i18n);
  const { writeWorkbook, downloadBlob, toSafeFileName } = await import("@cma/excel");
  const blob = await writeWorkbook([
    sheet(
      t(`${K}sheet`),
      [t(`${K}columns.firstName`), t(`${K}columns.lastName`), t(`${K}columns.phone`)],
      [],
      [20, 20, 20],
    ),
  ]);
  downloadBlob(blob, `${toSafeFileName(t(`${K}templateFile`))}.xlsx`);
}

/** Görünen listeyi dışa aktarır: Ad, Soyad, Son 4 hane, Durum. Dosya yeniden içe aktarılabilir. */
export async function exportEmployees(
  i18n: I18n,
  list: readonly Employee[],
  firmName: string,
): Promise<void> {
  const t = tenantT(i18n);
  const { writeWorkbook, downloadBlob, toSafeFileName } = await import("@cma/excel");
  const blob = await writeWorkbook([
    sheet(
      t(`${K}sheet`),
      [
        t(`${K}columns.firstName`),
        t(`${K}columns.lastName`),
        t(`${K}columns.last4`),
        t(`${K}columns.status`),
      ],
      exportRows(list, { active: t(`${K}status.active`), inactive: t(`${K}status.inactive`) }),
      [20, 20, 14, 12],
    ),
  ]);
  downloadBlob(blob, `${toSafeFileName(t(`${K}exportFile`, { firm: firmName, date: today() }))}.xlsx`);
}

/** Dosyayı tarayıcıda okur ve çalışan satırlarına çevirir; dosya sunucuya gitmez. */
export async function readEmployeeFile(
  file: Blob,
  aliases: HeaderAliases,
): Promise<ParseResult | { ok: false; error: "read" }> {
  try {
    const { readFirstSheet } = await import("@cma/excel");
    return parseEmployeeSheet(await readFirstSheet(file), aliases);
  } catch {
    return { ok: false, error: "read" };
  }
}

/** Eklenmeyecek satırların raporu (kullanıcının dilinde): Satır, Ad, Soyad, Son 4 hane, Neden. */
export async function downloadReport(t: TFunction, groups: ImportGroups, sourceName: string): Promise<void> {
  const { writeWorkbook, downloadBlob, toSafeFileName } = await import("@cma/excel");
  const blob = await writeWorkbook([
    sheet(
      t(`${K}reportSheet`),
      [
        t(`${K}columns.line`),
        t(`${K}columns.firstName`),
        t(`${K}columns.lastName`),
        t(`${K}columns.last4`),
        t(`${K}columns.reason`),
      ],
      problemRows(groups, (key) => t(`admin.employees.import.reason.${key}`)),
      [8, 20, 20, 12, 48],
    ),
  ]);
  downloadBlob(
    blob,
    `${toSafeFileName(t(`${K}reportFile`, { file: sourceName.replace(/\.xlsx$/i, "") }))}.xlsx`,
  );
}
