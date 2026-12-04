import type { Session } from "@cma/supabase";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Role } from "../navigation.ts";
import { supabase } from "../supabase.ts";

export type AuthState =
  | { status: "loading" }
  | { status: "signedOut" }
  /** Giriş var ama panele yetkisi (profil satırı) yok. */
  | { status: "noProfile"; email: string }
  | {
      status: "ready";
      user: { id: string; email: string; fullName: string | null };
      role: Role;
      /** Firma yetkilisinin firmaları (catering admin için boş). */
      firms: { id: string; name: string }[];
    };

type AuthContextValue = AuthState & { signOut: () => Promise<void> };

const AuthContext = createContext<AuthContextValue | null>(null);

/** Profil ve firma bilgisi RLS ile yalnızca kullanıcının kendi satırlarından okunur. */
async function loadProfile(session: Session): Promise<AuthState> {
  const { user } = session;
  const email = user.email ?? "";
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("role, full_name")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) throw error;
  if (!profile) return { status: "noProfile", email };
  const role = profile.role as Role;
  let firms: { id: string; name: string }[] = [];
  if (role === "firm_admin") {
    const { data, error: firmError } = await supabase.from("firms").select("id, name").order("name");
    if (firmError) throw firmError;
    firms = data ?? [];
  }
  return { status: "ready", user: { id: user.id, email, fullName: profile.full_name }, role, firms };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // undefined: henüz bilinmiyor, null: oturum yok
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [loaded, setLoaded] = useState<{ userId: string; state: AuthState } | null>(null);

  useEffect(() => {
    // onAuthStateChange içinde Supabase çağrısı beklenmez (istemci kilidi); profil ayrı efektte yüklenir
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id;
  useEffect(() => {
    if (!session || !userId) return;
    let cancelled = false;
    loadProfile(session)
      .catch((): AuthState => ({ status: "signedOut" }))
      .then((state) => !cancelled && setLoaded({ userId, state }));
    return () => {
      cancelled = true;
    };
    // Token yenilemesi (aynı kullanıcı) profili yeniden yüklemez
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const state: AuthState =
    session === undefined
      ? { status: "loading" }
      : session === null
        ? { status: "signedOut" }
        : loaded?.userId === session.user.id
          ? loaded.state
          : { status: "loading" };

  const value: AuthContextValue = {
    ...state,
    signOut: async () => {
      await supabase.auth.signOut();
    },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth, AuthProvider içinde kullanılmalı");
  return ctx;
}
