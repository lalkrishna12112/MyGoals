import { describe, expect, it } from "vitest";
import { isWeekendDate, localDateKey, shiftDateKey } from "./local-date";

describe("local date helpers", () => {
  it("uses the requested time zone when deriving the calendar date", () => {
    expect(
      localDateKey(new Date("2026-12-24T20:00:00.000Z"), "Asia/Kolkata"),
    ).toBe("2026-12-25");
  });

  it("shifts across month and leap-day boundaries", () => {
    expect(shiftDateKey("2028-02-28", 1)).toBe("2028-02-29");
    expect(shiftDateKey("2028-03-01", -1)).toBe("2028-02-29");
  });

  it("identifies weekends from the local calendar date", () => {
    expect(isWeekendDate("2026-12-25")).toBe(false);
    expect(isWeekendDate("2026-12-26")).toBe(true);
  });
});
