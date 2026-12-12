import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import AnthropicExposure from "./AnthropicExposure";

afterEach(cleanup);

describe("ANT Class N scenario", () => {
  it("reconciles the seven disclosed tranches against the closing count", () => {
    render(<AnthropicExposure />);
    const table = within(screen.getByRole("table", { name: "Class N placement tranches" }));
    const rows = table.getAllByRole("rowheader").map((cell) => cell.textContent);
    expect(rows).toEqual([
      "Google120,481,927", "NVIDIA120,481,927", "AMD30,120,481",
      "Broadcom12,048,192", "Micron12,048,192", "Microsoft12,048,192", "TSMC Partners6,024,096",
    ]);
    expect(screen.getByRole("status")).toHaveTextContent("313,253,007 Class N shares · $313.25M per $1");
    expect(screen.getByRole("status")).toHaveTextContent("+$1.57B");
    expect(table.getByRole("row", { name: /Microsoft/ })).toHaveTextContent("+$60.24M");
  });

  it("switches to pro forma holdings without adding Google’s subscription twice", async () => {
    const user = userEvent.setup();
    render(<AnthropicExposure />);
    await user.click(screen.getByRole("button", { name: "ANT down $10" }));
    const basis = screen.getByRole("button", { name: "Pro forma stakes" });
    basis.focus();
    await user.keyboard("{Enter}");
    expect(basis).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/already includes its placement shares/)).toBeInTheDocument();
    const table = within(screen.getByRole("table", { name: "Pro forma Class N stakes" }));
    expect(table.getAllByRole("rowheader")).toHaveLength(2);
    expect(table.getByRole("row", { name: /Amazon/ })).toHaveTextContent("1,936,452,353$1.94B−$19.36B");
    expect(table.getByRole("row", { name: /Google/ })).toHaveTextContent("1,774,959,745$1.77B−$17.75B");
    expect(screen.getByRole("status")).toHaveTextContent("3,711,412,098 Class N shares");
    expect(screen.getByRole("status")).toHaveTextContent("−$37.11B");
    await user.click(screen.getByRole("button", { name: "Placement only" }));
    expect(screen.getByRole("status")).toHaveTextContent("−$3.13B");
  });

  it("calculates both directions from unrounded shares and preserves the $1 sensitivity", () => {
    render(<AnthropicExposure />);
    const controls = within(screen.getByRole("group", { name: "Assumed ANT move per share" }));
    for (const [amount, change] of [[1, "$313.25M"], [5, "$1.57B"], [10, "$3.13B"]] as const) {
      for (const direction of ["down", "up"]) {
        const button = controls.getByRole("button", { name: `ANT ${direction} $${amount}` });
        fireEvent.click(button);
        expect(controls.getAllByRole("button", { pressed: true })).toEqual([button]);
        expect(screen.getByRole("status")).toHaveTextContent(`${direction === "down" ? "−" : "+"}${change}`);
        expect(screen.getByRole("status")).toHaveTextContent("$313.25M per $1");
      }
    }
  });

  it("identifies the hypothetical assumptions and links the primary disclosures", () => {
    render(<AnthropicExposure />);
    expect(screen.getByText(/one-for-one price changes/)).toBeInTheDocument();
    expect(screen.getByText(/Resale restrictions apply/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /424B4/ })).toHaveAttribute("href", "https://www.sec.gov/Archives/edgar/data/2130357/000162828026074944/anthropicpbc-424b4.htm");
    expect(screen.getByRole("link", { name: /Closing 8-K/ })).toHaveAttribute("href", "https://www.sec.gov/Archives/edgar/data/2130357/000162828026075973/ant-20261119.htm");
  });
});
