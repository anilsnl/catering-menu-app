// Harici komut (Supabase CLI) çalıştırıcı. Secret'lar yalnızca ortam değişkeniyle geçer, argümanla asla
// (argümanlar süreç listesinde görünür). Çıktı satır satır `onLine`'a gider; çağıran onu maskeleyen
// logger'a bağlar.

import { spawn } from "node:child_process";

/** Çıkış kodunu döner; çalıştırılamazsa 127. */
export type CliRunner = (
  args: string[],
  env: Record<string, string>,
  onLine: (line: string) => void,
) => Promise<number>;

/** `command` boşlukla ayrılabilir: `supabase` ya da `npx --yes supabase@3`. */
export function spawnCli(command: string, cwd: string): CliRunner {
  const [bin, ...prefix] = command.trim().split(/\s+/);
  return (args, env, onLine) =>
    new Promise((resolve) => {
      const child = spawn(bin!, [...prefix, ...args], {
        cwd,
        env: { ...process.env, ...env },
        stdio: ["ignore", "pipe", "pipe"],
      });
      const pump = (stream: NodeJS.ReadableStream) => {
        let buf = "";
        stream.setEncoding("utf8");
        stream.on("data", (chunk: string) => {
          buf += chunk;
          let i: number;
          while ((i = buf.indexOf("\n")) >= 0) {
            onLine(buf.slice(0, i).replace(/\r$/, ""));
            buf = buf.slice(i + 1);
          }
        });
        stream.on("end", () => {
          if (buf) onLine(buf);
        });
      };
      pump(child.stdout);
      pump(child.stderr);
      child.on("error", (e) => {
        onLine(`${bin} çalıştırılamadı: ${e.message}`);
        resolve(127);
      });
      child.on("close", (code) => resolve(code ?? 1));
    });
}
