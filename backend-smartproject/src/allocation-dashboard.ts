import { db } from "./db.js";
import { storage } from "./storage.js";
import { getDayInfo } from "./work-calendar.js";
import { listRentalEngagements, type RentalEngagement } from "./rental-calendar.js";
import {
  employeeResourceMappings,
  equipmentResourceMappings,
  resources,
  type ResourceCalendarEntityType,
} from "./schema.js";

export type AllocationKind = "manpower" | "equipment" | "rental-manpower" | "rental-equipment";

type ResourceRef = { id: number; name: string };

type Placement = {
  assignmentId: number;
  projectId: number;
  projectName: string;
  wbsItemId: number | null;
  wbsLabel: string;
  workPackageId: number | null;
  wpLabel: string;
  startDate: string;
  endDate: string;
};

type DashboardPerson = {
  id: number;
  code: string;
  name: string;
  subtitle: string;
  hourlyRate: number;
  monthlyCost: number;
  resourceTypes: ResourceRef[];
  status: "assigned" | "unassigned" | "away" | "overhead";
  statusLabel: string;
  awayFrom: string | null;
  awayTo: string | null;
  poNumber: string | null;
  vendor: string | null;
  serviceStart: string | null;
  serviceEnd: string | null;
  placements: Placement[];
};

export type AllocationDashboard = {
  kind: AllocationKind;
  mode: "own" | "rental";
  asOf: string;
  monthLabel: string;
  hoursPerDay: number;
  workingDays: number;
  monthHours: number;
  summary: {
    strength: number;
    assigned: number;
    unassigned: number;
    away: number;
    awayLabel: string;
    overhead: number;
    monthlyCost: number;
  };
  resourceTypes: Array<{
    key: string;
    name: string;
    headcount: number;
    assigned: number;
    monthlyCost: number;
    people: Array<{ id: number; name: string; code: string; hourlyRate: number; monthlyCost: number }>;
  }>;
  projects: Array<{
    projectId: number;
    projectName: string;
    headcount: number;
    monthlyCost: number;
    wbs: Array<{
      key: string;
      label: string;
      packages: Array<{
        key: string;
        label: string;
        people: Array<DashboardPerson & { assignmentId: number; startDate: string; endDate: string }>;
      }>;
    }>;
  }>;
  unassigned: DashboardPerson[];
  away: DashboardPerson[];
  overhead: DashboardPerson[];
  awaitingProject: DashboardPerson[];
};

const KIND_ENTITY: Record<AllocationKind, ResourceCalendarEntityType> = {
  manpower: "employee",
  equipment: "equipment",
  "rental-manpower": "rental_employee",
  "rental-equipment": "rental_equipment",
};

function iso(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const month = String(value.getMonth() + 1).padStart(2, "0");
    const day = String(value.getDate()).padStart(2, "0");
    return `${value.getFullYear()}-${month}-${day}`;
  }
  const text = String(value);
  const match = text.match(/\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : null;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function covers(start: string | null, end: string | null, day: string): boolean {
  if (!start || !end) return false;
  return day >= start && day <= end;
}

function money(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function readMeta(remarks: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  const text = String(remarks ?? "");
  if (!text.startsWith("@gm:")) return out;
  const block = text.slice(4).split(" ")[0] ?? "";
  for (const part of block.split("|")) {
    const eq = part.indexOf("=");
    if (eq > 0) out[part.slice(0, eq)] = part.slice(eq + 1);
  }
  return out;
}

function personName(row: {
  empFirstName?: string;
  empMiddleName?: string | null;
  empLastName?: string;
  employeeNumber?: string;
}): string {
  const middle = row.empMiddleName && !String(row.empMiddleName).startsWith("@gm:") ? row.empMiddleName : "";
  return [row.empFirstName, middle, row.empLastName].filter(Boolean).join(" ").trim() || row.employeeNumber || "Employee";
}

function monthWindow(asOf: string): { start: string; end: string; label: string } {
  const [year, month] = asOf.split("-").map(Number);
  const start = `${year}-${String(month).padStart(2, "0")}-01`;
  const last = new Date(year, month, 0).getDate();
  const end = `${year}-${String(month).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
  const label = new Date(year, month - 1, 1).toLocaleString("en-IN", { month: "long", year: "numeric" });
  return { start, end, label };
}

function eachDate(start: string, end: string): string[] {
  const [ys, ms, ds] = start.split("-").map(Number);
  const [ye, me, de] = end.split("-").map(Number);
  const cur = new Date(ys, ms - 1, ds);
  const last = new Date(ye, me - 1, de);
  const out: string[] = [];
  while (cur <= last) {
    const mm = String(cur.getMonth() + 1).padStart(2, "0");
    const dd = String(cur.getDate()).padStart(2, "0");
    out.push(`${cur.getFullYear()}-${mm}-${dd}`);
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

function isHourly(uom: unknown): boolean {
  const u = String(uom ?? "").trim().toUpperCase();
  return u === "H" || u === "HR" || u === "HOUR" || u === "HOURS";
}

type StoredAssignment = {
  id: number;
  entityId: number;
  projectId: number;
  wbsItemId: number | null;
  workPackageId: number | null;
  startDate: string;
  endDate: string;
};

type StoredAbsence = {
  entityId: number;
  kind: string;
  startDate: string;
  endDate: string;
};

export async function buildAllocationDashboard(kind: AllocationKind, asOfInput?: string): Promise<AllocationDashboard> {
  const asOf = iso(asOfInput) ?? todayIso();
  const entityType = KIND_ENTITY[kind];
  const mode: "own" | "rental" = kind.startsWith("rental") ? "rental" : "own";
  const awayLabel = kind === "equipment" || kind === "rental-equipment" ? "In maintenance" : "On vacation";
  const window = monthWindow(asOf);
  const calendar = await storage.getDefaultCalendar();
  const holidays = await storage.getCalendarHolidaysInRange(window.start, window.end);
  let monthHours = 0;
  let workingDays = 0;
  for (const date of eachDate(window.start, window.end)) {
    const info = getDayInfo(date, calendar, holidays);
    if (info.hours > 0) {
      monthHours += info.hours;
      workingDays += 1;
    }
  }
  monthHours = roundMoney(monthHours);
  const monthlyFromHourly = (hourly: number) => roundMoney(hourly * monthHours);

  const [assignmentRows, absenceRows, profileRows] = await Promise.all([
    db.collection("resource_calendar_assignments").find({ entityType }).toArray(),
    db.collection("resource_unavailability").find({ entityType }).toArray(),
    db.collection("resource_calendar_profiles").find({ entityType }).toArray(),
  ]);
  const assignments: StoredAssignment[] = assignmentRows.map((row) => ({
    id: Number(row.id),
    entityId: Number(row.entityId),
    projectId: Number(row.projectId),
    wbsItemId: row.wbsItemId != null ? Number(row.wbsItemId) : null,
    workPackageId: row.workPackageId != null ? Number(row.workPackageId) : null,
    startDate: iso(row.startDate) ?? "",
    endDate: iso(row.endDate) ?? "",
  }));
  const absences: StoredAbsence[] = absenceRows.map((row) => ({
    entityId: Number(row.entityId),
    kind: String(row.kind ?? ""),
    startDate: iso(row.startDate) ?? "",
    endDate: iso(row.endDate) ?? "",
  }));
  const deploymentById = new Map(
    profileRows.map((row) => [
      Number(row.entityId),
      row.deployment === "overhead" ? "overhead" : "direct",
    ])
  );

  const projectIds = Array.from(new Set(assignments.map((row) => Number(row.projectId)).filter(Boolean)));
  const wbsIds = Array.from(new Set(assignments.map((row) => Number(row.wbsItemId)).filter(Boolean)));
  const wpIds = Array.from(new Set(assignments.map((row) => Number(row.workPackageId)).filter(Boolean)));
  const [projectDocs, wbsDocs, wpDocs] = await Promise.all([
    projectIds.length ? db.collection("projects").find({ id: { $in: projectIds } }).toArray() : [],
    wbsIds.length ? db.collection("wbs_items").find({ id: { $in: wbsIds } }).toArray() : [],
    wpIds.length ? db.collection("work_packages").find({ id: { $in: wpIds } }).toArray() : [],
  ]);
  const projectName = new Map<number, string>(
    projectDocs.map((row) => [Number(row.id), String(row.name ?? `Project ${row.id}`)] as [number, string])
  );
  const wbsName = new Map(
    wbsDocs.map((row) => {
      const code = String(row.code ?? "").trim();
      const name = String(row.name ?? "WBS");
      return [Number(row.id), code ? `${code} ${name}` : name] as const;
    })
  );
  const wpName = new Map(
    wpDocs.map((row) => {
      const code = String(row.code ?? "").trim();
      const name = String(row.name ?? "Work package");
      return [Number(row.id), code ? `${code} ${name}` : name] as const;
    })
  );

  const placementsFor = (entityId: number, fromDate: string): Placement[] =>
    assignments
      .filter((row) => Number(row.entityId) === entityId && row.endDate >= fromDate)
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
      .map((row) => ({
        assignmentId: Number(row.id),
        projectId: Number(row.projectId),
        projectName: projectName.get(Number(row.projectId)) ?? `Project ${row.projectId}`,
        wbsItemId: row.wbsItemId != null ? Number(row.wbsItemId) : null,
        wbsLabel: row.wbsItemId != null ? wbsName.get(Number(row.wbsItemId)) ?? "WBS" : "Project level",
        workPackageId: row.workPackageId != null ? Number(row.workPackageId) : null,
        wpLabel: row.workPackageId != null ? wpName.get(Number(row.workPackageId)) ?? "Work package" : "Whole WBS",
        startDate: row.startDate,
        endDate: row.endDate,
      }));

  const absenceOn = (entityId: number) =>
    absences.find(
      (row) => Number(row.entityId) === entityId && covers(row.startDate, row.endDate, asOf)
    );

  const people: DashboardPerson[] = [];

  if (mode === "own" && kind === "manpower") {
    const employees = await storage.getEmployeeMasters();
    const maps = await db.collection(employeeResourceMappings).find().toArray();
    const resourceIds = Array.from(new Set(maps.map((row) => Number(row.resourceId))));
    const resourceDocs = resourceIds.length
      ? await db.collection(resources).find({ id: { $in: resourceIds } }).toArray()
      : [];
    const resourceById = new Map(resourceDocs.map((row) => [Number(row.id), String(row.name ?? "Resource")]));
    const typesByEmployee = new Map<number, ResourceRef[]>();
    for (const row of maps) {
      const id = Number(row.employeeId);
      const list = typesByEmployee.get(id) ?? [];
      const resourceId = Number(row.resourceId);
      list.push({ id: resourceId, name: resourceById.get(resourceId) ?? `Resource ${resourceId}` });
      typesByEmployee.set(id, list);
    }
    for (const employee of employees) {
      const entry = iso(employee.entryDate);
      const exit = iso(employee.exitDate);
      if (entry && entry > asOf) continue;
      if (exit && exit < asOf) continue;
      const meta = readMeta(employee.empMiddleName);
      if (meta.status === "inactive" && meta.inactiveReason === "exit" && !exit) continue;
      const hourly = money(employee.empCostPerHour);
      const leave =
        meta.inactiveReason === "temporary-leave" && covers(meta.leaveStartDate ?? null, meta.leaveEndDate ?? null, asOf);
      people.push(
        classifyOwn({
          id: employee.id,
          code: employee.employeeNumber,
          name: personName(employee),
          subtitle: employee.empPosition || employee.empTrade || "Employee",
          hourly,
          monthlyCost: monthlyFromHourly(hourly),
          resourceTypes: typesByEmployee.get(employee.id) ?? [],
          away: Boolean(absenceOn(employee.id)) || leave,
          awayRow: absenceOn(employee.id),
          leaveStart: leave ? meta.leaveStartDate ?? null : null,
          leaveEnd: leave ? meta.leaveEndDate ?? null : null,
          deployment: deploymentById.get(employee.id) ?? "direct",
          placements: placementsFor(employee.id, asOf).filter((row) => covers(row.startDate, row.endDate, asOf)),
          awayLabel,
        })
      );
    }
  }

  if (mode === "own" && kind === "equipment") {
    const items = await storage.getEquipmentMasters();
    const maps = await db.collection(equipmentResourceMappings).find().toArray();
    const resourceIds = Array.from(new Set(maps.map((row) => Number(row.resourceId))));
    const resourceDocs = resourceIds.length
      ? await db.collection(resources).find({ id: { $in: resourceIds } }).toArray()
      : [];
    const resourceById = new Map(resourceDocs.map((row) => [Number(row.id), String(row.name ?? "Resource")]));
    const typesByEquipment = new Map<number, ResourceRef[]>();
    for (const row of maps) {
      const id = Number(row.equipmentId);
      const list = typesByEquipment.get(id) ?? [];
      const resourceId = Number(row.resourceId);
      list.push({ id: resourceId, name: resourceById.get(resourceId) ?? `Resource ${resourceId}` });
      typesByEquipment.set(id, list);
    }
    for (const item of items) {
      const meta = readMeta(item.remarks);
      const down =
        String(item.status ?? "").toLowerCase() === "inactive" || meta.status === "inactive";
      const absence = absenceOn(item.id);
      const maintaining = absence?.kind === "maintenance" || absence?.kind === "breakdown";
      if (down && meta.inactiveReason === "exit") continue;
      if (down && !maintaining && meta.inactiveReason !== "maintenance") continue;
      const hourly = money(item.costPerHour);
      people.push(
        classifyOwn({
          id: item.id,
          code: item.equipmentNumber,
          name: item.equipmentName,
          subtitle: item.equipmentType || "Equipment",
          hourly,
          monthlyCost: monthlyFromHourly(hourly),
          resourceTypes: typesByEquipment.get(item.id) ?? [],
          away: Boolean(absence),
          awayRow: absence,
          leaveStart: null,
          leaveEnd: null,
          deployment: deploymentById.get(item.id) ?? "direct",
          placements: placementsFor(item.id, asOf).filter((row) => covers(row.startDate, row.endDate, asOf)),
          awayLabel,
        })
      );
    }
  }

  if (mode === "rental") {
    const engagements = (await listRentalEngagements(entityType as "rental_employee" | "rental_equipment")).filter(
      (row) => row.serviceEnd >= asOf
    );
    const poItemIds = Array.from(new Set(engagements.map((row) => row.poItemId).filter((id): id is number => id != null)));
    const poItems = poItemIds.length
      ? await db.collection("purchase_order_items").find({ id: { $in: poItemIds } }).toArray()
      : [];
    const priceByItem = new Map(
      poItems.map((row) => [
        Number(row.id),
        { unitPrice: money(row.unitPrice), unitOfMeasure: row.unitOfMeasure },
      ])
    );
    for (const engagement of engagements) {
      people.push(classifyRental(engagement, priceByItem, monthlyFromHourly, monthHours, asOf, placementsFor, absenceOn, awayLabel));
    }
  }

  return assemble(kind, mode, asOf, window.label, calendar.standardHoursPerDay, workingDays, monthHours, awayLabel, people);
}

function classifyOwn(input: {
  id: number;
  code: string;
  name: string;
  subtitle: string;
  hourly: number;
  monthlyCost: number;
  resourceTypes: ResourceRef[];
  away: boolean;
  awayRow: StoredAbsence | undefined;
  leaveStart: string | null;
  leaveEnd: string | null;
  deployment: string;
  placements: Placement[];
  awayLabel: string;
}): DashboardPerson {
  let status: DashboardPerson["status"] = "unassigned";
  let statusLabel = "Unassigned";
  if (input.away) {
    status = "away";
    statusLabel = input.awayLabel;
  } else if (input.placements.length > 0) {
    status = "assigned";
    statusLabel = "Assigned";
  } else if (input.deployment === "overhead") {
    status = "overhead";
    statusLabel = "Head office";
  }
  return {
    id: input.id,
    code: input.code,
    name: input.name,
    subtitle: input.subtitle,
    hourlyRate: input.hourly,
    monthlyCost: input.monthlyCost,
    resourceTypes: input.resourceTypes,
    status,
    statusLabel,
    awayFrom: input.awayRow?.startDate ?? input.leaveStart,
    awayTo: input.awayRow?.endDate ?? input.leaveEnd,
    poNumber: null,
    vendor: null,
    serviceStart: null,
    serviceEnd: null,
    placements: input.placements,
  };
}

function classifyRental(
  engagement: RentalEngagement,
  priceByItem: Map<number, { unitPrice: number; unitOfMeasure: unknown }>,
  monthlyFromHourly: (hourly: number) => number,
  monthHours: number,
  asOf: string,
  placementsFor: (entityId: number, fromDate: string) => Placement[],
  absenceOn: (entityId: number) => StoredAbsence | undefined,
  awayLabel: string
): DashboardPerson {
  const price = engagement.poItemId != null ? priceByItem.get(engagement.poItemId) : undefined;
  const hourly = price && isHourly(price.unitOfMeasure) ? price.unitPrice : 0;
  const monthlyCost = hourly > 0
    ? monthlyFromHourly(hourly)
    : roundMoney(price?.unitPrice ?? 0);
  const derivedHourly = hourly > 0 || monthHours <= 0 ? hourly : roundMoney(monthlyCost / monthHours);
  const current = placementsFor(engagement.id, asOf).filter((row) => covers(row.startDate, row.endDate, asOf));
  const upcoming = placementsFor(engagement.id, asOf).filter((row) => row.startDate > asOf);
  const placements = current.length > 0 ? current : upcoming.slice(0, 1);
  const absence = absenceOn(engagement.id);
  const onLeave = Boolean(absence) && covers(absence?.startDate ?? null, absence?.endDate ?? null, asOf);
  return {
    id: engagement.id,
    code: engagement.poNumber || `PO ${engagement.poId}`,
    name: engagement.displayName,
    subtitle: engagement.description,
    hourlyRate: derivedHourly,
    monthlyCost,
    resourceTypes: [{ id: 0, name: engagement.description || "Rental" }],
    status: placements.length > 0 ? "assigned" : "unassigned",
    statusLabel: placements.length > 0 ? "On a project" : "On purchase order",
    awayFrom: onLeave ? absence?.startDate ?? null : null,
    awayTo: onLeave ? absence?.endDate ?? null : null,
    poNumber: engagement.poNumber,
    vendor: engagement.vendor,
    serviceStart: engagement.serviceStart,
    serviceEnd: engagement.serviceEnd,
    placements,
  };
}

function assemble(
  kind: AllocationKind,
  mode: "own" | "rental",
  asOf: string,
  monthLabel: string,
  hoursPerDay: number,
  workingDays: number,
  monthHours: number,
  awayLabel: string,
  people: DashboardPerson[]
): AllocationDashboard {
  const assignedPeople = people.filter((person) => person.placements.length > 0);
  const uniqueCost = (rows: DashboardPerson[]) => {
    const seen = new Set<number>();
    let total = 0;
    for (const person of rows) {
      if (seen.has(person.id)) continue;
      seen.add(person.id);
      total += person.monthlyCost;
    }
    return roundMoney(total);
  };

  const typeMap = new Map<string, DashboardPerson[]>();
  for (const person of people) {
    const types = person.resourceTypes.length > 0 ? person.resourceTypes : [{ id: 0, name: "No resource type" }];
    for (const type of types) {
      const key = `${type.id}:${type.name}`;
      const list = typeMap.get(key) ?? [];
      list.push(person);
      typeMap.set(key, list);
    }
  }

  const projectMap = new Map<number, Map<string, Map<string, DashboardPerson[]>>>();
  const projectNames = new Map<number, string>();
  for (const person of assignedPeople) {
    for (const placement of person.placements) {
      projectNames.set(placement.projectId, placement.projectName);
      const wbsMap = projectMap.get(placement.projectId) ?? new Map();
      const wbsKey = String(placement.wbsItemId ?? "project");
      const pkgMap = wbsMap.get(wbsKey) ?? new Map();
      const pkgKey = String(placement.workPackageId ?? "wbs");
      const list = pkgMap.get(pkgKey) ?? [];
      list.push(person);
      pkgMap.set(pkgKey, list);
      wbsMap.set(wbsKey, pkgMap);
      projectMap.set(placement.projectId, wbsMap);
    }
  }

  const projects = Array.from(projectMap.entries()).map(([projectId, wbsMap]) => {
    const placedHere = assignedPeople.filter((person) =>
      person.placements.some((placement) => placement.projectId === projectId)
    );
    const wbs = Array.from(wbsMap.entries()).map(([wbsKey, pkgMap]) => {
      const sample = Array.from(pkgMap.values())[0]?.[0]?.placements.find((row) => String(row.wbsItemId ?? "project") === wbsKey);
      return {
        key: `${projectId}-${wbsKey}`,
        label: sample?.wbsLabel ?? "Project level",
        packages: Array.from(pkgMap.entries()).map(([pkgKey, rows]) => {
          const placement = rows[0]?.placements.find(
            (row) => row.projectId === projectId && String(row.workPackageId ?? "wbs") === pkgKey
          );
          const seen = new Set<number>();
          const packagePeople = rows.filter((person) => {
            if (seen.has(person.id)) return false;
            seen.add(person.id);
            return true;
          });
          return {
            key: `${projectId}-${wbsKey}-${pkgKey}`,
            label: placement?.wpLabel ?? "Whole WBS",
            people: packagePeople.map((person) => {
              const match = person.placements.find(
                (row) => row.projectId === projectId && String(row.workPackageId ?? "wbs") === pkgKey
              )!;
              return {
                ...person,
                assignmentId: match.assignmentId,
                startDate: match.startDate,
                endDate: match.endDate,
              };
            }),
          };
        }),
      };
    });
    return {
      projectId,
      projectName: projectNames.get(projectId) ?? `Project ${projectId}`,
      headcount: new Set(placedHere.map((person) => person.id)).size,
      monthlyCost: uniqueCost(placedHere),
      wbs,
    };
  }).sort((a, b) => a.projectName.localeCompare(b.projectName));

  const unassigned = mode === "own" ? people.filter((person) => person.status === "unassigned") : [];
  const away = people.filter((person) => person.status === "away" || (mode === "rental" && person.awayFrom));
  const overhead = people.filter((person) => person.status === "overhead");
  const awaitingProject = mode === "rental" ? people.filter((person) => person.placements.length === 0) : [];

  return {
    kind,
    mode,
    asOf,
    monthLabel,
    hoursPerDay,
    workingDays,
    monthHours,
    summary: {
      strength: people.length,
      assigned: new Set(assignedPeople.map((person) => person.id)).size,
      unassigned: unassigned.length,
      away: mode === "own" ? away.length : people.filter((person) => person.awayFrom).length,
      awayLabel,
      overhead: overhead.length,
      monthlyCost: uniqueCost(people),
    },
    resourceTypes: Array.from(typeMap.entries())
      .map(([key, rows]) => ({
        key,
        name: rows[0]?.resourceTypes.find((type) => `${type.id}:${type.name}` === key)?.name
          ?? rows[0]?.subtitle
          ?? "Resource",
        headcount: rows.length,
        assigned: rows.filter((person) => person.placements.length > 0).length,
        monthlyCost: uniqueCost(rows),
        people: rows.map((person) => ({
          id: person.id,
          name: person.name,
          code: person.code,
          hourlyRate: person.hourlyRate,
          monthlyCost: person.monthlyCost,
        })),
      }))
      .sort((a, b) => b.monthlyCost - a.monthlyCost),
    projects,
    unassigned,
    away,
    overhead,
    awaitingProject,
  };
}
