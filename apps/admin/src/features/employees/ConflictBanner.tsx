import { Button } from "@cma/ui";
import { WarningIcon } from "./icons.tsx";
import { loginKey, type Conflict, type Employee } from "./logic.ts";
import { useText } from "./useText.ts";

const TITLE_ID = "emp-conflicts-title";

/**
 * Giriş çakışması bandı (`employee_login_conflicts`): aynı firmada aynı soyad + son 4 hane olan aktif
 * çalışanlar menüye giremez. Her kişi için düzenleme penceresini açan "Düzelt" düğmesi.
 */
export function ConflictBanner({
  conflicts,
  employees,
  onFix,
}: {
  conflicts: readonly Conflict[];
  employees: ReadonlyMap<string, Employee>;
  onFix: (employee: Employee) => void;
}) {
  const { t, lang, nameOf, join } = useText();
  const groups = conflicts
    .map((c) => (c.employee_ids ?? []).flatMap((id) => employees.get(id) ?? []))
    .filter((people) => people.length > 1);
  if (groups.length === 0) return null;

  return (
    <section className="emp-conflicts" aria-labelledby={TITLE_ID}>
      <span className="emp-conflicts__icon">
        <WarningIcon />
      </span>
      <div className="emp-conflicts__body">
        <h2 id={TITLE_ID} className="emp-conflicts__title">
          {t("admin.employees.conflicts.title", { count: groups.length })}
        </h2>
        <ul className="emp-conflicts__list">
          {groups.map((people) => {
            const first = people[0] as Employee;
            return (
              <li key={people.map((p) => p.id).join()}>
                <p className="emp-conflicts__text">
                  {t("admin.employees.conflicts.item", {
                    names: join(people.map((p) => nameOf(p))),
                    key: loginKey(first.last_name, first.phone_last4, lang),
                  })}
                </p>
                <div className="emp-conflicts__actions">
                  {people.map((p) => (
                    <Button key={p.id} aria-haspopup="dialog" onClick={() => onFix(p)}>
                      {t("admin.employees.conflicts.fix", { name: nameOf(p) })}
                    </Button>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
