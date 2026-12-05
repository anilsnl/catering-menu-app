import type { EmployeeError } from "@cma/supabase";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import tenant from "virtual:tenant";
import { employeeLogout, employeeSelect, employeeWeek, sessions } from "../api.ts";
import { installMoment, onAppUpdated } from "../pwa/state.ts";
import type { StoredSession } from "../session.ts";
import { applySelection, selectionFor, tenantToday, type Week } from "../week.ts";
import { CLOCK_CHECK_MS, decideRefresh, WEEK_TIMEOUT_MS, type RefreshReason } from "../weekRefresh.ts";

/**
 * `network`: the server's week shows the selection was not saved. `unconfirmed`: neither the selection's answer nor
 * the check reached the device, so the outcome is unknown (#167).
 */
export type SelectError =
  Exclude<EmployeeError, "invalid_credentials" | "locked" | "session_invalid"> | "network" | "unconfirmed";

type State =
  { status: "loading" } | { status: "ready"; week: Week } | { status: "error" } | { status: "expired" };

type WeekContextValue = {
  state: State;
  session: StoredSession;
  slug: string;
  /** The last selection error (announced on screen); cleared by the next selection. */
  error: SelectError | null;
  /** A selection's answer was lost; the week is being refetched to see whether it was saved. */
  checking: boolean;
  select: (day: string, categoryId: number, dishId: string | null) => Promise<boolean>;
  reload: () => void;
  signOut: () => Promise<void>;
};

/** A selection whose answer was lost, and the week shown before it (restored if the check fails too). */
type Unsure = { day: string; categoryId: number; dishId: string | null; before: Week };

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
  const [checking, setChecking] = useState(false);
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
  const unsure = useRef<Unsure | null>(null);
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
    // A stalled request (Wi-Fi to cellular handover, captive portal) fails like any other after the timeout.
    // A timer, not `AbortSignal.timeout`: it is supported by every browser the menu targets and follows the
    // page clock in tests.
    const timeout = new AbortController();
    const timer = window.setTimeout(() => timeout.abort(), WEEK_TIMEOUT_MS);
    employeeWeek(token, day, timeout.signal)
      .then((r) => {
        if (!mounted.current) return;
        if (!r.ok) return expire();
        // A selection started meanwhile: this answer may predate it, so ask again once selections settle
        if (seq !== selectSeq.current) return void (deferred.current = true);
        weekRef.current = r;
        loaded.current = { day, at: Date.now() };
        const doubt = unsure.current;
        if (doubt) {
          // The server's week settles the lost answer: saved, or "not saved" (now known to be true)
          unsure.current = null;
          setChecking(false);
          const shown = r.days.find((d) => d.day === doubt.day);
          const saved =
            shown !== undefined && (selectionFor(shown, doubt.categoryId) ?? null) === doubt.dishId;
          if (!saved) setError("network");
        }
        setState({ status: "ready", week: r });
      })
      .catch(() => {
        if (!mounted.current) return;
        const doubt = unsure.current;
        if (doubt && seq === selectSeq.current) {
          // The check failed too: show the week as it was before the tap and say the outcome is unknown
          unsure.current = null;
          setChecking(false);
          weekRef.current = doubt.before;
          setState({ status: "ready", week: doubt.before });
          setError("unconfirmed");
          return;
        }
        // A background refetch keeps the shown week; only the first load shows the error screen
        if (!weekRef.current) setState({ status: "error" });
      })
      .finally(() => {
        window.clearTimeout(timer);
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
        setChecking(false);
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
          // The request may have been saved before the connection dropped: keep the choice on screen and ask
          // the server instead of guessing (no flicker, and no "not saved" that may be wrong)
          unsure.current = { day, categoryId, dishId, before };
          setChecking(true);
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
    checking,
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
