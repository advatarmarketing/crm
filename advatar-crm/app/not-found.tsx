import Link from "next/link";

/** A link that goes nowhere: an old one, a deleted thing, or something this login can't open. */
export default function NotFound() {
  return (
    <main className="page page-xs" style={{ paddingTop: 64 }}>
      <h1 className="page-title page-title-accent">We can&rsquo;t find that page</h1>
      <p style={{ fontFamily: "var(--font-body)", fontSize: 14.5, color: "var(--text-2)", lineHeight: 1.65, margin: "24px 0 0", maxWidth: "58ch" }}>
        It may have been moved or deleted, or it isn&rsquo;t one you can open. Check the link, or go back to the start.
      </p>
      <Link href="/" className="btn btn-primary" style={{ textDecoration: "none", display: "inline-flex", margin: "28px 0 0" }}>
        Go to the start
      </Link>
    </main>
  );
}
