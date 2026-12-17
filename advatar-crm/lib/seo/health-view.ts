/** Whole days from now until the given time (negative once it has passed); null when unknown. */
export const daysUntil = (iso: string | null, now = Date.now()) => (iso ? Math.floor((Date.parse(iso) - now) / 86_400_000) : null);
