import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { isSaturdayBasketballEvent, isVolunteerScheduleExcluded } from "../schedule-policy";

describe("Saturday basketball volunteer schedule policy", () => {
  it("excludes boys and girls basketball Saturdays using the local calendar date", () => {
    expect(isSaturdayBasketballEvent("Basketball (Boys)", "2026-12-05")).toBe(true);
    expect(isSaturdayBasketballEvent("Basketball (Girls)", "2026-11-28")).toBe(true);
    expect(isSaturdayBasketballEvent("Basketball (Girls)", "2027-01-02")).toBe(true);
  });
  it("keeps non-Saturday basketball and other Saturday sports", () => {
    expect(isSaturdayBasketballEvent("Basketball (Boys)", "2026-12-04")).toBe(false);
    expect(isSaturdayBasketballEvent("Basketball (Girls)", "2026-12-06")).toBe(false);
    expect(isSaturdayBasketballEvent("Wrestling (Coed)", "2026-12-05")).toBe(false);
    expect(isSaturdayBasketballEvent("Volleyball", "2026-12-05")).toBe(false);
    expect(isVolunteerScheduleExcluded({ sport: "Choir", eventDate: "2026-12-05" })).toBe(false);
  });
  it("only accepts actual calendar dates, without timestamp rollover", () => {
    expect(isSaturdayBasketballEvent("Basketball (Boys)", "2026-12-04T23:30:00-06:00")).toBe(false);
    expect(isSaturdayBasketballEvent("Basketball (Girls)", "2026-02-30")).toBe(false);
    expect(isSaturdayBasketballEvent("Basketball (Girls)", "")).toBe(false);
  });
  it("filters the shared public schedule without mutating event or signup history", () => {
    const fixture = [
      { sport: "Basketball (Boys)", eventDate: "2026-12-05", id: "boys-sat" },
      { sport: "Basketball (Girls)", eventDate: "2026-12-05", id: "girls-sat" },
      { sport: "Basketball (Girls)", eventDate: "2026-12-04", id: "girls-fri" },
      { sport: "Wrestling (Coed)", eventDate: "2026-12-05", id: "wrestling-sat" },
    ];
    expect(fixture.filter(event => !isVolunteerScheduleExcluded(event)).map(event => event.id)).toEqual(["girls-fri", "wrestling-sat"]);
    expect(fixture).toHaveLength(4);
  });
  it("applies the filter both to reads and signup creation, while keeping admin and import boundaries", () => {
    const repository = readFileSync(new URL("../repository.ts", import.meta.url), "utf8");
    const importer = readFileSync(new URL("../../app/api/import/publish/route.ts", import.meta.url), "utf8");
    expect(repository).toContain("return (await listPublishedEvents()).filter((event) => !isVolunteerScheduleExcluded(event))");
    expect(repository).toContain("const allEvents = await listPublishedEvents()");
    expect(repository).toContain("isSaturdayBasketballEvent(String(row.sport_name), String(row.event_date))");
    expect(repository).toContain("extract(dow from e.event_date) = 6");
    expect(repository).toContain("isSaturdayBasketballEvent(String(existing.sport_name), String(existing.event_date))");
    expect(importer).toContain("skippedSaturdayBasketball += 1");
  });
});
