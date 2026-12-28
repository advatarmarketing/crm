/**
 * The computer's words for a problem, turned into something a person can act on.
 * Our own messages (the database raises plain sentences) are passed through as they are.
 */
export function plain(e: unknown, otherwise = "That didn't work. Try again in a minute."): string {
  const x = (typeof e === "string" ? { message: e } : (e ?? {})) as { message?: string; code?: string };
  const m = String(x.message ?? "").trim();
  const c = String(x.code ?? "");
  if (!m && !c) return otherwise;
  if (/failed to fetch|networkerror|network request failed|load failed|fetch failed|econnrefused|econnreset|etimedout|aborted|timed? ?out|unexpected token '?</i.test(m) || c === "57014") return typeof window === "undefined" ? "Something this needs isn't answering right now. Try again in a minute." : "We couldn't reach the CRM. Check your signal, then try again.";
  if (/jwt|refresh token|session (is )?missing|not authenticated/i.test(m) || c === "PGRST301") return "You've been signed out. Sign in again, then try once more.";
  if (c === "42501" || /row-level security|permission denied|unauthorized/i.test(m)) return "Your login can't do that. Ask the CEO if you think it should.";
  if (c === "23505" || /duplicate key|already exists/i.test(m)) return "That's already there.";
  if (c === "23503" || /foreign key/i.test(m)) return "Something this belongs to has been deleted, or something else still uses it. Refresh the page and look again.";
  if (["23502", "23514", "22P02", "22001", "22003", "22007", "22008"].includes(c) || /null value in column|violates check|invalid input syntax|value too long|out of range/i.test(m)) return "One of the boxes isn't filled in properly. Check them and try again.";
  if (c === "PGRST116" || /json object requested|0 rows/i.test(m)) return "It isn't there any more. Refresh the page.";
  if (/^PGRST20|^42P01$|^42703$|^42883$/.test(c) || /schema cache|does not exist/i.test(m)) return "This part needs a database update that hasn't been run yet. Tell the CEO.";
  if (/exceeded the maximum|payload too large|too large|entity too large/i.test(m)) return "That file is too big. Try a smaller one.";
  if (/mime type|invalid file/i.test(m)) return "That kind of file won't work here. Try a different one.";
  if (/bucket not found/i.test(m)) return "Files can't be saved here yet. Tell the CEO.";
  if (/deadlock|could not serialize|too many (connections|clients)|connection/i.test(m)) return "The CRM is busy. Wait a few seconds and try again.";
  return m;
}
