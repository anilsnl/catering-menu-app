import { useState, type ReactNode } from "react";
import { Navigate, Outlet, useParams } from "react-router-dom";
import { sessions } from "../api.ts";
import { useWeek, WeekProvider } from "./WeekProvider.tsx";

/** Oturum gerektiren menü ekranları: oturum yoksa ya da düşerse giriş ekranına. */
export function MenuRoot() {
  const slug = (useParams().firmSlug ?? "").toLowerCase();
  const [session] = useState(() => sessions.load(slug));
  if (!session) return <Navigate to={`/${slug}`} replace />;
  return (
    <WeekProvider slug={slug} session={session}>
      <SessionGuard slug={slug}>
        <main className="menu-app">
          <Outlet />
        </main>
      </SessionGuard>
    </WeekProvider>
  );
}

function SessionGuard({ slug, children }: { slug: string; children: ReactNode }) {
  const { state } = useWeek();
  return state.status === "expired" ? <Navigate to={`/${slug}`} replace /> : children;
}
