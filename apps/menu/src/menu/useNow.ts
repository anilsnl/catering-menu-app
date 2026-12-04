import { useEffect, useState } from "react";

/** Periyodik yenilenen saat (geri sayımlar için). Kural kararı değildir: kapanışı sunucu uygular. */
export function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}
