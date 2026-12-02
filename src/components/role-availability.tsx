import { roleAvailability, roleAvailabilityLabel } from "@/lib/availability";
import type { VolunteerEvent } from "@/lib/types";

export function RoleAvailability({ event }: { event: VolunteerEvent }) {
  const groups = roleAvailability(event);
  const labels = { adult: "Adults", student: "Students", other: "Other roles" } as const;
  const roles = groups.other.slots > 0 ? (["adult", "student", "other"] as const) : (["adult", "student"] as const);
  return (
    <ul className="grid gap-1" aria-label="Volunteer availability by role">
      {roles.map((role) => (
        <li key={role}>
          <span className="font-black text-[var(--ink)]">{labels[role]}:</span>{" "}
          <span>{roleAvailabilityLabel(groups[role])}</span>
        </li>
      ))}
    </ul>
  );
}
