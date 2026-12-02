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

export type VolunteerRole = "adult" | "student" | "other";
export type RoleAvailability = {
  role: VolunteerRole;
  open: number;
  waitlistSlots: number;
  closedSlots: number;
  slots: number;
};

export function volunteerRole(slot: VolunteerSlot): VolunteerRole {
  const category = slot.category.trim().toLowerCase();
  if (/^adult(?: volunteers?)?$/.test(category)) return "adult";
  if (/^student(?: volunteers?)?$/.test(category)) return "student";
  // Legacy or generic categories can be identified only by an explicit role name.
  if (category === "" || category === "volunteer" || category === "volunteers") {
    if (/^adult volunteer(?:$|[\s-])/.test(slot.name.trim().toLowerCase())) return "adult";
    if (/^student volunteer(?:$|[\s-])/.test(slot.name.trim().toLowerCase())) return "student";
  }
  return "other";
}

export function roleAvailability(event: VolunteerEvent, now = new Date()): Record<VolunteerRole, RoleAvailability> {
  const groups: Record<VolunteerRole, RoleAvailability> = {
    adult: { role: "adult", open: 0, waitlistSlots: 0, closedSlots: 0, slots: 0 },
    student: { role: "student", open: 0, waitlistSlots: 0, closedSlots: 0, slots: 0 },
    other: { role: "other", open: 0, waitlistSlots: 0, closedSlots: 0, slots: 0 },
  };
  for (const slot of event.slots) {
    if (!slot.isVisible) continue;
    const group = groups[volunteerRole(slot)];
    group.slots++;
    const state = slotSignupState(event, slot, now);
    if (state === "open") group.open += remainingCount(slot);
    else if (state === "waitlist") group.waitlistSlots++;
    else group.closedSlots++;
  }
  return groups;
}

export function roleAvailabilityLabel(group: RoleAvailability) {
  if (group.slots === 0) return "No positions listed";
  if (group.open > 0) {
    return `${group.open} open ${group.open === 1 ? "position" : "positions"}${group.waitlistSlots > 0 ? " · Waitlist for full shifts" : ""}`;
  }
  if (group.waitlistSlots > 0) return "Full · Waitlist available";
  return "Signups closed";
}

export function matchesRoleAvailability(event: VolunteerEvent, requestedRole?: string, availability?: string, now = new Date()) {
  if (requestedRole === "adult" || requestedRole === "student" || requestedRole === "other") {
    const group = roleAvailability(event, now)[requestedRole];
    if (availability === "open") return group.open > 0;
    if (availability === "full") return group.open === 0 && group.waitlistSlots > 0;
    return group.slots > 0;
  }
  if (availability === "open") return eventStatus(event, now) === "open";
  if (availability === "full") return eventStatus(event, now) === "full";
  return true;
}
