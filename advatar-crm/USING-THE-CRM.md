# Using the Advatar CRM

A short guide for the team. Nothing technical.

---

## Signing in

Go to the CRM address and sign in with your email and password. Where
you land depends on your role — you don't need to pick anything.

The **sun/moon button** in the top right switches between light and
dark. Your choice is remembered on that device.

The **magnifying glass** (or just pressing `/`) searches every client
and lead from anywhere. Start typing a name and press it.

If you see **"One moment"**, the CRM can't reach its database for a
second. You're still signed in: leave the page open and it carries on
by itself. If something you typed didn't save, it says so and keeps
your words, so just press the button again.

---

## The roles

| Role | What they see |
|---|---|
| **CEO** | Everything: all clients, all money, staff payments, and who's on the team. |
| **Operations Manager** | Sales and strategy: all clients, the pipeline, prospects, and invoices. Not staff wages, not each client's monthly value, and can't invite people. |
| **Staff** | Only the clients they've been assigned to. No money at all. |
| **Videographer** | Only their assigned clients, read-only, except that they add each video's link (new versions too, and correct a wrong link), tick off the changes asked for, tick a video as posted and add where it was posted. The CEO or operations approve each video before the client sees it. Plus their own payments. |
| **Client** | Only their own project portal. |

**Important:** a staff member genuinely cannot reach another client's
information — not by searching, not by guessing a link. That's enforced
in the database, not just hidden in the menus. To give someone access
to a client, open that client and add them under **Assigned Team**.

---

## Day to day

### Dashboard
Your morning screen. **Needs attention** at the top is the list to
clear: overdue invoices, overdue follow-ups, tasks due today, and
clients nobody has spoken to in three weeks. Everything on it clicks
through to the thing itself.

### Client dashboard and deadlines
Opening a client lands on its **Dashboard**: what needs doing now, what's
coming up in the next four weeks, and every video with its deadline.

- **The rule:** each video should be **sent for approval by the Friday of
  the week before it goes out**. The latest it can ever be is **3 days
  before** it goes out.
- Every dated video gets four to-dos automatically: **Film** (Monday of
  that week), **Edit** (Thursday), **Send for approval** (Friday) and
  **Post** (the day). They go to the videographer on the client, move
  when the video moves, and tick themselves as the work happens.
- They're ordinary to-dos: the same ones show on **My dashboard** and
  **To-do**, and ticking one anywhere ticks it everywhere. Ticking
  **Post** marks the video as posted.
- The **weeks-ahead meter** is green at 2+ weeks ahead (the goal), amber
  when a video has missed its target, red within 3 days of going out.
  Every client's meter is also on the front dashboard, worst first.

### New uploads, feedback for the videographer, and changes to make
- **Watch it** on a "New upload" or "New cut" notification (and on
  feedback, a corrected link or a client's verdict) opens that video's own
  page: the player, the changes to make and the script. Videographers land
  on the same video on their client page, and clients on their Videos page.
  Needs database update 0065; notifications sent before it still open
  Uploads.
- **Feedback for the team** (on the video, under Revisions): write what you
  want changed, one point per line, with an optional time (0:12). It goes to
  whoever made the video (everyone who added a version), each line becomes
  a tick-box on **Changes to make**, and the client never sees it. The
  videographer can answer in the same box; you're told, and their answer
  isn't added as a change.
- **Changes to make:** the CEO, operations and staff can press **Edit** on
  any item to change its wording, or remove it. Videographers can only
  tick them off.

### Older versions of a video
Once a video has a version 2 (or 3, 4…), a row of **Versions** buttons
appears under the player: **v1**, **v2**, … **· latest**. Click one to
watch that cut; a note says you're on an older version, with **Back to the
latest**. The latest version is always what the client sees and what
approval applies to.

### Thumbnails
Each video has a **Thumbnail** box under the player. Click **+ Upload a
thumbnail** (or drop an image on it): PNG, JPEG, WebP, GIF or HEIC, up to
15 MB. Once it's there: **Download** saves it, **Replace** swaps it, and
**Remove** takes it off. The CEO, operations, staff and the videographer on
the client can upload. The client sees it under the video on their Videos
page, with **Download thumbnail**, once the video is shown to them. Needs
database update 0066.

### The day a video was posted
Ticking **Posted** on a video stamps it with the day it was scheduled
for, if that day has already passed (handy when going back over older
videos), or with today if it hasn't. Underneath, **Posted on** shows the
day; change it if it's wrong. It can't be a day in the future.
Videographers can change it too once database update 0063 is run.

**The month keeps itself in posting order.** Whenever a video is ticked as
posted, unticked, or its posted day changes, the month's videos are
renumbered: everything posted comes first, in the order it went out, then
the videos not posted yet in the order they already had. So a video added
late but posted on 12 Nov moves ahead of ones posted later, and takes their
earlier number. For a month posted before this, or any time the order
looks wrong, press **Sort by posting date** next to *Change dates* at the top
of the month.

### Emailing the client about a video
Open a video on the client's **Videos** tab. Two buttons appear when
they're useful:

- **Email the client that it's ready**, once the video is approved: a
  ready-written email with a **Watch your video** button (their portal
  if they have a login, otherwise the video link).
- **Email the client that it's posted**, once it's ticked as posted: it
  says where it went out and has a **See it live** button. Add the post
  links under *Where it's posted* first, so they're in the email.

It fills in the client's contact email and their login emails, and you
can change the address and the wording before pressing **Send the
email**. Nothing goes until you press it. Replies come back to you. Each
one sent goes on the client's timeline, and the button warns you if
that email has already gone out.

The CEO, operations and staff on the client can send these; videographers
can't. Sending from the CRM needs email set up (`RESEND_API_KEY` and
`EMAIL_FROM`). Without it, the button shows **Open in my email** instead,
which opens the same email in your own email app, ready to send.

### Scripts
Each client has a **Scripts** tab. Write a script, then either put it on
a planned video (its hook, body and call to action are copied onto the
video, and later edits follow it) or leave it in the library for later.
Clients never see the library.

### YOU (your own content)
Next to the **Clients** title, **YOU** opens your own content: pick
**Personal brand** or **The business**, then it's the same dashboard as
any client. These never appear in the client list, Finance or the
pipeline. Switch someone on under **Settings → Team access → Your
content** to let them work on it.

### Guidelines: Filming and Editing
**Tools → Guidelines** has two sections, **Filming** and **Editing** (and
**General** for any checklist not put in either yet: use its **Section**
menu to move it).

Down the side are **your clients and their content pillars** (from each
client's content plan). Click a pillar to see **how to film** or **how to
edit** that kind of video: the **elements needed** and the **step-by-step
process**. A filled dot means that guide is written.

- **Create guide** starts from the Filming or Editing template (the CEO
  can change the templates at the bottom of each section). Write it with
  the videographer when you make the first video for that pillar.
- **Start a new video** gives a fresh checklist to tick through, linked to
  a planned video if you like. Its progress shows on the client's
  Dashboard ("How to film this 2/5").
- Every video on the Dashboard and in Videos has **How to film this** and
  **How to edit this** links. The CEO, ops manager and the team on that
  client can edit guides; clients never see them.

### Styles: how we film and edit each kind of video
**Tools → Guidelines → Styles.** One page for each style: an example to
watch, what it's for, a checklist (**Plan, Film, Edit, Deliver**), our
guidelines, and videos to learn from. **From the web** are YouTube videos,
**Our recordings** are your own tutorials.

- Choose **Which video is this for?** and the ticks are kept for that one
  video, so each video gets its own fresh list.
- **Craft basics**, **Running several clients** and **AI help** are at the
  top. AI help has four messages to copy into an AI tool, with the client's
  details filled in. Anything in [square brackets] you fill in yourself.
- The CEO and operations manager can change, add and reorder everything.
- **Change the main video** sits under the big video on each style: paste a
  YouTube or Drive link, or press **Make it the main video** on any other one.
- Every guide video has a note to listen with **Moises Live**, to avoid music.

### Choose the videos (CEO and operations manager)
**Tools → Guidelines → Styles → Choose the videos.**

- Nothing from YouTube shows to your team until you press **Keep**. Needs
  database update **0102**; until it's run, no YouTube videos show at all.
- **Remove** takes a video off everywhere it's used, including Your Journey.
  It waits under **Removed**, so you can put it back.
- Videos about filming on a phone or with DJI are marked, and the weekly
  search skips them.
- The CRM can't tell who is in a video. Watch it before you keep it.

**The quality check.** A videographer ticks all the points before sending a
video, and again for each new version. Without it the video can't be sent.
We keep who ticked it and when. The points are on **System → Checklists**.

### Guide set-up (CEO and operations manager)
**Tools → Guidelines → Styles → Guide set-up.**

- **Load the guide**: choose your guide file. You see what will be added
  first, then press **Load**. It only fills empty places. Where you've
  written something different, yours stays and you see both. It's safe to
  load the same file again.
- **Choose the videos**: every Tuesday it looks on YouTube for new videos for
  each style. They wait for your **Keep**. Videos that stop working are hidden
  by themselves and you're told which.
- **Our recordings**: ones marked **Waiting for the video** need a Drive
  link. New ones need a style. Staff see neither until they're ready.
- **Is it connected?**: checks the YouTube key and your Drive folder.
  A folder has to be shared as "Anyone with the link", which means anyone
  who gets the link could watch what's in it. Or paste each link yourself.

### Running several clients (on a videographer's dashboard)
- **The Monday check** lists their clients, the ones needing most help
  first: where the videos are, weeks ahead, last contact, what's stuck and
  what's next.
- **How much you're carrying** counts load points: 1 point is about 8
  videos a month, from the client's real package. Too much is a warning,
  not a block. **Videographers** shows this for everyone, with any client
  that's behind.
- **Ready for another client** goes through five checks, with a link to
  help with each one.
- **Handover card** (on each client) has everything somebody covering
  needs. Never put a password on it: it won't save.

### Your Journey
**Your Journey** (in the menu for everyone on the team) shows each person
their path: where they started, **You are here**, and every level ahead
out to the long-term vision (your own office). Each level shows what it
means, what you can do, a **client range** and an **earnings range in £**
(always a range), and a **To move up** checklist.

- Once the guide is loaded, videographers see **Your next step** at the
  top, and each level opens into **Learn, Practise, With your clients,
  Watch** and **Proof to move up**. They can add a link or note to show a
  proof was done. When every proof is signed off it says **Ready for
  review**. Nobody moves up by themselves: you decide.
- The same **Your next step** is at the top of a videographer's Dashboard.
- **Everything I've ticked off**, beside the title, opens one plain list of
  every tick so far. The CEO and operations manager see it on each person's page.
- **Edit this level** (CEO only, on any person's journey) changes every line
  right there: reword, move, add or take out. It saves for everyone on that
  path, and rewording a line keeps people's ticks.
- There are two paths to start with: **Videographer** and **Sales**. Put
  each person on one under **Your Journey → Team journeys**.
- People tick their own steps; they show as **Waiting for sign-off** until
  you or an ops manager open them and press **Sign off**. Moving someone
  up a level (**Move … to this level**) records the date.
- Anyone can add videos to their **video progress**: where they started,
  what they make now, and videos they want to make next. The section only
  shows once something's in it.
- **Edit the paths** (CEO only) changes every level, range and checklist.
  It also holds a private **minimum level** marker per path that only the
  CEO ever sees; the team only sees "First goal: get paid".

### The System
**System** (in the menu for everyone on the team) is the one fixed way every
client is looked after, from first hello to review and renewal: 12 stages,
each with a checklist. Clients never see any of it.

- **Every client** shows who's late, who's stuck and who has the next step,
  worst first. Staff see only their own clients.
- **The stages** is the handbook. The CEO can change any words, who does a
  step, when it's due and the order, or add and take out steps. Open
  checklists update straight away. **Working hours** are at the top: due
  times only count those hours.
- Every lead and client has a **Steps** tab. It opens on what's due first.
  Name their **client lead** and **videographer** at the top, and say how
  they came and what they have with us. That decides which steps show: no
  ads, no ad steps.
- Some steps tick themselves and say why (a call in the calendar, the first
  payment, a video posted). The rest are ticked by a person, with their name.
- A stage can't be finished while a **Must** step is open. Only the CEO can
  **Skip** one, with a reason that's kept.
- Stages 1 to 6 happen once, in order. After that the client is **up and
  running**: the shoot, editing, posting and month end start fresh for each
  of their video months, and the weekly one every Monday. Old ones are kept
  under **Earlier**.
- **My steps today** is on the dashboard and the To-do page: the steps you
  own that are late or due in the next two days. It's one list, so ticking
  it in one place ticks it everywhere.
- New leads start by themselves. Clients who were here before the System
  wait under **Not on the System yet** until you pick their stage. Nothing
  from before shows as late.
- Lost a lead, or a client is leaving? **Didn't go ahead** or **They're
  leaving** at the bottom of the Steps tab, with the real reason. You can
  bring them back.
- This replaced the old 7-item Onboarding list. Old ticks are kept on Info.

#### Messages
**System → Messages** is every message we send, by stage, with a search.
The CEO can change any words, add or take out messages, and pick which
steps each one shows on. **Old versions** are kept and can be used again.

- A step that needs a message has a gold button with the message's name.
  Press it and the message opens with the client's details filled in from
  the CRM: names, call and shoot times, links, how many videos are ready.
- Anything the CRM doesn't know is highlighted and asked for. You can't
  copy or send it until it's filled in, or you press **Leave this part
  out**, which takes out just that sentence.
- **Copy**, **Open in WhatsApp** (their chat, with the text in it) or
  **Email it**. Nothing is ever sent by itself. Then it asks **Did you send
  it?** Yes ticks the step and adds it to their Activity.
- If the same message already went out for that step, it says when and by
  whom, and asks before you send it again.
- **Make it more personal** uses the Professional Replier, with its usual
  package checks. It shows for people who have the Replier.
- **Send another message** on a client's Steps tab has all of them, for
  moments that aren't a step: a complaint, a request for extra work.
- Only the CEO can send the hand-over, renewal, "messaged the CEO" and late
  payment messages, and only the CEO can read what a payment message said.
- Add our **Google review link** once, under **When to message, email or
  call**, and it fills itself into the review messages.

### Pipeline
Your leads, in three columns: **Leads** (not pitched yet), **Proposal**
(pitched, waiting), and **Recently won**.

- **Weighted pipeline** at the top is what you're likely to actually
  land — each lead's value multiplied by how likely it is. A lead with
  no likelihood set counts as 50%.
- Anything past its follow-up date is **outlined in red**.
- **Log contact** records that you spoke to them and sets the next
  follow-up in one go. Use this every time you talk to a lead — it's
  what keeps the red outlines honest.
- **→ Proposal** and **→ Won** move a lead along.

### Clients
Everyone you work with, leads included. Search and filter at the top.
**+ Add client** creates a new one — set the stage to "Lead" if they're
not signed yet.

### A client's page
- **Info** — their details, notes, and (if you're CEO) their monthly value.
- **Onboarding** — a checklist created automatically when a client
  becomes Active. Tick items off. You can add your own steps, and apply
  a **task template** to create a whole set of dated tasks at once.
- **Finance** — their invoices and what they owe. CEO and ops manager only.
- **Documents** — upload briefs, contracts, brand guidelines. Files are
  private: only your team and that client can open them.
- **Meetings** — attach a Fathom recording. Paste the link and the
  summary; if they have no 90-day plan yet, one gets drafted from it.
- **Content Plan** tab — their content plan. Their **Brand kit** (colours, fonts, logo, tone of voice, do's and don'ts) sits folded at the top: click it to open and edit.
- **Activity** tab — everything that's ever happened to this client.
- **Website** tab — their website and/or CRM, all in one place. CEO and ops manager only (see *A client's Website tab* below).

Tasks for a client are on the **To-do** page (they're no longer repeated on Info).

### A client's Website tab
One tab for everything about their website and their CRM.

**Nothing connected yet.** You get four choices:
- **Connect their website** — paste its address. Say whether we have its code on GitHub. With code, Claude Code connects it properly (forms send leads in). Without code (Wix, Squarespace and the like), you paste one tracker line into the site's settings.
- **Connect their CRM** — paste its address, and (optional) the link that opens one lead in it, with `{external_id}` where the lead's number goes. Their CRM then sends each new lead in, and tells us when one is booked or won.
- **Connect both** — a website and a separate CRM, in one go.
- **Not made yet? Build it with us →** — opens the Builder with this client already picked. Anything built there is connected from the start.

If we're already building one for them, its progress shows at the top with **Open in Builder**.

**Once something is connected** the tab has four parts:
- **Overview** — a card for the website and one for the CRM: its address, **Connected** or **Not heard from yet**, when we last heard from it, whether it loads, its leads, and ticks for **Visitors seen**, **Checked in** (it reached us with its key) and **First lead**. The CEO also gets **Connect, key and changes** on each card: the tracker line, the Claude Code prompt, the key, **Check connection**, the portal button and changes by prompt. It's open until the site is connected, then folds away. If only one of the two is connected, **Connect their CRM too** / **Connect their website too** adds the other.
- **Visitors** — who visits their website (see *Website visitors* below).
- **Leads** — the leads their website or CRM sends in (see *Leads from client sites* below).
- **Search & SEO** — Google search, the SEO score and site health (see below).

Connecting, keys and changes are for the CEO. An operations manager on the client sees everything but can't change the connection. Old links to the Leads or Search & SEO tabs still open the right part.

### Finance
Money coming in. Invoices sorted with what needs chasing at the top.

- **Draft** — you're still preparing it.
- **Sent** — it's with the client, waiting.
- **Paid** — done.
- **Overdue** — sent, and the due date has passed. Worked out
  automatically; you never set it.

**Mark sent** and **Mark paid** are one click from the list.

### Payments
Separate from Finance, and the other direction: what you pay staff and
videographers. CEO only. Staff see just their own under **My Payments**.

### This week
The last seven days on one screen: new leads, deals won, invoices
raised and paid, tasks completed, and what's overdue right now.

### Prospects
Enquiries, proposals, who to follow up, and any recorded calls the CRM
couldn't match to a client. See **Sales: from the first call to a yes**.

### Team
Invite a new login and set their role. CEO only. There's also a link
here to **Task templates** — repeatable sets of tasks (a shoot cycle,
an onboarding run) your team can apply to any client in one click.

---

## Habits that make it work

The CRM is only as good as what goes into it. Three things matter most:

1. **Log contact every time you speak to a lead.** Everything about
   chasing depends on it.
2. **Set a follow-up date whenever you leave something open.** It
   creates a task automatically, so it can't quietly disappear.
3. **Mark invoices sent and paid as it happens.** Otherwise the money
   figures — and the overdue list — are fiction.

### After they go ahead: their login and "Your service"
- **Editing the contract:** open the proposal (**Edit**) and choose
  **Contract** in the left-hand list. Change any wording; the
  `{{business}}`, `{{contact}}`, `{{package}}`, `{{monthly}}` and other
  placeholders fill in for each client. The client reads it from the
  **View the contract** link and accepts exactly that text.
- **When they pay** (card, or you press **Cash received**), the CRM makes
  the client record (name, contact, email, package), a paid invoice, their
  billing and **their login**, and emails them the login if email is set
  up (otherwise use **Get login details** on the deal). A lead you were
  already talking to turns into the client, with everything you noted kept,
  and you're told to give them a team.
- **Paid, but no login?** Open the deal and press **Make their login**. It
  only shows when a client has paid and hasn't got one.
- **"Your service"** appears in their portal menu (see below): everything
  we deliver, area by area, in the proposal's look. **No prices** unless you
  switch on *Show the price to the client*. It never says "proposal".
- The priced breakdown (prices, plan and the agreement they accepted) is
  on the client's **Package** tab for the team only, under *What they
  signed up for*, with a link to the deal.

### "Your service" for every client (client page → Package)

Needs database update **0080** (and **0084** for the proposal look's price
switch). Every client can see everything we deliver for them, laid out by
area (Strategy, Shoots, Editing, Social media management, Meta ads…) with
how much of each ("16 hours a month · we expect 20–25 videos", "2 shoots a
month"). Nothing in the list itself is ever priced: not per line, not per
area.

**It looks like the proposal**: the same dark page with the drifting orange
glow, words that rise in as you scroll, pictures and videos that open full
screen when tapped, and icon tiles. It reads top to bottom:
1. "{First name}, here's everything we do for {business}", the package
   name, the line under it, the start date, and a card for every area (tap
   one to jump to it);
2. each heading's opening page from the proposal (e.g. *Premium visuals =
   premium clients*, with its pictures);
3. each area with the proposal's own headline, pictures and tiles, then
   **What you get**: every line with its amount in words, marked *Added* or
   *One-off* where it applies;
4. **Everything, on one page**: one tab per heading that opens to list its
   areas;
5. **the price**, only if you've switched it on (below).

The words and pictures come from the proposal or template it was set up
from. A typed-in service (or an area you added yourself) gets drawn icon
artwork instead; to use your own pictures or videos there, press **Edit
what they see** and paste the links (https://…, one per line) under that
area. Anything in the proposal that mentions a price is left out. Printing
gives a plain light version.

**Show the price to the client** (the switch under the status box on the
Package tab): **off for every client to start with**. Turned on, the end of
their page shows what they pay:
- from the **proposal they paid**: their monthly price, with any discount,
  first-month tester price, 3 months upfront, one-offs, commission
  partnership and the suggested ad spend (explained as paid to the
  platforms, not to us);
- otherwise from the **Payment agreement** on their Info tab (e.g. £1,500 a
  month).

The switch says exactly what would show and where it comes from. It's
greyed out, with the reason, when there's no price to show yet (no paid
proposal and no Payment agreement). Your preview always shows the price
box, marked **Hidden from client** or **The client sees this**. The price is
never sent to the client's page while the switch is off.

Where the client sees it:
- a **Your service** tab in their portal menu, with *Print or save as PDF*;
- a **Your service** card on their Overview with the package name and its
  areas.

Setting it up (CEO, or an operations manager on that client): open the
client, then the **Package** tab. The box at the top, *What the client
sees*, says whether it's set up and shows a preview. Press **Set it up**
and choose one of:
- **From a proposal**: every proposal is listed, *whatever business name it
  was made under*, with a search box. Ones that look like this client's are
  marked **Looks like theirs** and listed first. Pick it, then the package
  they're on (the package and extras they chose are picked for you). This
  also connects the proposal's deal to the client and, if it was paid, the
  proposal itself (so commission and the Replier know about it).
- **From a template**: any saved proposal template, then the package.
- **Type it in**: for clients who never had a proposal. Give the package a
  name, add sections (a heading, which area it sits under, an icon) and
  lines (what it is, and how much).

Then:
- **Edit what they see** changes any line, adds or removes sections and
  lines, sets the start date and adds notes. A line can be marked *Added
  extra* or *One-off*. If you type a price anywhere (£, $, €, GBP…) it
  won't save and tells you which line has it.
- **Hide from client** takes the tab and card away until you press **Show
  to client**. (This hides the whole page; the price switch only hides the
  price.)
- **Remove** clears it. A client who paid through a proposal then goes back
  to the automatic list from that proposal.
- **Use a different proposal** replaces it with another proposal, package
  or template.

Clients who paid through a proposal get it automatically, with nothing to
do. On **Clients**, a yellow box lists every active client who hasn't got
it yet, each with a link straight to setting it up. The box goes away once
every active client is done.

## Putting to-dos in order (drag them)

Needs database update **0086**.
- On **To-do** (and **Your to-do list** on the dashboard) each open to-do
  has six dots on the left. Drag them up or down to put the list in order,
  most important at the top. On a phone, press and drag the dots with your
  finger. With a keyboard: click the dots (or Tab to them), then use the
  up and down arrow keys.
- The order is saved straight away and is the same wherever that person's
  list shows (To-do, the dashboard).
- New to-dos appear at the top until you drag them into place, so nothing
  new gets lost at the bottom. Done to-dos go to the bottom.
- The CEO and operations managers can order someone else's list: pick them
  under **Whose list** on To-do. **Everyone** mixes everybody's lists, so it
  has no drag dots.
- Until anything has been dragged, a list reads as before: urgent first,
  then by due date.

## The to-do lists from your notes (on the To-do page)

Under **From your notes** on To-do, each item works like the to-dos above
it:
- **Drag the six dots** to put a note's list in order (no database update
  needed). Items stay in their own note; the note on the Notes tab shows
  the same order. Ticked-off items keep their place in the note.
- **Click an item** to open the same edit box: what needs doing, how
  urgent, the due date and the client. Save or Cancel. Overdue ones turn
  red, like the to-dos above. How urgent, due date and client need
  database update **0087**; until it's run, the box only changes the
  wording.
- **The cross** deletes the item from its note.
- They're still private to you: nobody else sees them, and setting a client
  doesn't show them to that client.

## Pinning to-dos to your dashboard

Needs database update **0074**.
- When adding a to-do, press **Pin to dashboard** before **Add** and it
  also shows on your dashboard under **Pinned**.
- Any to-do in the list has a small pin on the right: click it to pin or
  unpin.
- On the dashboard, tick it done (it leaves Pinned) or click its pin to take
  it off. Pins are yours alone: pinning something on someone's list only
  puts it on your own dashboard.

## The Replier's "Decide on" to-dos open the message

When someone's Professional Replier message needs the CEO, the CEO gets a
to-do ("Decide on Hayaat's message (Adil): ...") and a notification. Both
now open the drafted message itself: click the notification, or **Open the
message →** on the to-do. You land on Messages → Professional Replier with
that message, the drafted replies and the reason it needs you. Ones made
before this update are fixed by 0074 too.

## Daily tasks (To-do → Daily tasks and Daily data)

Your own daily habits, private to you: nobody else can see them, the CEO
included. Needs database update **0073**.

**Daily tasks**
- Make a group (e.g. "December routine") and add anything you do every
  day: "Have shilajit", "Daily medicine", "Daily team check-up", "Read 2
  pages of Qur'an". Just type it and press Add.
- Tick them off each day (today only).
- Drag the ⋮⋮ handle to change the order (or focus it and use the arrow keys).
- **Edit** changes a task; Remove hides it, but what you already did still
  counts on Daily data.
- **Pin to dashboard** puts the group on your dashboard for ticking there.
- **+ Start a new group** for a new period or to improve on the last one.
  You can start with the current tasks and change them. The old group is
  kept (with everything ticked) under **Past groups** but isn't used any
  more. **Use again** brings an old group back; the pin moves with it.

**Daily data**
- Pick a group (or all groups) and a month, or All time.
- Each task shows its total ("92 pages"), how many days it was done out of
  how many, the current streak and a strip of the month's days.
- At the top: how many ticks, days with everything done, and the best streak.
- A task with an amount in it adds that up: "Read 2 pages of Qur'an" ticked
  46 days shows **92 pages**; "10 sales calls" shows the calls. Everything
  else shows days done ("Have coffee: 23 days"). Times aren't counted as
  amounts ("Post at 9 am" counts days).
- Changing a task from 2 pages to 3 later doesn't change what you already
  did: each day keeps what it counted for at the time.

## Performance: followers, platforms and growth

On a client's **Performance** tab:

- **Platform** buttons sit next to the time picker. *All platforms* is the
  default; pick one (say TikTok) to see only its numbers. **Create report**
  makes the report for whatever is showing.
- **Followers** shows the count at the start of the time chosen and at the
  end, with the change. For a month (e.g. Month 1, 10 Jul to 9 Aug) it's the
  count on 10 Jul to the count on 9 Aug. "All time" starts from the count
  entered for the day we started.
- **Growth over time** is one graph: pick Views, Followers, Likes, Comments
  or Shares above it, Days or Months, and *Running total* (adds up from the
  start) or *Each day/month*. Hover for the numbers; *Show as a table* lists
  them all.
- Posts read from the profile that aren't one of the planned videos are
  counted too, marked "TikTok post" (or Instagram etc.) with a link to them.
- **Growth over time** has its own time picker: *Same as the page*, the last
  7, 30 or 90 days, 6 or 12 months, all time, or *Between two dates*. The
  totals above the graph follow it.
- **Where the numbers come from:** Instagram and TikTok come from Apify
  every day at 5pm (views, likes, comments and shares for every post since
  you started). Facebook, YouTube, LinkedIn and X are read automatically
  too. There's no screenshot uploading; a platform that isn't read
  automatically has its numbers typed in. A platform that doesn't share view
  counts (often Facebook) shows **n/a** for views, not 0, and is left out of
  the engagement rate. Setup: `SOCIAL_SETUP.md`.
- **Monthly reports:** **Create report**, then open it. **Edit the text**
  changes the headline, summary and the four lists (the numbers can't be
  changed). **Send to the client** shows the email first (address, subject,
  message) and only sends when you press **Yes, send it to the client**. It
  then appears in their portal under **Content Hub → Your reports**, and the
  email has a **Read your report** button. Nothing is visible to the client
  until it's sent; **Take it out of their portal** undoes that. Needs
  database update 0064.

### Website & leads (on Performance)
When a client's website or CRM is connected (client → **Website**), their
Performance tab gets a **Website & leads** section for the same time as the
rest of the page. The CEO and operations managers on the client see it;
staff don't.

- **From videos to sales**, along the top: videos posted → views → visits
  from social media → leads → won (with the sales value). Each step says
  where most came from, e.g. "Most from Instagram" or "9 from social".
- **Website:** visitors, visits, visits from social media (and how many from
  ads), goals reached and the % of visits, time on site, and how many left
  after one page. Then where visits came from, which social media sent them,
  top pages, goals and forms (started → sent).
- **Leads:** leads, booked, won, sales, leads from Advatar (and their sales),
  leads from social media, and where leads came from.
- **Google search:** clicks, times seen in Google, average position (lower is
  better), the latest SEO score, and the top searches. Google runs a few days
  behind, and it says so.
- For a set time (e.g. the last month) each figure shows its change against
  the same length of time just before. "All time" has nothing to compare
  with.
- **Business numbers** (migration **0085**): when the client's app (a
  website + CRM in one, e.g. an online school) sends its daily totals, they
  show here too, e.g. trial lessons booked, students enrolled, fees
  collected, attendance. Amounts per day are added up over the time;
  numbers that are a level (keys starting `active_` or `total_`, e.g. active
  students) show the latest day's figure; percentages are averaged. They go
  into saved reports and the written analysis as well. Never names: the app
  can only send totals.
- A part that isn't connected is left out (e.g. no Google numbers until
  Search Console is connected).
- **Reports** made from Performance include it, as it was on the day the
  report was made (it doesn't change afterwards), and the written analysis
  covers it. The client sees it in their report once it's sent. Only totals
  are included: never a lead's name or contact details.
- Visits and leads are counted on the client's website and CRM; views on the
  videos. The section shows how people moved from one to the next; it
  doesn't claim one video made one sale.
- Business numbers their CRM keeps for itself (e.g. classes taught or
  pupils enrolled) aren't included yet.

## Client calendars

The **Calendar** tab on a client shows exactly what the client sees in
their portal: every **posting day** (▶), every **shoot day** (●, from each
video's filming date, or the "Shoot day" you booked), and bookings such as
calls, meetings and deadlines. Edits, dedicated working time and joint
sessions/classes are team-only: they stay in the list under the calendar
for the team but never show to the client.

### Adding, moving and removing on a client's calendar

Needs database update **0081**. For the CEO, and an operations manager on
that client. **Click any day** on the client's Calendar tab (empty days
too). The box underneath lists everything on that day:

- **+ Add to this day**: choose the kind (Shoot day, Call, Meeting,
  Deadline, Other), a name, a time (leave it empty for all day) and,
  if you like, where or a short note. It's attached to this client and
  shows in their portal straight away.
- **A shoot day worked out from the videos**: **Remove** takes it off
  their calendar and it stays off (the videos and their dates aren't
  changed). **Move to another day** books a shoot day on the new day
  instead.
- **A video's posting day**: **Move to another day** changes the video's
  date, on the Videos schedule too. **Take off the calendar** sets it back
  to "not scheduled yet" on the Videos schedule, where you can give it a
  new day. A video that has already gone out only has **Remove from
  calendar**; it's still marked as posted.
- **A booking** (call, meeting, booked shoot day…): **Move to another day**
  (same time) or **Remove**.

If something was taken off by mistake, the day box says how many items
have been taken off: **Put them back** brings them all back. Clients can't
add or remove anything on their own calendar.

## Professional Replier (Messages)

A tab on **Messages** for the CEO, operations managers (always, since database update 0070) and anyone else the CEO switches on (**Team access → Professional Replier**). Clients never see it.

1. Choose the client (or "Not a client yet"), who's replying (Sales, Videographer, Operations, CEO) and where (WhatsApp by default, Instagram DM, email or text).
2. Paste the client's message. Add a note for the replier if it helps ("we can only film Tuesdays this month").
3. Press **Write replies**. You get the **best reply** and two other options, each with a **Copy** button. Anything to fill in first (a date in [brackets]) is listed under *Check before sending*.

It knows the client's package, this month, the next videos and when they're planned to be filmed, and the recent portal chat. It never makes up dates, prices or promises.

**Needs the CEO first.** When a message touches something on the CEO's list (going ahead with another month, contracts, prices, refunds, complaints, cancelling, extra work...), it says so. In that case:

- The replies are holding replies that don't agree to anything.
- The CEO gets a to-do and a notification.
- The CEO sees it under **Waiting for you**, with a short note on what needs deciding.

**Getting better.** Tap 👍 or 👎 on each set of replies. The CEO can:

- Press **Teach it** under any reply to save it as a good example.
- Edit the **Playbook**: what needs the CEO, the house style, things never to promise, and facts about Advatar.

The replies follow both from then on. The cost of each use is on **Finance**, under *Professional Replier*.

### It checks what the client pays for
Before writing anything, the replier checks the request against what the
client actually pays for:
- their **package** (Package tab): what is and isn't included, spelled out
  (e.g. "Approving videos before they're posted: NOT INCLUDED");
- the **service they signed up for** and the **agreement they accepted**
  (from their proposal);
- **Notes for replies**: key facts you write for that client, which override
  everything else. One per line, e.g. "Not paying for approval before
  posting: we quality-check and post everything ourselves. Approval is a
  paid extra and the contract says it isn't included." Add them on the
  replier (choose the client) or in the chat panel below.

Anything the client asks for that isn't included shows in a red **Check
before replying: not in their package** box above the replies, and the
replies don't agree to it: they explain what's included and offer it as an
extra. If a client has no package set, nothing is assumed to be included,
so set each client's package on their Package tab.

### Writing a new message from scratch
The Professional Replier has two tabs: **Reply to a message** and **Write a
new message**. In the second, nobody has written to you: choose the client,
who it's from and where it's going, and say what the message should say
(e.g. "Let them know the shoot has moved to Thursday at 10am and ask for
their logo files"). You get the best version and two others to copy. The
same checks apply: it won't offer anything their package doesn't include
(it lists it instead), leaves [placeholders] for anything it doesn't know,
and flags anything that needs the CEO first. Needs database update 0072 to
label these as new messages in the history.

### Suggested replies in the client chat
In **Messages → Clients**, open a client's conversation and press
**✦ Suggested replies** above the message box (a dot means the client has
written since you last replied). **Suggest replies** answers their latest
messages as you, in your role, with the same checks. **Use this** puts a
reply in the message box: edit it, then press **Send**, or ignore them and
write your own. Nothing is ever sent automatically. Available to the CEO and
operations managers, and anyone else the CEO gives the Professional Replier (Team access). Needs database
update 0067.

## Team walkthroughs (sales and videography)

The first time someone on the sales team (a "staff" login) or the videography team signs in, they see:

1. **A welcome**: four short screens with an inspiring message for their team.
2. **A guided tour** of the pages they actually have. It skips anything they can't open, like Passwords if that switch is off, or the Professional Replier if you haven't given it to them.
3. **"You're all set"**, with their first three things to do.

It shows once per person. They can replay the tour, or just the welcome, from the ⓘ button in the bottom corner. Operations managers and the CEO don't get one.

**See it yourself:** on **Team access**, press **Preview sales** or **Preview videography**. Watching a preview doesn't use up anyone's walkthrough.

The wording lives in `lib/team-tour.tsx`. Ask for changes there.

## When social numbers refresh

Each client's numbers (followers, views, likes, comments, and each
video's numbers) are read when you press **Refresh now** on their
Performance tab. Next to it, **Automatic refresh** sets whether they're
also read by themselves: **Only when we press Refresh now** (the
default), **Every day**, **Every 2 days**, **Every 3 days**, **Every
week**, or **Every … days** with any number from 1 to 60. Automatic
refreshes happen at the 5pm update and count from the last reading, so
pressing Refresh now restarts the count. Fewer refreshes cost less on
Apify. Needs database update 0071; before it, every client refreshes
daily as before.

## Follower growth on the Content Hub

Followers gained over **7 / 30 / 90 days** compare today with the reading
at the start of that period. When the period reaches back past when we
started work for the client, it counts from the starting followers set on
the client's Performance tab ("+66 since we started, 11 Nov"). When there's
neither, it counts from the first daily reading and says so ("since 3 Dec,
the first daily reading").

## A client's Files (from their page)

Each client's page has a **Files** tab for the CEO and operations: the same
five sections the client sees in their login (Assets, Raw Footage,
Invoices, Proposals, Contracts). Open a section, then **+ Add to …** to
upload a file (up to 10 MB) or paste a link straight into it. Invoices,
proposals and contracts are shared with the client automatically; for
assets and footage, tick "let the client see this" if they should. The
counts on each card show how many files there are, and how many the client
can see.

## The client's Videos page

The top of the client's **Videos** page shows the month at a glance: the
same coloured video boxes as the Videos tab of their Content Plan, month
by month. Clicking any box opens that video right there (database update
0083), laid out like your own view of it but with only what the client
should see:

- Its status, title, content pillar, the day it goes out (or went out) and
  its month, the steps it goes through, and one line on what happens next.
- **The script**, only while the video is still being planned. Once it's
  filmed or posted, the script is no longer shown.
- **The video** once you've shared it with them. Posted videos can always
  be watched. A video that's filmed but not shared yet says "Being edited".
- **Feedback only if their package includes it** (Package tab → Revisions):
  no review means no buttons at all ("we'll post it for you"); approval
  only means one Approve button; full revisions means approving or leaving
  notes at exact moments, with the rounds they have left.

Your team feedback, the filming and editing guides and anything editable
are never shown. The arrows go to the previous or next video, and the
address changes to that video, so the calendar and the "New video ready"
notification open it straight away. It works the same in **Preview their
CRM**. Below the boxes come the videos that need them, then everything
delivered, then what's coming up.

## Posted videos go to the client's Videos page

Ticking a video **Posted** also puts it on the client's **Videos** page
(it's public on their social media anyway), even if nobody pressed
**Approve and send to the client** first. Since 0083 this happens however
it was posted, including when the video link is added after it was
posted, and staff or a videographer ticking it is fine too. The client
isn't sent a "please check it" notification for a video that's already
out, and the video says "It's live on your social media", with nothing
for them to approve. Videos that are done but
not posted still only reach the client when you approve them. Database
update 0069 does this, without notifications, for videos posted before.

## Captions on videos

Every video has a **Caption** box (under the script): the caption that goes
out with it. Write it yourself, or press **✦ Write with AI**:

1. **What should it say?** Your brief, e.g. the message, the offer or the
   event. The AI also reads the video's script and the client's brand voice
   (Content Plan → Brand kit), and never makes up facts, prices or dates.
2. Pick the presets: **Platform**, **Length** (short, medium, long),
   **Hashtags** (none, a few, lots), **Emojis**, **Call to action**, and
   **Hooky first line** (opens with something that stops the scroll).
3. **Write 3 captions** gives three different angles. **Use this** puts one
   in the caption box to edit; **Copy** copies it. Press **Save caption** to
   keep it.

The presets are remembered for each client on your computer. The CEO,
operations and staff can write captions; videographers can read them. The
cost shows in Finance under AI spend as "Caption writer". Needs database
update 0068.

## Previewing a client's CRM and walkthrough

On any client's page, the top-right corner has these for the CEO and
operations managers (operations: for the clients they can see, and only
clients' CRMs, never a team member's):

- **Preview their CRM**: their portal exactly as they see it, read-only,
  in a window over yours. Close it to come back where you were.
- **▶ Walkthrough**: the same, with the welcome and guided tour they get the
  first time they sign in. Watching it doesn't use up theirs. Inside any
  preview, the ⓘ button in the corner plays the tour again.

The tour shows their real videos, calendar, content plan and so on. Where a
page has nothing on it yet, the tour card shows a small example of what
will be there. If a client has no login yet, the corner says so and links
to **Logins** to create one.

The client's calendar shows their shoot days, every posting day and any
bookings attached to them, the same as the client's **Calendar** tab. Once
a video is marked posted, it shows on the day it actually went out, even
if it never had a planned date. If one sits on the wrong day, open the
video and change **Posted on**.

## Sales: from the first call to a yes

It's all on the lead's page, **Steps** tab, in the box at the top.

### On the call
1. Press **Start discovery call**. The script shows one part at a time,
   with their name already in it and a timer.
2. Type what they say in the boxes. It saves by itself, even if the
   internet drops for a minute. Closed it by mistake? Press the button
   again and carry on.
3. At the end tick the five "are they a good fit" boxes. 5 = good fit.
   4 = the CEO decides. 3 or less = not yet.

**Start formal meeting** works the same way, with buttons for the
worries people bring up. Nothing pops up over the script on a call.

### The recording
If Fathom is switched on, the recording lands on the lead by itself. If
the CRM isn't sure who it was, it asks the CEO (**Prospects → Recorded
calls**). No Fathom? Press **Paste a call summary**.

### Draft the proposal
Press **Draft proposal**. It writes one from what they said: three
packages, the one we'd pick and why, and three video ideas. Under it:
- **To decide**: anything about price or a special deal. It never adds
  or removes these for you.
- **Still to ask**: what the call didn't answer.
- **Where each part came from**: their exact words. Anything they didn't
  say is left out. An idea of ours says "Our idea".

Prices always come from your template. Check the draft before it goes.

### The CEO's approval
Nobody else can create the client's link until the CEO presses
**Approve** on the deal. If the draft is changed after that, it needs
approving again. A version the client can already see can't be changed:
make a new version. When the CEO creates a link, that is the approval.

### Follow-ups
**Prospects → Follow-ups** lists everyone with a proposal who hasn't
said yes: when to message (day 1, 3, 7 and 14), if they've opened it,
and the message ready to send.

### See how it went
After a recorded call, press **See how it went**: one thing done well,
one to do next time, how much you talked, and what was missed. Only the
person on the call and the CEO can see it.

### Change the scripts
**System → Call scripts**. CEO only.

### Switching on Fathom (one time)
The CEO sees the steps on **Prospects → Recorded calls**. The secret goes
in Vercel as `FATHOM_WEBHOOK_SECRET`, never in a chat.

---

## From paid to posted: every client gets the same start

Needs database update **0093** and the "welcome words". Every client runs
through the same steps, so nothing depends on somebody remembering.

### What we need from the client (their app → What we need)
- One page, about 10 minutes. It saves as they go, and only asks for what
  their package needs (ads clients are asked for ad account access).
- **Logins** are locked away in Passwords the moment they're saved. Nobody
  is asked to send one by message.
- The client's **Steps** tab shows what's missing. **Draft the reminder**
  writes the message for you to check and send.
- On a call with them? **Fill it in with them** does the same for you.

### The kick-off call (Steps → Start the kick-off)
Eight parts, 30 minutes. What you agree goes into the empty places of their
content plan: the goal, who it's for, content types and the mix, dates,
accounts they like. It never changes anything already written.

### Shoot pack (Steps, or the shoot alert)
One page for the day: address with a map, phone numbers, what never to
show, the shot list and script for each video, who's allowed to be on
camera, and the kit list. Works on a phone. Tick videos as you film them.
Anyone under 18 needs a parent or guardian's name.

### Editor pack (on every video → Open editor pack)
Footage, script, style guide, brand colours, music, sizes, the deadline,
three approved videos to match and what this client asked to change
lately. If something's missing it says **what** and **who to ask**.

### The second look
Someone who didn't make the video watches it through and ticks four things
before it can be approved. The person who added it can't check their own
(the CEO can, if they're on their own). A new version needs a new look.

### Same person or shoot too often
The Dashboard tab warns when one person or shoot is in 3 videos in a row.
The CEO changes the number in **System → Checklists**.

### Promised against delivered
"11 of 16 videos this month." The team and the client see the same number,
counted from what's ticked as posted.

### Something's happening now
The client presses one button in their app. The client lead is told at
once, has an hour to reply, and gives a clear yes or no the same day. A yes
makes the video, puts it first in the queue and tells the videographer.

### Handing over their app, posting and ads
Ready-made checklists: before you hand over the app, the 10-minute
walkthrough, before and after posting, and before any ads go live. The CEO
changes the words in **System → Checklists**.

---

## Happy clients (System → Happy clients, and each client's Steps)
Needs database update **0095** and the "happy clients words". Everything here is on the client's **Steps** tab, with everyone together on **System → Happy clients**, worst first.

- **How happy they are.** Ask "out of 10, how happy are you with us?" at day 14, day 30 and every monthly meeting, and press **Add a score**. The CEO and the client's team see the scores; the client never does.
- **Early warnings.** The CRM tells the client lead and the CEO, with the reason in plain words, when: a score is 6 or lower, or drops by 2; two of our messages go unanswered; they haven't opened their app for 3 weeks; we're behind on the videos we promised; a payment is late; or a message sounds unhappy. A phone's lock screen only ever says "a client needs you".
- **Put this right.** A warning starts a 7-step rescue plan, done in order: call today, say what we got wrong, agree one fix within 3 working days, tell the CEO in three lines, check it's fixed, ask for the score again after a week, and write down what we'll change. The CEO is only asked to call for a refund, someone thinking of leaving, or a client who's still unhappy after the fix. Late payments show as a warning but don't start a plan.
- **Month-end report.** On the first working day after a client's month ends, their report drafts itself (from the same numbers as Performance). It says honestly what was promised, what was posted, and whether views went down. The client lead checks it, writes three lines and sends it. It can't be sent until someone has pressed **I've checked it**.
- **Monthly meeting.** **Run the monthly meeting** goes through 7 parts in 30 minutes, with the right numbers on screen for each. Everything agreed needs a person and a date, and goes onto their list. Then **Send them what we agreed**.
- **Reviews.** Every client gets the same ask after 60 days, happy or not, with one reminder a week later. If they're unhappy, it waits until the rescue plan is finished, then still asks. The CRM won't let a review message offer anything or ask for 5 stars, because Google removes reviews for that.
- **Referrals.** **Copy their link** gives a client their own enquiry link; anyone who uses it arrives with that client's name on them. The CRM reminds the lead to thank them when a call is booked and again when they join. A thank-you gift for referrals is optional (System → Happy clients, CEO only).
- **Their story so far.** One page for the renewal chat, 3 weeks before the first 3 months end. They can only read it once you press **Share it with them**.
- **Case study.** Drafted from their real numbers. Nobody sees it until the client says yes in writing (in their app, or a message you paste in). Then the CEO or operations can put it on the enquiry page. If they change their mind it comes off straight away.

---

## Extra services: calling a client's leads, websites and apps
Needs database update **0096** and the "extra services words". Switch these on under **Steps → Change → What they have with us**. Each one adds its own steps to that client only.

**Website** and **App or CRM** add the build steps, using the Builder. If a client already had one when this arrived, nothing shows as late: press **Start these steps** if you want them.

**Sales team** means our people call the client's leads and sign them up.

1. **Is this client right for it?** On the client's **Sales** tab, answer the six questions. All six have to be a yes, with at least 20 leads a month. Then the CEO fills in **What they've agreed** (our share, what counts, when we're paid) and says yes. It can't be switched on before that.
2. **Set-up, about 2 weeks.** The Sales tab shows what's left: the offer sheet, the script, who calls and who covers, the hours and number, 5 practice calls, a test lead, and the client listening to 2 practice calls. The client approves the offer and the calls in their app, under **Your sales**. Change the offer later and they're asked again.
3. **Only people who've passed the 14 days of sales training** can be picked to call.
4. **Start calling.** The CEO or an operations manager presses it once everything is ticked.

**Calls to make** is in the menu only for people who call. New leads come first, with a phone alert: call within 5 minutes in our hours. If nobody has called after 10 minutes, whoever covers is told. Tap a lead to see what they asked, the script with their name in it, and what's been tried. Then tap what happened: **No answer, Call back, Booked, Joined** or **Not for them**. The next follow-up sets itself: a message straight away, then days 1, 2, 4, 7, 10 and 14, then once a month. **They asked us to stop** closes it for good. The CRM never sends anything itself: you send each message from the business number and press **I've sent it**.

**Weekly update.** The numbers fill themselves in on the Sales tab. Write one or two honest lines and press **Send it to the client**.

**What we're owed (CEO only).** Worked out from what they've agreed. It counts sales from leads that came from us. Anyone who was already their customer never counts. You can say a sale does or doesn't count, with a reason, mark a refund, and press **They've paid us**. The totals for every client are on Finance.

Sales people see the leads of the clients they call for, and nothing else about those clients. A test lead (name it "Test") is never counted.

---

## The Business (CEO only)

One page for running the business. Nobody else can open it.

- **Now:** your plan for the quarter, and the one thing to fix. It goes down a list of 8 and stops at the first real problem. "How this was picked" shows the list, what it couldn't check yet, and the numbers you can change.
- **Decisions:** what your team needs from you, with their suggestion and when they need it. Answer Yes, No or Talk to me. A No needs a reason.
- **Numbers:** the 8 numbers for this month and the last 3. A star means there are too few to tell yet. Mark who turned up to calls here, and put in what you spent on getting clients.
- **Worth it?** What each client pays, what they cost and the hours they take. Put the costs in once and it does the rest. It never guesses: blank means something is missing.
- **My week:** your weekly jobs, and where your hours went.
- **Next size:** what has to be true for 2 months before you grow, and hiring. When you finish hiring, everyone's details are deleted.

**For the team:** "Ask the CEO" is on your dashboard and on each client's Steps tab. Only the CEO decides prices, partnerships, refunds, ending a client, hiring and moving someone up a level.

**Hours:** when a video is approved or a shoot is done, your dashboard asks how long it took. For calls and planning, use "Add time you spent" on the client's Steps tab.

## Talk to the CRM (CEO only)

The round microphone button is on every page. Press it, say what's changed, and check the list.

1. Press **Speak**, or type. The words show as you talk, and you can fix them.
2. Press **See the changes**. Each line shows what it is now and what it will be.
3. If a line has buttons, it could mean two things. Pick one. "Next Friday" said on a Thursday asks which Friday.
4. Say more if it's not right: "Actually make it Friday". Or untick a line.
5. Press **Confirm**. All of it is saved, or none of it.

**What it can change:** shoots, calls and meetings, video dates, names, notes and order, marking a video as posted, client steps, to-dos, lead follow-ups and stages, and notes. You can also ask "What's late?" or "What's on next week?"

**What it never does:** delete a client, video or file, change anything about money or passwords, or send a message. When a client's dates move, it gets a message ready for you to send.

**It warns you** when a change clashes with something, falls on a day off, or makes a video late. If a video should move too, it offers that as its own line, switched off until you tick it.

**Undo** works for 24 hours, under **What I've changed before**. If something has been changed again since, it says so and leaves it alone.

**The microphone:** listening is done by your browser. Chrome and Safari may send the sound to Google or Apple to turn it into words. The CRM only keeps the words. If the Speak button isn't there (Firefox, or the app opened from an iPhone's Home Screen), use the microphone on your phone's keyboard.

It needs `ANTHROPIC_API_KEY` in Vercel. The cost shows on Finance as "Talk to the CRM".

## Notifications on your phone

Everything in the bell can reach your phone or computer, even when the
app is closed. It's free.

### Switching on (everyone does this once on each device)
- **Android or computer:** press **Switch on notifications** on your
  front page, or open the bell → **Get these on your phone**.
- **iPhone:** the app has to be on the Home Screen first. The card shows
  how. Then open it from the new icon and press the button there.
- Press **Send me a test** to check.
- Pressed "Don't allow" by mistake? The same page shows how to undo it.

### What you get
Choose for each thing: **phone, then email if you don't look within an
hour**, phone only, email only, or just the bell. Quiet hours start at
9pm and end at 8am; what came in overnight arrives together.
- Several of the same kind become one: "3 videos need checking".
- Opening one clears it on your other devices. An iPhone clears the next
  time you open the app: Apple doesn't let us do it sooner.
- The lock screen never shows a price, a complaint, a note or what
  somebody wrote. A shoot shows its time and address to the videographer.
- Clients choose from five things and never get more than 2 a day.
- Signing out stops that phone.

### For the CEO: Notifications → Everyone
- **Is it working?** Both lines should be green. If not, it says what to
  click in Supabase.
- **New website enquiries:** who they go to, and the backup. The first
  person gets it at once, a reminder after 10 minutes, and then the
  backup is told. Whoever gets it is put on the lead so they can open it.
  You hear if nobody has replied in one working hour.
- **Urgent ones can come through quiet hours:** off to start with.
- **Who's switched on:** how many devices, and the last one that arrived.

---

## Sales training (Your Journey → Sales training)

For anyone on the **Sales** path, and the CEO.

### For the CEO
1. **Your Journey → Team journeys**: put them on the Sales path.
2. **Sales training → Scoreboard**: pick them under **Start someone's 14
   days** and press **Start**.
3. Day 6 needs three real calls to listen to. Open day 6, press **Edit
   this day** and add their links as buttons.
4. Each day can open the training video at the right moment. Press **Edit
   this day** and type the moment, like 12:30.

Already good at sales? Skip the days: set **Leads they can have** to the
step they're at.

### For the person training
It opens at **Your next lesson**. Each day says what to watch, learn and
practise, and when it's done. Days go in order.
- **Learn the script**: more words disappear each time. Say it 5 times in
  a row from memory. One mistake starts the count again.
- **Worries**: it deals one, you answer, then you see ours next to yours.
- **Practice**: call a client played by a computer, typing or talking
  (Talk works in Chrome, Edge and Safari). It never knows our prices.
- **Tests** are day 7 and day 14. A pass is 8 out of 10, and day 14 needs
  two. Leaving a test half way doesn't restart it. After three tries the
  CEO decides.

### Real leads
- Nobody in training can be put on a real lead. The CRM says why if you
  try. For day 12, add a made-up lead with a name starting "Practice":
  those are allowed and never counted.
- After passing, older and "not yet" leads come first (at least 14 days
  old). From step 2 they can have new ones. The CEO moves people up.
- People who aren't in the training aren't affected.

### The score
Practice and real calls use the same 10 points. A point only counts if
there's a line in the call that shows it. For a real call, press **See how
it went** on the lead, then the CEO checks it on the **Scoreboard**.
Only checked scores count. People see their own; the CEO sees everyone's.

### The scoreboard
Counted from what's in the CRM: leads given, reached, booked, turned up,
good fit, proposals, closed, still here after 90 days, and how fast the
first reply goes. If someone averages under 7 for two weeks it says so.

### The huddle
**Huddle** is the page for the 15 minutes each morning: today's part of
the script, who practises, yesterday's numbers and today's calls.

---

## Proposals and payment (Prospects)

A proposal is a link you send a prospect. It opens as an animated slideshow in the CRM's own style.

**What the client sees:**
1. **The packages:** Essentials, Growth (shown first) and Accelerator, as pictures with no prices.
2. **One page per part, in order**, each showing the visuals first and the price breakdown at the bottom:
   - High Quality Visuals;
   - Strategy and planning;
   - Shoots;
   - Edits;
   - Social media management;
   - Ad Campaigns (Meta, TikTok, Google, posters and leaflets);
   - Influencer Marketing.

   They can add extras (an extra shoot hour, a full day, more videos and so on), and the total updates as they go.
3. **The summary:**
   - three big tabs;
   - Monthly, or 3 months upfront at 15% off;
   - the total;
   - **Let's go**;
   - the **View the contract** link, with an arrow pointing to it.
4. **Let's go:**
   - they type their email (already filled in if you have it);
   - the CRM saves their acceptance of the contract and emails them the proposal, contract and invoice;
   - they choose **card** (Stripe) or **cash**.

They have to go through every page before **Let's go** works. Ad spend and printing are never in our price: the ad pages show a *suggested* budget that they pay directly.

**Making one (CEO, operations and sales):**
1. **Prospects → Proposals → + New proposal.** Choose a new business or an existing client, add the contact name and email if you have them, and pick a template.
2. **Edit anything**, on the left:
   - every heading and line;
   - the Cloudinary links for pictures and videos (empty ones show a placeholder);
   - the hours and prices in each package;
   - the extras;
   - the suggested ad budgets;
   - the hourly rate (£35);
   - the 3-month discount (15%);
   - the contract;
   - the message.
3. **Preview** shows exactly what they'll see. Nothing in a preview is tracked.
4. **Save as template** keeps this setup to start future proposals from.
5. On the deal page, **Create link / Copy link** copies the link. **Copy message** copies the ready-written email, with the link in it, to send from your Advatar email.

**Changing the offer:** on the deal page, **New version from this** copies the current version so you can edit it and send the new link. The old link then says "This proposal has been updated" and points to the new one. The client goes through every page again.

**What you'll see on the deal:**
- whether they opened it, and how many times;
- whether they read it all;
- which packages they looked at, and for how long;
- time on each page, with the longest highlighted;
- which breakdowns they read and which extras they ticked;
- whether they opened the contract;
- how far they got: Let's go, email, card or cash.

You're notified when they open it, finish it, accept it and pay.

**When they pay:**
- **Card:** Stripe confirms the payment, and the CRM then:
  - marks it paid;
  - makes them a client, with a paid invoice and their billing (monthly);
  - creates their login and emails it to them;
  - puts them under **Needs a team** on Prospects for the CEO to assign.

  Monthly card payments carry on automatically.
- **Cash:** the client is told to pay cash before you start. Once you have it, press **Cash received** on the deal, and they're set up the same way. Note later monthly cash payments there too.
- **Existing clients** on a new deal are updated. No second client or login is made.
- **Get login details** on the deal makes a fresh temporary password to hand over, if their email didn't arrive.

### Switching on card payments (Stripe, one-time setup)
1. In Stripe, go to **Developers → API keys → Create restricted key**. Give it:
   - **Write:** Checkout Sessions, Products, Prices and Customers.
   - **Read:** Subscriptions and Invoices.

   Copy the key (it starts `rk_live_`).
2. In Stripe, go to **Developers → Webhooks → Add endpoint**:
   - URL: `https://<your-site>/api/stripe/webhook`
   - Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded` and `invoice.paid`.

   Copy the **signing secret** (it starts `whsec_`).
3. In Vercel, go to **Settings → Environment Variables**, add `STRIPE_CHECKOUT_KEY` (the `rk_` key) and `STRIPE_WEBHOOK_SECRET` (the `whsec_` secret), then redeploy.

Until this is done, clients only see the cash option, and the deal page says so.

The contract, invoice and login emails need email set up: `RESEND_API_KEY` and `EMAIL_FROM`, the same as for notifications. Without it, everything else still works. The deal page tells you to send the contract and invoice links yourself, and **Get login details** gives you their password to hand over.

The 3 months upfront option is a one-off Stripe payment. After the 3 months, set up their monthly billing (or a new proposal) as you agree with them.


### A proposal with no "Let's go" (packages only)
In a proposal's **Basics**, untick **Let them accept and pay at the end**.
The client still goes through every page and sees the packages and the
total, but there's no "Let's go", contract or payment at the end; instead
they see a short note (editable, e.g. "Questions, or ready to go ahead?
Just reply to our email..."). Use it when you'll set the agreement up
separately. Tick it again any time before they accept and the same link
shows "Let's go". The deal page marks these as "Packages only".

### Websites in a proposal
Every new proposal has a **Website** page, offered on every package as an
optional add-on. The client adds what they want on that page:

- **Website design & build (up to 5 pages)**: £1,200, one-off
- **Extra page**: £150 each, one-off
- **Online shop (up to 20 products)**: £800, one-off
- **Hosting, security & updates**: £45 a month
- **Website changes each month**: by the hour, monthly

One-off prices are paid once, with the first payment, and the 3-months
upfront discount never applies to them. The summary, agreement, invoice,
email and card payment all show the one-off separately ("£3,500 today,
then £2,150 a month"). Nothing about the website is charged unless they
add it.

Every price and line is editable in the proposal editor. Each line and extra
now has **When**: Monthly or One-off. A priced page can be ticked **Offer on
every package as an add-on**. Proposals and templates made before this have
a **+ Add the Website page** button under the list of pages.

### Editing: hours, with the videos to expect
New proposals price editing as hours, not "2 hours a video": e.g. Growth is
**16 hrs of editing, expect 20–25 videos a month** (Essentials 8 hrs,
10–13 videos; Accelerator 24 hrs, 30–38 videos). The price is the same as
before. The package card shows "20–25 videos a month", and the breakdown
shows "16 hrs × £40" with "Expect 20–25 videos a month" under it. The
agreement, invoice and email say the same.

In the editor, every line has an **Expect** box under each package's
amount: type what the client can expect (or leave it empty). Older
proposals and templates still priced per video have a **Switch "…" to
editing hours** button under the lines on that page: it keeps the price
and fills in the videos to expect.

### Videos and pictures open full screen
On the proposal, clicking a video opens it full screen with sound and
controls, at its own shape, not cropped. Pictures open the same way.
Close with ✕, Esc or by clicking outside it.

### One package
If a proposal offers just one package, the first page says "Your plan to
grow" instead of "Choose how you want to grow", and the package has no
"Most popular" tag. Headings you've typed yourself are always kept.

### Discounts: set the final price
In the editor's **Packages**, each package has **Final price a month**.
Leave it empty for no discount. Type the price you agreed (e.g. 1,800 on a
£2,105 package) and the editor shows "14.5% off £2,105". The client sees a
"14.5% off" badge on that package, and the summary shows the price crossed
out, "Your discount 14.5% off −£305" and their price. If they add extras,
the same % comes off those. One-off website prices are never discounted.
A final price higher than the normal price is ignored.

### First month tester
In **Basics**, tick **First month tester**. Then set the price for their
first month in **Packages → First month price (tester)** (e.g. £1,800 on a
£2,105 package). The client sees:
- "1st month 14.5% off" on the package
- on the last page: "Your first month £1,800", "From month 2 £2,105/mo",
  and a "First month tester" box with what they save and your note
- the total: "£1,800, your first month. Then £2,105 a month from month 2."

3 months upfront isn't offered for a tester. By card, they pay the first
month today and the normal monthly payment starts automatically a month
later. The agreement, invoice, email and their billing notes all say the
same. A commission partnership still applies to both prices.

### Suggested ad spend
In **Basics**, tick **Show the suggested ad spend a month at the end**,
type the amount for each package and a note. It shows as its own box above
the total ("Suggested ad spend £300/mo, paid by you directly to the
platforms, not part of our price"), and in the agreement, invoice and
email. It's never added to your price. When this is on, it replaces the
budget set on the ads page. Put 0 to hide it for a package.

Untick it to show no ad spend at the end at all (last page, agreement,
invoice and email), even if the ads pages have a budget. The ads pages
still show their own budget; to hide that too, untick "Show a suggested
budget" on that page.

### Commission partnership
In **Basics**, tick **Offer a commission deal**. Set:
- **% off the monthly price**: e.g. 30 (comes off after any discount)
- **% of each sale from our direct leads**: e.g. 50
- a note (how sales are tracked and invoiced)

The summary shows "Commission partnership 30% off −£540" and "In return,
we take 50% of each sale from the leads we bring you directly." The
agreement, invoice, confirmation email and the client's billing notes all
include the discount and the commission terms. The card payment charges the
reduced price; you invoice the commission yourself each month.
## The VSL page (app.advatar.co.uk/enquire)

The video version of the enquiry page. From top to bottom:
1. Title, subheading and video.
2. Your proof line, under the video.
3. The same enquiry form as the plain form page, app.advatar.co.uk/form.
4. A strip of client logos.
5. Case studies and testimonials, each with a button back to the form.
6. "What will happen next?", "Who we are" and "View more of our work", each linking to the main website.
7. A last button back to the form.

Enquiries from it land on the Leads board as **Website enquiry (VSL page)**.

**Editing it:**
1. Sign in to the CRM as the CEO or operations, then open the page. An **Edit page** bar appears at the top.
2. Every heading and paragraph becomes a box to type in. The button texts and links are editable too.
3. **Video and case study media:** paste a Cloudinary or Google Drive link. Video and image links both work. For Drive, use the file's own share link (Share → Copy link) and set it to "Anyone with the link".
4. **Logos:** press **Upload logos** and choose any number at once. Each one is turned into the same light shape at the same height, so the strip looks even whatever the original looked like. Transparent PNGs come out best. Name them, move them left or right, or remove them.
5. **Case studies and testimonials:** add, edit, move up or down, or remove them. Each one can have as many photos, videos and links as you like:
   - **+ Add a video or photo**: a Cloudinary or Google Drive link, or a YouTube video. Several show as a gallery visitors swipe through, with arrows.
   - **+ Add a link**: an Instagram, TikTok, YouTube or Facebook page or post, or a website. Each shows as a button with the platform's icon under the text. Give it your own words (e.g. "@theirbrand on Instagram"), or leave the box empty to show the platform's name.
   - **Formatting:** the page title, the subheading, each case study's story, title and "who said it" line, and the text in the three link sections have **B**, *I*, U and **Highlight** buttons. Ctrl/⌘ + B, I or U work too.
   - **Highlight** turns the selected words the brand's orange. Put the cursor inside a highlight and press it again to take it off.
   - **The page title** sizes itself to fit on two lines on a computer, as large as it can (up to 64px). A phone only fits about 25 characters a line at headline size, so there's a **title on phones** box. This is the one people coming from Instagram see. Up to about 50 characters shows on two lines. While editing, a note under it says live whether it fits two lines on an iPhone, and at what size. Left empty, phones get the full title shrunk to fit two lines (small for a long title). The subheading goes on one line on a phone when it can still be read (12px or more).
   - **The main video** plays by itself, muted (phones only allow that), with a **Tap to turn on sound** button that restarts it with sound. For the best result, use a Cloudinary link. Google Drive videos also play in the page's own player when Google allows it; very large Drive files fall back to Google's player, which can't autoplay.
   - **Photos and videos** show at their own shape, with no black bars. A case study's gallery shows one at a time: swipe, or use the arrows or dots. On a phone a horizontal one spans the card's full width, and a vertical one sits beside the text.
   - **Cloudinary videos** are played from Cloudinary's re-encoded copy, which keeps them centred on iPhones (videos edited on a phone can carry hidden framing that iPhones obey). If Cloudinary can't make the copy, the file as uploaded plays instead. Saving the page gets the copies ready. For a Google Drive file, choose whether it's a video or a photo under its link.
   - **Case study text:** lines starting with "-" show as a list with orange ticks and their figures in bold, and "Info:" at the start of a paragraph is bold. A long story is folded with **Read more**.
6. Press **Save changes**. Nothing changes for visitors until you do.

## Website enquiries (Prospects → Enquiries)

Every form sent from app.advatar.co.uk/enquire (the VSL page) or /form (the plain form) does three things:
1. **Notifies you (the CEO)** with a big pop-up as soon as you're in the app, or the next time you log in. It's also in the bell, and you get an email if email is set up.
2. **Opens the enquiry when you click.** Clicking the pop-up or the bell takes you to **Prospects → Enquiries**, scrolled to that enquiry and outlined.
3. **Shows the enquiry there:** where it came from (enquiry page or VSL page), when, their name, phone and email, and their answers. Each one has:
   - **Call**, **WhatsApp** and **Email** buttons;
   - **Mark as contacted**, so it stops counting as new;
   - **Make a proposal**, which starts one filled in with their business, name and email;
   - **Open the lead**.

The number on the Enquiries tab is how many haven't been contacted yet. Enquiries are still leads on the Leads board too.

## Checking the database is up to date (CEO)

One file checks every update at once: `supabase/migrations/CHECK_EVERYTHING.sql`.
In Supabase, open the **SQL editor**, paste all of it and press **Run**. It only
reads: it changes nothing, and you can run it as often as you like.

- It lists only what still needs doing, and what to do about it.
- The last line, **ALL**, says how many updates are in and how many checks say OK.

---

## Opening the app, messages and "last opened"

- **While a page loads** the screen goes soft and a ring turns around the
  Advatar logo. Quick pages don't show it. Opening the app or tapping a phone
  alert shows the logo straight away. That starts from the second time you
  open it on each phone. The iPhone's own start picture may only change if
  you remove the app from the Home Screen and add it again. If you do,
  switch your phone alerts on again afterwards.
- **Messages on a phone:** press a name and their chat takes over the screen,
  with who it is and who can read it at the top. **All names** (or the arrow)
  goes back.
- **See their CRM is look-only.** Nothing can be sent or changed in there, and
  private one-to-one messages don't show. Close it to use your own login.
- **Logins → last opened** is the last time they opened the app themselves.
  Looking at their CRM never counts. Needs database update **0101**. "No visit
  seen yet" means we haven't seen them open it since we started keeping count.

## Notification pop-ups

Every new notification, for everyone (enquiries, uploads, client feedback and approvals, tasks, proposals and so on), opens as a **big pop-up in the middle of the screen** with the page dimmed behind it:
- **What it shows:** a coloured icon and label for the kind of notification, the title in large text and the details.
- **Open:** the big button takes you straight to it and marks it read.
- **Later** (or ×, or Esc) leaves it unread in the bell.
- **Several waiting:** they come one at a time ("1 of 3") with **Next**, and **Dismiss all**.
- **It stays until you choose.** If the tab is in the background, its title flashes until you look.
- **Each one pops up once per device:** when it arrives, or the next time you log in (anything from the last 3 days). After that it's in the bell.
- **A client's first login is quiet:** clients never get pop-ups about anything from before they first logged in (for example videos shared while their login was being set up). Those wait in the bell. From their first login on, anything new pops up as normal.

## Website & CRM Builder (Builder)

Websites and CRMs for clients, made from free top-quality templates. **CEO only**: nobody else sees the Builder tab or the builds (the database blocks them too). Needs migration **0075**.

**Templates tab:** the gallery. Ten to start with, each one's licence checked (all MIT, so building paid client work on them is allowed):
- websites: AstroWind, Bigspring, Simple landing page, Personal brand, Content & blog, Online shop;
- website + logins: Website + client login with payments, Website + dashboard;
- CRMs: Atomic CRM, Custom CRM foundation.

Each card says what it's best for and its main features, with **See the demo** (or **See it on GitHub** when there's no demo) and **Use this**. A template with a licence that doesn't allow client work can't be added.

**Starting a build (New build):**
1. Say what you're building: **Website**, **CRM** or **Website + CRM**. Only templates that suit it are shown.
2. Pick a template. For Website + CRM, pick a website template and a CRM template, or one template that has both.
3. Pick the client (or "No client yet") and name the build. The client's name, email, phone and brand kit (colours, fonts, logo, tone of voice) fill the brief for you.

**The brief:** preset boxes in sections: the business, the website, look and feel, the CRM, contact details and domain, being found on Google, plus **Changes to the template** in your own words. The boxes marked **Needed** must be filled. It saves itself a moment after you stop typing.

**What else do you need to know?** The builder (Claude Opus 5.5) reads the brief and the template and asks only what's still missing to build something excellent, e.g. "Do they have a privacy policy we can use?", each with why it matters. Answer by tapping a choice or typing. You also get a short summary of what will be built and how ready the brief is (e.g. "72% ready"). **Check again** after changes; answered questions are kept. Its cost shows in Finance → AI spend as "Website & CRM Builder".

**Statuses:** Brief in progress → Questions to answer → **Ready to build** (every needed box filled and every question answered). Emptying a needed box takes it back.

**Build it** (needs migration **0076** and the accounts in **Setup**): when the brief says Ready to build, press **Build it**. For each part (the website, and the CRM if it's a separate template) the CRM:
1. makes a **private code store** on GitHub (e.g. bright-smiles-clinic-site);
2. makes **its own database** on Supabase, if the template needs one (CRMs and sites with logins). It's never the Advatar CRM's database;
3. makes a **Vercel site** linked to the code, with the database settings in it;
4. starts **the AI builder** (Claude, on Anthropic's Managed Agents), which copies the template in, builds the brief, checks its own work against a checklist and saves it. Usually 10–30 minutes;
5. runs the AI's database changes on the client's database;
6. waits for Vercel to make the **preview**.

You see each step tick off, what the AI is saying, the time so far and the AI cost so far. You can leave the page: it carries on from where it was when you come back. **Stop** stops it; **Try again** carries on.

**If it stops:** it says why in plain words. If the AI's code didn't build on Vercel or a database change failed, **Try again** sends the AI back with the error to fix, on the same work. If it reached the spending cap, raise it in Setup and press Try again.

**Preview:** shows inside the page, with **Computer** / **Phone** sizes and **Open in a new tab**. Nothing is live yet.

**Publish (put it live):** makes the preview the live site (its address is shown, e.g. bright-smiles-clinic-site.vercel.app). Status becomes **Live**.

**Their own web address:** under the live site, type the domain (e.g. www.example.co.uk) and press **Add**. It shows the exact DNS record to add where the domain was bought (GoDaddy, 123-reg…). Press **Check again** once it's added (it can take up to an hour); when it says Working, the live address becomes their domain.

**Changing it by typing (Ask for a change):** under the preview, type what you'd like, as you'd tell a designer ("Make the main button green", "Add a WhatsApp button to every page"), or tap an example, then **Ask for this change**. The AI makes just that change on top of the latest version and a new preview appears, usually within a few minutes. It knows the earlier changes and the brief. One change at a time works best.
- **Undo this change** goes straight back to the previous version (no waiting: every version keeps its preview).
- **Publish this version** puts it live. Nothing you ask for goes live until you press it.
- **Changes and versions** lists every change (what you asked, what the AI did, when, its AI cost), each with **See it** and **Go back to this version**, and every publish. On an older publish, **Put this version back live** restores that version as the live site (as a new version, so nothing is lost).
- Database changes (CRMs) happen when the change is made and can't be undone by Undo.
- If a change goes wrong, the live site isn't affected; it says why, with **Try again**.

**The build instruction** is still under "See the build instruction" with **Copy it**. For a ready-to-paste Claude Code prompt with the connection built in, use **Build it with Claude Code** (below).

**A built site can't be deleted** from the CRM (its code and hosting exist on GitHub and Vercel). Archive it instead.

### Building it yourself with Claude Code (manual)
Needs migration **0078**. No Setup is needed: it works with your own GitHub, Vercel and Supabase logins. Once the brief's needed boxes are filled, the Build section shows two ways: **Build it with Claude Code** (this) and **Build it automatically** (above). Press **Build it with Claude Code** and each part (the website, and the CRM if separate) gets a numbered checklist. Tick each step off as you go; the page remembers where you are.
1. **Make its code store on GitHub:** the name to use (with Copy) and **Open GitHub**. Private, no README.
2. **Start a new Claude Code chat with it:** **Open Claude Code**, pick the new repository.
3. **Paste the build prompt:** **Copy the prompt** and paste it in. It has the whole brief, the template, and the Advatar connection (visitor tracker, leads, heartbeat). It never contains the secret key. Answer anything Claude Code asks.
4. **Merge its work:** it gives you a pull request link; press Merge.
5. **Make its database on Supabase** (CRMs only): new project, then run the **PASTE** SQL Claude Code gave you, then its **VERIFY** SQL (every line OK).
6. **Put it online with Vercel:** import the repository and add the settings shown in the table, each with Copy. **Make the key** shows the site's private key **once**: paste it into Vercel straight away (if lost, make a new one). For a CRM, the Supabase settings say where in Supabase to find each value.
7. **Link it back here:** paste the **hand-back block** Claude Code prints at the end (it fills in the code store), add the live address from Vercel, and press **Save and check the connection**.

**Connection to the Advatar CRM** (under the live site, **Check connection** any time):
- **Online:** the site answers.
- **Visitor tracker:** the tracker tag is on the site, and it has reported in from a visit (when, and from which address).
- **Leads connection:** the CRM asks the site to say hello with its key (its `/api/advatar/ping`). If it fails it says exactly what to fix (usually the key in Vercel, then redeploy).

When every part is linked the build becomes **Live**.

**Ask for a change** (Claude Code version): type the change, press **Make the prompt**, then **Copy the prompt** into Claude Code in that site's repository. It includes the earlier changes and the rules that keep the connection working. When it's live, paste its "WHAT CHANGED" line (optional) and press **Done: it's live** (or **Not doing it**). **Changes made** keeps the history.

**Client's portal:** **Show a button to this website/CRM on the client's portal** (on by default) gives the client a card on their portal home that opens it in a new tab. With migration **0079** there's a second switch, **Also show this month's visitors and leads on that card** (off by default): the card then says e.g. "312 visitors · 9 leads this month". Nothing else about the site is shown to them.

**Leads, key and settings:** lead count, **Tell me about each new lead**, the Vercel settings again (with **Make a new key**), and changing the live address or code store. For a CRM there's also **Link to one lead in their CRM** (e.g. `https://their-crm.vercel.app/leads/{external_id}`); Claude Code gives it as `lead_url` in the hand-back block, so pasting the block fills it in. It adds **View in their CRM** to each lead on the client's Website → Leads.

A build made with Claude Code can be deleted from here (it only removes it from the CRM; nothing on GitHub or Vercel is touched). Archiving and bringing back keeps it Live.

### A website + CRM in one app, with logins (e.g. an online school)
Needs migration **0085**. For a client whose website and CRM are one app where
different people log in and see different things: the owner, managers,
teachers, students, parents. Built with Claude Code only, one step at a time.

1. **Builder → New build → Website + CRM in one app.** Pick a blueprint:
   **Online school**, **Online Quran school** (adds the memorisation tracker
   by surah, ayah and juz, tajweed notes, Arabic right-to-left with a Quran
   font, certificates) or **Start blank**. Then the client (needed: its
   numbers and leads go to them).
2. **The brief** is filled from the client's details and brand kit first,
   then the blueprint fills the rest of the empty boxes. Nothing typed is
   ever replaced. It has:
   - **What the app does:** the features, whether anyone is under 18, time
     zones, safeguarding and privacy (parental consent, teachers never see a
     family's contact details, DBS records, UK GDPR), and the **business
     numbers** it should send Advatar each day.
   - **Logins and roles:** a table, one row per kind of login: who, what
     they see, what they can do, how they get an account. The school
     blueprint starts with CEO (everything, including money), Manager
     (everything except money settings and teacher pay), Teacher (own
     classes and students: attendance, homework, progress), Student (own
     timetable, lessons, homework, progress, payments) and Parent. **+ Add a
     login** and **Remove** change it.
   - **Enquiries and sign-ups:** stages (e.g. New → Trial booked → Trial
     done → Enrolled), what to record, where enquiries come from, reminders.
   - **Fill from the client's record** (any build linked to a client) fills
     only empty boxes from the client record, brand kit, content plan
     (mission, tone, fonts, colours, pillars), the website items of the
     proposal they paid for, and logos/photos in Files. Each filled box
     says where it came from. It never reads passwords.
     **Fill blanks from the blueprint** does the same from the blueprint.
3. **Build it with Claude Code.** The checklist is: make the GitHub code
   store, open Claude Code, then **Check the brief**. The check lists what
   must be fixed (e.g. a missing Parent login when some users are under 18,
   no consent in safeguarding, a login row without "how they get an
   account", business numbers that mention names) and what's worth a look.
   The prompts only appear once it passes.
4. **Nine prompts, one pull request each:** 0 Plan (writes PLAN.md and
   stops for your OK), 1 Foundation (logins, roles, row-level security per
   role, PASTE/VERIFY SQL, a test login per role), 2 Public website, 3 the
   CEO/manager area, 4 the teacher area, 5 the student/parent area,
   6 Payments and emails (Stripe monthly fees, family discounts), 7 the
   Advatar connection (plus a one-off import of existing students and
   enquiries), 8 Final check (role-by-role security, phone, accessibility,
   speed). Each one says what to read first, exactly what to do, what not to
   touch, a tick list, that build and tests must pass, and to give you the
   pull request link. The supabase and Vercel steps sit where they're
   needed. The page highlights the step you're on.
5. **Link it back here:** paste the hand-back block from step 7 or 8. One
   save links it to the client, checks the connection, turns on the
   client's portal button, and it shows on the client's Website tab and
   Performance.

The Advatar connection for an app: the visitor tracker goes on public pages
only (never behind a login); enquiries carry only the adult contact (the
parent, or an adult student), never a child's details; and once a day the
app sends its business numbers (`POST …/api/ingest/v1/metrics`, totals
only: anything that looks like a person's details is refused).

### Linking a site that already exists (Builder → Link an existing site)
For a website or CRM built before, by us or anyone else (e.g. a charity's site). Give it a name, the client, website or CRM, its address, and whether we have its code:
- **On GitHub** (e.g. built with Claude Code): you get the connect steps: open Claude Code with its repository, paste the **connect prompt** (adds the visitor tracker, sends its forms' enquiries to the CRM, and adds any missing Google basics like a sitemap and descriptions, without changing how it looks), merge, then add the two settings in its Vercel project and redeploy. Then **Check connection**. Change prompts work the same as above.
- **On Wix, WordPress, Squarespace, Shopify or Webflow:** you get the one-line tracker tag with Copy, and where to paste it on each of those. Form leads need the code version.

Linked sites show in the Builder list marked "linked", get the same connection check and portal button, and can be renamed, moved to another client or switched to "we have its code" at the top of their page. **Remove from the CRM** removes only the record here; the site and its leads stay.

**The visitor tracker** is one script from the CRM (`/t.js`). It sets no cookies and stores nothing on visitors' devices, so it needs no cookie banner. With migration **0079** it records visits; see **Website visitors** below.

### Builder → Setup (one time)
The accounts the builder uses. Each key goes in **Vercel → the Advatar CRM project → Settings → Environment Variables**, then redeploy. Never paste keys into a chat or email. The Setup tab only shows whether each is there, and **Test the connections** checks each one works.
- **GitHub:** `BUILDER_GITHUB_TOKEN` (a fine-grained token for your GitHub organisation with Administration and Contents set to read and write, on all repositories) and `BUILDER_GITHUB_OWNER` (the organisation's name).
- **Vercel:** `BUILDER_VERCEL_TOKEN` (Vercel → Account Settings → Tokens, scoped to your team) and `BUILDER_VERCEL_TEAM_ID` (Team Settings → General). In Vercel, connect GitHub to the team (Settings → Git) and let it see your organisation. Client sites need a paid Vercel team (the free plan isn't for client work).
- **Anthropic:** `ANTHROPIC_API_KEY` (already there for the Replier). Then press **Set up the AI builder** once (it also sets itself up on the first build). Builds run on Claude Managed Agents, a beta service billed for the AI's work plus the computer's running time.
- **Supabase** (only for CRMs and sites with logins): `BUILDER_SUPABASE_TOKEN` (supabase.com → Account → Access Tokens) and `BUILDER_SUPABASE_ORG_ID` (your organisation's ID from its settings). Optional: `BUILDER_SUPABASE_REGION` (default eu-west-2, London). Each client database may be a paid Supabase project.
- **Spending cap per build:** the most the AI may spend on one build or change (default $15). At the cap it pauses and says so.

The AI's cost per build shows on the build and in Finance → AI spend as "Website & CRM Builder".

**Archive** tucks a build away at the bottom of the list (bring it back any time). **Delete** removes it and its brief.

### Leads from client sites (client page → Website → Leads)
Needs migration **0077**. Every site and CRM the Builder makes gets **its own private key** and sends each enquiry (and, for a CRM, each new lead, status change and sale) to the Advatar CRM. They appear on that client's page under **Website → Leads**. Only the CEO and an operations manager on that client can see them.
- **On Website → Leads:** leads this month (against last month), won this month and the sales total, the conversion rate, where this month's leads came from (Meta ads, Google, the website…), and the list with names, contact details, status and value.
- **Commission:** if the client's proposal has a commission partnership, **Commission this month** shows what's owed: the commission % of sales from leads marked **Advatar**. A lead counts as Advatar's when it came from paid ads, or from a link tagged with "advatar" in utm_source or utm_campaign. So tag Advatar's ad and content links (e.g. utm_source=advatar).
- **On the build page,** under the site: whether leads are **Connected** (and how many so far, with a link to them), **Tell me about each new lead** (a notification for each new one), and **Make a new key** (the old key stops working at once; the site uses the new one from its next publish). Sites built before this update show **Connect leads**.
- New builds connect themselves. Set `NEXT_PUBLIC_SITE_URL` in Vercel (e.g. https://app.advatar.co.uk) so sites know where to send.
- **Privacy:** these are your clients' customers' personal details. Your client agreements should say you receive and store them (a data processing agreement). Only a fingerprint of each key is kept in the CRM, and the raw message each site sends is cleared after 30 days.
- **Pipeline** (migration **0079**): how many leads got to New, Contacted, Booked and Won (and how many were lost), with the % that moved on at each step. **Advatar's leads and the rest** splits this month's leads and sales between Advatar's and everyone else's, with all sales so far.
- **Their own stage names:** a CRM can send its own stage (e.g. "Viewing booked", "Deposit paid"); it shows under the status. **View in their CRM** opens the lead in the client's CRM when its lead link is set (see above); otherwise the lead's number in their system is shown.
- **For developers:** sites send from server code only (a daily `POST {ADVATAR_INGEST_URL}/heartbeat` with the key says the site is alive): `POST {ADVATAR_INGEST_URL}/leads` with `Authorization: Bearer {ADVATAR_CLIENT_KEY}` and JSON `{external_id, name, email, phone, source, utm_source, utm_medium, utm_campaign, page, message, created_at, status, stage, value, extra}` (`extra` is up to 30 short fields of their own, e.g. `{"ring_size": "M"}`, under 4KB; a resend merges them, `null` removes one; where a lead first came from is never overwritten). `POST {ADVATAR_INGEST_URL}/leads/batch` takes `{"leads": [...]}` with up to 100 (the CRMs' nightly 48-hour catch-up uses it; a big batch gives one notification, not one per lead). Status and sales go to `POST {ADVATAR_INGEST_URL}/leads/{external_id}/events` with `{type: "status", status, stage}` (stage alone is fine) or `{type: "sale", value, currency}`. Each site can send up to 120 requests a minute.

### Website visitors (client page → Website → Visitors)
Needs migration **0079**. For every site in the Builder (built, Claude Code or linked) that has the tracker on it. Only the CEO and an operations manager on that client can see it.
- **Pick the site** (when the client has more than one) and the period: **7 days, 28 days, 90 days, This month, Last month**. Each figure is compared with the period just before.
- **Tiles:** visitors, visits (and pages a visit), page views, time on site (only while the page is on screen), **left after one page** (lower is better), **goals reached** (and the % of visits), and **leads from the site**.
- **Visitors each day:** bars for this period, a grey line for the period before. Hover or tap a day for its numbers; **Show as a table** lists them.
- **Lists:** top pages (views, time, how many read to 75%), where visitors come from (Search, Social, Paid social, Paid search, Email, Referral, Direct), the sites that sent them, campaigns (utm_campaign), landing and exit pages, devices, browsers and apps (Instagram's and Facebook's in-app browsers show as their own), countries, goals, clicks (buttons, phone numbers, email addresses, links to other sites), forms (started, sent, % finished), **pages not found** (broken links to fix), and **loading speed** from real visitors (Google's Core Web Vitals, each rated Good, Needs work or Poor).
- A site with no visits yet shows its tracker tag to put in.
- **How it counts, and privacy:** no cookies. A visitor gets a code made on our server from a secret that changes every day, so the same person on two days counts twice and nobody can be followed from day to day; internet addresses are never stored. Email addresses and long numbers are taken out of page addresses and button words, and query strings are dropped (apart from utm tags). Bots are ignored. Pages only count from the site's own address(es) and its Vercel previews. A visit ends after 30 minutes without activity. Days are UK days.
- **Kept:** each visit's detail for 90 days; the daily totals for good. The daily job (the existing morning sync) finishes yesterday's totals and clears old detail.
- **Tagging links:** add `?utm_source=instagram&utm_medium=social&utm_campaign=spring` (use `paid_social` for ads) to links in bios, posts and ads so visits and leads show where they came from.
- **Goals:** the build pack marks the main buttons with `data-advatar-goal` (enquiry, call, email, or a name like donate or book). Anything else can be marked the same way.


### Google search, the SEO score and site health (client page → Website → Search & SEO)
Needs migration **0082**. For every client website in the Builder (built, Claude Code or linked) with a live address. Only the CEO and an operations manager on that client can see it. Everything here is free (Google Search Console and PageSpeed cost nothing).

**One-time setup (Builder → Setup → Google search and speed).** Both keys go in Vercel only, never in a chat. The Setup tab walks you through it click by click, with links:
- **Search Console:** make a free Google Cloud project, turn on the Search Console API, make a *service account*, download its JSON key file and paste the whole file into Vercel as `GOOGLE_SC_KEY`. Setup then shows **Connected** and the service account's email with a **Copy** button.
- **PageSpeed:** in the same project turn on the PageSpeed Insights API, make an API key (restrict it to PageSpeed) and add it to Vercel as `PAGESPEED_API_KEY`.
- **Test Google** checks both work.

**Connecting each client's site (2 minutes).** On the client's Website → Search & SEO, follow the steps: in Search Console, open the client's property → **Settings → Users and permissions → Add user**, paste the email shown (Copy button), choose **Restricted**, **Add**. Then press **Check access**. The first time it connects it fills in **16 months** of Google's numbers. It's also checked every morning, so a site connects by itself once the client has added the email. A brand-new site can be verified in Search Console with the **HTML tag** method: copy just the code from Google's tag into the site's own Vercel settings as `GOOGLE_SITE_VERIFICATION` (sites built or connected with Claude Code read it, no code change needed).

**The SEO score (0–100).** Checked automatically every week (a few sites each morning, so they spread across the week), or press **Run audit now** (takes up to a minute). It combines Google's PageSpeed test (phone and computer: speed, search basics, accessibility, best practice, and Core Web Vitals from real visitors when there are enough) with Advatar's own check of up to 50 pages from the sitemap: page titles and descriptions (missing, length, copies), one main heading, image descriptions, canonical tags, pages hidden from Google, broken links and redirect chains, https and phone-friendly pages, page weight, thin pages and links between pages, social sharing tags, business structured data (e.g. JewelryStore, LocalBusiness, NGO), sitemap and robots.txt, the same phone and address everywhere, and a link to the Google Business Profile.
- **Parts:** Technical 30, On-page 25, Speed & Core Web Vitals 20, Search visibility 15 (from Search Console), Content & local 10. A part that can't be measured yet (no PageSpeed key, Search Console not connected) is left out and the rest scaled to 100.
- **Levels:** 0–49 Needs work, 50–69 Fair, 70–84 Good, 85–100 Excellent. **Score over time** charts every audit.

**Ways to increase the score.** Every check that lost points, with the points it would add, the effort (Quick, Medium, Big job) and why it matters, best value first. **What to change** lists the pages. Then:
- **Fix with Claude Code** (CEO; sites built with Claude Code or linked with their code) adds it to the site's changes in the Builder with a ready prompt to paste into Claude Code. **Copy instructions** works for any site (e.g. to send to whoever looks after it).
- **Mark fixed** checks that thing again straight away (the pages concerned, or PageSpeed) and saves the new score. Items that follow Google's numbers (clicks, position) update by themselves.

**This month's priorities (optional, off by default).** Switch on **Monthly AI summary** for three plain-English priorities a month, written by AI from the audit and Google's numbers (a few pence each, shown in Finance → AI spend as "SEO"). **Write one now** makes one straight away.

**Google search.** Clicks, times shown, click rate and average position for **7 days, 28 days, 3 months or 16 months**, each compared with the period before, with a chart for each. Then top search terms, top pages, countries and devices, **Almost there** (search terms at position 8–20 that a little work could move onto page one), the biggest rises and falls (search terms and pages, last 28 days against the 28 before), the sitemaps Google has and whether the key pages are in Google. Google's numbers are 2–3 days behind; the morning job fetches the last 5 days again each day.

**Site health.** Every morning: is the site up (tried twice before it counts as down), how fast it answered, when its security certificate and its domain run out, and when it last reported to the CRM.

**Alerts to the CEO** (bell, pop-up and email): a site goes down (and when it's back), a site built or connected with code stops reporting for 2 days, a certificate runs out within 14 days or a domain within 30, or a site's SEO score drops by 10 or more. Each goes once.

**Kept:** daily totals for 16 months; search terms, pages, countries and devices for about 3 months. Everything rides on the existing morning job, so no extra Vercel cron is needed.
