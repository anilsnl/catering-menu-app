import type { AuthChangeEvent } from "@cma/supabase";
import type { Role } from "../navigation.ts";

export type AuthState =
  | { status: "loading" }
  | { status: "signedOut" }
  /** Signed in, but the account has no profile row, so no access to the panel. */
  | { status: "noProfile"; email: string }
  /**
   * Signed in, but the profile or firms could not be read (network error, 5xx). The session is still valid, so
   * this is never reported as `signedOut`; the UI offers a retry.
   */
  | { status: "error" }
  | {
      status: "ready";
      user: { id: string; email: string; fullName: string | null };
      role: Role;
      /** The firm admin's firms (empty for a catering admin). */
      firms: { id: string; name: string }[];
    };

/** What a profile request can end in. */
export type ProfileState = Extract<AuthState, { status: "noProfile" | "ready" | "error" }>;

/**
 * The latest settled profile request. `request` counts the requests asked for (sign-in, user update, retry), so
 * a result can be told apart from the one the UI is waiting for.
 */
export type Loaded = { userId: string; request: number; state: ProfileState };

/**
 * The state the UI shows. `userId` is the signed-in user (`null` signed out, `undefined` not known yet) and
 * `request` the latest requested profile load.
 */
export function visibleAuthState(
  userId: string | null | undefined,
  loaded: Loaded | null,
  request: number,
): AuthState {
  if (userId === undefined) return { status: "loading" };
  if (userId === null) return { status: "signedOut" };
  if (loaded?.userId !== userId) return { status: "loading" };
  // An error is never cached: a newer request (retry, sign-in) shows progress until it settles.
  // A good state stays visible while a background reload runs.
  if (loaded.request !== request && loaded.state.status === "error") return { status: "loading" };
  return loaded.state;
}

/** The result of a failed profile request: an error, unless the same user already has a good state. */
export function settleFailure(prev: Loaded | null, userId: string, request: number): Loaded {
  if (prev?.userId === userId && prev.state.status !== "error") return { ...prev, request };
  return { userId, request, state: { status: "error" } };
}

/**
 * Whether an auth event asks for a fresh profile load. `USER_UPDATED` always does. auth-js also emits `SIGNED_IN`
 * for the unchanged session whenever a tab becomes visible again (and broadcasts it to the other tabs), so
 * `SIGNED_IN` reloads only for a new access token (a real sign-in, here or in another tab) or while the last load
 * failed, where coming back to the tab acts as a retry. Token refreshes and other events never reload.
 */
export function reloadsProfile(
  event: AuthChangeEvent,
  token: string | undefined,
  previousToken: string | undefined,
  loadFailed: boolean,
): boolean {
  if (event === "USER_UPDATED") return true;
  if (event !== "SIGNED_IN") return false;
  return token !== previousToken || loadFailed;
}
