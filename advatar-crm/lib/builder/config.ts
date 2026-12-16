import "server-only";

/**
 * Website & CRM Builder: the outside accounts it uses, read from Vercel's
 * environment variables. Values never leave the server; the Setup tab
 * only ever learns whether each one is there.
 *
 * Every API's address can be pointed elsewhere (the *_API_BASE
 * variables), which is how the builder is tested without touching real
 * accounts.
 */

export interface BuilderEnv {
  githubToken: string | null;
  githubOwner: string | null;
  vercelToken: string | null;
  vercelTeamId: string | null;
  anthropicKey: boolean;
  supabaseToken: string | null;
  supabaseOrgId: string | null;
  supabaseRegion: string;
  githubBase: string;
  vercelBase: string;
  supabaseBase: string;
}

const clean = (v: string | undefined) => (v && v.trim() ? v.trim() : null);

export function builderEnv(): BuilderEnv {
  return {
    githubToken: clean(process.env.BUILDER_GITHUB_TOKEN),
    githubOwner: clean(process.env.BUILDER_GITHUB_OWNER),
    vercelToken: clean(process.env.BUILDER_VERCEL_TOKEN),
    vercelTeamId: clean(process.env.BUILDER_VERCEL_TEAM_ID),
    anthropicKey: !!clean(process.env.ANTHROPIC_API_KEY),
    supabaseToken: clean(process.env.BUILDER_SUPABASE_TOKEN),
    supabaseOrgId: clean(process.env.BUILDER_SUPABASE_ORG_ID),
    supabaseRegion: clean(process.env.BUILDER_SUPABASE_REGION) ?? "eu-west-2",
    githubBase: (clean(process.env.GITHUB_API_BASE) ?? "https://api.github.com").replace(/\/$/, ""),
    vercelBase: (clean(process.env.VERCEL_API_BASE) ?? "https://api.vercel.com").replace(/\/$/, ""),
    supabaseBase: (clean(process.env.SUPABASE_MGMT_API_BASE) ?? "https://api.supabase.com").replace(/\/$/, ""),
  };
}

export interface Connection {
  key: "github" | "vercel" | "anthropic" | "supabase";
  label: string;
  ready: boolean;
  needs: string[];
  why: string;
  /** Only needed for builds with a database. */
  optional?: boolean;
}

export function connections(env = builderEnv()): Connection[] {
  return [
    {
      key: "github",
      label: "GitHub (where each site's code is kept)",
      ready: !!env.githubToken && !!env.githubOwner,
      needs: [!env.githubToken && "BUILDER_GITHUB_TOKEN", !env.githubOwner && "BUILDER_GITHUB_OWNER"].filter(Boolean) as string[],
      why: "Each build gets its own private code store in your GitHub organisation.",
    },
    {
      key: "vercel",
      label: "Vercel (where each site is hosted)",
      ready: !!env.vercelToken && !!env.vercelTeamId,
      needs: [!env.vercelToken && "BUILDER_VERCEL_TOKEN", !env.vercelTeamId && "BUILDER_VERCEL_TEAM_ID"].filter(Boolean) as string[],
      why: "Each build gets its own Vercel site, with a preview for every change.",
    },
    {
      key: "anthropic",
      label: "Anthropic (the AI that builds)",
      ready: env.anthropicKey,
      needs: env.anthropicKey ? [] : ["ANTHROPIC_API_KEY"],
      why: "Claude does the building, in a private computer Anthropic runs for each build.",
    },
    {
      key: "supabase",
      label: "Supabase (databases for CRMs and logins)",
      ready: !!env.supabaseToken && !!env.supabaseOrgId,
      needs: [!env.supabaseToken && "BUILDER_SUPABASE_TOKEN", !env.supabaseOrgId && "BUILDER_SUPABASE_ORG_ID"].filter(Boolean) as string[],
      why: "CRMs and sites with logins get their own database, separate from the Advatar CRM's.",
      optional: true,
    },
  ];
}

/** What a build of this kind still needs set up, as labels. */
export function missingFor(needsDatabase: boolean, env = builderEnv()): string[] {
  return connections(env)
    .filter((c) => !c.ready && (!c.optional || needsDatabase))
    .map((c) => c.label.replace(/ \(.*/, ""));
}

export class ApiError extends Error {
  constructor(
    public service: string,
    public status: number,
    message: string,
    public body: unknown = null
  ) {
    super(message);
  }
}

/** A JSON request with a bearer token. Throws ApiError with a plain message on failure. */
export async function api<T = unknown>(
  service: string,
  url: string,
  token: string,
  init: { method?: string; body?: unknown; headers?: Record<string, string>; okStatuses?: number[] } = {}
): Promise<{ status: number; data: T }> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: init.method ?? "GET",
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/json",
        ...(init.body !== undefined ? { "content-type": "application/json" } : {}),
        ...(init.headers ?? {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new ApiError(service, 0, `Couldn’t reach ${service}. Try again in a moment.`);
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok && !(init.okStatuses ?? []).includes(res.status)) {
    const detail =
      (data && typeof data === "object" && ((data as { message?: string }).message || (data as { error?: { message?: string } }).error?.message)) || "";
    const plain =
      res.status === 401 || res.status === 403
        ? `${service} refused the key in Vercel’s settings (it may be wrong, expired, or missing a permission).`
        : `${service} said no (${res.status})${detail ? `: ${String(detail).slice(0, 200)}` : "."}`;
    throw new ApiError(service, res.status, plain, data);
  }
  return { status: res.status, data: data as T };
}
