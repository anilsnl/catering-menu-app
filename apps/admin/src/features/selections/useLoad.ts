import { useCallback, useEffect, useState } from "react";

export type Loaded<T> = { status: "loading" } | { status: "error" } | { status: "ready"; data: T };

/**
 * Anahtar değişince yükler; eski isteğin sonucu yenisini ezmez. `reload(true)` sessiz yeniler:
 * eski veri ekranda kalır, hata olursa da kalır (canlı güncelleme için).
 */
export function useLoad<T>(key: string | null, load: () => Promise<T>) {
  const [state, setState] = useState<{ key: string | null; value: Loaded<T> }>({
    key: null,
    value: { status: "loading" },
  });
  const [token, setToken] = useState({ n: 0, silent: false });

  useEffect(() => {
    if (key === null) return;
    let cancelled = false;
    load()
      .then((data) => !cancelled && setState({ key, value: { status: "ready", data } }))
      .catch(() => {
        if (cancelled) return;
        setState((s) =>
          token.silent && s.key === key && s.value.status === "ready"
            ? s
            : { key, value: { status: "error" } },
        );
      });
    return () => {
      cancelled = true;
    };
    // `load` her çizimde yeni; yükleme yalnızca anahtar ya da yenileme isteğiyle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, token]);

  const reload = useCallback((silent = false) => setToken((t) => ({ n: t.n + 1, silent })), []);
  const value: Loaded<T> = state.key === key ? state.value : { status: "loading" };
  return [value, reload] as const;
}
