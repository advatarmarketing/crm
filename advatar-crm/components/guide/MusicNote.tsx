/** Beside every guide video's title: how to listen without the music. */
export function MusicNote({ plain = false }: { plain?: boolean }) {
  return (
    <span className="vg-music" role="note">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/moises-live.png" alt="" width={20} height={20} />
      <span>
        Please use this app:{" "}
        {plain ? (
          <strong>Moises Live</strong>
        ) : (
          <a href="https://moises.ai/products/live/" target="_blank" rel="noopener noreferrer">
            Moises Live
          </a>
        )}
        , to listen to the videos while avoiding music
      </span>
    </span>
  );
}
