import { describe, expect, it } from "vitest";
import { settleFailure, visibleAuthState, type Loaded } from "./state.ts";

const ready: Loaded["state"] = {
  status: "ready",
  user: { id: "u1", email: "a@test.local", fullName: "A" },
  role: "catering_admin",
  firms: [],
};

describe("visibleAuthState", () => {
  it("is loading until the session is known, signed out without one", () => {
    expect(visibleAuthState(undefined, null, 0)).toEqual({ status: "loading" });
    expect(visibleAuthState(null, { userId: "u1", request: 0, state: ready }, 0)).toEqual({
      status: "signedOut",
    });
  });

  it("is loading while the signed-in user's profile has not been loaded", () => {
    expect(visibleAuthState("u1", null, 0)).toEqual({ status: "loading" });
    // A profile loaded for another user is never shown
    expect(visibleAuthState("u2", { userId: "u1", request: 0, state: ready }, 0)).toEqual({
      status: "loading",
    });
  });

  it("shows the loaded profile, and keeps it while a newer request reloads it", () => {
    expect(visibleAuthState("u1", { userId: "u1", request: 0, state: ready }, 0)).toBe(ready);
    expect(visibleAuthState("u1", { userId: "u1", request: 0, state: ready }, 1)).toBe(ready);
  });

  it("does not serve a load error to a newer request: it is loading until that request settles", () => {
    const failed: Loaded = { userId: "u1", request: 0, state: { status: "error" } };
    expect(visibleAuthState("u1", failed, 0)).toEqual({ status: "error" });
    expect(visibleAuthState("u1", failed, 1)).toEqual({ status: "loading" });
  });
});

describe("settleFailure", () => {
  it("turns a failed first load into an error, never into signed out", () => {
    expect(settleFailure(null, "u1", 0)).toEqual({ userId: "u1", request: 0, state: { status: "error" } });
  });

  it("keeps a good state of the same user when a background reload fails", () => {
    const prev: Loaded = { userId: "u1", request: 0, state: ready };
    expect(settleFailure(prev, "u1", 3)).toEqual({ userId: "u1", request: 3, state: ready });
  });

  it("does not keep another user's state or an earlier error", () => {
    expect(settleFailure({ userId: "u2", request: 0, state: ready }, "u1", 1).state).toEqual({
      status: "error",
    });
    expect(settleFailure({ userId: "u1", request: 0, state: { status: "error" } }, "u1", 1)).toEqual({
      userId: "u1",
      request: 1,
      state: { status: "error" },
    });
  });
});
