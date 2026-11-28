import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  HardHat,
  Truck,
  UserRound,
  Users,
  Wrench,
} from "lucide-react";
import {
  AllocationDrillDialog,
  AllocationVisualSection,
  DrillLink,
  type AllocationDashboardData,
  type AllocationPerson,
  type DrillTarget,
} from "@/components/allocation/allocation-insights";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency } from "@/lib/utils";

export type AllocationKind = "manpower" | "equipment" | "rental-manpower" | "rental-equipment";

type Person = AllocationPerson;
type Dashboard = AllocationDashboardData & {
  hoursPerDay: number;
  workingDays: number;
  monthHours: number;
};

const PAGES: { kind: AllocationKind; label: string; href: string }[] = [
  { kind: "manpower", label: "Own manpower", href: "/allocation/manpower" },
  { kind: "equipment", label: "Own equipment", href: "/allocation/equipment" },
  { kind: "rental-manpower", label: "Rental manpower", href: "/allocation/rental-manpower" },
  { kind: "rental-equipment", label: "Rental equipment", href: "/allocation/rental-equipment" },
];

const ENTITY_TYPE: Record<AllocationKind, string> = {
  manpower: "employee",
  equipment: "equipment",
  "rental-manpower": "rental_employee",
  "rental-equipment": "rental_equipment",
};

function pageMeta(kind: AllocationKind) {
  if (kind === "equipment") return { title: "Equipment allocation", noun: "machines", Icon: Truck };
  if (kind === "rental-manpower") return { title: "Rental manpower", noun: "hired people", Icon: UserRound };
  if (kind === "rental-equipment") return { title: "Rental equipment", noun: "hired machines", Icon: Wrench };
  return { title: "Manpower allocation", noun: "employees", Icon: HardHat };
}

function money(value: number) {
  return formatCurrency(value, "INR");
}

const MONTH_LIMIT = 6;

function dateInMonth(anchor: Date, offset: number): Date {
  const year = anchor.getFullYear();
  const month = anchor.getMonth() + offset;
  const last = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(anchor.getDate(), last));
}

function isoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function monthTitle(date: Date): string {
  return date.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

export function AllocationDashboard({ kind }: { kind: AllocationKind }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const meta = pageMeta(kind);
  const [drillStack, setDrillStack] = useState<DrillTarget[]>([]);
  const [placing, setPlacing] = useState<Person | null>(null);
  const [monthOffset, setMonthOffset] = useState(0);
  const [today] = useState(() => new Date());
  const viewDate = useMemo(() => dateInMonth(today, monthOffset), [today, monthOffset]);
  const asOf = isoDate(viewDate);
  const openDrill = (target: DrillTarget) => setDrillStack([target]);
  const pushDrill = (target: DrillTarget) => setDrillStack((prev) => [...prev, target]);
  const shiftMonth = (delta: number) => {
    setMonthOffset((current) => Math.max(-MONTH_LIMIT, Math.min(MONTH_LIMIT, current + delta)));
    setDrillStack([]);
  };

  const { data, isLoading, isError } = useQuery<Dashboard>({
    queryKey: [`/api/allocation/${kind}`, asOf],
    queryFn: async () => {
      const res = await fetch(`/api/allocation/${kind}?asOf=${asOf}`);
      if (!res.ok) throw new Error("Failed to load allocation");
      return res.json();
    },
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: [`/api/allocation/${kind}`] });

  const removeAssignment = useMutation({
    mutationFn: async (assignmentId: number) => {
      const res = await fetch(`/api/resource-calendars/assignments/${assignmentId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Could not remove the placement");
    },
    onSuccess: () => {
      toast({ title: "Placement removed" });
      refresh();
    },
    onError: (error: Error) => toast({ title: "Error", description: error.message, variant: "destructive" }),
  });

  const summary = data?.summary;

  return (
    <div className="flex-1 min-w-0">
      <div className="cp-page-title-bar">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 text-[var(--text-primary)]">
          <div className="flex min-w-0 items-center gap-3">
            <meta.Icon className="cp-page-title-bar__icon h-6 w-6 shrink-0" />
            <div>
              <h1 className="cp-heading-lg">{meta.title}</h1>
              <p className="mt-0.5 max-w-3xl kanban-body-sm text-[var(--text-secondary)]">
                {data
                  ? `${data.asOf} · ${data.monthLabel} cost uses ${data.hoursPerDay} h/day × ${data.workingDays} working days (${data.monthHours} h).`
                  : "Loading strength, placements, and cost for the selected month."}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={monthOffset <= -MONTH_LIMIT}
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
            >
              <ChevronLeft className="h-4 w-4" /> Previous month
            </Button>
            <span className="min-w-[9.5rem] text-center text-sm font-medium">{monthTitle(viewDate)}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={monthOffset >= MONTH_LIMIT}
              onClick={() => shiftMonth(1)}
              aria-label="Next month"
            >
              Next month <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      <div className="px-4 pb-10 sm:px-6 space-y-5">
        <nav className="flex flex-wrap gap-2">
          {PAGES.map((page) => (
            <Link
              key={page.kind}
              href={page.href}
              className={`rounded-full px-3 py-1.5 text-xs font-medium border ${
                page.kind === kind
                  ? "bg-[var(--copper-50)] text-[var(--copper-500)] border-[var(--copper-500)]/30"
                  : "bg-white text-[var(--text-secondary)] border-[var(--border-subtle)]"
              }`}
            >
              {page.label}
            </Link>
          ))}
        </nav>

        {isLoading && <p className="text-sm text-[var(--text-secondary)]">Loading dashboard…</p>}
        {isError && <p className="text-sm text-red-600">The allocation dashboard could not be loaded.</p>}

        {data && summary && (
          <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
              <Kpi label={data.mode === "rental" ? "Deployed" : "Strength"} value={summary.strength} hint={data.mode === "rental" ? "Purchase orders covering the selected day or later" : `${meta.noun} on the selected day`} onOpen={() => openDrill({ kind: "bucket", bucket: "strength" })} />
              <Kpi label="On a project" value={summary.assigned} hint="Placed on a project, WBS, or work package" onOpen={() => openDrill({ kind: "bucket", bucket: "assigned" })} />
              {data.mode === "own" ? (
                <Kpi label="Unassigned" value={summary.unassigned} hint="Available to place on a work package" onOpen={() => openDrill({ kind: "bucket", bucket: "unassigned" })} />
              ) : (
                <Kpi label="Awaiting a project" value={data.awaitingProject.length} hint="Hired, still to be placed on a project" onOpen={() => openDrill({ kind: "bucket", bucket: "awaiting" })} />
              )}
              <Kpi label={summary.awayLabel} value={summary.away} hint="Away on the selected day" onOpen={() => openDrill({ kind: "bucket", bucket: "away" })} />
              <Kpi label={`${data.monthLabel} cost`} value={money(summary.monthlyCost)} hint="Each person or machine counted once" onOpen={() => openDrill({ kind: "bucket", bucket: "cost" })} />
            </div>

            {data.mode === "own" && summary.overhead > 0 && (
              <p className="text-xs text-[var(--text-secondary)]">
                <DrillLink onClick={() => openDrill({ kind: "bucket", bucket: "overhead" })}>
                  {summary.overhead} at head office
                </DrillLink>
                , with no project placement on the selected day.
              </p>
            )}

            <AllocationVisualSection data={data} onOpen={openDrill} />

            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Cost by resource type</h2>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {data.resourceTypes.length === 0 && (
                  <p className="text-sm text-[var(--text-secondary)]">No resource types to show.</p>
                )}
                {data.resourceTypes.map((type) => (
                  <Card key={type.key} className="border-[var(--border-subtle)] shadow-sm">
                    <CardHeader className="pb-3">
                      <button type="button" className="w-full text-left" onClick={() => openDrill({ kind: "resourceType", key: type.key })}>
                        <CardTitle className="text-sm text-[var(--copper-600)] underline decoration-[var(--copper-400)]/70 underline-offset-2">
                          {type.name}
                        </CardTitle>
                        <p className="mt-1 text-xs text-[var(--text-secondary)]">
                          {type.assigned} of {type.headcount} on a project
                        </p>
                        <p className="mt-2 font-mono text-sm text-[var(--text-primary)]">{money(type.monthlyCost)}</p>
                      </button>
                    </CardHeader>
                  </Card>
                ))}
              </div>
            </section>

            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Assigned by project, WBS, and work package</h2>
              {data.projects.length === 0 && (
                <p className="text-sm text-[var(--text-secondary)]">Nobody is placed on a project on the selected day.</p>
              )}
              <div className="grid gap-3 md:grid-cols-2">
                {data.projects.map((project) => (
                  <Card key={project.projectId} className="border-[var(--border-subtle)] shadow-sm">
                    <CardHeader className="pb-3">
                      <button type="button" className="flex w-full items-start justify-between gap-3 text-left" onClick={() => openDrill({ kind: "project", projectId: project.projectId })}>
                        <div>
                          <CardTitle className="text-sm text-[var(--copper-600)] underline decoration-[var(--copper-400)]/70 underline-offset-2">
                            {project.projectName}
                          </CardTitle>
                          <p className="mt-1 text-xs text-[var(--text-secondary)]">{project.headcount} placed</p>
                        </div>
                        <span className="font-mono text-sm">{money(project.monthlyCost)}</span>
                      </button>
                    </CardHeader>
                  </Card>
                ))}
              </div>
            </section>

            {data.mode === "own" && (
              <PeopleSection
                title="Unassigned"
                empty="Everyone in strength is placed, at head office, or away."
                people={data.unassigned}
                actionLabel="Assign"
                onAction={setPlacing}
                onOpen={() => openDrill({ kind: "bucket", bucket: "unassigned" })}
                onOpenPerson={(person) => openDrill({ kind: "person", id: person.id })}
              />
            )}
            {data.mode === "rental" && (
              <PeopleSection
                title="Awaiting a project"
                empty="Every current hire is already placed on a project."
                people={data.awaitingProject}
                actionLabel="Place on project"
                onAction={setPlacing}
                onOpen={() => openDrill({ kind: "bucket", bucket: "awaiting" })}
                onOpenPerson={(person) => openDrill({ kind: "person", id: person.id })}
              />
            )}
            <PeopleSection
              title={summary.awayLabel}
              empty={`Nobody is ${summary.awayLabel.toLowerCase()} on the selected day.`}
              people={data.away}
              onOpen={() => openDrill({ kind: "bucket", bucket: "away" })}
              onOpenPerson={(person) => openDrill({ kind: "person", id: person.id })}
            />
            {data.mode === "own" && (
              <PeopleSection
                title="Head office"
                empty="Nobody is held at head office."
                people={data.overhead}
                actionLabel="Assign to a project"
                onAction={setPlacing}
                onOpen={() => openDrill({ kind: "bucket", bucket: "overhead" })}
                onOpenPerson={(person) => openDrill({ kind: "person", id: person.id })}
              />
            )}
          </>
        )}
      </div>

      {data && (
        <AllocationDrillDialog
          data={data}
          stack={drillStack}
          onOpen={pushDrill}
          onJump={(index) => setDrillStack((prev) => prev.slice(0, index + 1))}
          onClose={() => setDrillStack([])}
          onPlace={(person) => {
            setDrillStack([]);
            setPlacing(person);
          }}
          onRemove={(assignmentId) => removeAssignment.mutate(assignmentId)}
          removePending={removeAssignment.isPending}
        />
      )}

      <PlaceDialog
        kind={kind}
        person={placing}
        asOf={data?.asOf ?? ""}
        onClose={() => setPlacing(null)}
        onPlaced={() => {
          setPlacing(null);
          refresh();
        }}
      />
    </div>
  );
}

function Kpi({ label, value, hint, onOpen }: { label: string; value: number | string; hint: string; onOpen: () => void }) {
  return (
    <div className="rounded-lg border-2 bg-white p-3 shadow-sm">
      <button type="button" onClick={onOpen} className="font-mono text-xl text-[var(--copper-600)] underline decoration-[var(--copper-400)]/70 underline-offset-2">
        {value}
      </button>
      <p className="mt-0.5 text-sm font-medium">{label}</p>
      <p className="mt-1 text-[11px] text-[var(--text-secondary)]">{hint}</p>
    </div>
  );
}

function PeopleSection({
  title,
  empty,
  people,
  actionLabel,
  onAction,
  onOpen,
  onOpenPerson,
}: {
  title: string;
  empty: string;
  people: Person[];
  actionLabel?: string;
  onAction?: (person: Person) => void;
  onOpen?: () => void;
  onOpenPerson?: (person: Person) => void;
}) {
  return (
    <section className="space-y-2">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
        <Users className="h-4 w-4" /> {title}
        {onOpen ? (
          <DrillLink onClick={onOpen} className="font-normal">{people.length}</DrillLink>
        ) : (
          <span className="font-normal text-[var(--text-secondary)]">{people.length}</span>
        )}
      </h2>
      {people.length === 0 ? (
        <p className="text-sm text-[var(--text-secondary)]">{empty}</p>
      ) : (
        <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-white">
          {people.map((person) => (
            <div key={person.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-3 py-2 last:border-b-0">
              <div>
                {onOpenPerson ? (
                  <DrillLink onClick={() => onOpenPerson(person)} className="text-sm font-medium">{person.name}</DrillLink>
                ) : (
                  <p className="text-sm font-medium">{person.name}</p>
                )}
                <p className="text-xs text-[var(--text-secondary)]">
                  {person.code} · {person.subtitle}
                  {person.poNumber ? ` · ${person.poNumber}` : ""}
                  {person.vendor ? ` · ${person.vendor}` : ""}
                  {person.serviceStart ? ` · ${person.serviceStart} to ${person.serviceEnd}` : ""}
                  {person.awayFrom ? ` · ${person.awayFrom} to ${person.awayTo}` : ""}
                </p>
                {person.resourceTypes.length > 0 && (
                  <p className="text-[11px] text-[var(--text-muted)]">{person.resourceTypes.map((type) => type.name).join(", ")}</p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs">{money(person.monthlyCost)}</span>
                {actionLabel && onAction && (
                  <Button type="button" size="sm" className="h-7 text-xs" onClick={() => onAction(person)}>
                    <CalendarRange className="mr-1 h-3.5 w-3.5" /> {actionLabel}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function PlaceDialog({
  kind,
  person,
  asOf,
  onClose,
  onPlaced,
}: {
  kind: AllocationKind;
  person: Person | null;
  asOf: string;
  onClose: () => void;
  onPlaced: () => void;
}) {
  const { toast } = useToast();
  const [projectId, setProjectId] = useState("");
  const [wbsId, setWbsId] = useState("");
  const [wpId, setWpId] = useState("");
  const [startDate, setStartDate] = useState(asOf);
  const [endDate, setEndDate] = useState(asOf);

  useEffect(() => {
    if (!person || !asOf) return;
    const [year, month] = asOf.split("-").map(Number);
    const last = new Date(year, month, 0).getDate();
    setProjectId("");
    setWbsId("");
    setWpId("");
    setStartDate(asOf);
    setEndDate(`${year}-${String(month).padStart(2, "0")}-${String(last).padStart(2, "0")}`);
  }, [person, asOf]);

  const projects = useQuery<Array<{ id: number; name: string }>>({
    queryKey: ["/api/projects"],
    enabled: person != null,
    queryFn: async () => {
      const res = await fetch("/api/projects");
      if (!res.ok) return [];
      const json = await res.json();
      return Array.isArray(json) ? json : [];
    },
  });
  const wbs = useQuery<Array<{ id: number; name: string; code?: string; parentId?: number | null }>>({
    queryKey: ["/api/projects", projectId, "wbs"],
    enabled: projectId !== "",
    queryFn: async () => {
      const res = await fetch(`/api/projects/${projectId}/wbs`);
      if (!res.ok) return [];
      const json = await res.json();
      return Array.isArray(json) ? json : [];
    },
  });
  const workPackages = useQuery<Array<{ id: number; name: string; code?: string; wbsItemId: number }>>({
    queryKey: ["/api/projects", projectId, "work-packages"],
    enabled: projectId !== "",
    queryFn: async () => {
      const res = await fetch(`/api/projects/${projectId}/work-packages`);
      if (!res.ok) return [];
      const json = await res.json();
      return Array.isArray(json) ? json : [];
    },
  });

  const wbsIds = useMemo(() => (wbsId ? descendantIds(wbs.data ?? [], Number(wbsId)) : new Set<number>()), [wbs.data, wbsId]);
  const packageChoices = (workPackages.data ?? []).filter((row) => !wbsId || wbsIds.has(row.wbsItemId));

  const save = useMutation({
    mutationFn: async () => {
      if (!person) throw new Error("Choose a person or machine");
      const res = await fetch(`/api/resource-calendars/${ENTITY_TYPE[kind]}/${person.id}/assignments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: Number(projectId),
          wbsItemId: Number(wbsId),
          workPackageId: Number(wpId),
          startDate,
          endDate,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || "Could not place this resource");
      }
    },
    onSuccess: () => {
      toast({ title: "Placed on the work package" });
      setProjectId("");
      setWbsId("");
      setWpId("");
      onPlaced();
    },
    onError: (error: Error) => toast({ title: "Error", description: error.message, variant: "destructive" }),
  });

  return (
    <Dialog open={person != null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Place {person?.name} on a work package</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Field label="Project">
            <Select value={projectId || undefined} onValueChange={(value) => { setProjectId(value); setWbsId(""); setWpId(""); }}>
              <SelectTrigger><SelectValue placeholder="Select a project" /></SelectTrigger>
              <SelectContent>
                {(projects.data ?? []).map((project) => (
                  <SelectItem key={project.id} value={String(project.id)}>{project.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="WBS">
            <Select value={wbsId || undefined} onValueChange={(value) => { setWbsId(value); setWpId(""); }} disabled={!projectId}>
              <SelectTrigger><SelectValue placeholder="Select a WBS" /></SelectTrigger>
              <SelectContent>
                {(wbs.data ?? []).map((item) => (
                  <SelectItem key={item.id} value={String(item.id)}>
                    {item.code ? `${item.code} ` : ""}{item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Work package">
            <Select value={wpId || undefined} onValueChange={setWpId} disabled={!wbsId}>
              <SelectTrigger><SelectValue placeholder="Select a work package" /></SelectTrigger>
              <SelectContent>
                {packageChoices.map((item) => (
                  <SelectItem key={item.id} value={String(item.id)}>
                    {item.code ? `${item.code} ` : ""}{item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start">
              <Input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
            </Field>
            <Field label="End">
              <Input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="button" disabled={!projectId || !wbsId || !wpId || !startDate || !endDate || save.isPending} onClick={() => save.mutate()}>
              {save.isPending ? "Saving…" : "Place"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1 text-xs font-medium text-[var(--text-secondary)]">
      {label}
      {children}
    </label>
  );
}

function descendantIds(
  items: Array<{ id: number; parentId?: number | null }>,
  rootId: number
): Set<number> {
  const children = new Map<number, number[]>();
  for (const item of items) {
    if (item.parentId == null) continue;
    const list = children.get(item.parentId) ?? [];
    list.push(item.id);
    children.set(item.parentId, list);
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
