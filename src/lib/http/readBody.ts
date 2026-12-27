// Enforce the actual byte budget even when Content-Length is missing.
// Return null only for an oversized body. Invalid streams reject.
export async function readBody(request: Request, maxBytes: number): Promise<string | null> {
  if (!request.body) return "";
  if (Number(request.headers.get("content-length")) > maxBytes) {
    await request.body.cancel().catch(() => {});
    return null;
  }

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return text + decoder.decode();
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}
