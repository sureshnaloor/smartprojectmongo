import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarRange, HardHat, Trash2, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CalendarMonth } from "@/components/resource-calendar/calendar-month";
import {
  DAY_META,
  absenceKinds,
  deploymentLabel,
  descendantIds,
  isPersonKind,
  isRentalKind,
  type AssignmentTargets,
  type CalendarSummary,
  type ResourceCalendarDetail,
  type ResourceCalendarKind,
  type ResourceDeployment,
  type RosterEntity,
} from "@/lib/resource-calendar";

type Props = {
  kind?: ResourceCalendarKind;
  lockKind?: boolean;
};

type ProjectOption = { id: number; name: string };

const fieldClass = "h-9 w-full rounded-md border border-zinc-200 bg-white px-2 text-sm";

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const body = await res.json();
    if (typeof body?.message === "string" && body.message.trim()) return body.message;
  } catch {
    /* not json */
  }
  return fallback;
}

function shiftMonth(year: number, month: number, delta: number) {
  const date = new Date(year, month - 1 + delta, 1);
  return { year: date.getFullYear(), month: date.getMonth() + 1 };
}

function SummaryChips({ summary, kind }: { summary: CalendarSummary; kind: ResourceCalendarKind }) {
  const person = isPersonKind(kind);
  const rental = isRentalKind(kind);
  const chips = [
    ["Usable", summary.usable],
    ["Assigned", summary.assigned],
    ["Head office", summary.overhead],
    [rental ? "Unplanned" : "Open", rental ? summary.unplanned : summary.available],
    [person ? "Vacation" : "Maintenance", person ? summary.vacation : summary.maintenance],
    [person ? "Sick" : "Breakdown", person ? summary.sick : summary.breakdown],
    ["Holiday", summary.holiday],
    ["Weekend", summary.weekend],
  ] as const;
  return (
    <div className="flex flex-wrap gap-1.5">
      {chips.map(([label, value]) => (
        <span key={label} className="rounded-full border border-zinc-200 bg-white px-2 py-0.5 text-[11px] text-zinc-600">
          {label} <span className="font-semibold text-zinc-900">{value}</span>
        </span>
      ))}
    </div>
  );
}

export default function ResourceCalendarsPage({ kind: lockedKind, lockKind = false }: Props) {
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<ResourceCalendarKind>(lockedKind ?? "employee");
  const [search, setSearch] = useState("");
  const [deploymentFilter, setDeploymentFilter] = useState<"all" | ResourceDeployment>("all");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const today = new Date();
  const [view, setView] = useState({ year: today.getFullYear(), month: today.getMonth() + 1 });

  const [absenceForm, setAbsenceForm] = useState({ kind: "vacation", startDate: "", endDate: "", note: "" });
  const [assignmentForm, setAssignmentForm] = useState({
    projectId: "",
    wbsItemId: "",
    workPackageId: "",
    projectActivityId: "",
    startDate: "",
    endDate: "",
    note: "",
  });

  useEffect(() => {
    if (lockedKind) setKind(lockedKind);
  }, [lockedKind]);

  useEffect(() => {
    setSelectedId(null);
    setSelectedDate(null);
    setSearch("");
    setAbsenceForm({
      kind: isPersonKind(kind) ? "vacation" : "maintenance",
      startDate: "",
      endDate: "",
      note: "",
    });
  }, [kind]);

  const rosterQuery = useQuery({
    queryKey: ["/api/resource-calendars", kind],
    queryFn: async () => {
      const res = await fetch(`/api/resource-calendars?entityType=${kind}`);
      if (!res.ok) throw new Error(await readError(res, "Failed to load calendars"));
      return res.json() as Promise<{ entities: RosterEntity[] }>;
    },
  });

  const entities = rosterQuery.data?.entities ?? [];
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entities.filter((entity) => {
      if (deploymentFilter !== "all" && entity.deployment !== deploymentFilter) return false;
      if (!q) return true;
      return (
        entity.name.toLowerCase().includes(q)
        || entity.code.toLowerCase().includes(q)
        || entity.subtitle.toLowerCase().includes(q)
      );
    });
  }, [entities, search, deploymentFilter]);

  useEffect(() => {
    if (selectedId != null && visible.some((entity) => entity.id === selectedId)) return;
    setSelectedId(visible[0]?.id ?? null);
  }, [visible, selectedId]);

  const detailQuery = useQuery({
    queryKey: ["/api/resource-calendars", kind, selectedId, view.year, view.month],
    enabled: selectedId != null,
    queryFn: async () => {
      const res = await fetch(
        `/api/resource-calendars/${kind}/${selectedId}?year=${view.year}&month=${view.month}`
      );
      if (!res.ok) throw new Error(await readError(res, "Failed to load calendar"));
      return res.json() as Promise<ResourceCalendarDetail>;
    },
  });

  const projectsQuery = useQuery({
    queryKey: ["/api/projects"],
    queryFn: async () => {
      const res = await fetch("/api/projects");
      if (!res.ok) throw new Error("Failed to load projects");
      return res.json() as Promise<ProjectOption[]>;
    },
  });

  const projectId = assignmentForm.projectId ? Number(assignmentForm.projectId) : null;
  const targetsQuery = useQuery({
    queryKey: ["/api/resource-calendars/targets", projectId],
    enabled: projectId != null,
    queryFn: async () => {
      const res = await fetch(`/api/resource-calendars/projects/${projectId}/targets`);
      if (!res.ok) throw new Error(await readError(res, "Failed to load project structure"));
      return res.json() as Promise<AssignmentTargets>;
    },
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/resource-calendars"] });
  };

  const deploymentMutation = useMutation({
    mutationFn: async (deployment: ResourceDeployment) => {
      const res = await fetch(`/api/resource-calendars/${kind}/${selectedId}/deployment`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deployment }),
      });
      if (!res.ok) throw new Error(await readError(res, "Failed to update deployment"));
      return res.json();
    },
    onSuccess: () => {
      invalidate();
      toast.success("Deployment updated");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const absenceMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/resource-calendars/${kind}/${selectedId}/unavailability`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(absenceForm),
      });
      if (!res.ok) throw new Error(await readError(res, "Failed to save absence"));
      return res.json();
    },
    onSuccess: () => {
      invalidate();
      setAbsenceForm((form) => ({ ...form, startDate: "", endDate: "", note: "" }));
      toast.success(isPersonKind(kind) ? "Leave saved" : "Non-usable days saved");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const assignmentMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/resource-calendars/${kind}/${selectedId}/assignments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(assignmentForm),
      });
      if (!res.ok) throw new Error(await readError(res, "Failed to save assignment"));
      return res.json();
    },
    onSuccess: () => {
      invalidate();
      setAssignmentForm((form) => ({
        ...form,
        wbsItemId: "",
        workPackageId: "",
        projectActivityId: "",
        startDate: "",
        endDate: "",
        note: "",
      }));
      toast.success("Assignment saved");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteAbsence = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/resource-calendars/unavailability/${id}`, { method: "DELETE" });
      if (!res.ok && res.status !== 204) throw new Error(await readError(res, "Failed to remove absence"));
    },
    onSuccess: () => {
      invalidate();
      toast.success("Removed");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const renameMutation = useMutation({
    mutationFn: async (displayName: string) => {
      const res = await fetch(`/api/resource-calendars/${kind}/${selectedId}/name`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName }),
      });
      if (!res.ok) throw new Error(await readError(res, "Failed to rename"));
      return res.json();
    },
    onSuccess: () => {
      invalidate();
      toast.success("Name saved");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteAssignment = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/resource-calendars/assignments/${id}`, { method: "DELETE" });
      if (!res.ok && res.status !== 204) throw new Error(await readError(res, "Failed to remove assignment"));
    },
    onSuccess: () => {
      invalidate();
      toast.success("Assignment removed");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const detail = detailQuery.data;
  const selectedDay = detail?.days.find((day) => day.date === selectedDate) ?? null;
  const targets = targetsQuery.data;
  const wbsScope = useMemo(() => {
    if (!targets || !assignmentForm.wbsItemId) return null;
    return descendantIds(targets.wbs, Number(assignmentForm.wbsItemId));
  }, [targets, assignmentForm.wbsItemId]);
  const workPackages = (targets?.workPackages ?? []).filter((wp) => !wbsScope || wbsScope.has(wp.wbsItemId));
  const activities = (targets?.activities ?? []).filter(
    (activity) => assignmentForm.workPackageId && activity.wpId === Number(assignmentForm.workPackageId)
  );

  const applySelectedDate = () => {
    if (!selectedDate) return;
    setAbsenceForm((form) => ({
      ...form,
      startDate: form.startDate || selectedDate,
      endDate: form.endDate || selectedDate,
    }));
    setAssignmentForm((form) => ({
      ...form,
      startDate: form.startDate || selectedDate,
      endDate: form.endDate || selectedDate,
    }));
  };

  const person = isPersonKind(kind);
  const rental = isRentalKind(kind);
  const title = rental
    ? (person ? "Rental employee calendars" : "Rental equipment calendars")
    : (person ? "Own employee calendars" : "Own equipment calendars");
  const Icon = person ? HardHat : Truck;
  const [nameDraft, setNameDraft] = useState("");
  const snappedRentalId = useRef<number | null>(null);
  useEffect(() => {
    setNameDraft(detail?.entity.name ?? "");
  }, [detail?.entity.id, detail?.entity.name]);

  useEffect(() => {
    if (!rental || !detail?.entity.entryDate || detail.entity.id == null) return;
    if (snappedRentalId.current === detail.entity.id) return;
    snappedRentalId.current = detail.entity.id;
    const [year, month] = detail.entity.entryDate.split("-").map(Number);
    if (year && month) setView({ year, month });
  }, [rental, detail?.entity.id, detail?.entity.entryDate]);

  return (
    <div className="flex-1 min-w-0">
      <div className="cp-page-title-bar">
        <div className="flex min-w-0 items-center gap-3 text-[var(--text-primary)]">
          <CalendarRange className="cp-page-title-bar__icon h-6 w-6 shrink-0" />
          <div>
            <h1 className="cp-heading-lg">{lockKind ? title : "Resource calendars"}</h1>
            <p className="mt-0.5 max-w-3xl kanban-body-sm text-[var(--text-secondary)]">
              {rental
                ? "Each rented person or machine has a calendar for the purchase-order service window. One weekend day is off each week, and company holidays stay off. 26 working days count as one month. Every hired working day must be placed on a project or WBS, or marked indirect/overhead. If the name is not known yet, keep it as “To be named later”. Actual hours and project cost will follow timesheets later."
                : "Each own employee and own machine has a year-round calendar. Weekends and mandatory holidays come from the company work calendar. Vacation, sick leave, maintenance, and breakdowns block that person or machine. Usable days show the project, WBS, work package, or activity they are placed on. Indirect employees and overhead equipment stay on head office unless you also place them on a project."}
            </p>
          </div>
        </div>
      </div>

      <div className="cp-page-body space-y-4">
        {!lockKind && (
          <Tabs value={kind} onValueChange={(value) => setKind(value as ResourceCalendarKind)}>
            <TabsList>
              <TabsTrigger value="employee">Own employees</TabsTrigger>
              <TabsTrigger value="equipment">Own equipment</TabsTrigger>
              <TabsTrigger value="rental_employee">Rental employees</TabsTrigger>
              <TabsTrigger value="rental_equipment">Rental equipment</TabsTrigger>
            </TabsList>
          </Tabs>
        )}

        <div className="grid items-start gap-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
          <Card className="border-[var(--border-subtle)]">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 cp-heading-md">
                <Icon className="h-4 w-4" />
                {person ? (rental ? "Rental employees" : "Employees") : (rental ? "Rental equipment" : "Equipment")}
              </CardTitle>
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search name or code"
                className="h-9"
              />
              <select
                className={fieldClass}
                value={deploymentFilter}
                onChange={(event) => setDeploymentFilter(event.target.value as "all" | ResourceDeployment)}
                aria-label="Filter by deployment"
              >
                <option value="all">All</option>
                <option value="direct">{person ? "Direct" : "Project equipment"}</option>
                <option value="overhead">{person ? "Indirect · head office" : "Overhead · head office"}</option>
              </select>
            </CardHeader>
            <CardContent className="max-h-[70vh] space-y-1 overflow-auto pt-0">
              {rosterQuery.isLoading && (
                <div className="space-y-2">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              )}
              {rosterQuery.isError && (
                <p className="text-sm text-red-600">{(rosterQuery.error as Error).message}</p>
              )}
              {!rosterQuery.isLoading && visible.length === 0 && (
                <p className="text-sm text-zinc-500">
                  {rental
                    ? "No rental calendars yet. Issue a rental purchase order with service dates."
                    : `No own ${person ? "employees" : "equipment"} match.`}
                </p>
              )}
              {visible.map((entity) => (
                <button
                  key={entity.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(entity.id);
                    setSelectedDate(null);
                  }}
                  className={`w-full rounded-md border px-2.5 py-2 text-left ${
                    entity.id === selectedId
                      ? "border-[var(--copper-500)] bg-[var(--copper-50)]"
                      : "border-transparent hover:bg-zinc-50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium">{entity.name}</span>
                    <span className="shrink-0 font-mono text-[10px] text-zinc-500">{entity.code}</span>
                  </div>
                  <p className="truncate text-[11px] text-zinc-500">
                    {entity.subtitle} · {deploymentLabel(kind, entity.deployment)}
                  </p>
                </button>
              ))}
            </CardContent>
          </Card>

          <div className="space-y-4">
            {!selectedId && <p className="text-sm text-zinc-500">Select someone to open their calendar.</p>}
            {selectedId != null && detailQuery.isLoading && <Skeleton className="h-80 w-full" />}
            {detailQuery.isError && (
              <p className="text-sm text-red-600">{(detailQuery.error as Error).message}</p>
            )}
            {detail && (
              <>
                <Card className="border-[var(--border-subtle)]">
                  <CardHeader className="gap-3 pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <CardTitle className="cp-heading-md">{detail.entity.name}</CardTitle>
                        <p className="text-xs text-zinc-500">
                          {detail.entity.code} · {detail.entity.subtitle}
                          {rental && detail.entity.entryDate
                            ? ` · service ${detail.entity.entryDate} to ${detail.entity.exitDate ?? ""}`
                            : ""}
                          {!rental && detail.entity.entryDate ? ` · joined ${detail.entity.entryDate}` : ""}
                          {!rental && detail.entity.exitDate ? ` · exit ${detail.entity.exitDate}` : ""}
                          {detail.entity.status ? ` · ${detail.entity.status}` : ""}
                        </p>
                        {rental && (
                          <form
                            className="mt-2 flex flex-wrap items-end gap-2"
                            onSubmit={(event) => {
                              event.preventDefault();
                              renameMutation.mutate(nameDraft);
                            }}
                          >
                            <label className="text-xs text-zinc-600">
                              Name
                              <Input
                                className="mt-1 h-9 w-56"
                                value={nameDraft}
                                placeholder="To be named later"
                                onChange={(event) => setNameDraft(event.target.value)}
                              />
                            </label>
                            <Button type="submit" size="sm" variant="outline" disabled={renameMutation.isPending}>
                              Save name
                            </Button>
                          </form>
                        )}
                      </div>
                      <label className="text-xs text-zinc-600">
                        Deployment
                        <select
                          className={`${fieldClass} mt-1 min-w-[14rem]`}
                          value={detail.entity.deployment}
                          disabled={deploymentMutation.isPending}
                          onChange={(event) => deploymentMutation.mutate(event.target.value as ResourceDeployment)}
                        >
                          <option value="direct">
                            {rental
                              ? "Direct — project or WBS required"
                              : person
                                ? "Direct — projects only"
                                : "Project equipment"}
                          </option>
                          <option value="overhead">
                            {person ? "Indirect — head office" : "Overhead — head office"}
                          </option>
                        </select>
                      </label>
                    </div>
                    {rental && (
                      <div className={`rounded-md border px-3 py-2 text-sm ${
                        detail.entity.planningComplete
                          ? "border-teal-200 bg-teal-50 text-teal-950"
                          : "border-yellow-300 bg-yellow-50 text-yellow-950"
                      }`}>
                        {detail.entity.planningComplete
                          ? "Planning is complete for this hire."
                          : `Planning is open. ${detail.entity.unplannedDays ?? 0} hired working day(s) still need a project, WBS, or indirect/overhead.`}
                        {" "}
                        Window has {detail.entity.hiredWorkingDays ?? 0} working days.
                        The purchase order is {detail.entity.hireMonths ?? 0} month(s), counted as {detail.entity.expectedWorkingDays ?? 0} working days at 26 per month.
                        Actual utilization and project cost will come from timesheets later.
                      </div>
                    )}
                    <div className="space-y-1">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">{view.year} total</p>
                      <SummaryChips summary={detail.yearSummary} kind={kind} />
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <CalendarMonth
                      year={detail.year}
                      month={detail.month}
                      days={detail.days}
                      selectedDate={selectedDate}
                      onSelectDate={(date) => {
                        setSelectedDate(date);
                        setAbsenceForm((form) => ({
                          ...form,
                          startDate: form.startDate || date,
                          endDate: form.endDate || date,
                        }));
                        setAssignmentForm((form) => ({
                          ...form,
                          startDate: form.startDate || date,
                          endDate: form.endDate || date,
                        }));
                      }}
                      onPrev={() => setView((current) => shiftMonth(current.year, current.month, -1))}
                      onNext={() => setView((current) => shiftMonth(current.year, current.month, 1))}
                    />
                    <div className="flex flex-wrap gap-2">
                      {(Object.keys(DAY_META) as Array<keyof typeof DAY_META>)
                        .filter((key) => {
                          if (person && (key === "maintenance" || key === "breakdown")) return false;
                          if (!person && (key === "vacation" || key === "sick")) return false;
                          if (!rental && key === "unplanned") return false;
                          return true;
                        })
                        .map((key) => (
                          <span key={key} className={`rounded border px-1.5 py-0.5 text-[10px] ${DAY_META[key].cell}`}>
                            {DAY_META[key].label}
                          </span>
                        ))}
                    </div>
                    <p className="text-[11px] text-zinc-500">
                      This month: usable {detail.monthSummary.usable}, assigned {detail.monthSummary.assigned}, head office{" "}
                      {detail.monthSummary.overhead}, {rental ? "unplanned" : "open"}{" "}
                      {rental ? detail.monthSummary.unplanned : detail.monthSummary.available}.
                    </p>
                    {selectedDay && (
                      <div className="rounded-md border border-zinc-200 bg-zinc-50 p-3 text-sm">
                        <p className="font-medium">
                          {selectedDay.date} · {DAY_META[selectedDay.classification].label}
                          {selectedDay.hours > 0 ? ` · ${selectedDay.hours}h` : ""}
                        </p>
                        {selectedDay.holidayName && (
                          <p className="text-xs text-zinc-600">{selectedDay.holidayName}</p>
                        )}
                        {selectedDay.absence?.note && (
                          <p className="text-xs text-zinc-600">{selectedDay.absence.note}</p>
                        )}
                        {selectedDay.assignments.length === 0 && selectedDay.classification === "available" && (
                          <p className="text-xs text-zinc-600">Usable and not placed on a project yet.</p>
                        )}
                        {selectedDay.classification === "unplanned" && (
                          <p className="text-xs text-zinc-600">Hired working day. Place it on a project or WBS, or mark this hire indirect/overhead.</p>
                        )}
                        {selectedDay.classification === "overhead" && selectedDay.assignments.length === 0 && (
                          <p className="text-xs text-zinc-600">Charged to head office. A project placement can override this day.</p>
                        )}
                        {selectedDay.assignments.length > 0 && (
                          <ul className="mt-1 space-y-0.5 text-xs text-zinc-700">
                            {selectedDay.assignments.map((row, index) => (
                              <li key={`${row.source}-${row.id ?? index}`}>
                                {row.label}
                                {row.source === "onboarding" ? " · onboarded" : ""}
                              </li>
                            ))}
                          </ul>
                        )}
                        <Button type="button" variant="ghost" size="sm" className="mt-1 h-7 px-2 text-xs" onClick={applySelectedDate}>
                          Use this day in the forms
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>

                <div className="grid gap-4 xl:grid-cols-2">
                  <Card className="border-[var(--border-subtle)]">
                    <CardHeader className="pb-2">
                      <CardTitle className="cp-heading-md">
                        {person ? "Vacation and sick leave" : "Maintenance and breakdown"}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <form
                        className="grid gap-2 sm:grid-cols-2"
                        onSubmit={(event) => {
                          event.preventDefault();
                          absenceMutation.mutate();
                        }}
                      >
                        <label className="text-xs text-zinc-600 sm:col-span-2">
                          Type
                          <select
                            className={`${fieldClass} mt-1`}
                            value={absenceForm.kind}
                            onChange={(event) => setAbsenceForm((form) => ({ ...form, kind: event.target.value }))}
                            required
                          >
                            {absenceKinds(kind).map((option) => (
                              <option key={option.value} value={option.value}>{option.label}</option>
                            ))}
                          </select>
                        </label>
                        <label className="text-xs text-zinc-600">
                          Start
                          <Input
                            type="date"
                            required
                            className="mt-1 h-9"
                            value={absenceForm.startDate}
                            onChange={(event) => setAbsenceForm((form) => ({ ...form, startDate: event.target.value }))}
                          />
                        </label>
                        <label className="text-xs text-zinc-600">
                          End
                          <Input
                            type="date"
                            required
                            className="mt-1 h-9"
                            value={absenceForm.endDate}
                            onChange={(event) => setAbsenceForm((form) => ({ ...form, endDate: event.target.value }))}
                          />
                        </label>
                        <label className="text-xs text-zinc-600 sm:col-span-2">
                          Note
                          <Input
                            className="mt-1 h-9"
                            value={absenceForm.note}
                            onChange={(event) => setAbsenceForm((form) => ({ ...form, note: event.target.value }))}
                          />
                        </label>
                        <div className="sm:col-span-2">
                          <Button type="submit" size="sm" disabled={absenceMutation.isPending}>Save</Button>
                        </div>
                      </form>
                      <ul className="space-y-1">
                        {detail.unavailability.length === 0 && (
                          <li className="text-xs text-zinc-500">No blocked ranges this year.</li>
                        )}
                        {detail.unavailability.map((row) => (
                          <li key={row.id} className="flex items-start justify-between gap-2 rounded border border-zinc-100 px-2 py-1.5 text-xs">
                            <span>
                              <span className="font-medium capitalize">{row.kind}</span> {row.startDate} – {row.endDate}
                              {row.note ? ` · ${row.note}` : ""}
                            </span>
                            <button
                              type="button"
                              className="text-zinc-400 hover:text-red-600"
                              aria-label="Remove absence"
                              onClick={() => deleteAbsence.mutate(row.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </CardContent>
                  </Card>

                  <Card className="border-[var(--border-subtle)]">
                    <CardHeader className="pb-2">
                      <CardTitle className="cp-heading-md">Project placement</CardTitle>
                      <p className="text-xs font-normal text-zinc-500">
                        {rental
                          ? "Every hired working day needs a project or WBS, unless this hire is indirect/overhead. Work package and activity stay optional. Actual cost follows timesheets later."
                          : "Project is required. WBS is optional. Work package and activity are optional and only needed when the placement is that specific."}
                      </p>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <form
                        className="grid gap-2 sm:grid-cols-2"
                        onSubmit={(event) => {
                          event.preventDefault();
                          assignmentMutation.mutate();
                        }}
                      >
                        <label className="text-xs text-zinc-600 sm:col-span-2">
                          Project
                          <select
                            className={`${fieldClass} mt-1`}
                            required
                            value={assignmentForm.projectId}
                            onChange={(event) =>
                              setAssignmentForm((form) => ({
                                ...form,
                                projectId: event.target.value,
                                wbsItemId: "",
                                workPackageId: "",
                                projectActivityId: "",
                              }))
                            }
                          >
                            <option value="">Select project</option>
                            {(projectsQuery.data ?? []).map((project) => (
                              <option key={project.id} value={project.id}>{project.name}</option>
                            ))}
                          </select>
                        </label>
                        <label className="text-xs text-zinc-600 sm:col-span-2">
                          WBS
                          <select
                            className={`${fieldClass} mt-1`}
                            value={assignmentForm.wbsItemId}
                            disabled={!targets}
                            onChange={(event) =>
                              setAssignmentForm((form) => ({
                                ...form,
                                wbsItemId: event.target.value,
                                workPackageId: "",
                                projectActivityId: "",
                              }))
                            }
                          >
                            <option value="">Whole project</option>
                            {(targets?.wbs ?? []).map((row) => (
                              <option key={row.id} value={row.id}>
                                {`${"· ".repeat(Math.max(0, (row.level || 1) - 1))}${row.code ? `${row.code} ` : ""}${row.name}`}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="text-xs text-zinc-600">
                          Work package
                          <select
                            className={`${fieldClass} mt-1`}
                            value={assignmentForm.workPackageId}
                            disabled={!targets}
                            onChange={(event) =>
                              setAssignmentForm((form) => ({
                                ...form,
                                workPackageId: event.target.value,
                                projectActivityId: "",
                              }))
                            }
                          >
                            <option value="">Optional</option>
                            {workPackages.map((wp) => (
                              <option key={wp.id} value={wp.id}>
                                {wp.code ? `${wp.code} ` : ""}{wp.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="text-xs text-zinc-600">
                          Activity
                          <select
                            className={`${fieldClass} mt-1`}
                            value={assignmentForm.projectActivityId}
                            disabled={!assignmentForm.workPackageId}
                            onChange={(event) =>
                              setAssignmentForm((form) => ({ ...form, projectActivityId: event.target.value }))
                            }
                          >
                            <option value="">Optional</option>
                            {activities.map((activity) => (
                              <option key={activity.id} value={activity.id}>{activity.name}</option>
                            ))}
                          </select>
                        </label>
                        <label className="text-xs text-zinc-600">
                          Start
                          <Input
                            type="date"
                            required
                            className="mt-1 h-9"
                            value={assignmentForm.startDate}
                            onChange={(event) => setAssignmentForm((form) => ({ ...form, startDate: event.target.value }))}
                          />
                        </label>
                        <label className="text-xs text-zinc-600">
                          End
                          <Input
                            type="date"
                            required
                            className="mt-1 h-9"
                            value={assignmentForm.endDate}
                            onChange={(event) => setAssignmentForm((form) => ({ ...form, endDate: event.target.value }))}
                          />
                        </label>
                        <label className="text-xs text-zinc-600 sm:col-span-2">
                          Note
                          <Input
                            className="mt-1 h-9"
                            value={assignmentForm.note}
                            onChange={(event) => setAssignmentForm((form) => ({ ...form, note: event.target.value }))}
                          />
                        </label>
                        <div className="sm:col-span-2">
                          <Button type="submit" size="sm" disabled={assignmentMutation.isPending || !assignmentForm.projectId}>
                            Assign usable days
                          </Button>
                        </div>
                      </form>
                      <div className="space-y-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">Recorded here</p>
                        <ul className="space-y-1">
                          {detail.assignments.length === 0 && (
                            <li className="text-xs text-zinc-500">No manual placements this year.</li>
                          )}
                          {detail.assignments.map((row) => (
                            <li key={row.id ?? row.label} className="flex items-start justify-between gap-2 rounded border border-zinc-100 px-2 py-1.5 text-xs">
                              <span>
                                {row.label}
                                <span className="block text-zinc-500">{row.startDate} – {row.endDate}</span>
                              </span>
                              {row.id != null && (
                                <button
                                  type="button"
                                  className="text-zinc-400 hover:text-red-600"
                                  aria-label="Remove assignment"
                                  onClick={() => deleteAssignment.mutate(row.id!)}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </li>
                          ))}
                        </ul>
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">From resource onboarding</p>
                        <ul className="space-y-1">
                          {detail.deployed.length === 0 && (
                            <li className="text-xs text-zinc-500">No onboarded days this year.</li>
                          )}
                          {detail.deployed.map((row) => (
                            <li key={`${row.projectId}-${row.workPackageId}-${row.startDate}`} className="rounded border border-zinc-100 px-2 py-1.5 text-xs">
                              {row.label}
                              <span className="block text-zinc-500">{row.startDate} – {row.endDate}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </CardContent>
                  </Card>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
