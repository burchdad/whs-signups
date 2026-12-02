"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { sendAdminInvitation, sendCancellationEmails, sendSignupEmails } from "@/lib/email/service";
import { cancelSignupById, createAdminEvent, createScheduleItem, createVolunteerSlot, createVolunteerTemplate, deleteScheduleItem, getSignupContextById, listAdminEvents, removeVolunteerSlot, saveSportPhoto, updateEventDetails, updateScheduleItem, updateSlotState, updateVolunteerSlot } from "@/lib/repository";
import { participationAreas, sportsOffered, type SportName } from "@/lib/sports";
import { adminRoles, canManage, canManageAdmins, canManageOrganizationSettings, canManageProgram, canManageProgramPayments, changeAdminPassword, createAdminAccount, createAdminInvite, createAdminProgram, getAssignableAdminOwner, hasSportAccess, parseEmailList, updateAdminAccount, updateAdminProfile, updateAdminProgramBilling, updateOrganizationEmailSettings, updateProgramNotificationEmails, updateProgramStripeAccount } from "@/lib/admin-access";
import { adminNotificationRecipientsForSport } from "@/lib/admin-access";
import { verifyConnectedStripeAccount } from "@/lib/stripe";
import { centralLocalToIso } from "@/lib/utils";

async function requireManager() {
  const session = await requireAdmin();
  if (!canManage(session)) throw new Error("Your account has read-only roster access.");
  return session;
}

async function requireEventAccess(eventId: string) {
  const session = await requireManager();
  const event = (await listAdminEvents(session.allowedSports)).find((item) => item.id === eventId);
  if (!event) throw new Error("You do not have access to this event.");
  return session;
}

export async function saveEventDetails(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  await requireEventAccess(id);
  await updateEventDetails({
    id,
    title: String(formData.get("title") ?? ""),
    opponent: String(formData.get("opponent") ?? ""),
    eventDate: String(formData.get("eventDate") ?? ""),
    startsAt: centralLocalToIso(String(formData.get("startsAt") ?? "")),
    location: String(formData.get("location") ?? ""),
    description: String(formData.get("description") ?? ""),
    contactName: String(formData.get("contactName") ?? ""),
    contactEmail: String(formData.get("contactEmail") ?? ""),
  });
  revalidatePath("/admin");
  revalidatePath("/admin/events");
  revalidatePath(`/admin/events/${id}`);
  revalidatePath("/events");
  redirect(`/admin/events/${id}?saved=event`);
}

export async function setSlotOpen(formData: FormData) {
  const eventId = String(formData.get("eventId") ?? "");
  await requireEventAccess(eventId);
  await updateSlotState({ slotId: String(formData.get("slotId") ?? ""), isOpen: String(formData.get("isOpen")) === "true" });
  revalidatePath("/admin");
  revalidatePath("/admin/events");
  revalidatePath(`/admin/events/${eventId}`);
}

function positiveInt(value: FormDataEntryValue | null, fallback: number) {
  return Math.max(1, Number.parseInt(String(value ?? ""), 10) || fallback);
}

function sortInt(value: FormDataEntryValue | null, fallback: number) {
  return Number.parseInt(String(value ?? ""), 10) || fallback;
}

function optionalCentralIso(value: FormDataEntryValue | null) {
  const text = String(value ?? "").trim();
  return text ? centralLocalToIso(text) : undefined;
}

export async function saveScheduleItem(formData: FormData) {
  const eventId = String(formData.get("eventId") ?? "");
  await requireEventAccess(eventId);
  await updateScheduleItem({
    id: String(formData.get("scheduleItemId") ?? ""),
    eventId,
    label: String(formData.get("label") ?? ""),
    startsAt: centralLocalToIso(String(formData.get("startsAt") ?? "")),
    sortOrder: sortInt(formData.get("sortOrder"), 1),
  });
  revalidatePath("/admin/events");
  revalidatePath(`/admin/events/${eventId}`);
  revalidatePath("/events");
  redirect(`/admin/events/${eventId}?saved=time`);
}

export async function addScheduleItem(formData: FormData) {
  const eventId = String(formData.get("eventId") ?? "");
  await requireEventAccess(eventId);
  await createScheduleItem({
    eventId,
    label: String(formData.get("label") ?? ""),
    startsAt: centralLocalToIso(String(formData.get("startsAt") ?? "")),
    sortOrder: sortInt(formData.get("sortOrder"), 1),
  });
  revalidatePath("/admin/events");
  revalidatePath(`/admin/events/${eventId}`);
  revalidatePath("/events");
  redirect(`/admin/events/${eventId}?saved=time`);
}

export async function removeScheduleItem(formData: FormData) {
  const eventId = String(formData.get("eventId") ?? "");
  await requireEventAccess(eventId);
  await deleteScheduleItem({ id: String(formData.get("scheduleItemId") ?? ""), eventId });
  revalidatePath("/admin/events");
  revalidatePath(`/admin/events/${eventId}`);
  revalidatePath("/events");
  redirect(`/admin/events/${eventId}?saved=time`);
}

function slotInput(formData: FormData, eventId: string) {
  return {
    eventId,
    name: String(formData.get("name") ?? ""),
    category: String(formData.get("category") ?? "Volunteers"),
    shiftStart: optionalCentralIso(formData.get("shiftStart")),
    shiftEnd: optionalCentralIso(formData.get("shiftEnd")),
    capacity: positiveInt(formData.get("capacity"), 1),
    sortOrder: sortInt(formData.get("sortOrder"), 1),
    instructions: String(formData.get("instructions") ?? ""),
    isOpen: String(formData.get("isOpen")) === "on",
    isVisible: String(formData.get("isVisible")) === "on",
  };
}

export async function saveVolunteerSlot(formData: FormData) {
  const eventId = String(formData.get("eventId") ?? "");
  await requireEventAccess(eventId);
  await updateVolunteerSlot({ id: String(formData.get("slotId") ?? ""), ...slotInput(formData, eventId) });
  revalidatePath("/admin");
  revalidatePath("/admin/events");
  revalidatePath(`/admin/events/${eventId}`);
  revalidatePath("/events");
  redirect(`/admin/events/${eventId}?saved=slot`);
}

export async function addVolunteerSlot(formData: FormData) {
  const eventId = String(formData.get("eventId") ?? "");
  await requireEventAccess(eventId);
  await createVolunteerSlot(slotInput(formData, eventId));
  revalidatePath("/admin");
  revalidatePath("/admin/events");
  revalidatePath(`/admin/events/${eventId}`);
  revalidatePath("/events");
  redirect(`/admin/events/${eventId}?saved=slot`);
}

export async function deleteVolunteerSlot(formData: FormData) {
  const eventId = String(formData.get("eventId") ?? "");
  await requireEventAccess(eventId);
  await removeVolunteerSlot({ id: String(formData.get("slotId") ?? ""), eventId });
  revalidatePath("/admin");
  revalidatePath("/admin/events");
  revalidatePath(`/admin/events/${eventId}`);
  revalidatePath("/events");
  redirect(`/admin/events/${eventId}?saved=slot`);
}

export async function cancelSignup(formData: FormData) {
  const session = await requireManager();
  const id = String(formData.get("signupId") ?? "");
  const found = await getSignupContextById(id, session.allowedSports);
  if (!found) throw new Error("You do not have access to this signup.");
  const result = await cancelSignupById(id);
  if (found) await sendCancellationEmails({ ...found, notificationEmails: await adminNotificationRecipientsForSport(found.event.sport) });
  if (result?.promoted) {
    const promoted = await getSignupContextById(result.promoted.signup.id, session.allowedSports);
    if (promoted) await sendSignupEmails({ signup: result.promoted.signup, promoted: true, event: promoted.event, slot: promoted.slot, cancellationToken: result.promoted.cancellationToken, notificationEmails: await adminNotificationRecipientsForSport(promoted.event.sport) });
  }
  revalidatePath("/admin");
  revalidatePath("/admin/signups");
}

export async function createEvent(formData: FormData) {
  const session = await requireManager();
  const sport = String(formData.get("sport") ?? "Volleyball");
  if (!hasSportAccess(session, sport)) throw new Error("You do not have access to this sport.");
  const ownerAdminUserId = String(formData.get("ownerAdminUserId") ?? session.user.id);
  const assignedOwner = await getAssignableAdminOwner(session, ownerAdminUserId);
  if (!assignedOwner) throw new Error("You cannot assign that form owner.");
  await createAdminEvent({
    title: String(formData.get("title") ?? ""),
    sport,
    opponent: String(formData.get("opponent") ?? ""),
    eventDate: String(formData.get("eventDate") ?? ""),
    startsAt: centralLocalToIso(String(formData.get("startsAt") ?? "")),
    location: String(formData.get("location") ?? ""),
    description: String(formData.get("description") ?? ""),
    contactName: ownerAdminUserId === session.user.id ? String(formData.get("contactName") ?? assignedOwner.name) : assignedOwner.name,
    contactEmail: ownerAdminUserId === session.user.id ? String(formData.get("contactEmail") ?? assignedOwner.email) : assignedOwner.email,
    templateId: String(formData.get("templateId") ?? "") || undefined,
    customSlots: parseRoleLines(String(formData.get("customRoles") ?? "")),
    organizationId: session.organizationId,
    programId: String(formData.get("programId") ?? "") || session.programIds[0],
    ownerAdminUserId,
    createdBy: session.user.email,
  });
  revalidatePath("/admin");
  revalidatePath("/admin/events");
  redirect("/admin/events");
}

export async function createTemplate(formData: FormData) {
  await requireManager();
  const slots = parseRoleLines(String(formData.get("roles") ?? ""));
  if (slots.length === 0) throw new Error("Add at least one role to the template.");
  await createVolunteerTemplate({ name: String(formData.get("name") ?? ""), description: String(formData.get("description") ?? ""), slots });
  revalidatePath("/admin/templates");
  redirect("/admin/templates?created=1");
}

function parseRoleLines(value: string) {
  return value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 30).map((line) => {
    const [nameRaw, capacityRaw, categoryRaw] = line.split("|").map((part) => part.trim());
    const capacity = Math.min(500, Math.max(1, Number.parseInt(capacityRaw || "1", 10) || 1));
    const name = nameRaw.slice(0, 100);
    if (!name) throw new Error("Every custom role needs a name.");
    return { name, capacity, category: (categoryRaw || "Volunteers").slice(0, 100) };
  });
}

export async function uploadSportPhoto(formData: FormData) {
  const session = await requireManager();
  const sport = String(formData.get("sport") ?? "");
  if (!sportsOffered.includes(sport as SportName)) throw new Error("Choose a valid sport.");
  if (!hasSportAccess(session, sport)) throw new Error("You do not have access to this sport.");
  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) throw new Error("Choose a team photo.");
  const requestedLabel = String(formData.get("label") ?? "Team");
  const label = sport === "Wrestling (Coed)" && ["Boys", "Girls"].includes(requestedLabel) ? requestedLabel : "Team";
  await saveSportPhoto({ sport: sport as SportName, label, mimeType: file.type, bytes: Buffer.from(await file.arrayBuffer()), uploadedBy: session.user.email });
  revalidatePath("/");
  revalidatePath("/sports");
  revalidatePath(`/${sport.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`);
  revalidatePath("/admin/photos");
  redirect("/admin/photos?uploaded=1");
}

export async function addAdminProgram(formData: FormData) {
  const session = await requireAdmin();
  if (!canManageAdmins(session)) throw new Error("Only the Super Admin can manage programs.");
  const sports = formData.getAll("sports").map(String).filter((sport) => participationAreas.includes(sport as (typeof participationAreas)[number]));
  const fee = Math.max(0, Math.round(Number(formData.get("membershipFee") ?? 0) * 100));
  await createAdminProgram({ organizationId: session.organizationId, name: String(formData.get("name") ?? ""), type: String(formData.get("type") ?? "booster_club"), notificationEmails: parseEmailList(String(formData.get("notificationEmail") ?? "")), sports, membershipFeeCents: fee, paymentRequired: String(formData.get("paymentRequired")) === "on", actorId: session.user.id });
  revalidatePath("/admin/access");
  redirect("/admin/access?program=created");
}

export async function saveProgramBilling(formData: FormData) {
  const session = await requireAdmin();
  if (!canManageAdmins(session)) throw new Error("Only the Super Admin can manage program payments.");
  const membershipFeeCents = Math.max(0, Math.round(Number(formData.get("membershipFee") ?? 0) * 100));
  await updateAdminProgramBilling({ programId: String(formData.get("programId") ?? ""), membershipFeeCents, paymentRequired: String(formData.get("paymentRequired")) === "on", actorId: session.user.id, organizationId: session.organizationId });
  revalidatePath("/admin/access");
  redirect("/admin/access?program=updated");
}

export async function addAdminAccount(formData: FormData) {
  const session = await requireAdmin();
  if (!canManageAdmins(session)) throw new Error("Only the Super Admin can manage accounts.");
  const role = String(formData.get("role") ?? "volunteer_coordinator");
  if (!adminRoles.includes(role as (typeof adminRoles)[number])) throw new Error("Choose a valid role.");
  const userId = await createAdminAccount({ organizationId: session.organizationId, name: String(formData.get("name") ?? ""), email: String(formData.get("email") ?? ""), role: role as (typeof adminRoles)[number], programIds: formData.getAll("programIds").map(String), actorId: session.user.id });
  const invitation = await createAdminInvite({ userId, organizationId: session.organizationId, actorId: session.user.id });
  const delivery = await sendAdminInvitation(invitation);
  revalidatePath("/admin/access");
  redirect(`/admin/access?account=created&invite=${delivery.status}`);
}

export async function resendAdminInvitation(formData: FormData) {
  const session = await requireAdmin();
  if (!canManageAdmins(session)) throw new Error("Only the Super Admin can manage accounts.");
  const invitation = await createAdminInvite({ userId: String(formData.get("userId") ?? ""), organizationId: session.organizationId, actorId: session.user.id });
  const delivery = await sendAdminInvitation(invitation);
  revalidatePath("/admin/access");
  redirect(`/admin/access?account=invited&invite=${delivery.status}`);
}

export async function editAdminAccount(formData: FormData) {
  const session = await requireAdmin();
  if (!canManageAdmins(session)) throw new Error("Only the Super Admin can manage accounts.");
  const role = String(formData.get("role") ?? "volunteer_coordinator");
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const name = String(formData.get("name") ?? "").trim();
  if (!name || !isEmail(email) || !adminRoles.includes(role as (typeof adminRoles)[number])) throw new Error("Enter a valid name, email, and role.");
  await updateAdminAccount({ userId: String(formData.get("userId") ?? ""), organizationId: session.organizationId, name, email, phone: String(formData.get("phone") ?? ""), role: role as (typeof adminRoles)[number], programIds: formData.getAll("programIds").map(String), active: formData.get("active") === "on", actorId: session.user.id });
  revalidatePath("/admin/access");
  redirect("/admin/access?account=updated");
}

export async function saveMyProfile(formData: FormData) {
  const session = await requireAdmin();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const name = String(formData.get("name") ?? "").trim();
  if (!name || !isEmail(email)) throw new Error("Enter a valid name and email address.");
  await updateAdminProfile({ userId: session.user.id, name, email, phone: String(formData.get("phone") ?? "") });
  revalidatePath("/admin/settings");
  revalidatePath("/admin", "layout");
  redirect("/admin/settings?profile=updated");
}

export async function updateMyPassword(formData: FormData) {
  const session = await requireAdmin();
  const next = String(formData.get("newPassword") ?? "");
  if (next !== String(formData.get("confirmPassword") ?? "")) throw new Error("The new passwords do not match.");
  await changeAdminPassword({ userId: session.user.id, currentPassword: String(formData.get("currentPassword") ?? ""), newPassword: next });
  redirect("/admin/settings?password=changed");
}

export async function saveMyProgramStripeAccount(formData: FormData) {
  const session = await requireAdmin();
  const programId = String(formData.get("programId") ?? "");
  if (!canManageProgramPayments(session) || !(await canManageProgram(session, programId))) throw new Error("You cannot change payment settings for that program.");
  const requestedAccountId = String(formData.get("stripeAccountId") ?? "").trim();
  if (!requestedAccountId) {
    await updateProgramStripeAccount({ programId, stripeAccountId: undefined, chargesEnabled: false, actorId: session.user.id, organizationId: session.organizationId });
    revalidatePath("/admin/settings");
    redirect("/admin/settings?stripe=cleared");
  }
  const account = await verifyConnectedStripeAccount(requestedAccountId);
  await updateProgramStripeAccount({ programId, stripeAccountId: account.id, chargesEnabled: account.chargesEnabled, actorId: session.user.id, organizationId: session.organizationId });
  revalidatePath("/admin/settings");
  redirect(`/admin/settings?stripe=${account.chargesEnabled ? "connected" : "pending"}`);
}

function isEmail(value: string) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value); }

export async function saveOrganizationEmailSettings(formData: FormData) {
  const session = await requireAdmin();
  if (!canManageOrganizationSettings(session)) throw new Error("Only organization administrators can change organization email settings.");
  const senderName = String(formData.get("senderName") ?? "").trim();
  const senderAddress = String(formData.get("senderAddress") ?? "").trim().toLowerCase();
  const contactEmail = String(formData.get("contactEmail") ?? "").trim().toLowerCase();
  const replyToEmail = String(formData.get("replyToEmail") ?? "").trim().toLowerCase();
  const defaultNotificationEmails = parseEmailList(String(formData.get("defaultNotificationEmails") ?? ""));
  if (!senderName || !isEmail(senderAddress) || !isEmail(contactEmail) || !isEmail(replyToEmail) || defaultNotificationEmails.some((email) => !isEmail(email))) throw new Error("Enter valid organization email settings.");
  const configuredFrom = process.env.RESEND_FROM_EMAIL || "WHSSignups <noreply@whssignups.com>";
  const configuredAddress = configuredFrom.match(/<([^>]+)>/)?.[1] || configuredFrom;
  const verifiedDomain = configuredAddress.split("@")[1]?.toLowerCase();
  if (!verifiedDomain || senderAddress.split("@")[1] !== verifiedDomain) throw new Error(`Sender address must use the verified ${verifiedDomain || "email"} domain.`);
  await updateOrganizationEmailSettings({ organizationId: session.organizationId, senderName, senderAddress, contactEmail, replyToEmail, defaultNotificationEmails, actorId: session.user.id });
  revalidatePath("/admin/settings");
  redirect("/admin/settings?email=organization");
}

export async function saveProgramNotificationEmails(formData: FormData) {
  const session = await requireAdmin();
  const programId = String(formData.get("programId") ?? "");
  if (!canManage(session) || !(await canManageProgram(session, programId))) throw new Error("You cannot change notifications for that program.");
  const notificationEmails = parseEmailList(String(formData.get("notificationEmails") ?? ""));
  if (notificationEmails.some((email) => !isEmail(email))) throw new Error("Enter valid notification email addresses.");
  await updateProgramNotificationEmails({ programId, notificationEmails, actorId: session.user.id, organizationId: session.organizationId });
  revalidatePath("/admin/settings");
  redirect("/admin/settings?email=program");
}
