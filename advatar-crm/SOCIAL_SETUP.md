# Content Hub numbers: the social stats scraper

Every day at **5pm UK time** a scraper reads each client's public profiles:

- **Instagram, TikTok and Facebook: through Apify** (apify.com). Apify
  returns the follower count and every post since you started posting for
  the client (the first time), then every post from the last 45 days each
  day, with **views, likes, comments and shares** (Facebook views from its
  reels). Older video links are refreshed weekly. Nobody uploads
  screenshots.
- **YouTube, LinkedIn and X** (and any of the three above if Apify fails
  that day): the scraper opens the profile logged out and takes a
  screenshot, and Claude Haiku reads the numbers off it, then does the same
  for the latest few posts.

Every reading is saved with its date, so the Content Hub can show 7 days,
30 days, 90 days and "Since we started", and each video's "Where it's
posted" numbers fill themselves in.

It runs on **GitHub Actions** (the `scraper/` folder and
`.github/workflows/social-scraper.yml`), not on Vercel, and writes into the
same Supabase database.

## One-off setup

1. **Supabase:** run database update `0052_social_scraper.sql` (or its
   `PASTE_` version), then `VERIFY_0052.sql`. Every line should say OK.
2. **GitHub:** the `advatarmarketing/crm` repository → **Settings → Secrets
   and variables → Actions → New repository secret**. Add three:
   - `ANTHROPIC_API_KEY`: your Anthropic key.
   - `SUPABASE_URL`: from Supabase → Project Settings → API → Project URL.
   - `SUPABASE_SERVICE_ROLE_KEY`: from the same page, the `service_role`
     secret.
3. **Vercel (for the Refresh now button):** create a GitHub token at
   github.com → Settings → Developer settings → Personal access tokens →
   **Fine-grained tokens** → Generate new token:
   - Resource owner: advatarmarketing
   - Repository access: Only select repositories → `crm`
   - Permissions → Repository permissions → **Actions: Read and write**
   - Copy it, then in Vercel → Settings → Environment Variables add
     `GITHUB_ACTIONS_TOKEN` with it, for Production, and redeploy.

You no longer need `SCRAPECREATORS_API_KEY` or any Meta/TikTok codes.

## Setting up Apify (Instagram, TikTok and Facebook numbers), step by step

Apify reads every Instagram and TikTok post, and every Facebook post and
reel, with its views, likes, comments and shares, so nobody types or
screenshots numbers. On Facebook, views come from the page's **Reels**
tab (the numbers you see on each reel there). If Apify fails one day, the
scraper reads that platform from a screenshot instead, so the day isn't
lost.

**1. Make an Apify account.** Go to apify.com → **Sign up** (Google sign-in
is fine). Apify gives a little free credit each month; with several clients
you'll most likely need a paid plan (Billing → Plans). If Apify asks you to
start a trial or confirm a scraper before using it, accept.

**2. Set a spending limit** so it can never run away: Apify → **Settings →
Billing** (or *Usage & billing*) → set a monthly limit, e.g. $30.

**3. Copy your API token.** Apify → **Settings → API & Integrations** →
under *Personal API tokens*, copy the token (the copy icon). Don't paste it
into any chat or email.

**4. Give it to GitHub.** github.com → the **advatarmarketing/crm**
repository → **Settings** → **Secrets and variables** → **Actions** →
**New repository secret**:
- Name: `APIFY_TOKEN`
- Secret: paste the token → **Add secret**.

**5. Check each client's profile links.** In the CRM: the client →
**Performance** → *Accounts we manage*. Paste their Instagram link (e.g.
instagram.com/hayaat_welfare_trust), TikTok link (e.g.
tiktok.com/@hayaat_welfare_trust) and Facebook page link (e.g.
facebook.com/HayaatWelfareTrust), and the date you started → **Save**.

**6. Run it once now.** Same place → **Refresh now**. After about 5 to 10
minutes (Apify reads every post since you started the first time) the
labels next to *Refresh now* say **Instagram: ✓ read by Apify**,
**TikTok: ✓ read by Apify** and **Facebook: ✓ read by Apify**. Before the token is added they say "read from
screenshots".

**7. Link each video to its post.** On each video → *Where it's posted* →
paste the Instagram, TikTok or Facebook link (for Facebook, the reel's
link, e.g. facebook.com/reel/123…). Its views, likes, comments and shares
then fill in by themselves at each daily read (or after **Refresh now**).

From then on it runs by itself every evening (5pm, or as soon after as
GitHub starts it).

If it doesn't work: the label still says "read from screenshots" means the
secret isn't named exactly `APIFY_TOKEN`. A reading under **Needs
checking** saying "Apify refused the APIFY_TOKEN" means it was copied
wrongly (repeat steps 3 and 4); "out of credit" means top up or raise the
limit in Apify.

### Apify costs

Apify charges per result (each post or profile it returns). The scrapers
used are `apify/instagram-scraper`, `clockworks/tiktok-scraper` and, for
Facebook, `apify/facebook-pages-scraper`, `apify/facebook-posts-scraper`
and `apify/facebook-reels-scraper`; check
their current price per 1,000 results on apify.com. As a guide, a client
posting every other day is about 15 posts a month per platform, read
daily for 45 days: roughly 700 to 1,000 results a month per platform, plus
a one-off read of everything since you started. Set a monthly spending
limit in Apify (Settings → Usage & billing) so it can never run away.

To use different Apify scrapers, add GitHub *variables* (not secrets)
named `APIFY_INSTAGRAM_ACTOR`, `APIFY_TIKTOK_ACTOR`,
`APIFY_FACEBOOK_PAGE_ACTOR`, `APIFY_FACEBOOK_POSTS_ACTOR` or
`APIFY_FACEBOOK_REELS_ACTOR`, e.g. `apify~instagram-scraper`.

### How Instagram is read without Apify (no APIFY_TOKEN)

Like a visitor would: on the profile it closes the "See photos and videos
from …" box with its ✕ and reads the numbers. It never clicks a post
(that asks you to log in); it opens each post's link directly in a new
tab, closes the "Never miss a post from …" box, and reads the comments,
plus likes and views when shown. When Instagram hides likes or views,
they're taken from Instagram's own post summary or embed page (free, no
extra AI cost), or shown as "Not available from this platform". If the
profile is sent to the login page, it tries once more in a fresh browser,
then the embed page.

### How TikTok views are read without Apify

TikTok's video page doesn't show the play count on screen, so the
scraper takes each video's plays, likes, comments and shares from the
data TikTok puts in the page for its own app (exact numbers, no extra
AI cost). If that's missing, it uses the number under the video on the
profile grid ("26K"), as TikTok rounds it.

### Optional: an Instagram login

Not needed with Apify. Only needed without it, if Instagram keeps sending
the scraper to its login page.
The scraper can browse Instagram logged in instead. **Use a spare
Instagram account, not the business one**: Instagram doesn't allow
automated use, and if it objects it may log that account out or ask for a
security check.

1. On a computer, open Chrome, go to instagram.com and log in to the
   account you want the scraper to use.
2. Press **F12** (Mac: **⌥⌘I**) → **Application** tab → **Cookies** →
   `https://www.instagram.com` → click the row named **sessionid** and
   copy its **Value**. Don't paste it into any chat.
3. GitHub → the `crm` repository → **Settings → Secrets and variables →
   Actions → New repository secret**: name `INSTAGRAM_SESSIONID`, value
   the text you copied.
4. Don't press "Log out" in that browser (that cancels the pass). To
   cancel it later on purpose: Instagram → Settings → Accounts Centre →
   Password and security → Where you're logged in → log that session out.

If the login stops working, the card says "Instagram's saved login has
expired"; repeat steps 1–3.

## Adding a client

Open the client → **Performance** → **Accounts we manage**. For each
platform you post on:
- paste the public profile link;
- type the follower count on the day you started (the starting point);
- pick the date you started.

Click **Save**, then **Refresh now** if you don't want to wait until 5pm.
The numbers appear within about 5 minutes.

## Safety checks

- A reading that fails, or a follower count that jumps more than 20% since
  the last good one, is **not shown to the client**. It appears under
  **Needs checking** on the Performance tab with the screenshot the AI read,
  for you to **Accept** or **Reject**.
- A page that fails is retried once, then marked failed. One broken link
  never stops the run.
- A number the platform doesn't show (hidden likes, login walls) is stored
  as not available and shows as "Not available from this platform", never
  as a made-up number.
- Screenshots are kept for 14 days, then deleted. The readings stay.

## Costs

Finance → **AI spend** shows what every Anthropic call costs (the scraper,
and the meeting reader, report writer and screenshot reader), from the
token counts the API reports. Set the prices, the £/$ rate and a **monthly
budget** there. At 80% the team sees a warning; at 100% the scraper pauses
until you raise the budget or the month resets.

A screenshot read costs about $0.0002–0.0003 with Claude Haiku. A client
with all six platforms and 3 posts each is about 24 reads a day, roughly
**$0.20 a month**.

## Good to know

- Platforms try to stop logged-out visits from servers. YouTube almost
  always works; TikTok and Facebook Pages usually do; Instagram often
  shows a login wall; LinkedIn and X are hit and miss. Failures are shown,
  never guessed.
- GitHub sometimes starts scheduled jobs 5–30 minutes late.
- GitHub Actions is free for private repositories up to 2,000 minutes a
  month. A daily run takes roughly 1 minute per client.
