"use client";
import { useState } from "react";

export function CopyPrompt({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <p className="prompt">
      <span>“{text}”</span>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard?.writeText(text).then(() => {
            setDone(true);
            setTimeout(() => setDone(false), 1600);
          });
        }}
      >
        {done ? "Copied" : "Copy"}
      </button>
    </p>
  );
}
