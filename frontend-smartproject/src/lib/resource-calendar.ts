export type ResourceCalendarKind = "employee" | "equipment" | "rental_employee" | "rental_equipment";
export type ResourceDeployment = "direct" | "overhead";
export type AbsenceKind = "vacation" | "sick" | "maintenance" | "breakdown";

export type ResourceDayClassification =
  | "outside_service"
  | "holiday"
  | "weekend"
  | "vacation"
  | "sick"
  | "maintenance"
  | "breakdown"
  | "assigned"
  | "overhead"
  | "available"
  | "unplanned";

export type CalendarSummary = {
  days: number;
  usable: number;
  assigned: number;
  overhead: number;
  available: number;
  vacation: number;
  sick: number;
  maintenance: number;
  breakdown: number;
  weekend: number;
  holiday: number;
  outsideService: number;
  unplanned: number;
};

export type RosterEntity = {
  id: number;
  entityType: ResourceCalendarKind;
  code: string;
  name: string;
  subtitle: string;
  deployment: ResourceDeployment;
  entryDate: string | null;
  exitDate: string | null;
  status: string | null;
  availability?: "year_round" | "purchase_order";
  poNumber?: string | null;
  hireMonths?: number | null;
  expectedWorkingDays?: number | null;
  hiredWorkingDays?: number | null;
  unplannedDays?: number | null;
  planningComplete?: boolean | null;
};

export type DayAssignment = {
  source: "manual" | "onboarding";
  id: number | null;
  level: "project" | "wbs" | "work_package" | "activity";
  projectId: number;
  projectName: string;
  wbsLabel: string | null;
  wpLabel: string | null;
  activityName: string | null;
  label: string;
};

export type CalendarDay = {
  date: string;
  classification: ResourceDayClassification;
  hours: number;
  holidayName: string | null;
  absence: { id: number; kind: AbsenceKind; note: string | null } | null;
  assignments: DayAssignment[];
};

export type AbsenceRecord = {
  id: number;
  kind: AbsenceKind;
  startDate: string;
  endDate: string;
  note: string | null;
};

export type PlacedAssignment = DayAssignment & {
  startDate: string;
  endDate: string;
  note: string | null;
  wbsItemId: number | null;
  workPackageId: number | null;
  projectActivityId: number | null;
};

export type ResourceCalendarDetail = {
  entity: RosterEntity;
  year: number;
  month: number;
  days: CalendarDay[];
  monthSummary: CalendarSummary;
  yearSummary: CalendarSummary;
  unavailability: AbsenceRecord[];
  assignments: PlacedAssignment[];
  deployed: PlacedAssignment[];
};

export type AssignmentTargets = {
  projectId: number;
  projectName: string;
  wbs: Array<{ id: number; parentId: number | null; code: string; name: string; type: string; level: number }>;
  workPackages: Array<{ id: number; wbsItemId: number; code: string; name: string }>;
  activities: Array<{ id: number; wpId: number; name: string }>;
};

export const DAY_META: Record<ResourceDayClassification, { label: string; cell: string }> = {
  outside_service: { label: "Outside service", cell: "bg-zinc-50 text-zinc-300 border-zinc-100" },
  holiday: { label: "Holiday", cell: "bg-red-50 text-red-800 border-red-100" },
  weekend: { label: "Weekend", cell: "bg-zinc-100 text-zinc-400 border-zinc-200" },
  vacation: { label: "Vacation", cell: "bg-sky-100 text-sky-950 border-sky-200" },
  sick: { label: "Sick leave", cell: "bg-orange-100 text-orange-950 border-orange-200" },
  maintenance: { label: "Maintenance", cell: "bg-amber-100 text-amber-950 border-amber-200" },
  breakdown: { label: "Breakdown", cell: "bg-rose-100 text-rose-950 border-rose-200" },
  assigned: { label: "Assigned", cell: "bg-teal-50 text-teal-950 border-teal-200" },
  overhead: { label: "Head office", cell: "bg-violet-50 text-violet-950 border-violet-200" },
  available: { label: "Available", cell: "bg-white text-zinc-800 border-zinc-200" },
  unplanned: { label: "Unplanned", cell: "bg-yellow-50 text-yellow-950 border-yellow-300" },
};

export function isPersonKind(kind: ResourceCalendarKind): boolean {
  return kind === "employee" || kind === "rental_employee";
}

export function isRentalKind(kind: ResourceCalendarKind): boolean {
  return kind === "rental_employee" || kind === "rental_equipment";
}

export function absenceKinds(kind: ResourceCalendarKind): { value: AbsenceKind; label: string }[] {
  if (isPersonKind(kind)) {
    return [
      { value: "vacation", label: "Vacation" },
      { value: "sick", label: "Sick leave" },
    ];
  }
  return [
    { value: "maintenance", label: "Maintenance" },
    { value: "breakdown", label: "Breakdown" },
  ];
}

export function deploymentLabel(kind: ResourceCalendarKind, deployment: ResourceDeployment): string {
  if (isPersonKind(kind)) {
    return deployment === "overhead" ? "Indirect · head office" : "Direct";
  }
  return deployment === "overhead" ? "Overhead · head office" : "Project equipment";
}

export function descendantIds(
  wbs: AssignmentTargets["wbs"],
  rootId: number
): Set<number> {
  const children = new Map<number, number[]>();
  for (const row of wbs) {
    if (row.parentId == null) continue;
    const list = children.get(row.parentId) ?? [];
    list.push(row.id);
    children.set(row.parentId, list);
  }
  const out = new Set<number>([rootId]);
  const stack = [rootId];
  while (stack.length) {
    const id = stack.pop()!;
    for (const child of children.get(id) ?? []) {
      if (out.has(child)) continue;
      out.add(child);
      stack.push(child);
    }
  }
  return out;
}
