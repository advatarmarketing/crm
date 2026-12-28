import type { Metadata, Viewport } from "next";
import { EnquiryFlow } from "./EnquiryFlow";

/**
 * The plain enquiry form: app.advatar.co.uk/form (it was /enquire, which
 * is now the video page)
 *
 * No login. middleware.ts only guards "/app/:path*", so this sits
 * outside it — deliberately, since the people this page is for do not
 * have an account and are deciding whether they ever want one.
 *
 * It is also the page the main advatar.co.uk website links to, so its
 * address is part of the brochure now and should not be renamed
 * casually.
 */
export const metadata: Metadata = {
  title: "Work with Advatar",
  description: "Tell us what you're looking for and we'll be in touch within 48 hours.",
};

/**
 * The root layout tints the phone's browser bar to match whichever
 * theme the device prefers. This page opens light whatever the device
 * prefers (see the theme script in app/layout.tsx), so without this
 * override a visitor on a dark phone would get a light card under a
 * black browser bar.
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f5f5f3",
  viewportFit: "cover",
};

/** ?from=…: opened from a client's own link, so we know who to thank (0095). */
export default function EnquirePage({ searchParams }: { searchParams: { from?: string | string[] } }) {
  const from = typeof searchParams.from === "string" && /^[a-z0-9]{6,20}$/i.test(searchParams.from) ? searchParams.from : null;
  return <EnquiryFlow from={from} />;
}
