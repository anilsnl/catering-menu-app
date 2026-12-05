import type { EmployeeError } from "@cma/supabase";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import tenant from "virtual:tenant";
import { employeeLogout, employeeSelect, employeeWeek, sessions } from "../api.ts";
import { installMoment } from "../pwa/state.ts";
import type { StoredSession } from "../session.ts";
import { applySelection, tenantToday, type Week } from "../week.ts";

export type SelectError =
  Exclude<EmployeeError, "invalid_credentials" | "locked" | "session_invalid"> | "network";

type State =
  { status: "loading" } | { status: "ready"; week: Week } | { status: "error" } | { status: "expired" };

type WeekContextValue = {
  state: State;
  session: StoredSession;
  slug: string;
  /** Son seçim hatası (ekranda duyurulur); yeni seçimde temizlenir. */
  error: SelectError | null;
  select: (day: string, categoryId: number, dishId: string | null) => Promise<boolean>;
  reload: () => void;
  signOut: () => Promise<void>;
};

const WeekContext = createContext<WeekContextValue | null>(null);

/**
 * Haftalık menü ve seçimler. Seçim önce ekranda uygulanır (iyimser), sunucu reddederse geri alınır.
 * İstekler sırayla gider: hızlı ardışık dokunuşlarda son seçim kazanır.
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
  const [attempt, setAttempt] = useState(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const weekRef = useRef<Week | null>(null);

  const expire = useCallback(() => {
    sessions.clear(slug);
    setState({ status: "expired" });
  }, [slug]);

  useEffect(() => {
    let cancelled = false;
    employeeWeek(session.token, tenantToday(new Date(), tenant.timezone))
      .then((r) => {
        if (cancelled) return;
        if (!r.ok) return expire();
        weekRef.current = r;
        setState({ status: "ready", week: r });
      })
      .catch(() => !cancelled && setState({ status: "error" }));
    return () => {
      cancelled = true;
    };
  }, [session.token, attempt, expire]);

  const select = useCallback(
    (day: string, categoryId: number, dishId: string | null) => {
      const run = async (): Promise<boolean> => {
        const before = weekRef.current;
        if (!before) return false;
        setError(null);
        const optimistic = applySelection(before, day, categoryId, dishId);
        weekRef.current = optimistic;
        setState({ status: "ready", week: optimistic });
        try {
          const r = await employeeSelect(session.token, day, categoryId, dishId);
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
          // Kapanış ya da menü değiştiyse güncel durumu sunucudan al
          if (r.error === "cutoff_passed" || r.error === "not_on_menu" || r.error === "closed_day")
            setAttempt((a) => a + 1);
          return false;
        } catch {
          weekRef.current = before;
          setState({ status: "ready", week: before });
          setError("network");
          return false;
        }
      };
      const next = queue.current.then(run, run);
      queue.current = next;
      return next;
    },
    [session.token, expire],
  );

  const value: WeekContextValue = {
    state,
    session,
    slug,
    error,
    select,
    reload: () => setAttempt((a) => a + 1),
    signOut: async () => {
      await employeeLogout(session.token).catch(() => undefined);
      sessions.clear(slug);
      setState({ status: "expired" });
    },
  };
  return <WeekContext.Provider value={value}>{children}</WeekContext.Provider>;
}

export function useWeek(): WeekContextValue {
  const ctx = useContext(WeekContext);
  if (!ctx) throw new Error("useWeek, WeekProvider içinde kullanılmalı");
  return ctx;
}
