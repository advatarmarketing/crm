/** The top of an open chat: who it's with, and on a phone the way back to the names. */
export function ChatTop({ name, note, back, onBack }: { name: string; note?: string; back: string; onBack: () => void }) {
  return (
    <header className="chat-top">
      <button type="button" className="chat-back chat-back--words" onClick={onBack}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M15 18l-6-6 6-6" />
        </svg>
        {back}
      </button>
      <span className="chat-face" aria-hidden="true">{name.trim().charAt(0).toUpperCase() || "?"}</span>
      <div className="chat-who">
        <h3>{name}</h3>
        {note && <p>{note}</p>}
      </div>
    </header>
  );
}
