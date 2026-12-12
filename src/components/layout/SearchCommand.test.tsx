import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SearchCommand from "./SearchCommand";

const claim = { title: "A-C18", href: "/events/ai-datacenter-shock/evidence#A-C18", category: "Claim", description: "Reported Qualcomm earnings miss", keywords: [] };

beforeEach(() => { vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => Response.json([claim]))); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("SearchCommand", () => {
  it("opens with keyboard shortcut and searches routes", () => {
    render(<SearchCommand />);
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(screen.getByRole("dialog", { name: /Search FactorForge/i })).toBeInTheDocument();

    fireEvent.change(screen.getByRole("textbox", { name: /Search research/i }), { target: { value: "reports" } });
    expect(screen.getByRole("link", { name: /Reports/i })).toHaveAttribute("href", "/reports");
  });

  it("shows an empty state when nothing matches", async () => {
    render(<SearchCommand />);
    fireEvent.click(screen.getByRole("button", { name: /Search FactorForge/i }));
    fireEvent.change(screen.getByRole("textbox", { name: /Search research/i }), { target: { value: "zzzz-no-match" } });
    expect(await screen.findByText(/No results found/i)).toBeInTheDocument();
  });

  it("resolves a pasted claim, preserves focus and reuses the index on reopening", async () => {
    render(<SearchCommand />);
    expect(fetch).not.toHaveBeenCalled();
    const trigger = screen.getByRole("button", { name: /Search FactorForge/i });
    fireEvent.click(trigger);
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "[A-C18]" } });
    const link = await screen.findByRole("link", { name: /A-C18/ });
    expect(link).toHaveAttribute("href", claim.href);
    expect(input).toHaveFocus();
    const follow = vi.fn((event: Event) => event.preventDefault());
    link.addEventListener("click", follow);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(follow).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(trigger);
    expect(screen.getByRole("link", { name: /A-C18/ })).toHaveAttribute("href", claim.href);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("keeps ordinary results available on failure and retries without reopening", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response("", { status: 503 }));
    render(<SearchCommand />);
    fireEvent.click(screen.getByRole("button", { name: /Search FactorForge/i }));
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "KNX" } });
    expect(screen.getByRole("link", { name: /Knight-Swift Transportation/ })).toHaveAttribute("href", "/research/freight/companies/KNX");
    const retry = await screen.findByRole("button", { name: /Retry references/i });
    fireEvent.change(input, { target: { value: "A-C18" } });
    fireEvent.click(retry);
    expect(await screen.findByRole("link", { name: /A-C18/ })).toHaveAttribute("href", claim.href);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("cancels a closed dialog's load and ignores its late response after reopening", async () => {
    let finish!: (response: Response) => void;
    vi.mocked(fetch).mockImplementationOnce(() => new Promise<Response>((resolve) => { finish = resolve; }));
    render(<SearchCommand />);
    const trigger = screen.getByRole("button", { name: /Search FactorForge/i });
    fireEvent.click(trigger);
    const firstSignal = vi.mocked(fetch).mock.calls[0][1]?.signal;
    fireEvent.keyDown(window, { key: "Escape" });
    expect(firstSignal?.aborted).toBe(true);
    fireEvent.click(trigger);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "A-C18" } });
    expect(await screen.findByRole("link", { name: /A-C18/ })).toHaveAttribute("href", claim.href);
    await act(async () => { finish(Response.json([])); });
    expect(screen.getByRole("link", { name: /A-C18/ })).toHaveAttribute("href", claim.href);
    expect(screen.getByRole("textbox")).toHaveFocus();
  });

  it("keeps keyboard focus inside the dialog when a local result leaves the visible list", async () => {
    let finish!: (response: Response) => void;
    vi.mocked(fetch).mockImplementationOnce(() => new Promise<Response>((resolve) => { finish = resolve; }));
    render(<SearchCommand />);
    fireEvent.click(screen.getByRole("button", { name: /Search FactorForge/i }));
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "KNX" } });
    fireEvent.keyDown(input, { key: "ArrowUp" });
    const lastResult = screen.getAllByRole("link").at(-1);
    expect(lastResult).toHaveFocus();
    const incoming = Array.from({ length: 8 }, (_, i) => ({ ...claim, title: `KNX-${i}`, href: `/events/test#KNX-${i}` }));
    await act(async () => { finish(Response.json(incoming)); });
    expect(lastResult).not.toBeInTheDocument();
    expect(input).toHaveFocus();
  });

  it("supports arrows, keeps Tab inside, and restores focus and scroll on Escape", () => {
    document.body.style.overflow = "auto";
    render(<SearchCommand />);
    const trigger = screen.getByRole("button", { name: /Search FactorForge/i });
    trigger.focus();
    fireEvent.click(trigger);
    const input = screen.getByRole("textbox", { name: /Search research/i });
    expect(input).toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");
    const links = screen.getAllByRole("link");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(links[0]).toHaveFocus();
    fireEvent.keyDown(links[0], { key: "ArrowUp" });
    expect(links.at(-1)).toHaveFocus();
    fireEvent.keyDown(links.at(-1)!, { key: "Tab" });
    expect(input).toHaveFocus();
    fireEvent.keyDown(input, { key: "Tab", shiftKey: true });
    expect(links.at(-1)).toHaveFocus();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(document.body.style.overflow).toBe("auto");
    document.body.style.overflow = "";
  });

  it("opens the first research result with Enter and closes the dialog", () => {
    render(<SearchCommand />);
    fireEvent.click(screen.getByRole("button", { name: /Search FactorForge/i }));
    const input = screen.getByRole("textbox", { name: /Search research/i });
    fireEvent.change(input, { target: { value: "Binance evidence" } });
    const link = screen.getByRole("link", { name: /Binance.*evidence/i });
    // Prevent jsdom navigation while retaining the real link click and close behavior.
    link.addEventListener("click", (event) => event.preventDefault());
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("portals the modal outside the sticky header and closes on backdrop click", () => {
    const { container } = render(<header><SearchCommand /></header>);
    fireEvent.click(screen.getByRole("button", { name: /Search FactorForge/i }));
    const dialog = screen.getByRole("dialog");
    expect(container.contains(dialog)).toBe(false);
    fireEvent.mouseDown(dialog);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
