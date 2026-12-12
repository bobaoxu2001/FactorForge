import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_WORKSPACE, workspaceReducer, type WorkspaceAction } from "@/lib/intel/workspace";
import PrimaryResearchWorkspace from "./PrimaryResearchWorkspace";

const mock = vi.hoisted(() => ({ dispatch: vi.fn(), ready: true }));
vi.mock("./useWorkspace", () => ({
  useWorkspace: () => ({ state: EMPTY_WORKSPACE, ready: mock.ready, persisted: true, dispatch: mock.dispatch }),
}));

afterEach(cleanup);
beforeEach(() => { mock.dispatch.mockReset().mockReturnValue(null); mock.ready = true; });

function importFile(contents: unknown) {
  const file = { text: async () => JSON.stringify(contents) };
  fireEvent.change(screen.getByLabelText("Import workspace JSON"), { target: { files: [file] } });
}

describe("primary research workspace", () => {
  it("dispatches a merge rather than replacing current research records", async () => {
    render(<PrimaryResearchWorkspace projectId="freight" stakeholders={[]} />);
    importFile({ version: 1, memoEdits: { freight: { "industry-background": "Imported research note" } } });
    await waitFor(() => expect(mock.dispatch).toHaveBeenCalledWith(expect.objectContaining({
      type: "import",
      state: expect.objectContaining({ memoEdits: { freight: { "industry-background": "Imported research note" } } }),
    })));
    expect(screen.getByText(/Workspace merged:/)).toHaveTextContent(/Existing entries were kept on conflicts/);
  });

  it("does not dispatch unrelated JSON or a newer unsupported workspace", async () => {
    render(<PrimaryResearchWorkspace projectId="freight" stakeholders={[]} />);
    importFile({ unrelated: "JSON" });
    await screen.findByText(/Choose a supported FactorForge workspace export/);
    expect(mock.dispatch).not.toHaveBeenCalled();
    importFile({ version: 99, interviews: [] });
    await waitFor(() => expect(screen.getByText(/Choose a supported FactorForge workspace export/)).toBeInTheDocument());
    expect(mock.dispatch).not.toHaveBeenCalled();
  });

  it("keeps import and export unavailable until local records have loaded", () => {
    mock.ready = false;
    render(<PrimaryResearchWorkspace projectId="freight" stakeholders={[]} />);
    expect(screen.getByRole("button", { name: "Export workspace (JSON)" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Import…" })).toBeDisabled();
  });

  it("records quotation consent separately for each interview", () => {
    render(<PrimaryResearchWorkspace projectId="freight" stakeholders={[]} />);
    const notes = screen.getByLabelText("Notes");
    const consent = screen.getByRole("checkbox", { name: /Source consented to being quoted/ });
    const save = screen.getByRole("button", { name: "Save interview" });
    fireEvent.change(notes, { target: { value: "First interview notes" } });
    fireEvent.click(consent);
    fireEvent.click(save);
    expect(mock.dispatch).toHaveBeenLastCalledWith(expect.objectContaining({ record: expect.objectContaining({ consentToQuote: true }) }));
    fireEvent.change(notes, { target: { value: "Second interview notes" } });
    fireEvent.click(save);
    expect(mock.dispatch).toHaveBeenLastCalledWith(expect.objectContaining({ record: expect.objectContaining({ consentToQuote: false }) }));
  });

  it("requires an anonymised document reference and keeps notes intact on failure", () => {
    render(<PrimaryResearchWorkspace projectId="freight" stakeholders={[]} />);
    const notes = screen.getByLabelText("Notes");
    const ref = screen.getByLabelText("Document reference");
    const save = screen.getByRole("button", { name: "Save interview" });
    fireEvent.change(notes, { target: { value: "Spot prices were flat." } });
    fireEvent.change(ref, { target: { value: "calls/staff@example.test.pdf" } });
    fireEvent.click(save);
    expect(mock.dispatch).not.toHaveBeenCalled();
    expect(notes).toHaveValue("Spot prices were flat.");
    expect(screen.getByText(/anonymised document reference/)).toBeInTheDocument();
    fireEvent.change(ref, { target: { value: "calls/october.pdf" } });
    fireEvent.click(save);
    expect(mock.dispatch).toHaveBeenCalledWith(expect.objectContaining({ record: expect.objectContaining({ documentRef: "calls/october.pdf" }) }));
  });

  it("requires a new acknowledgement after screened text changes", () => {
    render(<PrimaryResearchWorkspace projectId="freight" stakeholders={[]} />);
    const notes = screen.getByLabelText("Notes");
    fireEvent.change(notes, { target: { value: "Contact analyst@example.test" } });
    const acknowledgement = screen.getByRole("checkbox", { name: /I confirm these notes/ });
    fireEvent.click(acknowledgement);
    fireEvent.change(notes, { target: { value: "Contact another@example.test regarding next month" } });
    fireEvent.click(screen.getByRole("button", { name: "Save interview" }));
    expect(acknowledgement).not.toBeChecked();
    expect(mock.dispatch).not.toHaveBeenCalled();
  });

  it.each(["change", "input"] as const)("preserves interview text when a cleared date emits %s", (event) => {
    mock.dispatch.mockImplementation((action: WorkspaceAction) => {
      try { workspaceReducer(EMPTY_WORKSPACE, action); return null; }
      catch (error) { return error instanceof Error ? error.message : String(error); }
    });
    render(<PrimaryResearchWorkspace projectId="freight" stakeholders={[{ id: "carrier", label: "Carrier", why: "Direct market observations", hypothesisIds: [], questions: [], cautions: [] }]} />);
    fireEvent[event](screen.getByLabelText("Interview date"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "Spot rates stayed flat this month." } });
    fireEvent.click(screen.getByRole("button", { name: "Save interview" }));
    expect(screen.getByText("Choose a valid interview date.")).toBeInTheDocument();
    expect(screen.getByLabelText("Notes")).toHaveValue("Spot rates stayed flat this month.");
  });
});
