import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { events } from "../demo-data";
import { slotSignupState, signupAvailabilityLabel, eventStatus } from "../availability";
import type { Signup, VolunteerEvent } from "../types";

const mocked = vi.hoisted(() => ({
  getEventAndSlot: vi.fn(),
  email: vi.fn(async () => ({ data: { id: "fake-email" }, error: null })),
}));
vi.mock("@/lib/repository", () => ({ getEventAndSlot: mocked.getEventAndSlot }));
vi.mock("../db", () => ({ hasDatabaseUrl: () => false }));
vi.mock("../admin-access", () => ({ getOrganizationEmailSettings: vi.fn() }));
vi.mock("resend", () => ({ Resend: class { emails = { send: mocked.email }; } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), notFound: () => { throw new Error("not-found"); } }));

import SignupPage from "@/app/signup/[slotId]/page";
import ConfirmationPage from "@/app/signup/confirmation/page";
import { sendSignupEmails } from "../email/service";

const now = new Date("2026-01-01T00:00:00Z");
const futureEvent: VolunteerEvent = { ...events[0], startsAt: "2099-08-07T15:00:00Z" };
const slot = futureEvent.slots[0];
const full = { ...slot, filled: slot.capacity };
const signup: Signup = { id: "signup-id", organizationId: futureEvent.organizationId, eventId: futureEvent.id, slotId: slot.id, firstName: "Test", lastName: "Volunteer", email: "test@example.invalid", normalizedEmail: "test@example.invalid", phone: "9035550100", status: "waitlisted", cancellationTokenHash: "hash", createdAt: "2026-01-01T00:00:00Z" };

describe("waitlist states", () => {
  it("distinguishes open, full-but-waitlistable and closed positions", () => {
    expect(slotSignupState(futureEvent, slot, now)).toBe("open");
    expect(slotSignupState(futureEvent, full, now)).toBe("waitlist");
    expect(slotSignupState(futureEvent, { ...full, isOpen: false }, now)).toBe("closed");
    expect(slotSignupState(futureEvent, { ...full, isVisible: false }, now)).toBe("closed");
    expect(slotSignupState({ ...futureEvent, isArchived: true }, full, now)).toBe("closed");
    expect(signupAvailabilityLabel(futureEvent, { ...full, isOpen: false }, now)).not.toContain("waitlist");
    expect(eventStatus({ ...futureEvent, slots: [full] }, now)).toBe("full");
    expect(eventStatus({ ...futureEvent, slots: [{ ...full, isOpen: false }] }, now)).toBe("closed");
  });

  it("renders a join-waitlist form and explains no reserved position", async () => {
    mocked.getEventAndSlot.mockResolvedValue({ event: futureEvent, slot: full });
    const html = renderToStaticMarkup(await SignupPage({ params: Promise.resolve({ slotId: full.id }) }));
    expect(html).toContain("Join waitlist");
    expect(html).toContain("does not reserve a spot");
    expect(html).not.toContain("Confirm signup");
  });

  it("renders the normal signup form with final-status warning", async () => {
    mocked.getEventAndSlot.mockResolvedValue({ event: futureEvent, slot });
    const html = renderToStaticMarkup(await SignupPage({ params: Promise.resolve({ slotId: slot.id }) }));
    expect(html).toContain("Confirm signup");
    expect(html).toContain("may be added to the waitlist");
  });

  it("does not render a form for a closed position", async () => {
    mocked.getEventAndSlot.mockResolvedValue({ event: futureEvent, slot: { ...full, isOpen: false } });
    const html = renderToStaticMarkup(await SignupPage({ params: Promise.resolve({ slotId: slot.id }) }));
    expect(html).toContain("not accepting signups");
    expect(html).not.toContain("Confirm signup");
    expect(html).not.toContain("Join waitlist");
  });

  it("does not show confirmed status or calendar links for waitlist or unknown results", async () => {
    mocked.getEventAndSlot.mockResolvedValue({ event: futureEvent, slot });
    const html = renderToStaticMarkup(await ConfirmationPage({ searchParams: Promise.resolve({ slot: slot.id, status: "waitlisted" }) }));
    expect(html).toContain("do not have a confirmed volunteer spot");
    expect(html).not.toContain("Add to Google Calendar");
    const unknown = renderToStaticMarkup(await ConfirmationPage({ searchParams: Promise.resolve({ slot: slot.id }) }));
    expect(unknown).toContain("Status unavailable");
    expect(unknown).not.toContain("Your commitment is confirmed");
    const confirmed = renderToStaticMarkup(await ConfirmationPage({ searchParams: Promise.resolve({ slot: slot.id, status: "confirmed" }) }));
    expect(confirmed).toContain("Add to Google Calendar");
  });

  it("sends distinct waitlist and promotion notification keys and calendar only on confirmation", async () => {
    const previous = process.env.RESEND_API_KEY;
    process.env.RESEND_API_KEY = "fake-test-key";
    try {
      mocked.email.mockClear();
      await sendSignupEmails({ signup, event: futureEvent, slot, cancellationToken: "test-token" });
      await sendSignupEmails({ signup: { ...signup, status: "confirmed" }, event: futureEvent, slot, cancellationToken: "new-test-token", promoted: true });
      expect(mocked.email).toHaveBeenCalledTimes(4);
      const calls = mocked.email.mock.calls as unknown as Array<[ {subject: string; text: string}, {idempotencyKey: string}]>;
      expect(calls[0][0].text).toContain("do not have a confirmed spot");
      expect(calls[0][0].text).not.toContain("Add to Google Calendar");
      expect(calls[2][0].subject).toContain("spot opened");
      expect(calls[2][0].text).toContain("Add to Google Calendar");
      expect(calls[0][1].idempotencyKey).not.toBe(calls[2][1].idempotencyKey);
      expect(calls[1][1].idempotencyKey).not.toBe(calls[3][1].idempotencyKey);
    } finally {
      if (previous === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = previous;
    }
  });
});
