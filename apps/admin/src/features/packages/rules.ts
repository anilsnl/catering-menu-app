// Paket kartının özeti (#13). Kural → menü uyarısı hesabı ortak modülde: `apps/admin/src/shared/menuRules.ts` (#73).
import type { RuleInput } from "../../shared/menuRules.ts";

/** Kart özeti: günlük toplam seçenek sayısı. */
export const totalOptions = (rules: readonly RuleInput[]) =>
  rules.reduce((sum, r) => sum + Math.max(0, r.option_count), 0);

/** Kart özeti: pakette sunulan kategori sayısı. */
export const offeredCategoryCount = (rules: readonly RuleInput[]) =>
  rules.filter((r) => r.option_count > 0).length;
