"use client";

import { useEffect, useState, type ReactNode } from "react";

/** A tick that moves straight away, and goes back if it didn't save. */
export function Tick({ on, save, children }: { on: boolean; save: (on: boolean) => Promise<boolean>; children: ReactNode }) {
  const [shown, setShown] = useState(on);
  useEffect(() => setShown(on), [on]);
  return (
    <label className="tr-check">
      <input
        type="checkbox"
        checked={shown}
        onChange={async (e) => {
          const next = e.target.checked;
          setShown(next);
          if (!(await save(next))) setShown(!next);
        }}
      />
      <span>{children}</span>
    </label>
  );
}
