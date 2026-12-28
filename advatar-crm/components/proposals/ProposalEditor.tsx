"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DEFAULT_AD_SPEND_NOTE, DEFAULT_COMMISSION, DEFAULT_CTA_OFF_NOTE, DEFAULT_TESTER_NOTE, ICONS, EDITING_HOURS_NOTE, PACKAGE_IDS, expectedVideos, introText, websiteSlide, type Extra, type IconName, type Line, type Media, type PackageId, type ProposalContent, type Slide } from "@/lib/proposals/content";
import { APPROVALS, enabledPackages, linePrice, listPrice, money, pct, totals } from "@/lib/proposals/pricing";
import { saveProposalAction, saveTemplateAction } from "@/app/app/prospects/proposal-actions";

/**
 * Editing a proposal before it's sent (0057). Every word, picture
 * link, hour, price and extra. Saved as one document; the server
 * checks it before it's stored.
 */

const PKG_SHORT: Record<PackageId, string> = { essentials: "Ess.", growth: "Growth", accelerator: "Acc." };

type Section = "basics" | "packages" | "contract" | "message" | `slide:${string}`;

function clone<T>(x: T): T {
  return JSON.parse(JSON.stringify(x));
}

function slugId(label: string, taken: string[]) {
  const base = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30) || "item";
  let id = base;
  let n = 2;
  while (taken.includes(id)) id = `${base}_${n++}`;
  return id;
}

export function ProposalEditor({
  proposalId,
  dealId,
  title,
  initial,
  initialMessage,
  locked,
  lockedWhy,
  templates,
}: {
  proposalId: string;
  dealId: string;
  title: string;
  initial: ProposalContent;
  initialMessage: string;
  locked: boolean;
  /** Why it's locked, when it isn't because they accepted it. */
  lockedWhy?: string;
  templates: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [content, setContent] = useState<ProposalContent>(initial);
  const [message, setMessage] = useState(initialMessage);
  const [dirty, setDirty] = useState(false);
  const [section, setSection] = useState<Section>("basics");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [tplOpen, setTplOpen] = useState(false);
  const [tplName, setTplName] = useState("");
  const [tplReplace, setTplReplace] = useState("");

  const edit = (fn: (c: ProposalContent) => void) => {
    setContent((prev) => {
      const next = clone(prev);
      fn(next);
      return next;
    });
    setDirty(true);
    setSaved(null);
  };

  // Don't lose changes by closing the tab.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const monthly = useMemo(
    () => content.packages.map((p) => ({ ...p, monthly: totals(content, { package: p.id, plan: "monthly", extras: {} }).monthly })),
    [content]
  );

  const save = (then?: () => void) =>
    start(async () => {
      setError(null);
      const r = await saveProposalAction(proposalId, content, message);
      if (r.error) return setError(r.error);
      setDirty(false);
      setSaved("Saved");
      then?.();
    });

  const slide = section.startsWith("slide:") ? content.slides.find((s) => s.id === section.slice(6)) ?? null : null;
  const slideIndex = slide ? content.slides.indexOf(slide) : -1;
  const editSlide = (fn: (s: Slide) => void) =>
    edit((c) => {
      const s = c.slides[slideIndex];
      if (s) fn(s);
    });

  const sections: { id: Section; label: string; sub?: string; off?: boolean }[] = [
    { id: "basics", label: "Basics", sub: "Rate, discount, opening words" },
    { id: "packages", label: "Packages", sub: "Names and which to show" },
    ...content.slides.map((s) => ({ id: `slide:${s.id}` as Section, label: s.title || s.id, sub: s.kind === "topic" ? "Topic page, no price" : s.addOn ? "Add-on, every package" : "Priced", off: !s.enabled })),
    { id: "contract", label: "Contract" },
    { id: "message", label: "Message to send" },
  ];

  return (
    <div className="pe">
      <div className="pe-bar">
        <div className="pe-bar-title">
          <Link href={`/app/prospects/deals/${dealId}`} className="back-link">
            ← {title}
          </Link>
          <span className="pe-totals">
            {monthly
              .filter((p) => p.enabled)
              .map((p) => (
                <span key={p.id}>
                  {p.name} <b>{money(p.monthly)}</b>/mo
                </span>
              ))}
          </span>
        </div>
        <div className="pe-bar-actions">
          <span className="pe-state" role="status">
            {pending ? "Saving…" : dirty ? "Unsaved changes" : saved ?? ""}
          </span>
          {!locked && (
            <button type="button" className="btn btn-primary" onClick={() => save()} disabled={pending || !dirty}>
              Save
            </button>
          )}
          <button
            type="button"
            className="btn"
            disabled={pending}
            onClick={() => (locked || !dirty ? router.push(`/app/prospects/proposals/${proposalId}/preview`) : save(() => router.push(`/app/prospects/proposals/${proposalId}/preview`)))}
          >
            Preview
          </button>
          <button type="button" className="btn" onClick={() => setTplOpen((o) => !o)}>
            Save as template
          </button>
        </div>
      </div>

      {tplOpen && (
        <form
          className="card card-pad pe-tpl"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              setError(null);
              const name = tplReplace ? templates.find((t) => t.id === tplReplace)?.name ?? tplName : tplName;
              const r = await saveTemplateAction(name, content, message, tplReplace || null);
              if (r.error) return setError(r.error);
              setTplOpen(false);
              setSaved(`Saved as the template "${name}"`);
              router.refresh();
            });
          }}
        >
          <label>
            <span className="vm-label">Save this set-up as</span>
            <select value={tplReplace} onChange={(e) => setTplReplace(e.target.value)}>
              <option value="">A new template</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  Replace “{t.name}”
                </option>
              ))}
            </select>
          </label>
          {!tplReplace && (
            <label>
              <span className="vm-label">Name</span>
              <input value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="e.g. Restaurants" maxLength={80} required />
            </label>
          )}
          <button className="btn btn-primary" disabled={pending}>
            Save template
          </button>
        </form>
      )}

      {locked && <p className="access-note">{lockedWhy ?? "The client has accepted this version, so it can’t be changed. Make a new version from the deal page to change anything."}</p>}
      {error && <p className="vm-error" role="alert">{error}</p>}

      <div className="pe-body">
        <nav className="pe-nav" aria-label="Parts of the proposal">
          <select className="pe-nav-select" value={section} onChange={(e) => setSection(e.target.value as Section)} aria-label="Part to edit">
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
                {s.off ? " (hidden)" : ""}
              </option>
            ))}
          </select>
          <ul>
            {sections.map((s) => (
              <li key={s.id}>
                <button type="button" aria-current={section === s.id ? "true" : undefined} data-off={s.off ? "true" : undefined} onClick={() => setSection(s.id)}>
                  <b>{s.label}</b>
                  {s.sub && <span>{s.off ? "Hidden" : s.sub}</span>}
                </button>
              </li>
            ))}
          </ul>
          {/* Proposals and templates made before the Website page existed. */}
          {!locked && !content.slides.some((s) => s.group === "website") && (
            <button
              type="button"
              className="btn pe-add-site"
              onClick={() => {
                edit((c) => void c.slides.push(websiteSlide()));
                setSection("slide:website" as Section);
              }}
            >
              + Add the Website page
            </button>
          )}
        </nav>

        <fieldset className="pe-panel" disabled={locked}>
          {section === "basics" && (
            <>
              <h2>Basics</h2>
              <div className="pe-grid">
                <Field label="Hourly rate (£)">
                  <NumIn value={content.rate} onChange={(v) => edit((c) => void (c.rate = v))} />
                </Field>
                <Field label="3 months upfront discount (%)">
                  <NumIn value={content.discountPct} max={90} onChange={(v) => edit((c) => void (c.discountPct = v))} />
                </Field>
                <Field label="Package shown first">
                  <select value={content.defaultPackage} onChange={(e) => edit((c) => void (c.defaultPackage = e.target.value as PackageId))}>
                    {content.packages
                      .filter((p) => p.enabled)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </Field>
              </div>
              <h3>At the end</h3>
              <label className="pe-switch">
                <input type="checkbox" checked={content.cta !== false} onChange={(e) => edit((c) => void (c.cta = e.target.checked))} />
                Let them accept and pay at the end (the &ldquo;Let&rsquo;s go&rdquo; button and the contract)
              </label>
              <p className="pe-help">
                Off, they go through the packages and see the total, with nothing to sign or pay: set that up separately. You can switch it on later and the same link
                will show it.
              </p>
              {content.cta === false && (
                <Field label="Shown at the end instead">
                  <input
                    value={content.ctaOffNote ?? DEFAULT_CTA_OFF_NOTE}
                    maxLength={300}
                    onChange={(e) => edit((c) => void (c.ctaOffNote = e.target.value))}
                  />
                </Field>
              )}
              <h3>Commission partnership</h3>
              <label className="pe-switch">
                <input
                  type="checkbox"
                  checked={Boolean(content.commission?.enabled)}
                  onChange={(e) => edit((c) => void (c.commission = { ...DEFAULT_COMMISSION, ...(c.commission ?? {}), enabled: e.target.checked }))}
                />
                Offer a commission deal: a lower monthly price, and we take a share of each sale from the leads we bring them
              </label>
              {content.commission?.enabled && (
                <>
                  <div className="pe-grid">
                    <Field label="% off the monthly price">
                      <NumIn value={content.commission.pricePct} max={90} onChange={(v) => edit((c) => void (c.commission!.pricePct = v))} />
                    </Field>
                    <Field label="% of each sale from our direct leads">
                      <NumIn value={content.commission.salePct} max={100} onChange={(v) => edit((c) => void (c.commission!.salePct = v))} />
                    </Field>
                  </div>
                  <Field label="Note for the client (optional)">
                    <input value={content.commission.note ?? ""} maxLength={400} onChange={(e) => edit((c) => void (c.commission!.note = e.target.value))} />
                  </Field>
                  <p className="pe-help">
                    The client sees: &ldquo;Commission partnership, {pct(content.commission.pricePct)} off&rdquo; under their price, and &ldquo;In return, we take{" "}
                    {pct(content.commission.salePct)} of each sale from the leads we bring you directly.&rdquo; It&rsquo;s written into the agreement too.
                  </p>
                </>
              )}
              <h3>First month tester</h3>
              <label className="pe-switch">
                <input
                  type="checkbox"
                  checked={Boolean(content.tester?.enabled)}
                  onChange={(e) => edit((c) => void (c.tester = { note: DEFAULT_TESTER_NOTE, ...(c.tester ?? {}), enabled: e.target.checked }))}
                />
                First month tester: the discount is for their first month only, then the normal price
              </label>
              {content.tester?.enabled && (
                <>
                  <Field label="Note for the client">
                    <input value={content.tester.note ?? ""} maxLength={400} onChange={(e) => edit((c) => void (c.tester!.note = e.target.value))} />
                  </Field>
                  <p className="pe-help">
                    Set the first month&rsquo;s price in <b>Packages → First month price</b>. The last page then shows a &ldquo;First month tester&rdquo; box: their
                    first month, what they save, and the normal price from month 2. 3 months upfront isn&rsquo;t offered. By card, they pay the first month today
                    and the normal monthly payment starts a month later.
                    {PACKAGE_IDS.every((p) => !(content.finalPrice?.[p] != null && content.finalPrice[p]! < listPrice(content, p))) && (
                      <b> No first month price is set yet, so there&rsquo;s nothing off.</b>
                    )}
                  </p>
                </>
              )}
              <h3>Suggested ad spend</h3>
              <label className="pe-switch">
                <input
                  type="checkbox"
                  checked={content.adSpend ? content.adSpend.enabled : content.slides.some((s) => s.enabled && s.budget && PACKAGE_IDS.some((p) => (s.budget![p] ?? 0) > 0))}
                  onChange={(e) =>
                    edit(
                      (c) =>
                        void (c.adSpend = {
                          note: DEFAULT_AD_SPEND_NOTE,
                          amount: Object.fromEntries(
                            PACKAGE_IDS.map((p) => [p, c.slides.reduce((a, s) => a + (s.enabled && s.budget ? s.budget[p] || 0 : 0), 0)])
                          ) as Record<PackageId, number>,
                          ...(c.adSpend ?? {}),
                          enabled: e.target.checked,
                        })
                    )
                  }
                />
                Show the suggested ad spend a month at the end
              </label>
              {content.adSpend && !content.adSpend.enabled && (
                <p className="pe-help">
                  Off: no ad spend on the last page, the agreement, invoice or email. The ads page still shows its own suggested budget (set on that page).
                </p>
              )}
              {content.adSpend?.enabled && (
                <>
                  <div className="pe-grid">
                    {PACKAGE_IDS.filter((p) => content.packages.find((x) => x.id === p)?.enabled).map((p) => (
                      <Field key={p} label={`${content.packages.find((x) => x.id === p)?.name ?? p} (£ a month)`}>
                        <NumIn value={content.adSpend!.amount[p] ?? 0} max={1000000} onChange={(v) => edit((c) => void (c.adSpend!.amount = { ...c.adSpend!.amount, [p]: v }))} />
                      </Field>
                    ))}
                  </div>
                  <Field label="Note under it">
                    <input value={content.adSpend.note ?? ""} maxLength={400} onChange={(e) => edit((c) => void (c.adSpend!.note = e.target.value))} />
                  </Field>
                  <p className="pe-help">
                    Paid by the client to the platforms, never added to your price. It shows as its own box above the total, and in the agreement, invoice and
                    email. While this is on, it replaces the budget set on the ads page. Put 0 to hide it for a package.
                  </p>
                </>
              )}
              <h3>First page (the packages)</h3>
              <Field label="Small heading">
                <input value={content.intro.kicker} maxLength={80} onChange={(e) => edit((c) => void (c.intro.kicker = e.target.value))} />
              </Field>
              <Field label="Big heading">
                <input value={content.intro.title} maxLength={160} onChange={(e) => edit((c) => void (c.intro.title = e.target.value))} />
              </Field>
              <Field label="Line under it">
                <input value={content.intro.subtitle} maxLength={300} onChange={(e) => edit((c) => void (c.intro.subtitle = e.target.value))} />
              </Field>
              <Field label="Why we recommend the package shown first (optional)">
                <input
                  value={content.recommend?.why ?? ""}
                  maxLength={300}
                  placeholder="e.g. You said you want bookings every week and have no time to film"
                  onChange={(e) => edit((c) => (e.target.value.trim() ? void (c.recommend = { why: e.target.value }) : void delete c.recommend))}
                />
              </Field>
              {(() => {
                const n = enabledPackages(content).length;
                const shown = introText(content, n);
                return n < 3 && (shown.title !== content.intro.title || shown.subtitle !== content.intro.subtitle) ? (
                  <p className="pe-help">
                    With {n === 1 ? "one package" : "two packages"}, the client sees “{shown.title}” and “{shown.subtitle}” instead. Type your own to change it.
                  </p>
                ) : null;
              })()}
              <h3>Last page (the total)</h3>
              <Field label="Big heading">
                <input value={content.summary.title} maxLength={120} onChange={(e) => edit((c) => void (c.summary.title = e.target.value))} />
              </Field>
              <Field label="Line under it">
                <input value={content.summary.subtitle} maxLength={300} onChange={(e) => edit((c) => void (c.summary.subtitle = e.target.value))} />
              </Field>
            </>
          )}

          {section === "packages" && (
            <>
              <h2>Packages</h2>
              <p className="pe-help">Switch one off to show only two. What&rsquo;s in each package is set on each priced page, in its price breakdown.</p>
              {content.packages.map((p, i) => (
                <div key={p.id} className="pe-row-card">
                  <label className="pe-switch">
                    <input
                      type="checkbox"
                      checked={p.enabled}
                      onChange={(e) =>
                        edit((c) => {
                          c.packages[i].enabled = e.target.checked;
                          if (!e.target.checked && c.defaultPackage === p.id) c.defaultPackage = c.packages.find((x) => x.enabled)?.id ?? c.defaultPackage;
                        })
                      }
                    />
                    Show
                  </label>
                  <Field label="Name">
                    <input value={p.name} maxLength={40} onChange={(e) => edit((c) => void (c.packages[i].name = e.target.value))} />
                  </Field>
                  <Field label="Tagline">
                    <input value={p.tagline} maxLength={160} onChange={(e) => edit((c) => void (c.packages[i].tagline = e.target.value))} />
                  </Field>
                  <label className="pe-switch">
                    <input type="checkbox" checked={content.approvals?.[p.id] !== false} onChange={(e) => edit((c) => void (c.approvals = { ...(c.approvals ?? {}), [p.id]: e.target.checked }))} />
                    They approve content before it&rsquo;s posted
                  </label>
                  <span className="pe-price">{money(monthly[i].monthly)}/mo</span>
                  <FinalPrice
                    tester={Boolean(content.tester?.enabled)}
                    list={listPrice(content, p.id)}
                    value={content.finalPrice?.[p.id] ?? null}
                    onChange={(v) =>
                      edit((c) => {
                        c.finalPrice = { ...(c.finalPrice ?? {}), [p.id]: v };
                      })
                    }
                  />
                </div>
              ))}
              {PACKAGE_IDS.some((p) => content.approvals?.[p] === false) && (
                <p className="pe-help">
                  {APPROVALS.test(content.contract)
                    ? "Where approval is off, the agreement's APPROVALS paragraph says it isn't included, for whichever package they pick."
                    : "Approval is off for a package, but this agreement has no APPROVALS heading, so its wording won't change by itself. Check the Contract page."}
                </p>
              )}
              <p className="pe-help">
                Final price: what you&rsquo;ll actually charge a month for that package, when you&rsquo;re giving a discount. The client sees the list price crossed
                out and the % off, and the same % comes off any monthly extras they add. Leave it empty for no discount. One-off prices (a website build) aren&rsquo;t
                discounted.
              </p>
            </>
          )}

          {slide && (
            <>
              <div className="pe-slide-head">
                <h2>{slide.title || slide.id}</h2>
                <label className="pe-switch">
                  <input type="checkbox" checked={slide.enabled} onChange={(e) => editSlide((s) => void (s.enabled = e.target.checked))} />
                  Show this page
                </label>
              </div>
              <p className="pe-help">
                {slide.kind === "topic"
                  ? "A topic page: visuals and headlines, no price. It shows when anything after it is in the package."
                  : slide.addOn
                    ? "An add-on page: it shows in every package, and costs nothing until the client adds one of its extras (or a package includes one of its lines)."
                    : "A priced page. It shows in every package that has at least one line with a number above 0."}
              </p>
              {slide.kind === "priced" && (
                <label className="pe-switch">
                  <input type="checkbox" checked={Boolean(slide.addOn)} onChange={(e) => editSlide((s) => void (s.addOn = e.target.checked || undefined))} />
                  Offer on every package as an add-on
                </label>
              )}
              <div className="pe-grid">
                <Field label="Small heading">
                  <input value={slide.kicker} maxLength={80} onChange={(e) => editSlide((s) => void (s.kicker = e.target.value))} />
                </Field>
                <Field label="Short name (packages page, summary)">
                  <input value={slide.short} maxLength={80} onChange={(e) => editSlide((s) => void (s.short = e.target.value))} />
                </Field>
              </div>
              <Field label="Big heading">
                <input value={slide.title} maxLength={160} onChange={(e) => editSlide((s) => void (s.title = e.target.value))} />
              </Field>

              <ListEditor
                label="Headlines"
                items={slide.headlines}
                max={8}
                onAdd={() => editSlide((s) => void s.headlines.push(""))}
                onRemove={(i) => editSlide((s) => void s.headlines.splice(i, 1))}
                render={(h, i) => <input value={h} maxLength={200} placeholder="A short, result-focused line" onChange={(e) => editSlide((s) => void (s.headlines[i] = e.target.value))} />}
              />

              <ListEditor
                label="Pictures and videos (Cloudinary links)"
                help="Paste a Cloudinary link for each. Videos play muted on a loop. Empty ones show a placeholder."
                items={slide.media}
                max={16}
                onAdd={() => editSlide((s) => void s.media.push({ url: "", caption: "" }))}
                onRemove={(i) => editSlide((s) => void s.media.splice(i, 1))}
                render={(m: Media, i) => (
                  <div className="pe-media">
                    <span className="pe-thumb">{m.url ? /\.(mp4|webm|mov|m4v)(\?|$)|\/video\/upload\//i.test(m.url) ? <video src={m.url} muted /> : /* eslint-disable-next-line @next/next/no-img-element */ <img src={m.url} alt="" /> : "—"}</span>
                    <input value={m.url} placeholder="https://res.cloudinary.com/…" maxLength={2000} onChange={(e) => editSlide((s) => void (s.media[i].url = e.target.value.trim()))} aria-label="Link" />
                    <input value={m.caption} placeholder="Caption shown on tap" maxLength={200} onChange={(e) => editSlide((s) => void (s.media[i].caption = e.target.value))} aria-label="Caption" />
                  </div>
                )}
              />

              <ListEditor
                label="Visual tiles (icon and a few words)"
                items={slide.points}
                max={12}
                onAdd={() => editSlide((s) => void s.points.push({ icon: "spark", label: "" }))}
                onRemove={(i) => editSlide((s) => void s.points.splice(i, 1))}
                render={(pt, i) => (
                  <div className="pe-point">
                    <select value={pt.icon} onChange={(e) => editSlide((s) => void (s.points[i].icon = e.target.value as IconName))} aria-label="Icon">
                      {ICONS.map((ic) => (
                        <option key={ic} value={ic}>
                          {ic}
                        </option>
                      ))}
                    </select>
                    <input value={pt.label} maxLength={80} onChange={(e) => editSlide((s) => void (s.points[i].label = e.target.value))} aria-label="Words" />
                  </div>
                )}
              />

              {slide.kind === "priced" && (
                <>
                  <h3>Price breakdown, per package</h3>
                  <p className="pe-help">
                    &ldquo;Hours&rdquo; lines are number × hours each × {money(content.rate)}. &ldquo;Fixed&rdquo; lines are number × the price. Put 0 for a package that doesn&rsquo;t include it.
                    &ldquo;Monthly&rdquo; is charged every month; &ldquo;One-off&rdquo; once, with the first payment (like building a website), and never discounted.
                  </p>
                  <div className="pe-table-wrap">
                    <table className="pe-table">
                      <thead>
                        <tr>
                          <th>Line</th>
                          <th>When</th>
                          <th>Billed</th>
                          <th>Hours / £ each</th>
                          <th>Counted in</th>
                          {PACKAGE_IDS.map((p) => (
                            <th key={p}>{PKG_SHORT[p]}</th>
                          ))}
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {slide.lines.map((l: Line, i) => (
                          <tr key={i}>
                            <td>
                              <input value={l.label} maxLength={160} onChange={(e) => editSlide((s) => void (s.lines[i].label = e.target.value))} aria-label="Line" />
                            </td>
                            <td>
                              <select value={l.oneOff ? "once" : "monthly"} onChange={(e) => editSlide((s) => void (s.lines[i].oneOff = e.target.value === "once" || undefined))} aria-label="When it's charged">
                                <option value="monthly">Monthly</option>
                                <option value="once">One-off</option>
                              </select>
                            </td>
                            <td>
                              <select value={l.mode} onChange={(e) => editSlide((s) => void (s.lines[i].mode = e.target.value as Line["mode"]))} aria-label="Billed">
                                <option value="hours">Hours</option>
                                <option value="fixed">Fixed £</option>
                              </select>
                            </td>
                            <td>
                              <NumIn value={l.unit} onChange={(v) => editSlide((s) => void (s.lines[i].unit = v))} label={l.mode === "hours" ? "Hours each" : "Price each"} />
                            </td>
                            <td>
                              <input value={l.unitLabel} maxLength={30} onChange={(e) => editSlide((s) => void (s.lines[i].unitLabel = e.target.value))} aria-label="Counted in (e.g. video, shoot, hour)" />
                            </td>
                            {PACKAGE_IDS.map((p) => (
                              <td key={p}>
                                <NumIn value={l.qty[p]} onChange={(v) => editSlide((s) => void (s.lines[i].qty[p] = v))} label={`${PKG_SHORT[p]} amount`} />
                                <small className="pe-calc">{money(linePrice(l, l.qty[p], content.rate))}</small>
                                <input
                                  className="pe-expect"
                                  value={l.expect?.[p] ?? ""}
                                  maxLength={40}
                                  placeholder="Expect, e.g. 20–25 videos"
                                  onChange={(e) => editSlide((s) => void (s.lines[i].expect = { ...s.lines[i].expect, [p]: e.target.value || undefined }))}
                                  aria-label={`${PKG_SHORT[p]}: what the client can expect from it`}
                                />
                              </td>
                            ))}
                            <td>
                              <button type="button" className="vm-link" onClick={() => editSlide((s) => void s.lines.splice(i, 1))}>
                                Remove
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <button
                    type="button"
                    className="btn"
                    onClick={() =>
                      editSlide((s) =>
                        void s.lines.push({ id: slugId("line", s.lines.map((x) => x.id)), label: "New line", mode: "hours", unit: 1, unitLabel: "hour", qty: { essentials: 0, growth: 0, accelerator: 0 } })
                      )
                    }
                  >
                    + Add a line
                  </button>
                  {slide.lines.some(perVideo) && (
                    <p className="pe-help">
                      {slide.lines.filter(perVideo).map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          className="btn"
                          onClick={() =>
                            editSlide((s) => {
                              s.lines.splice(s.lines.findIndex((x) => x.id === l.id), 1, toEditingHours(l));
                              if (s.note?.trim() === OLD_EDIT_NOTE) s.note = EDITING_HOURS_NOTE;
                            })
                          }
                        >
                          Switch &ldquo;{l.label}&rdquo; to editing hours
                        </button>
                      ))}{" "}
                      Bills the same total as hours (e.g. 8 videos × 2 hrs becomes 16 hrs) and tells the client how many videos to expect (20–25), instead of a fixed time per video.
                    </p>
                  )}

                  <h3>Extras the client can add</h3>
                  <div className="pe-table-wrap">
                    <table className="pe-table">
                      <thead>
                        <tr>
                          <th>Extra</th>
                          <th>When</th>
                          <th>Billed</th>
                          <th>Hours / £ each</th>
                          <th>Counted in</th>
                          <th>Most they can add</th>
                          <th>Each</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {slide.extras.map((x: Extra, i) => (
                          <tr key={i}>
                            <td>
                              <input value={x.label} maxLength={160} onChange={(e) => editSlide((s) => void (s.extras[i].label = e.target.value))} aria-label="Extra" />
                            </td>
                            <td>
                              <select value={x.oneOff ? "once" : "monthly"} onChange={(e) => editSlide((s) => void (s.extras[i].oneOff = e.target.value === "once" || undefined))} aria-label="When it's charged">
                                <option value="monthly">Monthly</option>
                                <option value="once">One-off</option>
                              </select>
                            </td>
                            <td>
                              <select value={x.mode} onChange={(e) => editSlide((s) => void (s.extras[i].mode = e.target.value as Extra["mode"]))} aria-label="Billed">
                                <option value="hours">Hours</option>
                                <option value="fixed">Fixed £</option>
                              </select>
                            </td>
                            <td>
                              <NumIn value={x.unit} onChange={(v) => editSlide((s) => void (s.extras[i].unit = v))} label="Hours or price each" />
                            </td>
                            <td>
                              <input value={x.unitLabel} maxLength={30} onChange={(e) => editSlide((s) => void (s.extras[i].unitLabel = e.target.value))} aria-label="Counted in" />
                            </td>
                            <td>
                              <NumIn value={x.max} max={100} onChange={(v) => editSlide((s) => void (s.extras[i].max = v))} label="Most they can add" />
                            </td>
                            <td className="pe-calc">{money(linePrice(x, 1, content.rate))}</td>
                            <td>
                              <button type="button" className="vm-link" onClick={() => editSlide((s) => void s.extras.splice(i, 1))}>
                                Remove
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => editSlide((s) => void s.extras.push({ id: slugId("extra", s.extras.map((x) => x.id)), label: "New extra", mode: "hours", unit: 1, unitLabel: "hour", max: 4 }))}
                  >
                    + Add an extra
                  </button>

                  {slide.group === "ads" && (
                    <>
                      <h3>Suggested ad budget a month (paid by the client, not in the total)</h3>
                      <label className="pe-switch">
                        <input
                          type="checkbox"
                          checked={Boolean(slide.budget)}
                          onChange={(e) => editSlide((s) => void (s.budget = e.target.checked ? { essentials: 0, growth: 0, accelerator: 0 } : null))}
                        />
                        Show a suggested budget
                      </label>
                      {slide.budget && (
                        <div className="pe-grid">
                          {PACKAGE_IDS.map((p) => (
                            <Field key={p} label={`${content.packages.find((x) => x.id === p)?.name} (£)`}>
                              <NumIn value={slide.budget![p]} max={1000000} onChange={(v) => editSlide((s) => void (s.budget![p] = v))} />
                            </Field>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                  <Field label="Small note under the breakdown">
                    <input value={slide.note ?? ""} maxLength={400} onChange={(e) => editSlide((s) => void (s.note = e.target.value || undefined))} />
                  </Field>
                </>
              )}
            </>
          )}

          {section === "contract" && (
            <>
              <h2>Contract</h2>
              <p className="pe-help">
                These fill in for each client: {"{{business}} {{contact}} {{email}} {{date}} {{package}} {{breakdown}} {{plan}} {{monthly}} {{total}}"}. Have the wording checked before relying on it.
              </p>
              <textarea
              aria-label="The agreement" className="pe-long" rows={26} value={content.contract} maxLength={30000} onChange={(e) => edit((c) => void (c.contract = e.target.value))} />
            </>
          )}

          {section === "message" && (
            <>
              <h2>Message to send</h2>
              <p className="pe-help">
                &ldquo;Copy message&rdquo; on the deal page copies this, ready to paste into an email from your Advatar address. These fill in: {"{{contact}} {{business}} {{link}}"}.
              </p>
              <textarea
                className="pe-long"
                rows={12}
                value={message}
                maxLength={6000}
                onChange={(e) => {
                  setMessage(e.target.value);
                  setDirty(true);
                  setSaved(null);
                }}
              />
            </>
          )}
        </fieldset>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="pe-field">
      <span className="vm-label">{label}</span>
      {children}
    </label>
  );
}

function NumIn({ value, onChange, max = 100000, label }: { value: number; onChange: (v: number) => void; max?: number; label?: string }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <input
      type="number"
      inputMode="decimal"
      min={0}
      max={max}
      step="any"
      value={text}
      aria-label={label}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value !== "" && Number.isFinite(n) && n >= 0 && n <= max) onChange(n);
      }}
      onBlur={() => setText(String(value))}
    />
  );
}

function ListEditor<T>({
  label,
  help,
  items,
  max,
  onAdd,
  onRemove,
  render,
}: {
  label: string;
  help?: string;
  items: T[];
  max: number;
  onAdd: () => void;
  onRemove: (i: number) => void;
  render: (item: T, i: number) => React.ReactNode;
}) {
  return (
    <div className="pe-list">
      <span className="vm-label">{label}</span>
      {help && <p className="pe-help">{help}</p>}
      {items.map((it, i) => (
        <div key={i} className="pe-list-row">
          <div className="pe-list-main">{render(it, i)}</div>
          <button type="button" className="vm-link" onClick={() => onRemove(i)}>
            Remove
          </button>
        </div>
      ))}
      {items.length < max && (
        <button type="button" className="btn" onClick={onAdd}>
          + Add
        </button>
      )}
    </div>
  );
}

/** A package's final price a month (a discount), with the % off it makes. Empty: no discount. */
function FinalPrice({ list, value, onChange, tester = false }: { list: number; value: number | null; onChange: (v: number | null) => void; tester?: boolean }) {
  const [text, setText] = useState(value == null ? "" : String(value));
  useEffect(() => setText(value == null ? "" : String(value)), [value]);
  const off = value != null && list > 0 && value < list ? Math.round((1 - value / list) * 1000) / 10 : 0;
  return (
    <label className="pe-field pe-final">
      <span className="vm-label">{tester ? "First month price (tester)" : "Final price a month (optional)"}</span>
      <input
        type="number"
        inputMode="decimal"
        min={0}
        step="any"
        value={text}
        placeholder={`List ${money(list)}`}
        onChange={(e) => {
          setText(e.target.value);
          if (e.target.value === "") return onChange(null);
          const n = Number(e.target.value);
          if (Number.isFinite(n) && n >= 0 && n <= 1000000) onChange(n);
        }}
      />
      <small className="pe-calc">
        {value == null ? `No discount (list ${money(list)})` : off > 0 ? `${pct(off)} off ${money(list)}` : `Not below the list price (${money(list)}): no discount`}
      </small>
    </label>
  );
}

const OLD_EDIT_NOTE = "Edits are billed by the hour, worked out from the plan.";

/** A line billed as so many hours per video. */
function perVideo(l: Line): boolean {
  return l.mode === "hours" && l.unitLabel !== "hour" && /video/i.test(l.unitLabel);
}

/** "8 videos × 2 hrs" → "16 hrs, expect 20–25 videos": the same price, honest about the output. */
function toEditingHours(l: Line): Line {
  const qty = { ...l.qty };
  const expect: Partial<Record<PackageId, string>> = {};
  for (const p of PACKAGE_IDS) {
    qty[p] = Math.round((l.qty[p] ?? 0) * l.unit * 100) / 100;
    if (qty[p] > 0) expect[p] = expectedVideos(qty[p]);
  }
  const label = /^short-form videos/i.test(l.label) ? `Editing ${l.label.charAt(0).toLowerCase()}${l.label.slice(1)}` : l.label;
  return { ...l, label, unit: 1, unitLabel: "hour", qty, expect };
}
