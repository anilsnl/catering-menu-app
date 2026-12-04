// #28/#30 Landing build'ini tetikleme yolu (open-questions 15). Saf modül: Deno ve Vitest'te çalışır.
//
// Karar (Anıl, 5 Aralık 2026): GitHub repository_dispatch (`event_type: publish-landing`,
// `client_payload.tenant`); `.github/workflows/deploy-tenant.yml` bu olayda yalnızca landing'i build edip
// deploy eder. Token fine-grained, yalnızca bu repo. GitHub'da repository_dispatch'e özel izin yok:
// fine-grained token'da "Contents: Read and write" gerekir (repoya yazma da demek).
// Daha dar seçenek: `PUBLISH_GITHUB_EVENT=workflow_dispatch` → aynı workflow, `targets=landing`;
// token'da yalnızca "Actions: Read and write" gerekir.
// Opsiyonel: Cloudflare Pages deploy hook'u (yalnızca Git'e bağlı Pages projelerinde var).
// Hepsi function secret'ıdır; istemciye hiç gitmez.
//
// Secret'lar:
//   PUBLISH_GITHUB_TOKEN      fine-grained PAT, yalnızca bu repo
//   PUBLISH_GITHUB_REPO       owner/repo
//   TENANT_SLUG               tenants/<slug>
//   PUBLISH_GITHUB_EVENT      isteğe bağlı: repository_dispatch (varsayılan) | workflow_dispatch
//   PUBLISH_GITHUB_WORKFLOW   isteğe bağlı, workflow_dispatch için; varsayılan deploy-tenant.yml
//   PUBLISH_GITHUB_REF        isteğe bağlı, workflow_dispatch için; varsayılan main
//   LANDING_DEPLOY_HOOK_URL   isteğe bağlı; tanımlıysa GitHub yerine bu kullanılır

export type GithubEvent = "repository_dispatch" | "workflow_dispatch";
export const PUBLISH_EVENT_TYPE = "publish-landing";

export type Trigger =
  | { kind: "hook"; url: string }
  | {
      kind: "github";
      event: GithubEvent;
      token: string;
      repo: string;
      tenant: string;
      workflow: string;
      ref: string;
    };

export type ResolveResult = { ok: true; trigger: Trigger } | { ok: false; problem: "missing" | "invalid" };

const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const SLUG = /^[a-z0-9][a-z0-9-]{1,40}$/;
const WORKFLOW = /^[A-Za-z0-9_-][A-Za-z0-9_.-]*\.ya?ml$/;
const REF = /^[A-Za-z0-9_][A-Za-z0-9_./-]*$/;
const EVENTS: readonly string[] = ["repository_dispatch", "workflow_dispatch"];
const TIMEOUT_MS = 10_000;

export function resolveTrigger(env: (key: string) => string): ResolveResult {
  const hook = env("LANDING_DEPLOY_HOOK_URL").trim();
  if (hook) return hook.startsWith("https://") ? { ok: true, trigger: { kind: "hook", url: hook } } : invalid();

  const token = env("PUBLISH_GITHUB_TOKEN").trim();
  const repo = env("PUBLISH_GITHUB_REPO").trim();
  const tenant = env("TENANT_SLUG").trim();
  const event = env("PUBLISH_GITHUB_EVENT").trim() || "repository_dispatch";
  const workflow = env("PUBLISH_GITHUB_WORKFLOW").trim() || "deploy-tenant.yml";
  const ref = env("PUBLISH_GITHUB_REF").trim() || "main";
  if (!token && !repo && !tenant) return { ok: false, problem: "missing" };
  if (
    !token ||
    !REPO.test(repo) ||
    !SLUG.test(tenant) ||
    !EVENTS.includes(event) ||
    !WORKFLOW.test(workflow) ||
    !REF.test(ref)
  )
    return invalid();
  return {
    ok: true,
    trigger: { kind: "github", event: event as GithubEvent, token, repo, tenant, workflow, ref },
  };
}

const invalid = (): ResolveResult => ({ ok: false, problem: "invalid" });

export type TriggerResult = { ok: boolean; status: number };
type FetchFn = (url: string, init: RequestInit) => Promise<Response>;

/** GitHub isteği: adres ve gövde. Token yalnızca `Authorization` başlığında. */
export function githubRequest(t: Extract<Trigger, { kind: "github" }>): { url: string; body: unknown } {
  const base = `https://api.github.com/repos/${t.repo}`;
  if (t.event === "workflow_dispatch")
    return {
      url: `${base}/actions/workflows/${t.workflow}/dispatches`,
      body: { ref: t.ref, inputs: { tenant: t.tenant, targets: "landing", dry_run: "false" } },
    };
  return { url: `${base}/dispatches`, body: { event_type: PUBLISH_EVENT_TYPE, client_payload: { tenant: t.tenant } } };
}

/** Build'i tetikler. Fırlatmaz; ağ hatasında `status: 0`. Yanıt gövdesi okunmaz ve dönmez. */
export async function triggerBuild(trigger: Trigger, fetchFn: FetchFn = fetch): Promise<TriggerResult> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    let res: Response;
    if (trigger.kind === "hook") res = await fetchFn(trigger.url, { method: "POST", signal });
    else {
      const { url, body } = githubRequest(trigger);
      res = await fetchFn(url, {
        method: "POST",
        signal,
        headers: {
          Authorization: `Bearer ${trigger.token}`,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "Content-Type": "application/json",
          "User-Agent": "catering-menu-app-publish-landing",
        },
        body: JSON.stringify(body),
      });
    }
    await res.body?.cancel();
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false, status: 0 };
  }
}
