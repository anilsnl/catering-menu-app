import { useSyncExternalStore } from "react";

/** Telefon genişliği (kabuktaki kırılım ile aynı): yan panel yerine alt sayfa. */
const QUERY = "(max-width: 720px)";

const subscribe = (onChange: () => void) => {
  const mq = window.matchMedia(QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
};

export const useNarrow = () =>
  useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
