/**
 * Who the computer plays when someone practises one client's offer (0096). Built from the
 * offer sheet, without the price or the answers: they only learn those from the caller.
 */
export interface OfferForPractice {
  name: string;
  line: string;
  who_for: string | null;
  for_children: boolean;
  questions: { q: string }[] | null;
}

const PEOPLE = [
  "You're friendly but busy. You've got ten minutes before you need to go out. You like the sound of it, and want to know exactly what happens and when.",
  "You're keen, but careful with money. You want to know the price early, and you go quiet for a moment when you hear it. You'd join if you were sure it was worth it.",
  "You nearly forgot you'd filled in the form. You're a bit wary of being sold to. You warm up when someone listens and doesn't push.",
  "You've tried something like this before and it didn't work out. You say so when you're asked. You'd join if you heard an honest reason it would be different.",
  "You need to check with someone at home before you decide. You mean it. You're happy to agree a day and time to talk again.",
];

/** The same person for the whole call: picked from the call's own id. */
export function customerBrief(o: OfferForPractice, runId: string): string {
  const n = [...runId.replace(/-/g, "")].reduce((t, c) => (t * 31 + c.charCodeAt(0)) % 9973, 7);
  const asks = (o.questions ?? []).map((q) => q.q?.trim()).filter(Boolean);
  const two = asks.length ? [...new Set([asks[n % asks.length], asks[(n * 7 + 3) % asks.length]])] : [];
  return [
    `You filled in a form a little while ago, asking about "${o.name}": ${o.line}`,
    o.who_for ? `It's for: ${o.who_for}` : "",
    o.for_children ? "You're asking for your child. You're the parent, and you decide." : "You're asking for yourself.",
    PEOPLE[n % PEOPLE.length],
    two.length ? `Things you want to know, one at a time: ${two.join(" ")}` : "",
    "You don't run a business and you don't know anything about the company beyond what the form said. If you're offered a clear next step that suits you, take it. If you're pushed, say no.",
  ]
    .filter(Boolean)
    .join("\n");
}
