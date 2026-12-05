import type { AuthChangeEvent, Session } from "@cma/supabase";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Role } from "../navigation.ts";
import { supabase } from "../supabase.ts";
import {
  reloadsProfile,
  settleFailure,
  visibleAuthState,
  type AuthState,
  type Loaded,
  type ProfileState,
} from "./state.ts";

export type { AuthState } from "./state.ts";

type AuthContextValue = AuthState & {
  signOut: () => Promise<void>;
  /** Reads the profile again, e.g. after `status: "error"`. */
  retry: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

/** Profile and firms; RLS returns only the user's own rows. Throws on a failed request. */
async function loadProfile(userId: string, email: string): Promise<ProfileState> {
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("role, full_name")
    .eq("user_id", userId)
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
  return { status: "ready", user: { id: userId, email, fullName: profile.full_name }, role, firms };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // undefined: not known yet, null: signed out
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  // Each increment asks for a fresh profile load (sign-in, user update, retry)
  const [request, setRequest] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  // Read inside the auth listener, which is subscribed once: the last access token it saw, and whether the
  // latest settled load failed (see `reloadsProfile`)
  const lastToken = useRef<string | undefined>(undefined);
  const loadFailed = useRef(false);
  useEffect(() => {
    loadFailed.current = loaded?.state.status === "error";
  }, [loaded]);

  useEffect(() => {
    // No Supabase call is awaited inside onAuthStateChange (client lock); the profile loads in its own effect
    const { data } = supabase.auth.onAuthStateChange((event: AuthChangeEvent, s) => {
      const token = s?.access_token;
      const reload = s !== null && reloadsProfile(event, token, lastToken.current, loadFailed.current);
      lastToken.current = token;
      setSession(s);
      if (!s) setLoaded(null);
      else if (reload) setRequest((n) => n + 1);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id;
  const email = session?.user.email ?? "";
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    loadProfile(userId, email).then(
      (state) => {
        if (!cancelled) setLoaded({ userId, request, state });
      },
      () => {
        if (!cancelled) setLoaded((prev) => settleFailure(prev, userId, request));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [userId, email, request]);

  const state = visibleAuthState(session === undefined ? undefined : (userId ?? null), loaded, request);
  const value: AuthContextValue = {
    ...state,
    signOut: async () => {
      await supabase.auth.signOut();
    },
    retry: () => setRequest((n) => n + 1),
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
