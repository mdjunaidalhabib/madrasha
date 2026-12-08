import { describe, expect, it } from "vitest";
import {
  addDays,
  daysBetween,
  expandWeekly,
  localDate,
  localTime,
  todayRange,
  weekRange,
  weekdayOf,
  zonedDateTimeToUtc,
} from "../online-class.time";

describe("online-class time helpers (Asia/Dhaka)", () => {
  it("interprets start_time as Dhaka wall clock (UTC+6)", () => {
    expect(zonedDateTimeToUtc("2026-12-10", "10:00").toISOString()).toBe("2026-12-10T04:00:00.000Z");
    // Early-morning Dhaka time is still the previous UTC day.
    expect(zonedDateTimeToUtc("2026-12-10", "05:30").toISOString()).toBe("2026-12-09T23:30:00.000Z");
  });

  it("formats local date/time in Dhaka regardless of server zone", () => {
    const at = new Date("2026-12-09T19:15:00.000Z"); // 01:15 on the 10th in Dhaka
    expect(localDate(at)).toBe("2026-12-10");
    expect(localTime(at)).toBe("01:15");
  });

  it("today's range is the Dhaka calendar day", () => {
    const { start, end } = todayRange(new Date("2026-12-09T19:15:00.000Z"));
    expect(start.toISOString()).toBe("2026-12-09T18:00:00.000Z");
    expect(end.toISOString()).toBe("2026-12-10T18:00:00.000Z");
  });

  it("week runs Saturday to Friday", () => {
    // 2026-12-10 is a Thursday.
    const { start, end } = weekRange(new Date("2026-12-10T06:00:00.000Z"));
    expect(start.toISOString()).toBe("2026-12-04T18:00:00.000Z"); // Sat 05 Dec 00:00 Dhaka
    expect(end.toISOString()).toBe("2026-12-11T18:00:00.000Z"); // Sat 12 Dec 00:00 Dhaka
    // On Saturday itself the week starts that day.
    expect(weekRange(new Date("2026-12-05T03:00:00.000Z")).start.toISOString()).toBe("2026-12-04T18:00:00.000Z");
  });

  it("calendar arithmetic", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(daysBetween("2026-12-01", "2027-01-01")).toBe(31);
    expect(weekdayOf("2026-12-11")).toBe(5); // Friday
  });

  it("expands weekly classes on the chosen weekdays only, inclusive range", () => {
    const occ = expandWeekly({
      startDate: "2026-12-05", // Sat
      endDate: "2026-12-19", // Sat
      weekdays: [6, 1], // Sat, Mon
      startTime: "20:00",
      durationMinutes: 45,
    });
    expect(occ.map((o) => o.date)).toEqual(["2026-12-05", "2026-12-07", "2026-12-12", "2026-12-14", "2026-12-19"]);
    expect(occ[0].startsAt.toISOString()).toBe("2026-12-05T14:00:00.000Z");
    expect(occ[0].endsAt.toISOString()).toBe("2026-12-05T14:45:00.000Z");
  });

  it("uses the local (Dhaka) date's weekday even when the UTC date differs", () => {
    // 02:00 Dhaka on Sunday is still Saturday in UTC.
    const occ = expandWeekly({ startDate: "2026-12-06", endDate: "2026-12-06", weekdays: [0], startTime: "02:00", durationMinutes: 30 });
    expect(occ).toHaveLength(1);
    expect(occ[0].startsAt.toISOString()).toBe("2026-12-05T20:00:00.000Z");
  });
});
