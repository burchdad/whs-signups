/** The stored event date is Whitehouse's local calendar date, not UTC kickoff time. */
export function isSaturdayBasketballEvent(sport: string, eventDate: string): boolean {
  if (sport !== "Basketball (Boys)" && sport !== "Basketball (Girls)") return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) return false;
  const date = new Date(`${eventDate}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === eventDate && date.getUTCDay() === 6;
}

export function isVolunteerScheduleExcluded(event: { sport: string; eventDate: string }) {
  return isSaturdayBasketballEvent(event.sport, event.eventDate);
}
