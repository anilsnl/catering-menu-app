// Provizyon script'lerinin çıktısı. Kayıtlı secret değerleri her satırda `***` ile değiştirilir; bu yüzden
// script'ler konsola doğrudan değil, yalnızca bu logger üzerinden yazar (API hata gövdeleri ve CLI çıktısı dahil).

export type Level = "info" | "warn" | "error";
export type Sink = (level: Level, line: string) => void;

export type Logger = {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
  /** Değeri maskelenecekler listesine ekler. GitHub Actions'ta ayrıca `::add-mask::` ile runner'a bildirir. */
  secret(value: string | undefined): void;
  redact(text: string): string;
  /** Uyarı ve hata sayısı (özet için). */
  readonly counts: { warn: number; error: number };
};

const MASK = "***";
// Çok kısa değerleri maskelemek çıktıyı anlamsızlaştırır ("tr" gibi); secret'lar zaten uzun.
const MIN_SECRET_LENGTH = 6;

export type LoggerOptions = {
  sink?: Sink;
  /** GitHub Actions'ta runner'a maske bildirimi. Varsayılan: `GITHUB_ACTIONS=true` ise stdout'a `::add-mask::`. */
  mask?: (value: string) => void;
};

const consoleSink: Sink = (level, line) => {
  const gha = process.env.GITHUB_ACTIONS === "true";
  if (level === "error") console.error(gha ? `::error::${line}` : `✗ ${line}`);
  else if (level === "warn") console.warn(gha ? `::warning::${line}` : `! ${line}`);
  else console.log(line);
};

const runnerMask = (value: string) => {
  // Runner bu satırı log'a yazmaz; sonraki her çıktıda değeri maskeler.
  if (process.env.GITHUB_ACTIONS === "true") process.stdout.write(`::add-mask::${value}\n`);
};

export function createLogger({ sink = consoleSink, mask = runnerMask }: LoggerOptions = {}): Logger {
  const secrets = new Set<string>();
  const counts = { warn: 0, error: 0 };

  const redact = (text: string): string => {
    let out = text;
    // Uzun olan önce: biri diğerini içeriyorsa kısmi maske kalmasın.
    for (const s of [...secrets].sort((a, b) => b.length - a.length)) out = out.split(s).join(MASK);
    return out;
  };

  const write = (level: Level, message: string) => {
    for (const line of redact(message).split("\n")) sink(level, line);
  };

  return {
    info: (m) => write("info", m),
    warn: (m) => {
      counts.warn++;
      write("warn", m);
    },
    error: (m) => {
      counts.error++;
      write("error", m);
    },
    secret(value) {
      if (!value || value.length < MIN_SECRET_LENGTH) return;
      for (const v of new Set([value, encodeURIComponent(value)])) {
        if (secrets.has(v)) continue;
        secrets.add(v);
        mask(v);
      }
    },
    redact,
    counts,
  };
}

/** Test ve iç kullanım için: satırları bir diziye toplayan logger. */
export function memoryLogger(): { log: Logger; lines: string[]; masked: string[] } {
  const lines: string[] = [];
  const masked: string[] = [];
  const log = createLogger({
    sink: (level, line) => lines.push(`${level}: ${line}`),
    mask: (v) => masked.push(v),
  });
  return { log, lines, masked };
}
