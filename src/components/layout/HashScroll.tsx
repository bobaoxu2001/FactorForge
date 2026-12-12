"use client";

import { useEffect } from "react";

/**
 * Streamed fragments can initially live inside a hidden container. Retry for
 * up to eight seconds, unless the URL changes or the reader intervenes.
 */
export default function HashScroll() {
  useEffect(() => {
    let frame: number | undefined;
    const events = ["wheel", "touchstart", "keydown"] as const;
    const stop = () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      events.forEach((event) => window.removeEventListener(event, stop));
    };
    const start = (event?: HashChangeEvent) => {
      const { href, hash } = window.location;
      // Native events can arrive after another fragment has been selected.
      if (event?.newURL && event.newURL !== href) return;
      stop();
      if (!hash) return;
      let id: string;
      try {
        id = decodeURIComponent(hash.slice(1));
      } catch {
        return;
      }
      const deadline = performance.now() + 8000;
      const attempt = () => {
        // Next.js may change the URL via pushState without a hashchange event.
        if (window.location.href !== href || performance.now() >= deadline) return stop();
        const el = document.getElementById(id);
        if (el && el.getClientRects().length > 0) {
          stop();
          el.scrollIntoView();
          return;
        }
        frame = requestAnimationFrame(attempt);
      };
      events.forEach((event) => window.addEventListener(event, stop, { passive: true }));
      attempt();
    };
    window.addEventListener("hashchange", start);
    start();
    return () => {
      stop();
      window.removeEventListener("hashchange", start);
    };
  }, []);
  return null;
}
