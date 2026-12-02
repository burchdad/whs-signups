import type { VolunteerEvent, VolunteerSlot } from "./types";
import { isVolunteerScheduleExcluded } from "./schedule-policy";

export function filledCount(slot: VolunteerSlot) {
  return Math.max(0, slot.filled);
}

export function remainingCount(slot: VolunteerSlot) {
  return Math.max(0, slot.capacity - filledCount(slot));
}

export function isSlotAvailable(slot: VolunteerSlot) {
  return slot.isOpen && slot.isVisible && remainingCount(slot) > 0;
}

export function isEventSignupOpen(event: VolunteerEvent, now = new Date()) {
  if (!event.isPublished || event.isArchived || isVolunteerScheduleExcluded(event)) return false;
  const eventStart = new Date(event.startsAt);
  if (eventStart < now) return false;
  if (event.signupOpensAt && new Date(event.signupOpensAt) > now) return false;
  if (event.signupClosesAt && new Date(event.signupClosesAt) < now) return false;
  return true;
}

// Shared public status: full-but-open positions can take waitlist requests;
// hidden, disabled, or closed-event positions cannot.
export function slotSignupState(event: VolunteerEvent, slot: VolunteerSlot, now = new Date()): "open" | "waitlist" | "closed" {
  if (!isEventSignupOpen(event, now) || !slot.isOpen || !slot.isVisible) return "closed";
  return remainingCount(slot) > 0 ? "open" : "waitlist";
}

export function signupAvailabilityLabel(event: VolunteerEvent, slot: VolunteerSlot, now = new Date()) {
  const state = slotSignupState(event, slot, now);
  if (state === "closed") return "Signups closed";
  if (state === "waitlist") return "All spots filled / waitlist available";
  const remaining = remainingCount(slot);
  return `${remaining} of ${slot.capacity} spots open${remaining === 1 ? " / only 1 left" : ""}`;
}

export function eventOpenPositions(event: VolunteerEvent, now = new Date()) {
  if (!isEventSignupOpen(event, now)) return 0;
  return event.slots.reduce((sum, slot) => sum + (slot.isOpen && slot.isVisible ? remainingCount(slot) : 0), 0);
}

export function eventStatus(event: VolunteerEvent, now = new Date()): "open" | "full" | "closed" | "draft" {
  if (!event.isPublished) return "draft";
  if (!isEventSignupOpen(event, now)) return "closed";
  if (eventOpenPositions(event, now) > 0) return "open";
  return event.slots.some((slot) => slotSignupState(event, slot, now) === "waitlist") ? "full" : "closed";
}
