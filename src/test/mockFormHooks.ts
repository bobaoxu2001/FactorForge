import { vi } from "vitest";

// Next supplies the form hooks in production. Plain React 18 in jsdom
// requires a URL for form.action, and these tests only render the forms.
vi.mock("react-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-dom")>();
  return {
    ...actual,
    useFormState(action: unknown, initial: unknown) {
      if (typeof action !== "function") throw new TypeError("Expected a server action");
      return [initial, "/__test__/auth"];
    },
    useFormStatus: () => ({ pending: false }),
  };
});
