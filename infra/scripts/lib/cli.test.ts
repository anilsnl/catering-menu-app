import { describe, expect, it } from "vitest";
import { spawnCli } from "./cli.ts";
import { memoryLogger } from "./log.ts";

describe("spawnCli", () => {
  it("secret'ı ortamla geçirir, çıktıyı satır satır verir; logger maskeler", async () => {
    const { log, lines } = memoryLogger();
    const secret = "db-Passw0rd-Gizli!";
    log.secret(secret);
    const run = spawnCli(process.execPath, process.cwd());
    const script =
      "console.log('baglaniyor: ' + process.env.SUPABASE_DB_PASSWORD); console.error('ikinci satir'); process.exit(3)";
    const code = await run(["-e", script], { SUPABASE_DB_PASSWORD: secret }, (l) => log.info(l));
    expect(code).toBe(3);
    expect(lines).toContain("info: baglaniyor: ***");
    expect(lines).toContain("info: ikinci satir");
    expect(lines.join("\n")).not.toContain(secret);
  });

  it("komut bulunamazsa 127 döner", async () => {
    const out: string[] = [];
    const code = await spawnCli("olmayan-komut-xyz", process.cwd())([], {}, (l) => out.push(l));
    expect(code).toBe(127);
    expect(out.join("\n")).toContain("çalıştırılamadı");
  });
});
