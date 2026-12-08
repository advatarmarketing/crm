"use client";

import { useState } from "react";
import { AssetsPanel } from "@/components/uploads/AssetsPanel";
import { DocumentsList } from "@/components/DocumentsList";
import { FILE_SECTIONS, type FileSection } from "@/lib/files";
import type { AssetEntry } from "@/lib/uploads";

/**
 * The client's Files, on their page for the CEO and operations: the same
 * five sections the client sees in their login (Assets, Raw Footage,
 * Invoices, Proposals, Contracts), as a grid, then one section at a time
 * with the others along the top. Inside a section the team adds files or
 * links straight into it, and chooses whether the client can see each
 * one. Invoices, proposals and contracts start shared, as they're put
 * there for the client.
 *
 * Documents from the older Documents list are shown in the section their
 * name points to (read-only here; they're managed on the Info tab).
 */

type Doc = { id: string; name: string; type?: string | null; section: FileSection; [k: string]: unknown };

function SectionIcon({ d, size = 22 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export function ClientFilesTab({
  clientId,
  assets,
  documents,
  problem,
  currentUserId,
}: {
  clientId: string;
  assets: AssetEntry[];
  documents: Doc[];
  problem: string | null;
  currentUserId: string;
}) {
  const [open, setOpen] = useState<FileSection | null>(null);
  const count = (id: FileSection) => assets.filter((a) => (a.section ?? "assets") === id).length + documents.filter((d) => d.section === id).length;
  const shared = (id: FileSection) => assets.filter((a) => (a.section ?? "assets") === id && a.visibility === "team_and_client").length;
  const docsHere = open ? documents.filter((d) => d.section === open) : [];

  if (!open) {
    return (
      <div className="files-page files-team">
        <p className="files-lede">
          The client&rsquo;s Files, as they see them in their login. Open a section to add files or links to it, and choose whether the client can see each one.
        </p>
        <div className="files-grid">
          {FILE_SECTIONS.map((s) => {
            const n = count(s.id);
            const c = shared(s.id);
            return (
              <button key={s.id} type="button" className="files-card" onClick={() => setOpen(s.id)}>
                <span className="files-card-icon">
                  <SectionIcon d={s.icon} />
                </span>
                <span className="files-card-name">{s.label}</span>
                <span className="files-card-count">
                  {n === 0 ? "No files yet" : `${n === 1 ? "1 file" : `${n} files`}${c < n ? ` · ${c} shared with the client` : ""}`}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="files-page files-team">
      <div className="files-bar">
        <button type="button" className="files-back" onClick={() => setOpen(null)} aria-label="Back to all sections">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 18l-6-6 6-6" />
          </svg>
          All files
        </button>
        <nav className="files-tabs" aria-label="Files sections">
          {FILE_SECTIONS.map((s) => (
            <button key={s.id} type="button" className="files-tab" aria-current={s.id === open ? "page" : undefined} onClick={() => setOpen(s.id)}>
              <SectionIcon d={s.icon} size={15} />
              {s.label}
              <span className="files-tab-n">{count(s.id)}</span>
            </button>
          ))}
        </nav>
      </div>

      <p className="files-lede">
        The client sees this section as: &ldquo;{FILE_SECTIONS.find((s) => s.id === open)!.blurb}&rdquo; Tick &ldquo;let the client see this&rdquo; on anything
        that should show in their login.
      </p>

      {docsHere.length > 0 && (
        <div style={{ marginBottom: 18 }}>
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          <DocumentsList key={`docs-${open}`} initialDocuments={docsHere as any} editable={false} />
        </div>
      )}

      <AssetsPanel
        key={open}
        assets={assets}
        clients={[]}
        currentUserId={currentUserId}
        isClient={false}
        fixedClientId={clientId}
        canShare
        problem={problem}
        section={open}
      />
    </div>
  );
}
