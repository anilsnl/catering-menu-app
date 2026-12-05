// Ortak React kancaları (#73). Bileşen değil; ekranlar düzenlerini buna göre seçer.
import { useMemo, useSyncExternalStore } from "react";

/** Telefon genişliği: admin kabuğundaki kırılımla aynı (`admin.css`, `@media (max-width: 720px)`). */
export const NARROW_QUERY = "(max-width: 720px)";

type MediaList = {
  readonly matches: boolean;
  addEventListener(type: "change", listener: () => void): void;
  removeEventListener(type: "change", listener: () => void): void;
};
type MediaWindow = { matchMedia(query: string): MediaList };

const browserWindow = (): MediaWindow | undefined => (typeof window === "undefined" ? undefined : window);

/** `useSyncExternalStore` için abonelik ve anlık değer; pencere yoksa (sunucu) hep false. */
export function mediaQueryStore(query: string, win: MediaWindow | undefined = browserWindow()) {
  return {
    subscribe(onChange: () => void) {
      if (!win) return () => {};
      const mq = win.matchMedia(query);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    getSnapshot: () => (win ? win.matchMedia(query).matches : false),
  };
}

const serverSnapshot = () => false;

/** Medya sorgusu eşleşiyor mu; değişince yeniden çizer. */
export function useMediaQuery(query: string): boolean {
  const store = useMemo(() => mediaQueryStore(query), [query]);
  return useSyncExternalStore(store.subscribe, store.getSnapshot, serverSnapshot);
}

/** Telefon genişliği: yan panel yerine alt sayfa gibi düzen kararları için. */
export const useNarrow = (): boolean => useMediaQuery(NARROW_QUERY);
