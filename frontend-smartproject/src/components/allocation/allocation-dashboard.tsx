import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarRange,
  ChevronDown,
  ChevronRight,
  HardHat,
  Truck,
  UserRound,
  Users,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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

type ResourceRef = { id: number; name: string };

type Person = {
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
  placements: Array<{
    assignmentId: number;
    projectId: number;
    projectName: string;
    wbsLabel: string;
    wpLabel: string;
    startDate: string;
    endDate: string;
  }>;
};

type Dashboard = {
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
        people: Array<Person & { assignmentId: number; startDate: string; endDate: string }>;
      }>;
    }>;
  }>;
  unassigned: Person[];
  away: Person[];
  overhead: Person[];
  awaitingProject: Person[];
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

export function AllocationDashboard({ kind }: { kind: AllocationKind }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const meta = pageMeta(kind);
  const [openProjects, setOpenProjects] = useState<Set<number>>(new Set());
  const [openTypes, setOpenTypes] = useState<Set<string>>(new Set());
  const [placing, setPlacing] = useState<Person | null>(null);

  const { data, isLoading, isError } = useQuery<Dashboard>({
    queryKey: [`/api/allocation/${kind}`],
    queryFn: async () => {
      const res = await fetch(`/api/allocation/${kind}`);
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
        <div className="flex min-w-0 items-center gap-3 text-[var(--text-primary)]">
          <meta.Icon className="cp-page-title-bar__icon h-6 w-6 shrink-0" />
          <div>
            <h1 className="cp-heading-lg">{meta.title}</h1>
            <p className="mt-0.5 max-w-3xl kanban-body-sm text-[var(--text-secondary)]">
              {data
                ? `${data.asOf} · ${data.monthLabel} cost uses ${data.hoursPerDay} h/day × ${data.workingDays} working days (${data.monthHours} h).`
                : "Loading the current strength, placements, and cost."}
            </p>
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
              <Kpi label={data.mode === "rental" ? "Deployed" : "Strength"} value={summary.strength} hint={data.mode === "rental" ? "Purchase orders covering today or later" : `Current ${meta.noun}`} />
              <Kpi label="On a project" value={summary.assigned} hint="Placed on a project, WBS, or work package" />
              {data.mode === "own" ? (
                <Kpi label="Unassigned" value={summary.unassigned} hint="Available to place on a work package" />
              ) : (
                <Kpi label="Awaiting a project" value={data.awaitingProject.length} hint="Hired, still to be placed on a project" />
              )}
              <Kpi label={summary.awayLabel} value={summary.away} hint="Away on the selected day" />
              <Kpi label={`${data.monthLabel} cost`} value={money(summary.monthlyCost)} hint="Each person or machine counted once" />
            </div>

            {data.mode === "own" && summary.overhead > 0 && (
              <p className="text-xs text-[var(--text-secondary)]">
                {summary.overhead} at head office, with no project placement today.
              </p>
            )}

            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Cost by resource type</h2>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {data.resourceTypes.length === 0 && (
                  <p className="text-sm text-[var(--text-secondary)]">No resource types to show.</p>
                )}
                {data.resourceTypes.map((type) => {
                  const open = openTypes.has(type.key);
                  return (
                    <Card key={type.key} className="border-[var(--border-subtle)] shadow-sm">
                      <CardHeader className="pb-2">
                        <button type="button" className="flex w-full items-start justify-between gap-3 text-left" onClick={() => setOpenTypes((prev) => toggleSet(prev, type.key))}>
                          <div>
                            <CardTitle className="text-sm">{type.name}</CardTitle>
                            <p className="mt-1 text-xs text-[var(--text-secondary)]">
                              {type.assigned} of {type.headcount} on a project
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="font-mono text-sm">{money(type.monthlyCost)}</p>
                            {open ? <ChevronDown className="ml-auto h-4 w-4" /> : <ChevronRight className="ml-auto h-4 w-4" />}
                          </div>
                        </button>
                      </CardHeader>
                      {open && (
                        <CardContent className="pt-0 space-y-1.5">
                          {type.people.map((person) => (
                            <div key={person.id} className="flex items-center justify-between gap-3 text-xs">
                              <span>{person.name} <span className="text-[var(--text-muted)]">{person.code}</span></span>
                              <span className="font-mono">{money(person.monthlyCost)}</span>
                            </div>
                          ))}
                          <p className="pt-1 text-[10px] text-[var(--text-muted)]">
                            A person mapped to several types is listed in each. The dashboard total counts them once.
                          </p>
                        </CardContent>
                      )}
                    </Card>
                  );
                })}
              </div>
            </section>

            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Assigned by project, WBS, and work package</h2>
              {data.projects.length === 0 && (
                <p className="text-sm text-[var(--text-secondary)]">Nobody is placed on a project today.</p>
              )}
              {data.projects.map((project) => {
                const open = openProjects.has(project.projectId);
                return (
                  <Card key={project.projectId} className="border-[var(--border-subtle)] shadow-sm">
                    <CardHeader className="pb-2">
                      <button type="button" className="flex w-full items-center justify-between gap-3 text-left" onClick={() => setOpenProjects((prev) => toggleSet(prev, project.projectId))}>
                        <div className="flex items-center gap-2">
                          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                          <div>
                            <CardTitle className="text-sm">{project.projectName}</CardTitle>
                            <p className="text-xs text-[var(--text-secondary)]">{project.headcount} placed</p>
                          </div>
                        </div>
                        <span className="font-mono text-sm">{money(project.monthlyCost)}</span>
                      </button>
                    </CardHeader>
                    {open && (
                      <CardContent className="space-y-4 pt-0">
                        {project.wbs.map((wbs) => (
                          <div key={wbs.key}>
                            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">{wbs.label}</p>
                            <div className="mt-2 space-y-3">
                              {wbs.packages.map((pkg) => (
                                <div key={pkg.key} className="rounded-md border border-[var(--border-subtle)]">
                                  <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-warm-gray)] px-3 py-1.5 text-xs font-medium">
                                    {pkg.label}
                                  </div>
                                  <div className="divide-y">
                                    {pkg.people.map((person) => (
                                      <div key={`${pkg.key}-${person.id}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                                        <div>
                                          <p className="font-medium">{person.name}</p>
                                          <p className="text-xs text-[var(--text-secondary)]">
                                            {person.code} · {person.subtitle}
                                            {person.awayFrom ? ` · ${person.statusLabel} ${person.awayFrom} to ${person.awayTo}` : ""}
                                          </p>
                                          <p className="text-[11px] text-[var(--text-muted)]">{person.startDate} to {person.endDate}</p>
                                        </div>
                                        <div className="flex items-center gap-2">
                                          <span className="font-mono text-xs">{money(person.monthlyCost)}</span>
                                          <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            className="h-7 text-xs"
                                            disabled={removeAssignment.isPending}
                                            onClick={() => removeAssignment.mutate(person.assignmentId)}
                                          >
                                            Remove
                                          </Button>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </CardContent>
                    )}
                  </Card>
                );
              })}
            </section>

            {data.mode === "own" && (
              <PeopleSection
                title="Unassigned"
                empty="Everyone in strength is placed, at head office, or away."
                people={data.unassigned}
                actionLabel="Assign"
                onAction={setPlacing}
              />
            )}
            {data.mode === "rental" && (
              <PeopleSection
                title="Awaiting a project"
                empty="Every current hire is already placed on a project."
                people={data.awaitingProject}
                actionLabel="Place on project"
                onAction={setPlacing}
              />
            )}
            <PeopleSection title={summary.awayLabel} empty={`Nobody is ${summary.awayLabel.toLowerCase()} today.`} people={data.away} />
            {data.mode === "own" && (
              <PeopleSection
                title="Head office"
                empty="Nobody is held at head office."
                people={data.overhead}
                actionLabel="Assign to a project"
                onAction={setPlacing}
              />
            )}
          </>
        )}
      </div>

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

function Kpi({ label, value, hint }: { label: string; value: number | string; hint: string }) {
  return (
    <div className="rounded-lg border-2 bg-white p-3 shadow-sm">
      <p className="font-mono text-xl text-[var(--text-primary)]">{value}</p>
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
}: {
  title: string;
  empty: string;
  people: Person[];
  actionLabel?: string;
  onAction?: (person: Person) => void;
}) {
  return (
    <section className="space-y-2">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
        <Users className="h-4 w-4" /> {title}
        <span className="font-normal text-[var(--text-secondary)]">{people.length}</span>
      </h2>
      {people.length === 0 ? (
        <p className="text-sm text-[var(--text-secondary)]">{empty}</p>
      ) : (
        <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-white">
          {people.map((person) => (
            <div key={person.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-3 py-2 last:border-b-0">
              <div>
                <p className="text-sm font-medium">{person.name}</p>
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

function toggleSet<T>(current: Set<T>, value: T): Set<T> {
  const next = new Set(current);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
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
