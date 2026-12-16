import "server-only";
import { api, ApiError, builderEnv } from "@/lib/builder/config";

/** Vercel: each build's hosting. Uses BUILDER_VERCEL_TOKEN and BUILDER_VERCEL_TEAM_ID. */

function vc() {
  const env = builderEnv();
  if (!env.vercelToken || !env.vercelTeamId) throw new ApiError("Vercel", 0, "Vercel isn’t connected yet (Builder → Setup).");
  const token = env.vercelToken;
  const team = env.vercelTeamId;
  const call = <T>(path: string, init: Parameters<typeof api>[3] = {}) => {
    const sep = path.includes("?") ? "&" : "?";
    return api<T>("Vercel", `${env.vercelBase}${path}${sep}teamId=${encodeURIComponent(team)}`, token, init);
  };
  return { call };
}

export async function createProject(name: string, repo: string): Promise<{ id: string; name: string }> {
  const { call } = vc();
  for (let n = 1; n <= 20; n++) {
    const tryName = (n === 1 ? name : `${name}-${n}`).slice(0, 100);
    try {
      const { data } = await call<{ id: string; name: string }>("/v11/projects", {
        method: "POST",
        body: { name: tryName, gitRepository: { type: "github", repo } },
      });
      return { id: data.id, name: data.name };
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) continue; // name taken
      if (e instanceof ApiError && e.status === 400 && /install|integration|github/i.test(e.message)) {
        throw new ApiError("Vercel", 400, "Vercel can’t see the GitHub code store. In Vercel, connect GitHub (Settings → Git) and give it access to your organisation.");
      }
      throw e;
    }
  }
  throw new ApiError("Vercel", 409, "Couldn’t find a free name for the Vercel site.");
}

/** Sets (or replaces) environment variables for production and previews. */
export async function setEnv(projectId: string, vars: Record<string, string>): Promise<void> {
  const entries = Object.entries(vars).filter(([, v]) => v);
  if (!entries.length) return;
  const { call } = vc();
  await call(`/v10/projects/${projectId}/env?upsert=true`, {
    method: "POST",
    body: entries.map(([key, value]) => ({ key, value, type: "encrypted", target: ["production", "preview"] })),
  });
}

/**
 * Lets previews open without a Vercel login, so they show inside the CRM.
 * Their addresses are long and unguessable; the live site is public anyway.
 */
export async function openPreviews(projectId: string): Promise<void> {
  const { call } = vc();
  await call(`/v9/projects/${projectId}`, { method: "PATCH", body: { ssoProtection: null } });
}

export interface Deployment {
  uid: string;
  url: string;
  state: string;
  target: string | null;
  ref: string | null;
  sha: string | null;
  created: number;
}

export async function deployments(projectId: string): Promise<Deployment[]> {
  const { call } = vc();
  const { data } = await call<{ deployments: Record<string, unknown>[] }>(`/v6/deployments?projectId=${encodeURIComponent(projectId)}&limit=30`);
  return (data?.deployments ?? []).map((d) => {
    const meta = (d.meta ?? {}) as Record<string, string>;
    return {
      uid: String(d.uid),
      url: String(d.url),
      state: String(d.state ?? d.readyState ?? "QUEUED"),
      target: (d.target as string) ?? null,
      ref: meta.githubCommitRef ?? null,
      sha: meta.githubCommitSha ?? null,
      created: Number(d.created ?? d.createdAt ?? 0),
    };
  });
}

/** The last ~50 lines of a failed build's log, for the builder to fix. */
export async function buildLog(deploymentId: string): Promise<string> {
  const { call } = vc();
  try {
    const { data } = await call<unknown[]>(`/v3/deployments/${deploymentId}/events?builds=1&limit=-1`);
    const lines = (Array.isArray(data) ? data : [])
      .map((e) => {
        const r = e as { text?: string; payload?: { text?: string } };
        return r.text ?? r.payload?.text ?? "";
      })
      .filter(Boolean);
    return lines.slice(-50).join("\n").slice(-6000);
  } catch {
    return "";
  }
}

/** The public addresses of a finished deployment. */
export async function deploymentAliases(deploymentId: string): Promise<string[]> {
  const { call } = vc();
  const { data } = await call<{ alias?: string[] }>(`/v13/deployments/${deploymentId}`);
  return data?.alias ?? [];
}

export async function addDomain(projectId: string, domain: string): Promise<void> {
  const { call } = vc();
  try {
    await call(`/v10/projects/${projectId}/domains`, { method: "POST", body: { name: domain } });
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) {
      const body = e.body as { error?: { code?: string } } | null;
      if (body?.error?.code === "domain_already_in_use") throw new ApiError("Vercel", 409, "That domain is already used by another Vercel site.");
      return; // already on this project
    }
    throw e;
  }
}

export interface DomainStatus {
  verified: boolean;
  configured: boolean;
  records: { type: string; name: string; value: string }[];
}

export async function domainStatus(projectId: string, domain: string): Promise<DomainStatus> {
  const { call } = vc();
  const [{ data: d }, { data: cfg }] = await Promise.all([
    call<{ verified?: boolean; verification?: { type: string; domain: string; value: string }[] }>(`/v9/projects/${projectId}/domains/${encodeURIComponent(domain)}`),
    call<{ misconfigured?: boolean }>(`/v6/domains/${encodeURIComponent(domain)}/config`),
  ]);
  const apex = domain.split(".").length === 2 || /\.(co|org|ac|gov|me|ltd|plc)\.uk$/.test(domain) && domain.split(".").length === 3;
  const records: DomainStatus["records"] = [];
  if (apex) records.push({ type: "A", name: "@", value: "76.76.21.21" });
  else records.push({ type: "CNAME", name: domain.split(".")[0], value: "cname.vercel-dns.com" });
  for (const v of d?.verification ?? []) records.push({ type: v.type, name: v.domain, value: v.value });
  return { verified: d?.verified !== false, configured: cfg ? !cfg.misconfigured : false, records };
}

export async function vercelWhoAmI(): Promise<string> {
  const { call } = vc();
  const { data } = await call<{ user?: { username?: string } }>("/v2/user");
  return data?.user?.username ?? "connected";
}
