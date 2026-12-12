"use client";

import { useEffect, useRef, useState } from "react";

export default function SampleActions({ downloadHref, citation }: { downloadHref?: string; citation: string }) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "manual">("idle");
  const manual = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (copyState === "manual") {
      manual.current?.focus();
      manual.current?.select();
    }
  }, [copyState]);

  async function copyCitation() {
    try {
      await navigator.clipboard.writeText(citation);
      setCopyState("copied");
    } catch {
      setCopyState("manual");
    }
  }

  return <div className="writing-sample-actions flex flex-wrap items-center gap-3 text-[13px]">
    {downloadHref && <a href={downloadHref} download className="rounded-md border border-accent bg-accent px-3 py-2 font-medium text-white hover:bg-accent/90">Download one-page PDF</a>}
    <button type="button" onClick={copyCitation} className="rounded-md border border-line bg-paper px-3 py-2 font-medium text-ink hover:border-accent/40">Copy citation</button>
    <button type="button" onClick={() => window.print()} className="rounded-md border border-line bg-paper px-3 py-2 font-medium text-ink hover:border-accent/40">Print this brief</button>
    <span role="status" className="text-ink-soft">{copyState === "copied" && "Citation copied."}</span>
    {copyState === "manual" && <label className="basis-full text-ink-muted">
      Select and copy this citation
      <textarea ref={manual} readOnly value={citation} rows={3} onFocus={(event) => event.currentTarget.select()} className="mt-1 block w-full rounded border border-line bg-paper p-2 text-ink" />
    </label>}
  </div>;
}
