import { db } from "./db.js";
import { storage } from "./storage.js";
import { getDayInfo } from "./work-calendar.js";
import {
  getRentalEngagement,
  holidayNameMap,
  listRentalEngagements,
  rentalOffWeekendSet,
  rentalPlanCounts,
  rentalWindowDay,
  RENTAL_UNNAMED,
} from "./rental-calendar.js";
import {
  employeeAbsenceKind,
  equipmentAbsenceKind,
  resourceCalendarAssignments,
  resourceCalendarProfiles,
  resourceUnavailability,
  type InsertResourceCalendarAssignment,
  type InsertResourceUnavailability,
  type ResourceAbsenceKind,
  type ResourceCalendarEntityType,
  type ResourceDeployment,
} from "./schema.js";

export type CalendarAssignmentLevel = "project" | "wbs" | "work_package" | "activity";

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

type StoredProfile = {
  id: number;
  entityType: ResourceCalendarEntityType;
  entityId: number;
  deployment: ResourceDeployment;
};

type StoredAbsence = {
  id: number;
  entityType: ResourceCalendarEntityType;
  entityId: number;
  kind: ResourceAbsenceKind;
  startDate: string;
  endDate: string;
  note: string | null;
};

type StoredAssignment = {
  id: number;
  entityType: ResourceCalendarEntityType;
  entityId: number;
  level: CalendarAssignmentLevel;
  projectId: number;
  wbsItemId: number | null;
  workPackageId: number | null;
  projectActivityId: number | null;
  startDate: string;
  endDate: string;
  note: string | null;
};

type PlacedAssignment = {
  source: "manual" | "onboarding";
  id: number | null;
  level: CalendarAssignmentLevel;
  projectId: number;
  projectName: string;
  wbsItemId: number | null;
  wbsLabel: string | null;
  workPackageId: number | null;
  wpLabel: string | null;
  projectActivityId: number | null;
  activityName: string | null;
  startDate: string;
  endDate: string;
  note: string | null;
  label: string;
};

export type RosterEntity = {
  id: number;
  entityType: ResourceCalendarEntityType;
  code: string;
  name: string;
  subtitle: string;
  deployment: ResourceDeployment;
  entryDate: string | null;
  exitDate: string | null;
  status: string | null;
  availability: "year_round" | "purchase_order";
  poNumber: string | null;
  hireMonths: number | null;
  expectedWorkingDays: number | null;
  hiredWorkingDays: number | null;
  unplannedDays: number | null;
  planningComplete: boolean | null;
};

const ABSENCE_FOR: Record<ResourceCalendarEntityType, readonly ResourceAbsenceKind[]> = {
  employee: employeeAbsenceKind.options,
  equipment: equipmentAbsenceKind.options,
  rental_employee: employeeAbsenceKind.options,
  rental_equipment: equipmentAbsenceKind.options,
};

function asRows<T>(value: unknown): T[] {
  return value as T[];
}

function asDoc<T>(value: unknown): T | null {
  return (value as T | null) ?? null;
}

let indexesReady: Promise<void> | null = null;

export function ensureResourceCalendarIndexes(): Promise<void> {
  if (!indexesReady) {
    indexesReady = Promise.all([
      db.collection(resourceCalendarProfiles).createIndex(
        { entityType: 1, entityId: 1 },
        { unique: true }
      ),
      db.collection(resourceUnavailability).createIndex({ entityType: 1, entityId: 1, startDate: 1 }),
      db.collection(resourceCalendarAssignments).createIndex({
        entityType: 1,
        entityId: 1,
        startDate: 1,
      }),
    ]).then(() => undefined);
  }
  return indexesReady;
}

async function nextId(collectionName: string): Promise<number> {
  const res = await db.collection("counters").findOneAndUpdate(
    { _id: collectionName as never },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: "after" }
  );
  return (res as { seq?: number; value?: { seq?: number } }).seq
    || (res as { value?: { seq?: number } }).value?.seq
    || 1;
}

function iso(value: unknown): string | null {
  if (value == null || value === "") return null;
  const text = String(value);
  return text.length >= 10 ? text.slice(0, 10) : null;
}

function cleanNote(note: string | null | undefined): string | null {
  const text = note?.trim() ?? "";
  return text.length > 0 ? text : null;
}

function covers(start: string, end: string, date: string): boolean {
  return date >= start && date <= end;
}

function rangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

function daysInMonth(year: number, month: number): string[] {
  const last = new Date(year, month, 0).getDate();
  const mm = String(month).padStart(2, "0");
  const out: string[] = [];
  for (let day = 1; day <= last; day++) {
    out.push(`${year}-${mm}-${String(day).padStart(2, "0")}`);
  }
  return out;
}

function daysInYear(year: number): string[] {
  const out: string[] = [];
  for (let month = 1; month <= 12; month++) out.push(...daysInMonth(year, month));
  return out;
}

function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${dt.getFullYear()}-${mm}-${dd}`;
}

function employeeName(row: {
  empFirstName?: string;
  empMiddleName?: string | null;
  empLastName?: string;
  employeeNumber?: string;
}): string {
  const middle = row.empMiddleName && !row.empMiddleName.startsWith("@gm:") ? row.empMiddleName : "";
  const name = [row.empFirstName, middle, row.empLastName].filter(Boolean).join(" ").trim();
  return name || row.employeeNumber || "Employee";
}

function emptySummary(): CalendarSummary {
  return {
    days: 0,
    usable: 0,
    assigned: 0,
    overhead: 0,
    available: 0,
    vacation: 0,
    sick: 0,
    maintenance: 0,
    breakdown: 0,
    weekend: 0,
    holiday: 0,
    outsideService: 0,
    unplanned: 0,
  };
}

function addToSummary(summary: CalendarSummary, classification: ResourceDayClassification) {
  summary.days += 1;
  if (classification === "outside_service") summary.outsideService += 1;
  else if (classification === "holiday") summary.holiday += 1;
  else if (classification === "weekend") summary.weekend += 1;
  else if (classification === "vacation") summary.vacation += 1;
  else if (classification === "sick") summary.sick += 1;
  else if (classification === "maintenance") summary.maintenance += 1;
  else if (classification === "breakdown") summary.breakdown += 1;
  else if (classification === "assigned") {
    summary.assigned += 1;
    summary.usable += 1;
  }   else if (classification === "overhead") {
    summary.overhead += 1;
    summary.usable += 1;
  } else if (classification === "unplanned") {
    summary.unplanned += 1;
    summary.usable += 1;
  } else {
    summary.available += 1;
    summary.usable += 1;
  }
}

export function classifyResourceDay(input: {
  inService: boolean;
  companyClassification: "working" | "weekend" | "holiday" | "partial";
  companyHours: number;
  absenceKind: ResourceAbsenceKind | null;
  hasAssignment: boolean;
  deployment: ResourceDeployment;
  requireAssignment?: boolean;
}): { classification: ResourceDayClassification; hours: number } {
  if (!input.inService) return { classification: "outside_service", hours: 0 };
  if (input.companyClassification === "holiday") return { classification: "holiday", hours: 0 };
  if (input.companyClassification === "weekend" || input.companyHours <= 0) {
    return { classification: "weekend", hours: 0 };
  }
  if (input.absenceKind) return { classification: input.absenceKind, hours: 0 };
  if (input.hasAssignment) return { classification: "assigned", hours: input.companyHours };
  if (input.deployment === "overhead") return { classification: "overhead", hours: input.companyHours };
  if (input.requireAssignment) return { classification: "unplanned", hours: input.companyHours };
  return { classification: "available", hours: input.companyHours };
}

function missingCalendarEntity(entityType: ResourceCalendarEntityType): string {
  if (entityType === "employee") return "Employee not found";
  if (entityType === "equipment") return "Equipment not found";
  return "Rental calendar not found";
}

const OWN_PLAN = {
  availability: "year_round" as const,
  poNumber: null,
  hireMonths: null,
  expectedWorkingDays: null,
  hiredWorkingDays: null,
  unplannedDays: null,
  planningComplete: null,
};

async function rentalPlanningFor(
  engagement: {
    serviceStart: string;
    serviceEnd: string;
    hireMonths: number;
    entityType: ResourceCalendarEntityType;
    id: number;
  },
  deployment: ResourceDeployment
) {
  const calendar = await storage.getDefaultCalendar();
  const startYear = Number(engagement.serviceStart.slice(0, 4));
  const endYear = Number(engagement.serviceEnd.slice(0, 4));
  const holidays = [];
  for (let year = startYear; year <= endYear; year++) {
    holidays.push(...(await storage.getCalendarHolidays(year)));
  }
  const [absences, assignments] = await Promise.all([
    db.collection(resourceUnavailability).find({
      entityType: engagement.entityType,
      entityId: engagement.id,
    }).toArray(),
    db.collection(resourceCalendarAssignments).find({
      entityType: engagement.entityType,
      entityId: engagement.id,
    }).toArray(),
  ]);
  return rentalPlanCounts({
    start: engagement.serviceStart,
    end: engagement.serviceEnd,
    calendar,
    holidays,
    deployment,
    hireMonths: engagement.hireMonths,
    absences: asRows<{ startDate: string; endDate: string }>(absences),
    assignments: asRows<{ startDate: string; endDate: string }>(assignments),
  });
}

async function rentalRosterEntity(
  entityType: "rental_employee" | "rental_equipment",
  entityId: number,
  deployment: ResourceDeployment
): Promise<RosterEntity | null> {
  const engagement = await getRentalEngagement(entityType, entityId);
  if (!engagement) return null;
  const plan = await rentalPlanningFor(engagement, deployment);
  const unnamed = engagement.displayName === RENTAL_UNNAMED;
  return {
    id: engagement.id,
    entityType,
    code: engagement.poNumber || `PO ${engagement.poId}`,
    name: engagement.displayName || RENTAL_UNNAMED,
    subtitle: `${engagement.description}${unnamed ? "" : ""} · slot ${engagement.slot}`,
    deployment,
    entryDate: engagement.serviceStart,
    exitDate: engagement.serviceEnd,
    status: plan.complete ? "Planned" : "Planning open",
    availability: "purchase_order",
    poNumber: engagement.poNumber,
    hireMonths: engagement.hireMonths,
    expectedWorkingDays: plan.expectedWorkingDays,
    hiredWorkingDays: plan.hiredWorkingDays,
    unplannedDays: plan.unplannedDays,
    planningComplete: plan.complete,
  };
}

async function loadEntity(entityType: ResourceCalendarEntityType, entityId: number): Promise<RosterEntity | null> {
  const profiles = asRows<StoredProfile>(
    await db.collection(resourceCalendarProfiles).find({ entityType, entityId }).toArray()
  );
  const deployment = profiles[0]?.deployment ?? "direct";

  if (entityType === "rental_employee" || entityType === "rental_equipment") {
    return rentalRosterEntity(entityType, entityId, deployment);
  }

  if (entityType === "employee") {
    const row = await storage.getEmployeeMaster(entityId);
    if (!row) return null;
    return {
      id: row.id,
      entityType,
      code: row.employeeNumber,
      name: employeeName(row),
      subtitle: row.empPosition || row.empTrade || "Employee",
      deployment,
      entryDate: iso(row.entryDate),
      exitDate: iso(row.exitDate),
      status: null,
      ...OWN_PLAN,
    };
  }

  if (entityType !== "equipment") return null;
  const row = await storage.getEquipmentMaster(entityId);
  if (!row) return null;
  return {
    id: row.id,
    entityType,
    code: row.equipmentNumber,
    name: row.equipmentName,
    subtitle: row.equipmentType || "Equipment",
    deployment,
    entryDate: null,
    exitDate: null,
    status: row.status ?? null,
    ...OWN_PLAN,
  };
}

export async function listResourceCalendarRoster(
  entityType: ResourceCalendarEntityType
): Promise<RosterEntity[]> {
  const profiles = asRows<StoredProfile>(
    await db.collection(resourceCalendarProfiles).find({ entityType }).toArray()
  );
  const deploymentById = new Map(profiles.map((p) => [p.entityId, p.deployment]));

  if (entityType === "rental_employee" || entityType === "rental_equipment") {
    const engagements = await listRentalEngagements(entityType);
    const rows: RosterEntity[] = [];
    for (const engagement of engagements) {
      const entity = await rentalRosterEntity(
        entityType,
        engagement.id,
        deploymentById.get(engagement.id) ?? "direct"
      );
      if (entity) rows.push(entity);
    }
    return rows;
  }

  if (entityType === "employee") {
    const rows = await storage.getEmployeeMasters();
    return rows.map((row) => ({
      id: row.id,
      entityType,
      code: row.employeeNumber,
      name: employeeName(row),
      subtitle: row.empPosition || row.empTrade || "Employee",
      deployment: deploymentById.get(row.id) ?? "direct",
      entryDate: iso(row.entryDate),
      exitDate: iso(row.exitDate),
      status: null,
      ...OWN_PLAN,
    }));
  }

  if (entityType !== "equipment") return [];
  const rows = await storage.getEquipmentMasters();
  return rows.map((row) => ({
    id: row.id,
    entityType,
    code: row.equipmentNumber,
    name: row.equipmentName,
    subtitle: row.equipmentType || "Equipment",
    deployment: deploymentById.get(row.id) ?? "direct",
    entryDate: null,
    exitDate: null,
    status: row.status ?? null,
    ...OWN_PLAN,
  }));
}

export async function setResourceDeployment(
  entityType: ResourceCalendarEntityType,
  entityId: number,
  deployment: ResourceDeployment
): Promise<RosterEntity> {
  const entity = await loadEntity(entityType, entityId);
  if (!entity) throw new Error(missingCalendarEntity(entityType));

  const existing = asDoc<StoredProfile>(
    await db.collection(resourceCalendarProfiles).findOne({ entityType, entityId })
  );
  if (existing) {
    await db.collection(resourceCalendarProfiles).updateOne(
      { id: existing.id },
      { $set: { deployment, updatedAt: new Date() } }
    );
  } else {
    const id = await nextId(resourceCalendarProfiles);
    await db.collection(resourceCalendarProfiles).insertOne({
      id,
      entityType,
      entityId,
      deployment,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }
  return { ...entity, deployment };
}

function assertAbsenceKind(entityType: ResourceCalendarEntityType, kind: ResourceAbsenceKind) {
  if (!ABSENCE_FOR[entityType].includes(kind)) {
    const allowed = ABSENCE_FOR[entityType].join(" or ");
    throw new Error(
      entityType === "employee"
        ? `Employees can be marked ${allowed}`
        : `Equipment can be marked ${allowed}`
    );
  }
}

async function assertNoAbsenceOverlap(
  entityType: ResourceCalendarEntityType,
  entityId: number,
  startDate: string,
  endDate: string,
  ignoreId?: number
) {
  const existing = asRows<StoredAbsence>(
    await db.collection(resourceUnavailability).find({ entityType, entityId }).toArray()
  );
  const hit = existing.find(
    (row) => row.id !== ignoreId && rangesOverlap(row.startDate, row.endDate, startDate, endDate)
  );
  if (hit) {
    throw new Error(
      `Overlaps an existing ${hit.kind} from ${hit.startDate} to ${hit.endDate}`
    );
  }
}

export async function createResourceUnavailability(
  entityType: ResourceCalendarEntityType,
  entityId: number,
  data: InsertResourceUnavailability
): Promise<StoredAbsence> {
  const entity = await loadEntity(entityType, entityId);
  if (!entity) throw new Error(missingCalendarEntity(entityType));
  assertAbsenceKind(entityType, data.kind);
  await assertNoAbsenceOverlap(entityType, entityId, data.startDate, data.endDate);
  const id = await nextId(resourceUnavailability);
  const item: StoredAbsence = {
    id,
    entityType,
    entityId,
    kind: data.kind,
    startDate: data.startDate,
    endDate: data.endDate,
    note: cleanNote(data.note),
  };
  await db.collection(resourceUnavailability).insertOne({
    ...item,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return item;
}

export async function updateResourceUnavailability(
  id: number,
  data: InsertResourceUnavailability
): Promise<StoredAbsence> {
  const existing = asDoc<StoredAbsence>(await db.collection(resourceUnavailability).findOne({ id }));
  if (!existing) throw new Error("Absence not found");
  assertAbsenceKind(existing.entityType, data.kind);
  await assertNoAbsenceOverlap(existing.entityType, existing.entityId, data.startDate, data.endDate, id);
  const item: StoredAbsence = {
    ...existing,
    kind: data.kind,
    startDate: data.startDate,
    endDate: data.endDate,
    note: cleanNote(data.note),
  };
  await db.collection(resourceUnavailability).updateOne(
    { id },
    { $set: { kind: item.kind, startDate: item.startDate, endDate: item.endDate, note: item.note, updatedAt: new Date() } }
  );
  return item;
}

export async function deleteResourceUnavailability(id: number): Promise<boolean> {
  const result = await db.collection(resourceUnavailability).deleteOne({ id });
  return result.deletedCount > 0;
}

type ResolvedAssignment = {
  level: CalendarAssignmentLevel;
  projectId: number;
  wbsItemId: number | null;
  workPackageId: number | null;
  projectActivityId: number | null;
};

async function resolveAssignment(data: InsertResourceCalendarAssignment): Promise<ResolvedAssignment> {
  const project = await storage.getProject(data.projectId);
  if (!project) throw new Error("Project not found");

  const wbsItems = await storage.getWbsItems(project.id);
  const workPackages = await storage.getWorkPackagesByProject(project.id);

  let wbsItemId = data.wbsItemId ?? null;
  let workPackageId = data.workPackageId ?? null;
  let projectActivityId = data.projectActivityId ?? null;
  let level: CalendarAssignmentLevel = "project";

  if (projectActivityId != null) {
    const activity = await storage.getProjectActivity(projectActivityId);
    if (!activity || activity.projectId !== project.id) {
      throw new Error("Activity is not on this project");
    }
    if (workPackageId != null && activity.wpId !== workPackageId) {
      throw new Error("Activity is not on the selected work package");
    }
    workPackageId = activity.wpId;
    level = "activity";
  }

  if (workPackageId != null) {
    const wp = workPackages.find((row) => row.id === workPackageId);
    if (!wp) throw new Error("Work package is not on this project");
    if (wbsItemId != null && !wbsContains(wbsItems, wbsItemId, wp.wbsItemId)) {
      throw new Error("Work package is not under the selected WBS");
    }
    wbsItemId = wp.wbsItemId;
    if (level !== "activity") level = "work_package";
  }

  if (level === "project" && wbsItemId != null) {
    if (!wbsItems.some((row) => row.id === wbsItemId)) {
      throw new Error("WBS item is not on this project");
    }
    level = "wbs";
  }

  return {
    level,
    projectId: project.id,
    wbsItemId,
    workPackageId,
    projectActivityId,
  };
}

function wbsContains(
  items: Array<{ id: number; parentId?: number | null }>,
  ancestorId: number,
  nodeId: number
): boolean {
  let current = items.find((row) => row.id === nodeId);
  const seen = new Set<number>();
  while (current) {
    if (current.id === ancestorId) return true;
    const parentId = current.parentId;
    if (parentId == null || seen.has(current.id)) return false;
    seen.add(current.id);
    current = items.find((row) => row.id === parentId);
  }
  return false;
}

function sameTarget(a: ResolvedAssignment, b: StoredAssignment): boolean {
  return (
    a.level === b.level
    && a.projectId === b.projectId
    && a.wbsItemId === b.wbsItemId
    && a.workPackageId === b.workPackageId
    && a.projectActivityId === b.projectActivityId
  );
}

async function assertNoDuplicateAssignment(
  entityType: ResourceCalendarEntityType,
  entityId: number,
  resolved: ResolvedAssignment,
  startDate: string,
  endDate: string,
  ignoreId?: number
) {
  const existing = asRows<StoredAssignment>(
    await db.collection(resourceCalendarAssignments).find({ entityType, entityId }).toArray()
  );
  const hit = existing.find(
    (row) =>
      row.id !== ignoreId
      && sameTarget(resolved, row)
      && rangesOverlap(row.startDate, row.endDate, startDate, endDate)
  );
  if (hit) {
    throw new Error(`This placement already covers ${hit.startDate} to ${hit.endDate}`);
  }
}

export async function createResourceCalendarAssignment(
  entityType: ResourceCalendarEntityType,
  entityId: number,
  data: InsertResourceCalendarAssignment
): Promise<StoredAssignment> {
  const entity = await loadEntity(entityType, entityId);
  if (!entity) throw new Error(missingCalendarEntity(entityType));
  const resolved = await resolveAssignment(data);
  await assertNoDuplicateAssignment(entityType, entityId, resolved, data.startDate, data.endDate);
  const id = await nextId(resourceCalendarAssignments);
  const item: StoredAssignment = {
    id,
    entityType,
    entityId,
    ...resolved,
    startDate: data.startDate,
    endDate: data.endDate,
    note: cleanNote(data.note),
  };
  await db.collection(resourceCalendarAssignments).insertOne({
    ...item,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return item;
}

export async function updateResourceCalendarAssignment(
  id: number,
  data: InsertResourceCalendarAssignment
): Promise<StoredAssignment> {
  const existing = asDoc<StoredAssignment>(await db.collection(resourceCalendarAssignments).findOne({ id }));
  if (!existing) throw new Error("Assignment not found");
  const resolved = await resolveAssignment(data);
  await assertNoDuplicateAssignment(
    existing.entityType,
    existing.entityId,
    resolved,
    data.startDate,
    data.endDate,
    id
  );
  const item: StoredAssignment = {
    ...existing,
    ...resolved,
    startDate: data.startDate,
    endDate: data.endDate,
    note: cleanNote(data.note),
  };
  await db.collection(resourceCalendarAssignments).updateOne(
    { id },
    {
      $set: {
        level: item.level,
        projectId: item.projectId,
        wbsItemId: item.wbsItemId,
        workPackageId: item.workPackageId,
        projectActivityId: item.projectActivityId,
        startDate: item.startDate,
        endDate: item.endDate,
        note: item.note,
        updatedAt: new Date(),
      },
    }
  );
  return item;
}

export async function deleteResourceCalendarAssignment(id: number): Promise<boolean> {
  const result = await db.collection(resourceCalendarAssignments).deleteOne({ id });
  return result.deletedCount > 0;
}

type NameMaps = {
  projects: Map<number, string>;
  wbs: Map<number, string>;
  workPackages: Map<number, { label: string; wbsItemId: number }>;
  activities: Map<number, string>;
};

function wbsLabel(row: { code?: string | null; name?: string | null }): string {
  const code = row.code?.trim();
  const name = row.name?.trim() || "WBS";
  return code ? `${code} ${name}` : name;
}

function wpLabel(row: { code?: string | null; name?: string | null }): string {
  const code = row.code?.trim();
  const name = row.name?.trim() || "Work package";
  return code ? `${code} ${name}` : name;
}

function placementLabel(parts: {
  level: CalendarAssignmentLevel;
  projectName: string;
  wbsLabel: string | null;
  wpLabel: string | null;
  activityName: string | null;
}): string {
  if (parts.level === "activity" && parts.activityName) {
    return `${parts.projectName} · ${parts.activityName}`;
  }
  if (parts.level === "work_package" && parts.wpLabel) {
    return `${parts.projectName} · ${parts.wpLabel}`;
  }
  if (parts.level === "wbs" && parts.wbsLabel) {
    return `${parts.projectName} · ${parts.wbsLabel}`;
  }
  return parts.projectName;
}

async function loadNameMaps(projectIds: number[], wbsIds: number[], wpIds: number[], activityIds: number[]): Promise<NameMaps> {
  const [projects, wbsItems, workPackages, activities] = await Promise.all([
    projectIds.length
      ? db.collection("projects").find({ id: { $in: projectIds } }).toArray()
      : [],
    wbsIds.length ? db.collection("wbs_items").find({ id: { $in: wbsIds } }).toArray() : [],
    wpIds.length ? db.collection("work_packages").find({ id: { $in: wpIds } }).toArray() : [],
    activityIds.length
      ? db.collection("project_activities").find({ id: { $in: activityIds } }).toArray()
      : [],
  ]);
  const projectMap = new Map<number, string>();
  for (const row of projects) projectMap.set(Number(row.id), String(row.name ?? `Project ${row.id}`));
  const wbsMap = new Map<number, string>();
  for (const row of wbsItems) {
    wbsMap.set(Number(row.id), wbsLabel(row as { code?: string; name?: string }));
  }
  const wpMap = new Map<number, { label: string; wbsItemId: number }>();
  for (const row of workPackages) {
    wpMap.set(Number(row.id), {
      label: wpLabel(row as { code?: string; name?: string }),
      wbsItemId: Number(row.wbsItemId),
    });
  }
  const activityMap = new Map<number, string>();
  for (const row of activities) activityMap.set(Number(row.id), String(row.name ?? `Activity ${row.id}`));
  return { projects: projectMap, wbs: wbsMap, workPackages: wpMap, activities: activityMap };
}

function placeManual(row: StoredAssignment, names: NameMaps): PlacedAssignment {
  const projectName = names.projects.get(row.projectId) ?? `Project ${row.projectId}`;
  const wbs = row.wbsItemId != null ? names.wbs.get(row.wbsItemId) ?? null : null;
  const wp = row.workPackageId != null ? names.workPackages.get(row.workPackageId) ?? null : null;
  const activityName = row.projectActivityId != null ? names.activities.get(row.projectActivityId) ?? null : null;
  return {
    source: "manual",
    id: row.id,
    level: row.level,
    projectId: row.projectId,
    projectName,
    wbsItemId: row.wbsItemId,
    wbsLabel: wbs,
    workPackageId: row.workPackageId,
    wpLabel: wp?.label ?? null,
    projectActivityId: row.projectActivityId,
    activityName,
    startDate: row.startDate,
    endDate: row.endDate,
    note: row.note,
    label: placementLabel({
      level: row.level,
      projectName,
      wbsLabel: wbs,
      wpLabel: wp?.label ?? null,
      activityName,
    }),
  };
}

type OnboardRow = {
  date: string;
  projectId: number;
  wpId: number;
  projectActivityId?: number | null;
  projectResourceId: number;
};

function groupOnboarding(rows: OnboardRow[], names: NameMaps): PlacedAssignment[] {
  const groups = new Map<string, OnboardRow[]>();
  for (const row of rows) {
    const key = `${row.projectId}|${row.wpId}|${row.projectActivityId ?? ""}|${row.projectResourceId}`;
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }
  const placed: PlacedAssignment[] = [];
  for (const list of Array.from(groups.values())) {
    const dates = Array.from(new Set(list.map((row) => row.date.slice(0, 10)))).sort();
    if (dates.length === 0) continue;
    const sample = list[0];
    let start = dates[0];
    let prev = dates[0];
    const flush = (end: string) => {
      const level: CalendarAssignmentLevel = sample.projectActivityId != null ? "activity" : "work_package";
      const projectName = names.projects.get(sample.projectId) ?? `Project ${sample.projectId}`;
      const wp = names.workPackages.get(sample.wpId);
      const wbsItemId = wp?.wbsItemId ?? null;
      const wbs = wbsItemId != null ? names.wbs.get(wbsItemId) ?? null : null;
      const activityName =
        sample.projectActivityId != null ? names.activities.get(sample.projectActivityId) ?? null : null;
      placed.push({
        source: "onboarding",
        id: null,
        level,
        projectId: sample.projectId,
        projectName,
        wbsItemId,
        wbsLabel: wbs,
        workPackageId: sample.wpId,
        wpLabel: wp?.label ?? null,
        projectActivityId: sample.projectActivityId ?? null,
        activityName,
        startDate: start,
        endDate: end,
        note: null,
        label: placementLabel({
          level,
          projectName,
          wbsLabel: wbs,
          wpLabel: wp?.label ?? null,
          activityName,
        }),
      });
    };
    for (let i = 1; i < dates.length; i++) {
      if (dates[i] === addDays(prev, 1)) {
        prev = dates[i];
        continue;
      }
      flush(prev);
      start = dates[i];
      prev = dates[i];
    }
    flush(prev);
  }
  placed.sort((a, b) => a.startDate.localeCompare(b.startDate) || a.label.localeCompare(b.label));
  return placed;
}

function inService(entity: RosterEntity, date: string): boolean {
  if (entity.entryDate && date < entity.entryDate) return false;
  if (entity.exitDate && date > entity.exitDate) return false;
  return true;
}

export async function getResourceCalendar(input: {
  entityType: ResourceCalendarEntityType;
  entityId: number;
  year: number;
  month: number;
}) {
  const entity = await loadEntity(input.entityType, input.entityId);
  if (!entity) return null;

  const yearStart = `${input.year}-01-01`;
  const yearEnd = `${input.year}-12-31`;
  const calendar = await storage.getDefaultCalendar();
  const holidays = await storage.getCalendarHolidays(input.year);

  const [absenceDocs, manualDocs, onboardDocs] = await Promise.all([
    db.collection(resourceUnavailability).find({
      entityType: input.entityType,
      entityId: input.entityId,
      startDate: { $lte: yearEnd },
      endDate: { $gte: yearStart },
    }).toArray(),
    db.collection(resourceCalendarAssignments).find({
      entityType: input.entityType,
      entityId: input.entityId,
      startDate: { $lte: yearEnd },
      endDate: { $gte: yearStart },
    }).toArray(),
    db.collection("resource_entity_assignments").find({
      entityType: input.entityType,
      entityId: input.entityId,
      date: { $gte: yearStart, $lte: yearEnd },
    }).toArray(),
  ]);
  const absences = asRows<StoredAbsence>(absenceDocs);
  const manualRows = asRows<StoredAssignment>(manualDocs);
  const onboardRows = asRows<OnboardRow>(onboardDocs);

  const projectIds = new Set<number>();
  const wbsIds = new Set<number>();
  const wpIds = new Set<number>();
  const activityIds = new Set<number>();
  for (const row of manualRows) {
    projectIds.add(row.projectId);
    if (row.wbsItemId != null) wbsIds.add(row.wbsItemId);
    if (row.workPackageId != null) wpIds.add(row.workPackageId);
    if (row.projectActivityId != null) activityIds.add(row.projectActivityId);
  }
  for (const row of onboardRows) {
    projectIds.add(row.projectId);
    wpIds.add(row.wpId);
    if (row.projectActivityId != null) activityIds.add(row.projectActivityId);
  }

  const wpDocs = wpIds.size
    ? await db.collection("work_packages").find({ id: { $in: Array.from(wpIds) } }).toArray()
    : [];
  for (const wp of wpDocs) {
    if (typeof wp.wbsItemId === "number") wbsIds.add(wp.wbsItemId);
  }

  const names = await loadNameMaps(
    Array.from(projectIds),
    Array.from(wbsIds),
    Array.from(wpIds),
    Array.from(activityIds)
  );
  const assignments = manualRows
    .map((row) => placeManual(row, names))
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.label.localeCompare(b.label));
  const deployed = groupOnboarding(onboardRows, names);

  const absenceByDate = new Map<string, StoredAbsence>();
  for (const absence of absences) {
    for (const date of daysInYear(input.year)) {
      if (covers(absence.startDate, absence.endDate, date) && !absenceByDate.has(date)) {
        absenceByDate.set(date, absence);
      }
    }
  }

  const placementsByDate = new Map<string, PlacedAssignment[]>();
  const addPlacement = (date: string, placement: PlacedAssignment) => {
    const list = placementsByDate.get(date) ?? [];
    if (!list.some((row) => row.source === placement.source && row.label === placement.label && row.id === placement.id)) {
      list.push(placement);
    }
    placementsByDate.set(date, list);
  };
  for (const placement of [...assignments, ...deployed]) {
    for (const date of daysInYear(input.year)) {
      if (covers(placement.startDate, placement.endDate, date)) addPlacement(date, placement);
    }
  }

  const rentalOff = entity.availability === "purchase_order" && entity.entryDate && entity.exitDate
    ? rentalOffWeekendSet(entity.entryDate, entity.exitDate, calendar)
    : null;
  const rentalHolidays = rentalOff ? holidayNameMap(holidays) : null;

  const buildDay = (date: string) => {
    const company = getDayInfo(date, calendar, holidays);
    const absence = absenceByDate.get(date) ?? null;
    const dayPlacements = placementsByDate.get(date) ?? [];
    let companyClassification = company.classification;
    let companyHours = company.hours;
    let holidayName = company.holidayName ?? null;
    if (rentalOff && rentalHolidays && entity.entryDate && entity.exitDate) {
      const windowDay = rentalWindowDay(date, entity.entryDate, entity.exitDate, rentalOff, rentalHolidays);
      if (windowDay.kind === "holiday") {
        companyClassification = "holiday";
        companyHours = 0;
        holidayName = windowDay.holidayName;
      } else if (windowDay.kind === "weekend") {
        companyClassification = "weekend";
        companyHours = 0;
      } else if (windowDay.kind === "working") {
        if (company.classification === "partial" || company.classification === "working") {
          companyClassification = company.classification;
          companyHours = company.hours;
        } else {
          companyClassification = "working";
          companyHours = calendar.standardHoursPerDay;
        }
      }
    }
    const classified = classifyResourceDay({
      inService: inService(entity, date),
      companyClassification,
      companyHours,
      absenceKind: absence?.kind ?? null,
      hasAssignment: dayPlacements.length > 0,
      deployment: entity.deployment,
      requireAssignment: entity.availability === "purchase_order",
    });
    return {
      date,
      classification: classified.classification,
      hours: classified.hours,
      holidayName,
      absence: absence
        ? { id: absence.id, kind: absence.kind, note: absence.note }
        : null,
      assignments: dayPlacements.map((row) => ({
        source: row.source,
        id: row.id,
        level: row.level,
        projectId: row.projectId,
        projectName: row.projectName,
        wbsLabel: row.wbsLabel,
        wpLabel: row.wpLabel,
        activityName: row.activityName,
        label: row.label,
      })),
    };
  };

  const yearDays = daysInYear(input.year).map(buildDay);
  const yearSummary = emptySummary();
  for (const day of yearDays) addToSummary(yearSummary, day.classification);
  const days = yearDays.filter((day) => day.date.startsWith(`${input.year}-${String(input.month).padStart(2, "0")}-`));
  const monthSummary = emptySummary();
  for (const day of days) addToSummary(monthSummary, day.classification);

  return {
    entity,
    year: input.year,
    month: input.month,
    days,
    monthSummary,
    yearSummary,
    unavailability: absences
      .map((row) => ({
        id: row.id,
        kind: row.kind,
        startDate: row.startDate,
        endDate: row.endDate,
        note: row.note,
      }))
      .sort((a, b) => a.startDate.localeCompare(b.startDate)),
    assignments,
    deployed,
  };
}

export async function listAssignmentTargets(projectId: number) {
  const project = await storage.getProject(projectId);
  if (!project) return null;
  const [wbsItems, workPackages, activities] = await Promise.all([
    storage.getWbsItems(projectId),
    storage.getWorkPackagesByProject(projectId),
    storage.getProjectActivities(projectId),
  ]);
  return {
    projectId,
    projectName: project.name,
    wbs: [...wbsItems]
      .sort((a, b) => String(a.code ?? "").localeCompare(String(b.code ?? ""), undefined, { numeric: true }))
      .map((row) => ({
        id: row.id,
        parentId: row.parentId ?? null,
        code: row.code ?? "",
        name: row.name,
        type: row.type,
        level: row.level ?? 1,
      })),
    workPackages: workPackages.map((row) => ({
      id: row.id,
      wbsItemId: row.wbsItemId,
      code: row.code ?? "",
      name: row.name,
    })),
    activities: activities.map((row) => ({
      id: row.id,
      wpId: row.wpId,
      name: row.name,
    })),
  };
}
