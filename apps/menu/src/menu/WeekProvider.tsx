import type { EmployeeError } from "@cma/supabase";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import tenant from "virtual:tenant";
import { employeeLogout, employeeSelect, employeeWeek, sessions } from "../api.ts";
import { installMoment, onAppUpdated } from "../pwa/state.ts";
import type { StoredSession } from "../session.ts";
import { applySelection, selectionFor, tenantToday, type Week } from "../week.ts";
import { CLOCK_CHECK_MS, decideRefresh, type RefreshReason } from "../weekRefresh.ts";

export type SelectError =
  Exclude<EmployeeError, "invalid_credentials" | "locked" | "session_invalid"> | "network";

type State =
  { status: "loading" } | { status: "ready"; week: Week } | { status: "error" } | { status: "expired" };

type WeekContextValue = {
  state: State;
  session: StoredSession;
  slug: string;
  /** The last selection error (announced on screen); cleared by the next selection. */
  error: SelectError | null;
  select: (day: string, categoryId: number, dishId: string | null) => Promise<boolean>;
  reload: () => void;
  signOut: () => Promise<void>;
};

type Selection = { day: string; categoryId: number; dishId: string | null };

const WeekContext = createContext<WeekContextValue | null>(null);

/**
 * The weekly menu and the employee's selections. A selection is applied on screen first (optimistic) and rolled
 * back if the server rejects it; requests go one at a time, so the last of several quick taps wins.
 *
 * The week is refetched in the background while the page stays open (#167, `weekRefresh.ts`): when the tenant's
 * day changes, when the page comes back (visible, restored, online, focus on old data), after an app update and
 * after a failed selection. A background refetch keeps the shown week until the answer arrives, so scroll
 * position and focus stay; it never overwrites a selection that is still being saved.
 */
export function WeekProvider({
  slug,
  session,
  children,
}: {
  slug: string;
  session: StoredSession;
  children: ReactNode;
}) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [error, setError] = useState<SelectError | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const weekRef = useRef<Week | null>(null);
  const mounted = useRef(true);
  /** The tenant day the shown week was requested for, and when it arrived. */
  const loaded = useRef<{ day: string; at: number } | null>(null);
  const inFlight = useRef(false);
  /** Selections started and not yet answered. */
  const pending = useRef(0);
  /** Bumped by every selection: a week answer requested before it may miss the optimistic change. */
  const selectSeq = useRef(0);
  /** A refetch is due once the pending selections settle. */
  const deferred = useRef(false);
  /** A selection whose outcome is unknown after a network error; the refetched week tells. */
  const unsure = useRef<Selection | null>(null);
  /** `load` itself, so an answer that arrived too early can ask again. */
  const reloadRef = useRef(() => undefined as void);
  const { token } = session;

  const expire = useCallback(() => {
    sessions.clear(slug);
    setState({ status: "expired" });
  }, [slug]);

  const load = useCallback(() => {
    if (inFlight.current) return;
    inFlight.current = true;
    deferred.current = false;
    const day = tenantToday(new Date(), tenant.timezone);
    const seq = selectSeq.current;
    employeeWeek(token, day)
      .then((r) => {
        if (!mounted.current) return;
        if (!r.ok) return expire();
        // A selection started meanwhile: this answer may predate it, so ask again once selections settle
        if (seq !== selectSeq.current) return void (deferred.current = true);
        weekRef.current = r;
        loaded.current = { day, at: Date.now() };
        const doubt = unsure.current;
        unsure.current = null;
        const saved = doubt && r.days.find((d) => d.day === doubt.day);
        // The answer to the failed request was lost, but the server did save the selection
        if (doubt && saved && (selectionFor(saved, doubt.categoryId) ?? null) === doubt.dishId)
          setError(null);
        setState({ status: "ready", week: r });
      })
      .catch(() => {
        // A background refetch keeps the shown week; only the first load shows the error screen
        if (mounted.current && !weekRef.current) setState({ status: "error" });
      })
      .finally(() => {
        inFlight.current = false;
        if (mounted.current && deferred.current && pending.current === 0) reloadRef.current();
      });
  }, [token, expire]);

  const refresh = useCallback(
    (reason: RefreshReason) => {
      const decision = decideRefresh({
        reason,
        loaded: loaded.current,
        now: new Date(),
        timeZone: tenant.timezone,
        inFlight: inFlight.current,
        pending: pending.current > 0,
      });
      if (decision === "fetch") load();
      else if (decision === "defer") deferred.current = true;
    },
    [load],
  );

  useEffect(() => {
    reloadRef.current = load;
    mounted.current = true;
    load();
    return () => {
      mounted.current = false;
    };
  }, [load]);

  useEffect(() => {
    const onVisibility = () => document.visibilityState === "visible" && refresh("visible");
    // Only a page restored from the back/forward cache; a normal load already fetches
    const onPageShow = (e: PageTransitionEvent) => e.persisted && refresh("pageshow");
    const onOnline = () => refresh("online");
    const onFocus = () => refresh("focus");
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("online", onOnline);
    window.addEventListener("focus", onFocus);
    const clock = window.setInterval(() => refresh("clock"), CLOCK_CHECK_MS);
    const offUpdated = onAppUpdated(() => refresh("app-updated"));
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("focus", onFocus);
      window.clearInterval(clock);
      offUpdated();
    };
  }, [refresh]);

  const select = useCallback(
    (day: string, categoryId: number, dishId: string | null) => {
      pending.current += 1;
      selectSeq.current += 1;
      const run = async (): Promise<boolean> => {
        const before = weekRef.current;
        if (!before) return false;
        setError(null);
        unsure.current = null;
        const optimistic = applySelection(before, day, categoryId, dishId);
        weekRef.current = optimistic;
        setState({ status: "ready", week: optimistic });
        try {
          const r = await employeeSelect(token, day, categoryId, dishId);
          if (r.ok) {
            installMoment(); // PWA (#24): the first successful selection is a moment to offer installing
            return true;
          }
          if (r.error === "session_invalid") {
            expire();
            return false;
          }
          weekRef.current = before;
          setState({ status: "ready", week: before });
          setError(r.error);
          // The cutoff or the menu changed: take the current state from the server
          if (r.error === "cutoff_passed" || r.error === "not_on_menu" || r.error === "closed_day")
            refresh("select-failed");
          return false;
        } catch {
          // The request may have been saved before the connection dropped: show the server's state, not ours
          weekRef.current = before;
          setState({ status: "ready", week: before });
          setError("network");
          unsure.current = { day, categoryId, dishId };
          refresh("select-failed");
          return false;
        }
      };
      const settle = (saved: boolean) => {
        pending.current -= 1;
        if (mounted.current && pending.current === 0 && deferred.current) load();
        return saved;
      };
      const next = queue.current.then(run, run).then(settle);
      queue.current = next;
      return next;
    },
    [token, expire, refresh, load],
  );

  const value: WeekContextValue = {
    state,
    session,
    slug,
    error,
    select,
    reload: load,
    signOut: async () => {
      await employeeLogout(token).catch(() => undefined);
      sessions.clear(slug);
      setState({ status: "expired" });
    },
  };
  return <WeekContext.Provider value={value}>{children}</WeekContext.Provider>;
}

export function useWeek(): WeekContextValue {
  const ctx = useContext(WeekContext);
  if (!ctx) throw new Error("useWeek must be used inside WeekProvider");
  return ctx;
}
