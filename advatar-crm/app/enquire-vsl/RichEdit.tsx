"use client";

import { useEffect, useRef, useState } from "react";
import { domToRich, richToHtml } from "@/lib/rich-text";

/**
 * A text box that shows its formatting as you type, with Bold, Italic
 * and Underline buttons (and the usual Ctrl/⌘ + B, I, U). Pasting
 * brings the words only, never another site's styling. What it hands
 * back is the safe stored form in lib/rich-text.tsx.
 */
export function RichEdit({
  value,
  onChange,
  label,
  multiline = true,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  /** False for a one-line field: Enter does nothing, pasted lines join. */
  multiline?: boolean;
  className?: string;
}) {
  const area = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState({ bold: false, italic: false, underline: false });

  // Filled once; after that the box is the source and only reports back,
  // so the cursor never jumps while typing.
  useEffect(() => {
    if (area.current) area.current.innerHTML = richToHtml(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const emit = () => {
    if (area.current) onChange(domToRich(area.current));
  };
  const look = () => {
    try {
      setOn({
        bold: document.queryCommandState("bold"),
        italic: document.queryCommandState("italic"),
        underline: document.queryCommandState("underline"),
      });
    } catch {
      /* not supported: the buttons just don't light up */
    }
  };
  const apply = (cmd: "bold" | "italic" | "underline") => {
    area.current?.focus();
    document.execCommand("styleWithCSS", false, "false");
    document.execCommand(cmd);
    emit();
    look();
  };

  const button = (cmd: "bold" | "italic" | "underline", text: string, title: string) => (
    <button
      type="button"
      className={on[cmd] ? "is-on" : undefined}
      aria-pressed={on[cmd]}
      aria-label={title}
      title={`${title} (Ctrl/⌘ + ${text})`}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => apply(cmd)}
    >
      {cmd === "bold" ? <b>B</b> : cmd === "italic" ? <i>I</i> : <u>U</u>}
    </button>
  );

  return (
    <div className={`vsl-rich ${className ?? ""}`}>
      <div className="vsl-rich-bar" role="toolbar" aria-label={`Formatting: ${label}`}>
        {button("bold", "B", "Bold")}
        {button("italic", "I", "Italic")}
        {button("underline", "U", "Underline")}
      </div>
      <div
        ref={area}
        className={`vsl-rich-area ${multiline ? "" : "is-single"}`}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline={multiline}
        aria-label={label}
        data-placeholder={label}
        onInput={emit}
        onKeyUp={look}
        onMouseUp={look}
        onFocus={look}
        onKeyDown={(e) => {
          if (!multiline && e.key === "Enter") e.preventDefault();
        }}
        onPaste={(e) => {
          e.preventDefault();
          let text = e.clipboardData.getData("text/plain");
          if (!multiline) text = text.replace(/\s*\n\s*/g, " ");
          document.execCommand("insertText", false, text);
          emit();
        }}
      />
    </div>
  );
}
