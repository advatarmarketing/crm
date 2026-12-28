/**
 * The server runs on UK time, like the people using it.
 *
 * Vercel's servers are on UTC. From March to October that's an hour
 * behind, so a page drew "09:00" for a 10:00 meeting, then corrected
 * itself once it reached the phone, and "today" stayed yesterday until
 * 1am. Dates are still stored in UTC. Runs once, before anything else.
 */
export function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") process.env.TZ = "Europe/London";
}
