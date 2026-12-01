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
