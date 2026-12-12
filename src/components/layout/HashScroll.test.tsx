import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HashScroll from "./HashScroll";

const frames = new Map<number, FrameRequestCallback>();
let nextId = 0;
function tick() {
  for (const [id, callback] of [...frames]) {
    frames.delete(id);
    callback(performance.now());
  }
}

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.set(++nextId, callback);
    return nextId;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
});
afterEach(() => {
  cleanup();
  frames.clear();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

function reveal(id: string) {
  const el = document.getElementById(id)!;
  el.getClientRects = () => [new DOMRect()] as unknown as DOMRectList;
  el.scrollIntoView = vi.fn();
  return el.scrollIntoView;
}

describe("streamed fragment navigation", () => {
  it("ignores a malformed escape without crashing the application shell", () => {
    window.history.replaceState(null, "", "/#%E0%A4%A");
    render(<HashScroll />);
    expect(frames.size).toBe(0);
  });

  it("waits for a decoded target to become visible, then scrolls once", () => {
    window.history.replaceState(null, "", "/#a%20b");
    render(<><HashScroll /><div id="a b" /></>);
    tick();
    const scroll = reveal("a b");
    tick();
    tick();
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(frames.size).toBe(0);
  });

  it.each(["/", "/#new", "/another#old"])("abandons stale frames after router navigation to %s", (url) => {
    window.history.replaceState(null, "", "/#old");
    render(<><HashScroll /><div id="old" /></>);
    window.history.pushState(null, "", url); // No hashchange event.
    const scroll = reveal("old");
    tick();
    expect(scroll).not.toHaveBeenCalled();
    expect(frames.size).toBe(0);
  });

  it("retries only the newest fragment and respects a subsequent reader interruption", () => {
    window.history.replaceState(null, "", "/#old");
    render(<><HashScroll /><div id="old" /><div id="new" /></>);
    window.history.replaceState(null, "", "/#new");
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    const oldScroll = reveal("old");
    const newScroll = reveal("new");
    tick();
    expect(oldScroll).not.toHaveBeenCalled();
    expect(newScroll).toHaveBeenCalledTimes(1);
    window.history.replaceState(null, "", "/#late");
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    expect(frames.size).toBe(1);
    window.dispatchEvent(new Event("wheel"));
    expect(frames.size).toBe(0);
  });
});
