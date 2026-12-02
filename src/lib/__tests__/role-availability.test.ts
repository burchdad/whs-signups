import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { eventOpenPositions, matchesRoleAvailability, roleAvailability, roleAvailabilityLabel } from "../availability";
import { events } from "../demo-data";
import type { VolunteerEvent } from "../types";
import { EventCard } from "@/components/event-card";
import Home from "@/app/page";
import EventsPage from "@/app/events/page";
import SportPage from "@/app/[sport]/page";

const mock = vi.hoisted(() => ({ listPublicEvents: vi.fn(), getSportPhotoMap: vi.fn(async () => ({})) }));
vi.mock("@/lib/repository", () => mock);
const future: VolunteerEvent = { ...events[0], startsAt: "2099-01-05T12:00:00Z", eventDate: "2099-01-05", title: "Adult-full student-open test" };
const student = future.slots[0];
const adult = future.slots[2];
const mix: VolunteerEvent = {
  ...future,
  slots: [{ ...student, capacity: 2, filled: 0 }, { ...adult, capacity: 1, filled: 1 }],
};
const adultOpen: VolunteerEvent = { ...future, id: "adult-open", title: "Adult-open event", slug: "adult-open", slots: [{ ...adult, capacity: 2, filled: 1 }] };

describe("role-specific volunteer availability", () => {
  it("never treats open student positions as open adult positions", () => {
    const roles = roleAvailability(mix);
    expect(roles.student.open).toBe(2);
    expect(roles.adult.open).toBe(0);
    expect(roleAvailabilityLabel(roles.adult)).toBe("Full · Waitlist available");
    expect(roleAvailabilityLabel(roles.student)).toBe("2 open positions");
    expect(matchesRoleAvailability(mix, "adult", "open")).toBe(false);
    expect(matchesRoleAvailability(mix, "student", "open")).toBe(true);
    expect(matchesRoleAvailability(mix, "adult", "full")).toBe(true);
    expect(matchesRoleAvailability(mix, "student", "full")).toBe(false);
  });
  it("does not count closed or hidden positions; retains other and generic roles accurately", () => {
    const event = { ...future, slots: [
      { ...student, isOpen: false, capacity: 5 },
      { ...adult, isVisible: false, capacity: 8 },
      { ...student, category: "Volunteers", name: "Adult Volunteer - Early", capacity: 1, filled: 0 },
      { ...adult, category: "Ticket Table", name: "Ticket Table", capacity: 3, filled: 1 },
      { ...adult, category: "Adult Volunteers", capacity: 1, filled: 1 },
    ] };
    const groups = roleAvailability(event);
    expect(groups.student.open).toBe(0);
    expect(roleAvailabilityLabel(groups.student)).toBe("Signups closed");
    expect(roleAvailabilityLabel(groups.adult)).toBe("1 open position · Waitlist for full shifts");
    expect(groups.other.open).toBe(2);
    expect(groups.adult.open + groups.student.open + groups.other.open).toBe(eventOpenPositions(event));
    expect(roleAvailabilityLabel(roleAvailability(adultOpen).student)).toBe("No positions listed");
    expect(roleAvailabilityLabel(roleAvailability({ ...mix, isArchived: true }).student)).toBe("Signups closed");
  });
  it("renders shared public event card with explicit roles", () => {
    const html = renderToStaticMarkup(createElement(EventCard, { event: mix }));
    expect(html).toContain("Adults:");
    expect(html).toContain("Full · Waitlist available");
    expect(html).toContain("Students:");
    expect(html).toContain("2 open positions");
    expect(html).not.toContain("2 open volunteer positions");
  });
  it("renders the homepage and sport page with role availability", async () => {
    mock.listPublicEvents.mockResolvedValue([mix, adultOpen]);
    const home = renderToStaticMarkup(await Home());
    expect(home).toContain("Adult spots open");
    expect(home).toContain("Student spots open");
    expect(home).toContain("Full · Waitlist available");
    const sport = renderToStaticMarkup(await SportPage({ params: Promise.resolve({ sport: "volleyball" }) }));
    expect(sport).toContain("Full · Waitlist available");
    expect(sport).toContain("2 open positions");
  });
  it("filters the actual Events route by the selected role and availability", async () => {
    mock.listPublicEvents.mockResolvedValue([mix, adultOpen]);
    const html = renderToStaticMarkup(await EventsPage({ searchParams: Promise.resolve({ role: "adult", availability: "open" }) }));
    expect(html).toContain("Adult-open event");
    expect(html).not.toContain("Adult-full student-open test");
    expect(html).toContain("All volunteer roles");
    const waitlist = renderToStaticMarkup(await EventsPage({ searchParams: Promise.resolve({ role: "adult", availability: "full" }) }));
    expect(waitlist).toContain("Adult-full student-open test");
    expect(waitlist).not.toContain("Adult-open event");
  });
});
