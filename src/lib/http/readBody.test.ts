// @vitest-environment node
import { expect, it, vi } from "vitest";
import { readBody } from "./readBody";
import { POST as csp } from "@/app/api/csp-report/route";

it("decodes split UTF-8 characters exactly at the limit", async () => {
  const bytes = new TextEncoder().encode("研");
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes.slice(0, 1));
      controller.enqueue(bytes.slice(1));
      controller.close();
    },
  });
  const init = { method: "POST", body, duplex: "half" };
  const request = new Request("http://localhost", init);
  expect(await readBody(request, 3)).toBe("研");
  expect(request.body?.locked).toBe(false);
});

it("stops a chunked transfer on overflow and releases the stream", async () => {
  const cancel = vi.fn();
  const body = new ReadableStream({ pull(controller) { controller.enqueue(new Uint8Array(4)); }, cancel });
  const init = { method: "POST", body, duplex: "half", headers: { "content-length": "1" } };
  const request = new Request("http://localhost", init);
  expect(await readBody(request, 5)).toBeNull();
  expect(cancel).toHaveBeenCalledOnce();
  expect(request.body?.locked).toBe(false);
});

it("enforces the CSP limit in bytes, not characters", async () => {
  const request = new Request("http://localhost", { method: "POST", body: "研".repeat(6000) });
  expect((await csp(request)).status).toBe(413);
});
