import { db } from "./db.js";
import { resolveWeekendDays } from "./work-calendar.js";
import {
  rentalCalendarEngagements,
  resourceCalendarAssignments,
  resourceCalendarProfiles,
  resourceUnavailability,
  type DefaultCalendar,
  type CalendarHoliday,
  type ResourceCalendarEntityType,
  type ResourceDeployment,
} from "./schema.js";

/** A rental month is 26 working days. Only one weekend day is off in each week. */
export const RENTAL_WORKING_DAYS_PER_MONTH = 26;
export const RENTAL_UNNAMED = "To be named later";

export type RentalWindowDay = "outside" | "holiday" | "weekend" | "working";

export type RentalEngagement = {
  id: number;
  entityType: "rental_employee" | "rental_equipment";
  poId: number;
  poNumber: string;
  poItemId: number | null;
  lineNumber: number;
  slot: number;
  displayName: string;
  description: string;
  vendor: string | null;
  serviceStart: string;
  serviceEnd: string;
  hireMonths: number;
  headcount: number;
};

type PoLine = {
  id?: number;
  itemType?: string;
  lineNumber?: number;
  itemDescription?: string;
  serviceStartDate?: string | null;
  serviceEndDate?: string | null;
  hireMonths?: number | null;
  headcount?: number | null;
  rentalDisplayName?: string | null;
};

const RENTAL_TYPES = new Set(["rental_employee", "rental_equipment"]);

function iso(value: unknown): string | null {
  if (value == null || value === "") return null;
  const text = String(value);
  return text.length >= 10 ? text.slice(0, 10) : null;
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

function weekMonday(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const dow = date.getDay();
  const back = dow === 0 ? 6 : dow - 1;
  date.setDate(date.getDate() - back);
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${mm}-${dd}`;
}

/** The last company-weekend day in each week is the only day off. Earlier weekend days stay hired. */
export function singleWeekendOffDates(
  start: string,
  end: string,
  weekendDays: number[]
): Set<string> {
  const byWeek = new Map<string, string[]>();
  for (const date of eachDate(start, end)) {
    const [y, m, d] = date.split("-").map(Number);
    const dow = new Date(y, m - 1, d).getDay();
    if (!weekendDays.includes(dow)) continue;
    const key = weekMonday(date);
    const list = byWeek.get(key) ?? [];
    list.push(date);
    byWeek.set(key, list);
  }
  const off = new Set<string>();
  for (const dates of Array.from(byWeek.values())) {
    dates.sort();
    const last = dates[dates.length - 1];
    if (last) off.add(last);
  }
  return off;
}

export function rentalWindowDay(
  date: string,
  start: string,
  end: string,
  offWeekends: Set<string>,
  holidayNames: Map<string, string>
): { kind: RentalWindowDay; holidayName: string | null } {
  if (date < start || date > end) return { kind: "outside", holidayName: null };
  const holidayName = holidayNames.get(date) ?? null;
  if (holidayName) return { kind: "holiday", holidayName };
  if (offWeekends.has(date)) return { kind: "weekend", holidayName: null };
  return { kind: "working", holidayName: null };
}

export function countRentalWorkingDays(
  start: string,
  end: string,
  weekendDays: number[],
  holidayDates: string[]
): number {
  const off = singleWeekendOffDates(start, end, weekendDays);
  const holidays = new Set(holidayDates.map((date) => date.slice(0, 10)));
  let count = 0;
  for (const date of eachDate(start, end)) {
    if (holidays.has(date) || off.has(date)) continue;
    count += 1;
  }
  return count;
}

export function assertRentalPoLines(
  items: Array<{
    itemType?: string;
    lineNumber?: number;
    serviceStartDate?: string | null;
    serviceEndDate?: string | null;
    hireMonths?: number | null;
    headcount?: number | null;
  }>
) {
  items.forEach((item, index) => {
    if (!item.itemType || !RENTAL_TYPES.has(item.itemType)) return;
    const line = item.lineNumber ?? index + 1;
    const start = iso(item.serviceStartDate);
    const end = iso(item.serviceEndDate);
    if (!start || !end) {
      throw new Error(
        `Line ${line}: rental service start and end dates are required so the calendar can be planned.`
      );
    }
    if (start > end) {
      throw new Error(`Line ${line}: service end must be on or after the service start.`);
    }
    if (item.hireMonths == null || !(item.hireMonths > 0)) {
      throw new Error(
        `Line ${line}: enter the hire in months. ${RENTAL_WORKING_DAYS_PER_MONTH} working days is one month.`
      );
    }
    if (item.headcount != null && (!Number.isInteger(item.headcount) || item.headcount < 1)) {
      throw new Error(`Line ${line}: headcount must be a whole number of people or machines.`);
    }
  });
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

function asRows<T>(value: unknown): T[] {
  return value as T[];
}

export async function syncRentalCalendarsForPurchaseOrder(poId: number): Promise<void> {
  const order = await db.collection("purchase_orders").findOne({ id: poId });
  if (!order) return;
  const items = asRows<PoLine>(await db.collection("purchase_order_items").find({ poId }).toArray());
  assertRentalPoLines(items);

  const existing = asRows<RentalEngagement>(
    await db.collection(rentalCalendarEngagements).find({ poId }).toArray()
  );
  const kept = new Set<number>();

  for (const item of items) {
    if (!item.itemType || !RENTAL_TYPES.has(item.itemType)) continue;
    const entityType = item.itemType as RentalEngagement["entityType"];
    const start = iso(item.serviceStartDate)!;
    const end = iso(item.serviceEndDate)!;
    const hireMonths = Number(item.hireMonths);
    const headcount = item.headcount && item.headcount > 0 ? Math.floor(item.headcount) : 1;
    const lineNumber = Number(item.lineNumber);
    const seededName = item.rentalDisplayName?.trim() || RENTAL_UNNAMED;

    for (let slot = 1; slot <= headcount; slot++) {
      const match = existing.find(
        (row) => row.entityType === entityType && row.lineNumber === lineNumber && row.slot === slot
      );
      if (match) {
        kept.add(match.id);
        await db.collection(rentalCalendarEngagements).updateOne(
          { id: match.id },
          {
            $set: {
              poNumber: String(order.poNumber ?? ""),
              poItemId: item.id ?? null,
              description: item.itemDescription?.trim() || "Rental",
              vendor: order.vendor ? String(order.vendor) : null,
              serviceStart: start,
              serviceEnd: end,
              hireMonths,
              headcount,
              updatedAt: new Date(),
            },
          }
        );
        continue;
      }
      const id = await nextId(rentalCalendarEngagements);
      kept.add(id);
      await db.collection(rentalCalendarEngagements).insertOne({
        id,
        entityType,
        poId,
        poNumber: String(order.poNumber ?? ""),
        poItemId: item.id ?? null,
        lineNumber,
        slot,
        displayName: slot === 1 ? seededName : RENTAL_UNNAMED,
        description: item.itemDescription?.trim() || "Rental",
        vendor: order.vendor ? String(order.vendor) : null,
        serviceStart: start,
        serviceEnd: end,
        hireMonths,
        headcount,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }
  }

  const removed = existing.filter((row) => !kept.has(row.id));
  for (const row of removed) {
    await db.collection(rentalCalendarEngagements).deleteOne({ id: row.id });
    await db.collection(resourceCalendarAssignments).deleteMany({
      entityType: row.entityType,
      entityId: row.id,
    });
    await db.collection(resourceUnavailability).deleteMany({
      entityType: row.entityType,
      entityId: row.id,
    });
    await db.collection(resourceCalendarProfiles).deleteMany({
      entityType: row.entityType,
      entityId: row.id,
    });
  }
}

export async function getRentalEngagement(
  entityType: ResourceCalendarEntityType,
  entityId: number
): Promise<RentalEngagement | null> {
  if (entityType !== "rental_employee" && entityType !== "rental_equipment") return null;
  const row = await db.collection(rentalCalendarEngagements).findOne({ id: entityId, entityType });
  return (row as unknown as RentalEngagement | null) ?? null;
}

export async function listRentalEngagements(
  entityType: "rental_employee" | "rental_equipment"
): Promise<RentalEngagement[]> {
  return asRows<RentalEngagement>(
    await db.collection(rentalCalendarEngagements).find({ entityType }).sort({ serviceStart: 1, id: 1 }).toArray()
  );
}

export async function renameRentalEngagement(id: number, displayName: string): Promise<RentalEngagement> {
  const name = displayName.trim() || RENTAL_UNNAMED;
  const existing = await db.collection(rentalCalendarEngagements).findOne({ id });
  if (!existing) throw new Error("Rental calendar not found");
  await db.collection(rentalCalendarEngagements).updateOne(
    { id },
    { $set: { displayName: name, updatedAt: new Date() } }
  );
  return { ...(existing as unknown as RentalEngagement), displayName: name };
}

export function rentalOffWeekendSet(start: string, end: string, calendar: DefaultCalendar): Set<string> {
  return singleWeekendOffDates(start, end, resolveWeekendDays(calendar));
}

export function holidayNameMap(holidays: CalendarHoliday[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const holiday of holidays) map.set(holiday.date.slice(0, 10), holiday.name);
  return map;
}

type Range = { startDate: string; endDate: string };

export function rentalPlanCounts(input: {
  start: string;
  end: string;
  calendar: DefaultCalendar;
  holidays: CalendarHoliday[];
  deployment: ResourceDeployment;
  absences: Range[];
  assignments: Range[];
  hireMonths: number;
}) {
  const off = rentalOffWeekendSet(input.start, input.end, input.calendar);
  const holidays = holidayNameMap(input.holidays);
  let hiredWorkingDays = 0;
  let unplannedDays = 0;
  for (const date of eachDate(input.start, input.end)) {
    const day = rentalWindowDay(date, input.start, input.end, off, holidays);
    if (day.kind !== "working") continue;
    hiredWorkingDays += 1;
    const absent = input.absences.some((row) => date >= row.startDate && date <= row.endDate);
    if (absent) continue;
    const assigned = input.assignments.some((row) => date >= row.startDate && date <= row.endDate);
    if (!assigned && input.deployment !== "overhead") unplannedDays += 1;
  }
  const expectedWorkingDays = Math.round(input.hireMonths * RENTAL_WORKING_DAYS_PER_MONTH);
  return {
    hiredWorkingDays,
    unplannedDays,
    expectedWorkingDays,
    complete: unplannedDays === 0,
  };
}
