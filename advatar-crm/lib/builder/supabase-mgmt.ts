import "server-only";
import { api, ApiError, builderEnv } from "@/lib/builder/config";

/**
 * Supabase Management API: a separate database for each CRM (or site
 * with logins). Uses BUILDER_SUPABASE_TOKEN and BUILDER_SUPABASE_ORG_ID.
 * Client databases never share the Advatar CRM's.
 */

function sb() {
  const env = builderEnv();
  if (!env.supabaseToken || !env.supabaseOrgId) throw new ApiError("Supabase", 0, "Supabase isn’t connected yet (Builder → Setup).");
  const token = env.supabaseToken;
  const call = <T>(path: string, init: Parameters<typeof api>[3] = {}) => api<T>("Supabase", `${env.supabaseBase}${path}`, token, init);
  return { call, orgId: env.supabaseOrgId, region: env.supabaseRegion };
}

export async function createDatabase(name: string, password: string): Promise<string> {
  const { call, orgId, region } = sb();
  const { data } = await call<{ id?: string; ref?: string }>("/v1/projects", {
    method: "POST",
    body: { name: name.slice(0, 60), organization_id: orgId, db_pass: password, region },
  });
  const ref = data?.ref ?? data?.id;
  if (!ref) throw new ApiError("Supabase", 500, "Supabase didn’t return the new database.");
  return ref;
}

export async function databaseStatus(ref: string): Promise<string> {
  const { call } = sb();
  const { data } = await call<{ status?: string }>(`/v1/projects/${ref}`);
  return data?.status ?? "UNKNOWN";
}

/** The settings a site needs to use its database (keys and connection). */
export async function databaseEnv(ref: string, password: string): Promise<Record<string, string>> {
  const { call } = sb();
  const [{ data: keys }, pooler] = await Promise.all([
    call<{ name: string; api_key: string }[]>(`/v1/projects/${ref}/api-keys`),
    call<{ connection_string?: string; database_type?: string }[]>(`/v1/projects/${ref}/config/database/pooler`).catch(() => ({ data: [] as { connection_string?: string; database_type?: string }[] })),
  ]);
  const anon = keys.find((k) => k.name === "anon")?.api_key ?? "";
  const service = keys.find((k) => k.name === "service_role")?.api_key ?? "";
  const url = `https://${ref}.supabase.co`;
  const primary = (pooler.data ?? []).find((p) => !p.database_type || p.database_type === "PRIMARY");
  const conn = primary?.connection_string?.replace("[YOUR-PASSWORD]", encodeURIComponent(password)) ?? "";
  return {
    SUPABASE_URL: url,
    SUPABASE_ANON_KEY: anon,
    SUPABASE_SERVICE_ROLE_KEY: service,
    NEXT_PUBLIC_SUPABASE_URL: url,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: anon,
    VITE_SUPABASE_URL: url,
    VITE_SUPABASE_ANON_KEY: anon,
    ...(conn ? { DATABASE_URL: conn, POSTGRES_URL: conn } : {}),
  };
}

/** Runs SQL on a client database (used for the migrations the builder writes). */
export async function runSql(ref: string, query: string): Promise<void> {
  const { call } = sb();
  await call(`/v1/projects/${ref}/database/query`, { method: "POST", body: { query } });
}

export async function supabaseWhoAmI(): Promise<string> {
  const { call, orgId } = sb();
  const { data } = await call<{ id: string; name: string }[]>("/v1/organizations");
  const org = (data ?? []).find((o) => o.id === orgId);
  if (!org) throw new ApiError("Supabase", 404, "The key works, but BUILDER_SUPABASE_ORG_ID isn’t one of its organisations.");
  return org.name;
}
