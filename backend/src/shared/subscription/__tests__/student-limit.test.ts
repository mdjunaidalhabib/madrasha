import { describe, expect, it } from "vitest";
import { studentCapacityState } from "../student-limit";

const now = new Date("2026-12-15T00:00:00Z");
const level = (limit: number | null, used: number) => studentCapacityState({ limit, used, now }).level;

describe("studentCapacityState", () => {
  it("warns at 10% and 5% seats left, then FULL / OVER", () => {
    expect(level(100, 89)).toBe("OK");
    expect(level(100, 90)).toBe("WARN_10");
    expect(level(100, 94)).toBe("WARN_10");
    expect(level(100, 95)).toBe("WARN_5");
    expect(level(100, 99)).toBe("WARN_5");
    expect(level(100, 100)).toBe("FULL");
    expect(level(100, 104)).toBe("OVER");
  });

  it("small limits still get at least one warning seat", () => {
    expect(level(10, 8)).toBe("OK");
    expect(level(10, 9)).toBe("WARN_5");
    expect(level(10, 10)).toBe("FULL");
  });

  it("no limit set = not enforced", () => {
    for (const limit of [null, 0]) {
      const s = studentCapacityState({ limit, used: 500, now });
      expect(s).toMatchObject({ level: "OK", enforced: false, limit: null });
    }
  });

  it("running exemption lifts enforcement; expired one does not", () => {
    const future = new Date(+now + 86_400_000);
    const past = new Date(+now - 1);
    expect(studentCapacityState({ limit: 100, used: 120, exemptUntil: future, now })).toMatchObject({ level: "OVER", enforced: false, exemptUntil: future });
    expect(studentCapacityState({ limit: 100, used: 120, exemptUntil: past, now })).toMatchObject({ enforced: true, exemptUntil: null });
  });
});
