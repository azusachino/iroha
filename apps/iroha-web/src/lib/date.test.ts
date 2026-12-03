import { describe, expect, it } from "vitest";
import { parseCalendarDate, todayInTimezone } from "@iroha/shared/format/date";

describe("parseCalendarDate", () => {
  it("keeps a valid calendar date, or the date part of a timestamp", () => {
    expect(parseCalendarDate("2026-03-04")).toBe("2026-03-04");
    expect(parseCalendarDate("2026-03-04T00:00:00Z")).toBe("2026-03-04");
  });

  it("rejects an impossible calendar date", () => {
    expect(parseCalendarDate("2026-02-31")).toBeNull();
  });

  it("rejects anything that is not YYYY-MM-DD", () => {
    expect(parseCalendarDate("not-a-date")).toBeNull();
    expect(parseCalendarDate("2026/03/04")).toBeNull();
    expect(parseCalendarDate(null)).toBeNull();
    expect(parseCalendarDate(undefined)).toBeNull();
  });
});

describe("canonical default timezone", () => {
  it("uses Tokyo for the application calendar day", () => {
    expect(todayInTimezone(new Date("2026-08-14T15:00:00Z"))).toBe(
      "2026-08-15",
    );
  });

  it("keeps explicit timezone conversion available to machine callers", () => {
    expect(todayInTimezone(new Date("2026-08-14T15:00:00Z"), "UTC")).toBe(
      "2026-08-14",
    );
  });
});
