import { describe, expect, it } from "vitest";
import { publicSendError } from "../send-error.util";

describe("publicSendError", () => {
  it.each([
    "Gateway error 301: Failed for low balance",
    "Gateway error 9: ব্যালেন্স নেই",
    "Gateway responded 500: <html>oops</html>",
    "fetch failed",
    "Unexpected error",
    "expired",
  ])("hides %s", (raw) => {
    const text = publicSendError(raw)!;
    expect(text).toContain("সাময়িক কারিগরি কারণে SMS পাঠানো যায়নি");
    expect(text).not.toContain(raw);
  });

  it("says so when the number is wrong", () => {
    expect(publicSendError("Gateway error 105: Invalid mobile number")).toContain("নম্বরটি সঠিক নয়");
  });

  it("keeps our own reasons and empty values", () => {
    expect(publicSendError("আপনার SMS ব্যালেন্স শেষ")).toBe("আপনার SMS ব্যালেন্স শেষ");
    expect(publicSendError(null)).toBeNull();
    expect(publicSendError("535 auth failed", "EMAIL")).toContain("ইমেইলটি পাঠানো যায়নি");
  });
});
