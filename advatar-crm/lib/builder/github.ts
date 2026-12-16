import "server-only";
import { api, ApiError, builderEnv } from "@/lib/builder/config";

/** GitHub: each build's private code store. Uses BUILDER_GITHUB_TOKEN. */

function gh() {
  const env = builderEnv();
  if (!env.githubToken || !env.githubOwner) throw new ApiError("GitHub", 0, "GitHub isn’t connected yet (Builder → Setup).");
  const token = env.githubToken;
  const call = <T>(path: string, init: Parameters<typeof api>[3] = {}) =>
    api<T>("GitHub", `${env.githubBase}${path}`, token, { ...init, headers: { "x-github-api-version": "2022-11-28", ...(init.headers ?? {}) } });
  return { call, owner: env.githubOwner };
}

/** Creates a private repo with a first commit on main. Adds -2, -3… if the name is taken. */
export async function createRepo(baseName: string, description: string): Promise<string> {
  const { call, owner } = gh();
  for (let n = 1; n <= 20; n++) {
    const name = n === 1 ? baseName : `${baseName}-${n}`;
    const body = { name, description: description.slice(0, 300), private: true, auto_init: true };
    try {
      const { data } = await call<{ full_name: string }>(`/orgs/${encodeURIComponent(owner)}/repos`, { method: "POST", body });
      return data.full_name;
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        // The owner is a personal account, not an organisation.
        try {
          const { data } = await call<{ full_name: string }>(`/user/repos`, { method: "POST", body });
          return data.full_name;
        } catch (e2) {
          if (e2 instanceof ApiError && e2.status === 422) continue;
          throw e2;
        }
      }
      if (e instanceof ApiError && e.status === 422) continue; // name taken
      throw e;
    }
  }
  throw new ApiError("GitHub", 422, "Couldn’t find a free name for the code store.");
}

export async function branchSha(repo: string, branch: string): Promise<string | null> {
  const { call } = gh();
  const { status, data } = await call<{ commit?: { sha: string } }>(`/repos/${repo}/branches/${encodeURIComponent(branch)}`, { okStatuses: [404] });
  return status === 404 ? null : data?.commit?.sha ?? null;
}

/** Merges a branch into main. Returns the new main commit. */
export async function mergeToMain(repo: string, branch: string, message: string): Promise<string> {
  const { call } = gh();
  const { status, data } = await call<{ sha?: string }>(`/repos/${repo}/merges`, {
    method: "POST",
    body: { base: "main", head: branch, commit_message: message.slice(0, 200) },
    okStatuses: [204],
  });
  if (status === 204) {
    const sha = await branchSha(repo, "main");
    if (!sha) throw new ApiError("GitHub", 404, "The main branch is missing.");
    return sha;
  }
  if (!data?.sha) throw new ApiError("GitHub", 500, "GitHub didn’t say what it merged.");
  return data.sha;
}

/**
 * Puts an earlier version back as the live code without rewriting
 * history: a new commit on top of main whose files are exactly that
 * version's. Every version stays in the history.
 */
export async function restoreTree(repo: string, versionSha: string, message: string): Promise<string> {
  const { call } = gh();
  const { data: old } = await call<{ tree: { sha: string } }>(`/repos/${repo}/git/commits/${versionSha}`);
  const main = await branchSha(repo, "main");
  if (!main) throw new ApiError("GitHub", 404, "The main branch is missing.");
  const { data: commit } = await call<{ sha: string }>(`/repos/${repo}/git/commits`, {
    method: "POST",
    body: { message: message.slice(0, 200), tree: old.tree.sha, parents: [main] },
  });
  await call(`/repos/${repo}/git/refs/heads/main`, { method: "PATCH", body: { sha: commit.sha, force: false } });
  return commit.sha;
}

/** The .sql files in supabase/migrations at a branch or commit, by name. */
export async function migrationFiles(repo: string, ref: string): Promise<{ name: string; path: string }[]> {
  const { call } = gh();
  const { status, data } = await call<{ name: string; path: string; type: string }[]>(
    `/repos/${repo}/contents/supabase/migrations?ref=${encodeURIComponent(ref)}`,
    { okStatuses: [404] }
  );
  if (status === 404 || !Array.isArray(data)) return [];
  return data
    .filter((f) => f.type === "file" && /\.sql$/i.test(f.name))
    .map((f) => ({ name: f.name, path: f.path }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function fileText(repo: string, path: string, ref: string): Promise<string> {
  const { call } = gh();
  const { data } = await call<{ content?: string; encoding?: string }>(
    `/repos/${repo}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(ref)}`
  );
  if (!data?.content) return "";
  return Buffer.from(data.content, (data.encoding as BufferEncoding) || "base64").toString("utf8");
}

/** A quick check that the key works. */
export async function githubWhoAmI(): Promise<string> {
  const { call } = gh();
  const { data } = await call<{ login: string }>("/user");
  return data.login;
}

export function repoUrl(repo: string): string {
  return `https://github.com/${repo}`;
}
