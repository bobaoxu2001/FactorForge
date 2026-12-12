import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Navigation from "./Navigation";

const router = vi.hoisted(() => ({ path: "/events/ai-datacenter-shock/impact" }));
vi.mock("next/navigation", () => ({ usePathname: () => router.path }));

let media: EventTarget & { matches: boolean };
beforeEach(() => {
  media = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", () => media);
  vi.stubGlobal("fetch", vi.fn(async () => Response.json([])));
  // jsdom lacks the native dialog's showModal and close methods.
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
  document.body.style.overflow = "auto";
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.body.style.overflow = "";
  router.path = "/events/ai-datacenter-shock/impact";
});

const openDrawer = () => {
  const trigger = screen.getByRole("button", { name: "Open navigation" });
  fireEvent.click(trigger);
  return { trigger, dialog: screen.getByRole("dialog", { name: "Site navigation" }) };
};

describe("mobile navigation", () => {
  it("focuses the close control, keeps case highlighting and restores focus on cancel", () => {
    render(<Navigation />);
    const { dialog, trigger } = openDrawer();
    expect(within(dialog).getByRole("button", { name: "Close navigation" })).toHaveFocus();
    expect(within(dialog).getByRole("link", { name: "AI data-center restrictions" })).toHaveAttribute("aria-current", "page");
    expect(document.body.style.overflow).toBe("hidden");
    fireEvent(dialog, new Event("cancel"));
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(document.body.style.overflow).toBe("auto");
  });

  it("dismisses on the backdrop or brand link and unlocks after an orientation change", () => {
    render(<Navigation />);
    fireEvent.mouseDown(openDrawer().dialog);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const brand = within(openDrawer().dialog).getByRole("link", { name: /FactorForge/ });
    brand.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(brand);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const { trigger } = openDrawer();
    media.matches = true;
    act(() => { media.dispatchEvent(new Event("change")); });
    expect(trigger).not.toHaveFocus();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("auto");
  });

  it("hands off to search without leaving the page locked", () => {
    render(<Navigation />);
    const { dialog } = openDrawer();
    fireEvent.keyDown(dialog, { key: "k", ctrlKey: true });
    expect(screen.queryByRole("dialog", { name: "Site navigation" })).toBeNull();
    expect(screen.getByRole("textbox")).toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(document.body.style.overflow).toBe("auto");
  });

  it("closes across history navigation", () => {
    const { rerender } = render(<Navigation />);
    openDrawer();
    router.path = "/theses";
    rerender(<Navigation />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.body.style.overflow).toBe("auto");
  });
});
