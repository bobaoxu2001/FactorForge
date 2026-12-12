import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CopilotResponse } from "@/lib/intel/copilotTypes";
import { EMPTY_WORKSPACE, WORKSPACE_STORAGE_KEY, type WorkspaceState } from "@/lib/intel/workspace";
import CopilotPanel from "./CopilotPanel";

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const renderPanel = () => render(<CopilotPanel projectId="freight" hypotheses={[]} tickers={["KNX"]} stakeholders={[]} llmConfigured />);
const workspace = () => JSON.parse(localStorage.getItem(WORKSPACE_STORAGE_KEY)!) as WorkspaceState;
const result: CopilotResponse = {
  task: "research-plan", source: "deterministic", origin: "template-generated",
  facts: [], calculations: [], hypotheses: [], missing: [], followUps: [], unsupported: [], retrieved: [],
  warnings: ["Review source coverage."], interpretation: [{ text: "Check fuel.", evidenceIds: ["EV-KPI-diesel"] }],
};

describe("copilot workspace", () => {
  it("resets model sharing permission on text or workflow changes", () => {
    renderPanel();
    const task = screen.getByLabelText("Workflow");
    fireEvent.change(task, { target: { value: "notes-analysis" } });
    const consent = screen.getByRole("checkbox", { name: /Allow sending/ });
    fireEvent.click(consent);
    fireEvent.change(screen.getByLabelText("Your notes or document text"), { target: { value: "A new interview" } });
    expect(consent).not.toBeChecked();
    fireEvent.click(consent);
    fireEvent.change(task, { target: { value: "kpi-extract" } });
    expect(consent).not.toBeChecked();
  });

  it("saves an answer once under its actual workflow with citations and warnings, even after switching tasks", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => result }));
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    const save = await screen.findByRole("button", { name: "Save as draft" });
    fireEvent.change(screen.getByLabelText("Workflow"), { target: { value: "hypotheses" } });
    fireEvent.click(save);
    expect(workspace().drafts).toHaveLength(1);
    expect(workspace().drafts[0]).toMatchObject({ task: "research-plan", title: "Industry research plan", origin: "template-generated" });
    expect(workspace().drafts[0].body).toContain("[EV-KPI-diesel]");
    expect(workspace().drafts[0].body).toContain("Review source coverage.");
    expect(save).toBeDisabled();
  });

  it("reopens imported drafts for this project, with explicit confirmation before removal", () => {
    const draft = { id: "draft-1", projectId: "freight", task: "question", origin: "ai-generated", title: "Local draft", body: "Recheck costs.", createdAt: "2026-11-01T12:00:00Z" };
    const other = { ...draft, id: "draft-2", projectId: "another", title: "Other project" };
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify({ ...EMPTY_WORKSPACE, drafts: [draft, other] }));
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    renderPanel();
    const list = within(screen.getByRole("region", { name: "Saved drafts (1)" }));
    expect(list.queryByText("Other project")).not.toBeInTheDocument();
    fireEvent.click(list.getByText("Local draft"));
    expect(list.getByText("Recheck costs.")).toBeVisible();
    const remove = list.getByRole("button", { name: "Delete draft" });
    fireEvent.click(remove);
    expect(workspace().drafts).toHaveLength(2);
    fireEvent.click(remove);
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(workspace().drafts).toEqual([other]);
  });
});
