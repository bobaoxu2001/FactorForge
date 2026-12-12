import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import SampleActions from "./SampleActions";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const citation = "Allen Xu (2026-11-03). Freight research\nFactorForge · freight-r3\nhttps://example.org/research/freight/sample";

it("copies the supplied citation even when the PDF is unavailable", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  render(<SampleActions citation={citation} />);
  fireEvent.click(screen.getByRole("button", { name: "Copy citation" }));
  expect(await screen.findByText("Citation copied.")).toBeInTheDocument();
  expect(writeText).toHaveBeenCalledWith(citation);
  expect(screen.queryByRole("link", { name: /PDF/ })).toBeNull();
});

it("selects the same citation for manual copying when clipboard access is denied", async () => {
  vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("Denied")) } });
  render(<SampleActions citation={citation} downloadHref="/sample.pdf" />);
  fireEvent.click(screen.getByRole("button", { name: "Copy citation" }));
  const field = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: /select and copy/i });
  expect(field).toHaveValue(citation);
  expect(field).toHaveFocus();
  expect(field.selectionEnd - field.selectionStart).toBe(citation.length);
  expect(screen.getByRole("link", { name: /PDF/ })).toHaveAttribute("href", "/sample.pdf");
});
