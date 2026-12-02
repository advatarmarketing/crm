import { Fragment, type ReactNode } from "react";

/**
 * Bold, italic and underline in the VSL page's text, kept safe.
 *
 * Stored as a string where the ONLY markup is <b>, <i>, <u>, <mark>
 * (a highlight, in the brand's orange), their closing tags, and <br>;
 * every other character is text, with & < >
 * written as &amp; &lt; &gt;. Plain text saved before this existed
 * reads the same (its line breaks are \n).
 *
 * Nothing here ever hands a stored string to the browser as HTML to
 * interpret: the page builds React elements from it, and the editor's
 * starting HTML is rebuilt from the same three tags with all text
 * escaped. So a stored "<script>" is just those letters on the page.
 */

const TOKEN = /(<\/?(?:b|i|u|mark)>|<br\s*\/?>|\n)/i;
const TAG = /^<(\/?)(b|i|u|mark)>$/;

const unescape = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The text as it shows on the page, with the formatting. */
export function RichText({ value }: { value: string }): ReactNode {
  type Frame = { tag: "b" | "i" | "u" | "mark" | null; kids: ReactNode[] };
  const stack: Frame[] = [{ tag: null, kids: [] }];
  let key = 0;
  const top = () => stack[stack.length - 1];
  const close = () => {
    const f = stack.pop()!;
    if (f.tag === "mark") {
      top().kids.push(
        <mark key={key++} className="vsl-hl">
          {f.kids}
        </mark>
      );
      return;
    }
    const El = f.tag === "b" ? "strong" : f.tag === "i" ? "em" : "u";
    top().kids.push(<El key={key++}>{f.kids}</El>);
  };
  for (const t of value.split(TOKEN)) {
    if (!t) continue;
    const low = t.toLowerCase();
    if (low === "\n" || /^<br/.test(low)) {
      top().kids.push(<br key={key++} />);
      continue;
    }
    const tag = TAG.exec(low);
    if (tag) {
      if (!tag[1]) stack.push({ tag: tag[2] as Frame["tag"], kids: [] });
      else if (stack.length > 1 && top().tag === tag[2]) close();
      continue;
    }
    top().kids.push(<Fragment key={key++}>{unescape(t)}</Fragment>);
  }
  while (stack.length > 1) close();
  return <>{stack[0].kids}</>;
}

/** The editor's starting HTML: the same three tags, everything else escaped. */
export function richToHtml(value: string): string {
  return value
    .split(TOKEN)
    .map((t) => {
      if (!t) return "";
      const low = t.toLowerCase();
      if (low === "\n" || /^<br/.test(low)) return "<br>";
      if (TAG.test(low)) return low;
      return escape(unescape(t));
    })
    .join("");
}

/** Without the formatting, for page titles and descriptions. */
export function richPlain(value: string): string {
  return value
    .split(TOKEN)
    .map((t) => (!t ? "" : t === "\n" || /^<br/i.test(t) ? "\n" : TAG.test(t.toLowerCase()) ? "" : unescape(t)))
    .join("")
    .trim();
}

/** A highlight in the editor: our own <mark>, or the browser's coloured span. */
export function isHighlight(el: HTMLElement): boolean {
  if (el.tagName === "MARK") return true;
  const bg = el.style?.backgroundColor ?? "";
  return Boolean(bg) && bg !== "transparent" && bg !== "initial" && bg !== "inherit" && !/rgba\([^)]*,\s*0\)/.test(bg);
}

/**
 * Reads what's in the editor back into the stored form. Browsers mark
 * formatting in different ways (<b> or <strong>, a styled <span>), and
 * a new line as <br> or a new <div>; all of them come out the same.
 */
export function domToRich(root: HTMLElement): string {
  let out = "";
  const walk = (n: Node) => {
    if (n.nodeType === 3) {
      out += escape((n.textContent ?? "").replace(/ /g, " "));
      return;
    }
    if (n.nodeType !== 1) return;
    const el = n as HTMLElement;
    const tag = el.tagName;
    if (tag === "BR") {
      out += "<br>";
      return;
    }
    if ((tag === "DIV" || tag === "P" || tag === "LI") && out && !out.endsWith("<br>")) out += "<br>";
    const st = el.style;
    const weight = st?.fontWeight ?? "";
    const b = tag === "B" || tag === "STRONG" || weight === "bold" || Number(weight) >= 600;
    const i = tag === "I" || tag === "EM" || st?.fontStyle === "italic";
    const u = tag === "U" || /underline/.test(`${st?.textDecoration ?? ""} ${st?.textDecorationLine ?? ""}`);
    const m = isHighlight(el);
    out += (m ? "<mark>" : "") + (b ? "<b>" : "") + (i ? "<i>" : "") + (u ? "<u>" : "");
    el.childNodes.forEach(walk);
    out += (u ? "</u>" : "") + (i ? "</i>" : "") + (b ? "</b>" : "") + (m ? "</mark>" : "");
  };
  root.childNodes.forEach(walk);
  let tidy = out;
  for (let prev = ""; prev !== tidy; ) {
    prev = tidy;
    tidy = tidy.replace(/<(b|i|u|mark)><\/\1>/g, "").replace(/<\/(b|i|u|mark)><\1>/g, "");
  }
  return tidy.replace(/(<br>)+$/, "");
}

/**
 * Longer text laid out to read, for a case study's story:
 *   - a blank line starts a new paragraph;
 *   - lines starting "-", "•", "–" or "*" become a list (shown with ticks),
 *     with the figures in them ("100k+", "£90,000", "2x") picked out;
 *   - "Something:" at the very start of a paragraph is set in bold.
 * Formatting inside a line (bold, highlight...) is kept as it was.
 */
export function RichBlocks({ value }: { value: string }): ReactNode {
  const lines = value.split(/<br\s*\/?>|\n/i);
  type Block = { kind: "p"; lines: string[] } | { kind: "ul"; items: string[] };
  const blocks: Block[] = [];
  const BULLET = /^((?:<(?:b|i|u|mark)>)*)\s*[-•–*]\s+/i;
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, "");
    const bare = richPlain(line);
    const last = blocks[blocks.length - 1];
    if (!bare) {
      blocks.push({ kind: "p", lines: [] });
      continue;
    }
    if (BULLET.test(line)) {
      const item = line.replace(BULLET, "$1");
      if (last?.kind === "ul") last.items.push(item);
      else blocks.push({ kind: "ul", items: [item] });
      continue;
    }
    if (last?.kind === "p") last.lines.push(line);
    else blocks.push({ kind: "p", lines: [line] });
  }
  const shown = blocks.filter((b) => (b.kind === "p" ? b.lines.length > 0 : b.items.length > 0));
  return (
    <>
      {shown.map((b, i) =>
        b.kind === "ul" ? (
          <ul key={i} className="vsl-ticks">
            {b.items.map((item, j) => (
              <li key={j}>
                <Figures value={item} />
              </li>
            ))}
          </ul>
        ) : (
          <p key={i}>
            <Lead value={b.lines.join("<br>")} />
          </p>
        )
      )}
    </>
  );
}

/** "Info : An organisation…" → "Info:" in bold, then the rest. */
function Lead({ value }: { value: string }): ReactNode {
  // "Label: the rest", or a label alone on its line ("Looking for:").
  const m = /^([A-Za-z][A-Za-z0-9 &'’/-]{0,28}?)\s*:(?:\s+(?!\/\/)|(?=<br>)|$)/.exec(value);
  if (!m || /<|&/.test(m[1])) return <RichText value={value} />;
  const rest = value.slice(m[0].length);
  return (
    <>
      <strong className="vsl-lead">{m[1]}:</strong> <RichText value={rest} />
    </>
  );
}

/** A list line with its numbers picked out: 100k+, £90,000, 95%, 2x, ~40. */
function Figures({ value }: { value: string }): ReactNode {
  const FIG = /((?:[£$€~]\s?)?\d[\d,.]*(?:\s?(?:k|m|bn|x))?\+?%?)/gi;
  // Only in plain text, never inside the tags themselves.
  const marked = value
    .split(TOKEN)
    .map((t) => (!t || TOKEN.test(t) ? t : t.replace(FIG, (n) => (/\d/.test(n) ? `<b>${n}</b>` : n))))
    .join("");
  return <RichText value={marked} />;
}
