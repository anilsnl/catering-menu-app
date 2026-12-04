// Etiket kâğıdının kaldığı yer bu tarayıcıda saklanır: yarım kullanılmış sayfa yazıcının yanında
// durur, sonraki basım oradan devam eder (#41). Basım geçmişi (kim, ne zaman) veritabanı işi.
import { clampStart } from "./labels.ts";

const KEY = "cma.selections.labelNextStart";

export function readNextStart(): number | null {
  try {
    const raw = Number.parseInt(localStorage.getItem(KEY) ?? "", 10);
    return Number.isFinite(raw) ? clampStart(raw) : null;
  } catch {
    return null;
  }
}

export function saveNextStart(n: number): void {
  try {
    localStorage.setItem(KEY, String(clampStart(n)));
  } catch {
    // Gizli mod ya da kapalı depolama: öneri yalnızca gösterilmez
  }
}
