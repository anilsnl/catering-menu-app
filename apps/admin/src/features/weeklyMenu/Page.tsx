// Haftalık menü planlama (#14). Tasarım: tuval "Main". Kurallar sunucuda (kilit, kopyalama, RLS);
// bu ekran deneyimdir: kolonlar, kütüphaneden seçim, klavye ile sıralama/taşıma, uyarılar ve yayın.
import { Button, DishImage, GlassCard, GlassPanel, IconButton, SegmentedControl, StatusPill } from "@cma/ui";
import { imageUrl } from "@cma/supabase/images";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useSearchParams } from "react-router-dom";
import tenant from "virtual:tenant";
import { PageHeader } from "../../layout/PageHeader.tsx";
import { menuWarnings, type MenuWarning } from "../../shared/menuRules.ts";
import * as api from "./api.ts";
import type { Base, Dish, MenuItem, WeekData } from "./api.ts";
import { DayColumn, type DayCategory } from "./DayColumn.tsx";
import { errorKey } from "./errors.ts";
import { ChevronLeft, ChevronRight, WarningIcon } from "./icons.tsx";
import { groupOf, moveToDay, moveWithin } from "./order.ts";
import { PickerPanel, type PickerFeedback, type PickerTarget } from "./PickerPanel.tsx";
import { useText } from "./useText.ts";
import { addDays, defaultWeek, hiddenDays, isoWeek, todayIn, weekColumns, type IsoDate } from "./week.ts";
import "./weeklyMenu.css";

const WARNINGS_SHOWN = 4;
const NO_FEEDBACK: PickerFeedback = { message: "", error: "" };

type Loaded<T> = { status: "loading" } | { status: "error" } | { status: "ready"; data: T };

export default function WeeklyMenuPage() {
  const tx = useText();
  const { t } = tx;
  const [params, setParams] = useSearchParams();

  const [base, setBase] = useState<Loaded<Base>>({ status: "loading" });
  const [baseTry, setBaseTry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    api
      .loadBase()
      .then((data) => !cancelled && setBase({ status: "ready", data }))
      .catch(() => !cancelled && setBase({ status: "error" }));
    return () => {
      cancelled = true;
    };
  }, [baseTry]);

  const packages = base.status === "ready" ? base.data.packages : [];
  const categories = useMemo(() => (base.status === "ready" ? base.data.categories : []), [base]);
  const workdays = useMemo(() => (base.status === "ready" ? base.data.settings.workdays : []), [base]);

  // Adres: ?hafta=<pazartesi>&paket=<id>. Varsayılan: bu hafta (#79), ilk aktif paket.
  const [today] = useState(() => todayIn(tenant.timezone));
  const monday = defaultWeek(params.get("hafta") ?? "", today);
  const packageParam = params.get("paket");
  const packageId = packages.find((p) => p.id === packageParam)?.id ?? packages[0]?.id ?? null;
  const setQuery = (next: { hafta?: string; paket?: string }) =>
    setParams((prev) => {
      const p = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(next)) p.set(k, v);
      return p;
    });

  const weekKey = packageId ? `${packageId}|${monday}` : "";
  // `at`: yükleme anı; kilit (kapanış geçti mi) bu ana göre gösterilir, asıl denetim sunucuda
  const [week, setWeek] = useState<{ key: string; at: number; state: Loaded<WeekData> } | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  useEffect(() => {
    if (!packageId) return;
    let cancelled = false;
    const key = `${packageId}|${monday}`;
    api
      .loadWeek(packageId, monday)
      .then((data) => !cancelled && setWeek({ key, at: Date.now(), state: { status: "ready", data } }))
      .catch(() => !cancelled && setWeek({ key, at: Date.now(), state: { status: "error" } }));
    return () => {
      cancelled = true;
    };
  }, [packageId, monday, reloadToken]);
  const weekState: Loaded<WeekData> = week?.key === weekKey ? week.state : { status: "loading" };
  const data = weekState.status === "ready" ? weekState.data : null;
  const updateData = (fn: (d: WeekData) => WeekData) =>
    setWeek((w) =>
      w && w.state.status === "ready" ? { ...w, state: { status: "ready", data: fn(w.state.data) } } : w,
    );

  const [library, setLibrary] = useState<Dish[] | null>(null);
  const [picker, setPicker] = useState<PickerTarget | null>(null);
  const [pickerFeedback, setPickerFeedback] = useState<PickerFeedback>(NO_FEEDBACK);
  const [libraryFailed, setLibraryFailed] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [showAllWarnings, setShowAllWarnings] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const focusAfter = useRef<string | null>(null);
  const busy = useRef(false);

  // İşlemden sonra odak: taşınan satırın işlem düğmesi, boşalan yuva ya da gün menüsü
  useEffect(() => {
    const key = focusAfter.current;
    if (!key) return;
    focusAfter.current = null;
    const el =
      document.querySelector<HTMLElement>(`[data-focus="${key}"]`) ??
      document.querySelector<HTMLElement>(`[data-focus-fallback]`);
    el?.focus();
  });

  // Açık menü: dışarı tıklayınca ya da Esc ile kapanır; Esc'te odak menüyü açan düğmeye döner
  // (düğmenin `data-focus` değeri menü anahtarıyla aynı).
  useEffect(() => {
    if (!openMenu) return;
    const onDown = (e: PointerEvent) => {
      const root = (e.target as Element | null)?.closest("[data-menu-root]");
      if (!root) setOpenMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
      setOpenMenu(null);
      document.querySelector<HTMLElement>(`[data-focus="${openMenu}"]`)?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [openMenu]);

  /**
   * One action at a time. On failure the week is re-read from the server and the message goes to `showError`:
   * the page by default, or the open dialog the action was taken in.
   */
  const run = useCallback(
    async (fn: () => Promise<void>, showError: (message: string) => void = setError) => {
      if (busy.current) return;
      busy.current = true;
      setError("");
      setMessage("");
      try {
        await fn();
      } catch (e) {
        showError(t(errorKey(e)));
        setReloadToken((n) => n + 1);
      } finally {
        busy.current = false;
      }
    },
    [t],
  );

  // ---------------------------------------------------------------------------
  // Türetilmiş durum
  // ---------------------------------------------------------------------------
  const overrides = useMemo(() => data?.overrides ?? {}, [data]);
  const columns = useMemo(() => weekColumns(monday, overrides, workdays), [monday, overrides, workdays]);
  const hidden = useMemo(() => hiddenDays(monday, overrides, workdays), [monday, overrides, workdays]);
  const items = useMemo(() => data?.items ?? [], [data]);
  const published = data?.menu?.status === "published";
  const now = week?.at ?? 0;
  const passed = (day: IsoDate) => {
    const d = data?.deadlines[day];
    return day < today || (d !== undefined && now >= Date.parse(d));
  };
  const locked = (day: IsoDate) => published && passed(day);
  const openDays = columns.filter((c) => c.open).map((c) => c.day);
  const editableDays = openDays.filter((d) => !locked(d));

  const rules = useMemo(() => {
    const order = new Map(categories.map((c, i) => [c.id, i]));
    return [...(data?.rules ?? [])].sort(
      (a, b) => (order.get(a.category_id) ?? 0) - (order.get(b.category_id) ?? 0),
    );
  }, [data, categories]);
  const warnings = useMemo(
    () => (items.length ? menuWarnings(rules, items, openDays) : []),
    // openDays her çizimde yeni dizi; içeriği columns'tan türer
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rules, items, columns],
  );
  const categoryName = (id: number) => tx.text(categories.find((c) => c.id === id)?.name_i18n);
  const warningText = (w: MenuWarning) =>
    t(`admin.weeklyMenu.warnings.${w.kind}`, {
      day: tx.weekday(w.day),
      category: categoryName(w.category_id),
      count: w.count,
      expected: w.expected,
    });

  const dayCategories = (day: IsoDate): DayCategory[] => {
    if (rules.length === 0) return categories.map((category) => ({ category, expected: null }));
    const inRules = new Set(rules.map((r) => r.category_id));
    const extra = new Set(
      items.filter((i) => i.day === day && !inRules.has(i.category_id)).map((i) => i.category_id),
    );
    return categories
      .filter((c) => inRules.has(c.id) || extra.has(c.id))
      .map((category) => ({
        category,
        expected: rules.find((r) => r.category_id === category.id)?.option_count ?? 0,
      }));
  };

  // ---------------------------------------------------------------------------
  // İşlemler
  // ---------------------------------------------------------------------------
  const dishName = (item: { dish: Dish }) => tx.text(item.dish.name_i18n);

  const showPickerError = (error: string) => setPickerFeedback({ message: "", error });

  const loadLibrary = () => {
    setPickerFeedback(NO_FEEDBACK);
    api
      .loadLibrary()
      .then((dishes) => {
        setLibrary(dishes);
        setLibraryFailed(false);
      })
      .catch((e) => {
        setLibraryFailed(true);
        showPickerError(t(errorKey(e)));
      });
  };

  const openPicker = (day: IsoDate, categoryId: number) => {
    setPicker({ day, categoryId });
    setPickerFeedback(NO_FEEDBACK);
    if (!library) loadLibrary();
  };

  const closePicker = () => {
    // GlassPanel returns focus to the slot's add button. Once the slot is full that button is gone, so focus
    // the dish added last instead of letting it fall to <body>.
    if (picker && !document.querySelector(`[data-focus="slot:${picker.day}:${picker.categoryId}"]`)) {
      const last = groupOf(items, picker.day, picker.categoryId).at(-1);
      if (last) focusAfter.current = `item:${last.id}`;
    }
    setPicker(null);
    setPickerFeedback(NO_FEEDBACK);
  };

  // Results of a pick stay inside the picker: the page's status and alert regions are inert behind it.
  const pick = (dish: Dish) => {
    // `run` ignores a second action while one is in flight; keep the first one's feedback in that case.
    if (busy.current) return;
    setPickerFeedback(NO_FEEDBACK);
    return run(async () => {
      if (!picker || !packageId || !data) return;
      const menu = data.menu ?? (await api.ensureMenu(packageId, monday));
      if (!data.menu) updateData((d) => ({ ...d, menu }));
      const group = groupOf(items, picker.day, dish.category_id);
      const row = await api.addItem({
        weekly_menu_id: menu.id,
        day: picker.day,
        category_id: dish.category_id,
        dish_id: dish.id,
        sort: group.length ? Math.max(...group.map((i) => i.sort)) + 1 : 0,
      });
      updateData((d) => ({ ...d, menu, items: [...d.items, row] }));
      setPickerFeedback({
        message: t("admin.weeklyMenu.announce.added", { dish: tx.text(dish.name_i18n) }),
        error: "",
      });
    }, showPickerError);
  };

  const strip = (i: MenuItem) => ({
    id: i.id,
    weekly_menu_id: i.weekly_menu_id,
    day: i.day,
    category_id: i.category_id,
    dish_id: i.dish_id,
    sort: i.sort,
  });

  const move = (item: MenuItem, dir: -1 | 1) =>
    run(async () => {
      const changes = moveWithin(items, item.id, dir);
      setOpenMenu(null);
      if (!changes) return;
      const byId = new Map(changes.map((c) => [c.id, c.sort]));
      await api.saveItems(
        items.filter((i) => byId.has(i.id)).map((i) => ({ ...strip(i), sort: byId.get(i.id)! })),
      );
      updateData((d) => ({
        ...d,
        items: d.items.map((i) => (byId.has(i.id) ? { ...i, sort: byId.get(i.id)! } : i)),
      }));
      setMessage(t("admin.weeklyMenu.announce.reordered", { dish: dishName(item) }));
      focusAfter.current = `item:${item.id}`;
    });

  const moveDay = (item: MenuItem, day: IsoDate) =>
    run(async () => {
      const change = moveToDay(items, item.id, day);
      setOpenMenu(null);
      if (!change) return;
      await api.saveItems([{ ...strip(item), day: change.day, sort: change.sort }]);
      updateData((d) => ({
        ...d,
        items: d.items.map((i) => (i.id === item.id ? { ...i, day: change.day, sort: change.sort } : i)),
      }));
      setMessage(t("admin.weeklyMenu.announce.moved", { dish: dishName(item), day: tx.weekday(day) }));
      focusAfter.current = `item:${item.id}`;
    });

  const remove = (item: MenuItem) =>
    run(async () => {
      setOpenMenu(null);
      await api.removeItem(item.id);
      updateData((d) => ({ ...d, items: d.items.filter((i) => i.id !== item.id) }));
      setMessage(t("admin.weeklyMenu.announce.removed", { dish: dishName(item) }));
      focusAfter.current = `slot:${item.day}:${item.category_id}`;
    });

  const toggleDay = (day: IsoDate, open: boolean) =>
    run(async () => {
      setOpenMenu(null);
      await api.setServiceDay(day, open);
      updateData((d) => ({ ...d, overrides: { ...d.overrides, [day]: open } }));
      setMessage(
        t(open ? "admin.weeklyMenu.announce.dayOpened" : "admin.weeklyMenu.announce.dayClosed", {
          day: tx.longDate(day),
        }),
      );
      focusAfter.current = `day:${day}`;
    });

  const copy = () =>
    run(async () => {
      if (!packageId) return;
      if (items.length) {
        setError(t("admin.weeklyMenu.errors.week_not_empty"));
        return;
      }
      if (published) {
        setError(t("admin.weeklyMenu.errors.menu_published"));
        return;
      }
      const r = await api.copyWeek(packageId, addDays(monday, -7), monday);
      const parts = [t("admin.weeklyMenu.announce.copied", { count: r.copied })];
      if (r.skipped_inactive || r.skipped_closed) {
        parts.push(
          t("admin.weeklyMenu.announce.skipped", { inactive: r.skipped_inactive, closed: r.skipped_closed }),
        );
      }
      setMessage(parts.join(" "));
      setReloadToken((n) => n + 1);
    });

  const doPublish = () =>
    run(async () => {
      setConfirmOpen(false);
      if (!data?.menu) return;
      const menu = await api.publish(data.menu.id);
      updateData((d) => ({ ...d, menu }));
      setMessage(t("admin.weeklyMenu.announce.published"));
    });

  const askPublish = () => (warnings.length ? setConfirmOpen(true) : void doPublish());

  // ---------------------------------------------------------------------------
  // Çizim
  // ---------------------------------------------------------------------------
  const title = t("admin.nav.weeklyMenu");
  if (base.status !== "ready") {
    return (
      <>
        <PageHeader title={title} />
        {base.status === "loading" ? (
          <p className="admin-loading" role="status">
            {t("common.loading")}
          </p>
        ) : (
          <GlassCard padding="md" className="admin-notice">
            <p role="alert">{t("admin.weeklyMenu.errors.load")}</p>
            <Button onClick={() => setBaseTry((n) => n + 1)}>{t("common.retry")}</Button>
          </GlassCard>
        )}
      </>
    );
  }
  if (!packageId) {
    return (
      <>
        <PageHeader title={title} />
        <GlassCard padding="md" className="admin-notice">
          <p className="secondary">{t("admin.weeklyMenu.noPackages")}</p>
        </GlassCard>
      </>
    );
  }

  const shownDays = columns.length ? columns : [{ day: monday, open: false }];
  const rangeLabel = tx.range(shownDays[0]!.day, shownDays[shownDays.length - 1]!.day);
  const status = t(published ? "admin.weeklyMenu.status.published" : "admin.weeklyMenu.status.draft");
  const visibleWarnings = showAllWarnings ? warnings : warnings.slice(0, WARNINGS_SHOWN);
  const onDay = new Set(picker ? items.filter((i) => i.day === picker.day).map((i) => i.dish_id) : []);
  const pickerGroup = picker ? groupOf(items, picker.day, picker.categoryId) : [];
  const pickerExpected = picker
    ? (rules.find((r) => r.category_id === picker.categoryId)?.option_count ?? null)
    : null;
  const addDayKey = "add-day";

  return (
    <div className="wm">
      <PageHeader
        title={title}
        eyebrow={t("admin.weeklyMenu.eyebrow", { week: isoWeek(monday), status })}
        actions={
          <>
            <div className="wm-week" role="group" aria-label={t("admin.weeklyMenu.week.label")}>
              <IconButton
                label={t("admin.weeklyMenu.week.prev")}
                icon={<ChevronLeft />}
                variant="plain"
                onClick={() => setQuery({ hafta: addDays(monday, -7) })}
              />
              <span className="wm-week__label" aria-live="polite">
                <span className="visually-hidden">
                  {t("admin.weeklyMenu.week.current", { range: rangeLabel })}
                </span>
                <span aria-hidden="true">{rangeLabel}</span>
              </span>
              <IconButton
                label={t("admin.weeklyMenu.week.next")}
                icon={<ChevronRight />}
                variant="plain"
                onClick={() => setQuery({ hafta: addDays(monday, 7) })}
              />
            </div>
            {data && !published ? (
              <Button onClick={() => void copy()}>{t("admin.weeklyMenu.copy")}</Button>
            ) : null}
            {published && data?.menu?.published_at ? (
              <StatusPill tone="success">
                {t("admin.weeklyMenu.publishedAt", { date: tx.dateTime(data.menu.published_at) })}
              </StatusPill>
            ) : (
              <Button variant="primary" disabled={!data?.menu || items.length === 0} onClick={askPublish}>
                {t("admin.weeklyMenu.publish")}
              </Button>
            )}
          </>
        }
      />

      <div className="wm-toolbar">
        <SegmentedControl
          className="wm-packages"
          label={t("admin.weeklyMenu.package")}
          value={packageId}
          onChange={(v) => setQuery({ paket: v })}
          options={packages.map((p) => ({
            value: p.id,
            label: (
              <span className="wm-pkg">
                <DishImage
                  src={p.cover_path ? safeImage("packages", p.cover_path) : null}
                  alt=""
                  size="sm"
                  shape="circle"
                  className="wm-pkg__img"
                />
                {tx.text(p.name_i18n)}
              </span>
            ),
          }))}
        />
        {data && hidden.some((d) => !passed(d)) ? (
          <div className="wm-menu-root" data-menu-root>
            <Button
              aria-expanded={openMenu === addDayKey}
              data-focus={addDayKey}
              onClick={() => setOpenMenu(openMenu === addDayKey ? null : addDayKey)}
            >
              {t("admin.weeklyMenu.day.addDay")}
            </Button>
            {openMenu === addDayKey ? (
              <div className="wm-menu glass" role="group" aria-label={t("admin.weeklyMenu.day.addDay")}>
                {hidden
                  .filter((d) => !passed(d))
                  .map((d) => (
                    <button
                      key={d}
                      type="button"
                      className="wm-menu__item"
                      onClick={() => void toggleDay(d, true)}
                    >
                      {t("admin.weeklyMenu.day.openDay", { day: tx.longDate(d) })}
                    </button>
                  ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {warnings.length ? (
        <section className="wm-warnings" aria-labelledby="wm-warnings-title">
          <h2 id="wm-warnings-title" className="visually-hidden">
            {t("admin.weeklyMenu.warnings.title")}
          </h2>
          <ul className="wm-warnings__list">
            {visibleWarnings.map((w) => (
              <li key={`${w.day}-${w.category_id}`}>
                <StatusPill tone="warning" icon={<WarningIcon />}>
                  {warningText(w)}
                </StatusPill>
              </li>
            ))}
          </ul>
          {warnings.length > WARNINGS_SHOWN ? (
            <Button
              variant="plain"
              aria-expanded={showAllWarnings}
              onClick={() => setShowAllWarnings((v) => !v)}
            >
              {showAllWarnings
                ? t("admin.weeklyMenu.warnings.less")
                : t("admin.weeklyMenu.warnings.more", { count: warnings.length })}
            </Button>
          ) : null}
        </section>
      ) : null}

      {data && rules.length === 0 ? <p className="secondary">{t("admin.weeklyMenu.noRules")}</p> : null}
      {published ? <p className="wm-notice">{t("admin.weeklyMenu.publishedNotice")}</p> : null}
      <p className="wm-status" role="status">
        {message}
      </p>
      <p className="wm-error" role="alert">
        {error}
      </p>

      {weekState.status === "loading" ? (
        <p className="admin-loading" role="status">
          {t("common.loading")}
        </p>
      ) : weekState.status === "error" ? (
        <GlassCard padding="md" className="admin-notice">
          <p role="alert">{t("admin.weeklyMenu.errors.load")}</p>
          <Button onClick={() => setReloadToken((n) => n + 1)}>{t("common.retry")}</Button>
        </GlassCard>
      ) : (
        <div className="wm-scroll" data-focus-fallback tabIndex={-1}>
          <div className="wm-grid" style={{ "--wm-cols": columns.length } as CSSProperties}>
            {columns.map((c) => (
              <DayColumn
                key={c.day}
                day={c.day}
                open={c.open}
                locked={locked(c.day)}
                passed={passed(c.day)}
                deadline={data?.deadlines[c.day]}
                categories={dayCategories(c.day)}
                items={items.filter((i) => i.day === c.day)}
                allItems={items}
                editableDays={editableDays}
                openMenu={openMenu}
                setOpenMenu={setOpenMenu}
                onAdd={openPicker}
                onToggleDay={(d, open) => void toggleDay(d, open)}
                onMove={(i, dir) => void move(i, dir)}
                onMoveDay={(i, d) => void moveDay(i, d)}
                onRemove={(i) => void remove(i)}
                tx={tx}
              />
            ))}
          </div>
        </div>
      )}

      <PickerPanel
        target={picker}
        library={library}
        categories={categories}
        onDay={onDay}
        progress={{ count: pickerGroup.length, expected: pickerExpected }}
        feedback={pickerFeedback}
        onRetry={libraryFailed ? loadLibrary : undefined}
        onPick={(d) => void pick(d)}
        onClose={closePicker}
        tx={tx}
      />

      <GlassPanel
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={t("admin.weeklyMenu.confirm.title")}
        closeLabel={t("common.close")}
        footer={
          <>
            <Button onClick={() => setConfirmOpen(false)}>{t("admin.weeklyMenu.confirm.cancel")}</Button>
            <Button variant="primary" onClick={() => void doPublish()}>
              {t("admin.weeklyMenu.confirm.publish")}
            </Button>
          </>
        }
      >
        <p className="secondary">{t("admin.weeklyMenu.confirm.body")}</p>
        <ul className="wm-confirm__list">
          {warnings.map((w) => (
            <li key={`${w.day}-${w.category_id}`}>{warningText(w)}</li>
          ))}
        </ul>
      </GlassPanel>
    </div>
  );
}

function safeImage(bucket: "packages", key: string): string | null {
  try {
    return imageUrl(tenant.supabase.url, bucket, key, 400);
  } catch {
    return null;
  }
}
