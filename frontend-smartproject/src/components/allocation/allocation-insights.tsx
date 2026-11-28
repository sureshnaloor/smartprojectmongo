import type { ReactNode } from "react";
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatCurrency } from "@/lib/utils";
import type { AllocationKind } from "@/components/allocation/allocation-dashboard";

export type AllocationPerson = {
  id: number;
  code: string;
  name: string;
  subtitle: string;
  hourlyRate: number;
  monthlyCost: number;
  resourceTypes: Array<{ id: number; name: string }>;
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

export type AllocationDashboardData = {
  kind: AllocationKind;
  mode: "own" | "rental";
  asOf: string;
  monthLabel: string;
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
        people: Array<AllocationPerson & { assignmentId: number; startDate: string; endDate: string }>;
      }>;
    }>;
  }>;
  unassigned: AllocationPerson[];
  away: AllocationPerson[];
  overhead: AllocationPerson[];
  awaitingProject: AllocationPerson[];
};

export type DrillBucket = "strength" | "assigned" | "unassigned" | "awaiting" | "away" | "overhead" | "cost";

export type DrillTarget =
  | { kind: "bucket"; bucket: DrillBucket }
  | { kind: "resourceType"; key: string }
  | { kind: "project"; projectId: number }
  | { kind: "wbs"; projectId: number; wbsKey: string }
  | { kind: "package"; projectId: number; wbsKey: string; packageKey: string }
  | { kind: "person"; id: number };

const CHART_COLORS = ["#074E84", "#0f766e", "#c17817", "#7c3aed", "#be123c", "#0e7490", "#a16207", "#334155"];

const STATUS_COLOR: Record<string, string> = {
  assigned: "#0f766e",
  unassigned: "#c17817",
  awaiting: "#d4903d",
  away: "#b45309",
  overhead: "#64748b",
};

function money(value: number) {
  return formatCurrency(value, "INR");
}

function compactInr(value: number) {
  const abs = Math.abs(value);
  if (abs >= 10000000) return `₹${(value / 10000000).toFixed(1)}Cr`;
  if (abs >= 100000) return `₹${(value / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `₹${(value / 1000).toFixed(0)}k`;
  return `₹${Math.round(value)}`;
}

function clip(label: string, max = 18) {
  return label.length > max ? `${label.slice(0, max - 1)}…` : label;
}

function resourceNoun(kind: AllocationKind) {
  return kind === "equipment" || kind === "rental-equipment" ? "machines" : "people";
}

export function DrillLink({
  onClick,
  children,
  className = "",
}: {
  onClick: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-left text-[var(--copper-600)] underline decoration-[var(--copper-400)]/70 underline-offset-2 hover:text-[var(--copper-500)] ${className}`}
    >
      {children}
    </button>
  );
}

function uniquePeople(lists: AllocationPerson[][]): AllocationPerson[] {
  const seen = new Set<number>();
  const out: AllocationPerson[] = [];
  for (const list of lists) {
    for (const person of list) {
      if (seen.has(person.id)) continue;
      seen.add(person.id);
      out.push(person);
    }
  }
  return out;
}

function everyone(data: AllocationDashboardData): AllocationPerson[] {
  return uniquePeople([
    ...data.projects.map((project) =>
      project.wbs.flatMap((wbs) => wbs.packages.flatMap((pkg) => pkg.people))
    ),
    data.unassigned,
    data.away,
    data.overhead,
    data.awaitingProject,
  ]);
}

function personById(data: AllocationDashboardData, id: number): AllocationPerson | undefined {
  return everyone(data).find((person) => person.id === id);
}

function bucketLabel(data: AllocationDashboardData, bucket: DrillBucket): string {
  if (bucket === "strength") return data.mode === "rental" ? "Deployed" : "Strength";
  if (bucket === "assigned") return "On a project";
  if (bucket === "unassigned") return "Unassigned";
  if (bucket === "awaiting") return "Awaiting a project";
  if (bucket === "away") return data.summary.awayLabel;
  if (bucket === "overhead") return "Head office";
  return `${data.monthLabel} cost`;
}

function drillLabel(data: AllocationDashboardData, target: DrillTarget): string {
  if (target.kind === "bucket") return bucketLabel(data, target.bucket);
  if (target.kind === "resourceType") {
    return data.resourceTypes.find((type) => type.key === target.key)?.name ?? "Resource type";
  }
  if (target.kind === "project") {
    return data.projects.find((project) => project.projectId === target.projectId)?.projectName ?? "Project";
  }
  if (target.kind === "wbs") {
    const project = data.projects.find((row) => row.projectId === target.projectId);
    return project?.wbs.find((wbs) => wbs.key === target.wbsKey)?.label ?? "WBS";
  }
  if (target.kind === "package") {
    const project = data.projects.find((row) => row.projectId === target.projectId);
    const wbs = project?.wbs.find((row) => row.key === target.wbsKey);
    return wbs?.packages.find((pkg) => pkg.key === target.packageKey)?.label ?? "Work package";
  }
  return personById(data, target.id)?.name ?? "Detail";
}

function chartPayload(input: unknown): Record<string, unknown> | null {
  if (!input || typeof input !== "object") return null;
  const row = input as { payload?: Record<string, unknown> };
  if (row.payload && typeof row.payload === "object") return row.payload;
  return input as Record<string, unknown>;
}

function placementTarget(
  data: AllocationDashboardData,
  placement: AllocationPerson["placements"][number]
): DrillTarget {
  const project = data.projects.find((row) => row.projectId === placement.projectId);
  if (!project) return { kind: "project", projectId: placement.projectId };
  const wbs = project.wbs.find((row) => row.label === placement.wbsLabel);
  if (!wbs) return { kind: "project", projectId: placement.projectId };
  const pkg = wbs.packages.find((row) => row.label === placement.wpLabel);
  if (!pkg) return { kind: "wbs", projectId: project.projectId, wbsKey: wbs.key };
  return { kind: "package", projectId: project.projectId, wbsKey: wbs.key, packageKey: pkg.key };
}

function resourceTypeTarget(data: AllocationDashboardData, type: { id: number; name: string }): DrillTarget | null {
  const exact = `${type.id}:${type.name}`;
  const hit = data.resourceTypes.find((row) => row.key === exact || row.key.startsWith(`${type.id}:`));
  return hit ? { kind: "resourceType", key: hit.key } : null;
}

export function AllocationVisualSection({
  data,
  onOpen,
}: {
  data: AllocationDashboardData;
  onOpen: (target: DrillTarget) => void;
}) {
  const noun = resourceNoun(data.kind);
  const idleBucket: DrillBucket = data.mode === "own" ? "unassigned" : "awaiting";
  const idleValue = data.mode === "own" ? data.summary.unassigned : data.awaitingProject.length;
  const statusSlices = [
    { key: "assigned" as const, name: "On a project", value: data.summary.assigned },
    { key: idleBucket, name: bucketLabel(data, idleBucket), value: idleValue },
    { key: "away" as const, name: data.summary.awayLabel, value: data.summary.away },
    ...(data.summary.overhead > 0
      ? [{ key: "overhead" as const, name: "Head office", value: data.summary.overhead }]
      : []),
  ].filter((slice) => slice.value > 0);

  const typeRows = data.resourceTypes.map((type) => ({
    key: type.key,
    name: type.name,
    monthlyCost: type.monthlyCost,
    headcount: type.headcount,
    assigned: type.assigned,
  }));
  const projectRows = data.projects.map((project) => ({
    key: String(project.projectId),
    projectId: project.projectId,
    name: project.projectName,
    headcount: project.headcount,
    monthlyCost: project.monthlyCost,
  }));

  return (
    <section className="space-y-3">
      <div>
        <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
          <BarChart3 className="h-4 w-4" /> Visual overview
        </h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Counts, costs, and chart slices are links. Open one to see the {noun}, projects, or work packages behind it.
        </p>
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="border-[var(--border-subtle)] shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Where they are</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            {statusSlices.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">No {noun} to chart.</p>
            ) : (
              <>
                <div className="h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={statusSlices}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={52}
                        outerRadius={78}
                        paddingAngle={2}
                        cursor="pointer"
                        onClick={(slice) => {
                          const row = chartPayload(slice);
                          const key = row?.key;
                          if (key === "assigned" || key === "unassigned" || key === "awaiting" || key === "away" || key === "overhead") {
                            onOpen({ kind: "bucket", bucket: key });
                          }
                        }}
                      >
                        {statusSlices.map((slice) => (
                          <Cell key={slice.key} fill={STATUS_COLOR[slice.key] ?? "#074E84"} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <ul className="space-y-1">
                  {statusSlices.map((slice) => (
                    <li key={slice.key}>
                      <button
                        type="button"
                        onClick={() => onOpen({ kind: "bucket", bucket: slice.key })}
                        className="flex w-full items-center justify-between gap-2 text-left text-xs"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: STATUS_COLOR[slice.key] }} />
                          <span className="truncate text-[var(--copper-600)] underline decoration-[var(--copper-400)]/70 underline-offset-2">
                            {slice.name}
                          </span>
                        </span>
                        <span className="font-mono">{slice.value}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="border-[var(--border-subtle)] shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">{data.monthLabel} cost by type</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            {typeRows.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">No resource types to chart.</p>
            ) : (
              <>
                <div className="max-h-64 overflow-y-auto">
                  <div style={{ height: Math.max(200, typeRows.length * 36) }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={typeRows} layout="vertical" margin={{ left: 8, right: 12, top: 4, bottom: 4 }}>
                        <XAxis type="number" tickFormatter={(value) => compactInr(Number(value))} tick={{ fontSize: 11 }} />
                        <YAxis type="category" dataKey="name" width={108} tickFormatter={(value) => clip(String(value))} tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(value) => money(Number(value))} />
                        <Bar
                          dataKey="monthlyCost"
                          name="Monthly cost"
                          radius={[0, 4, 4, 0]}
                          cursor="pointer"
                          onClick={(bar) => {
                            const row = chartPayload(bar);
                            if (typeof row?.key === "string") onOpen({ kind: "resourceType", key: row.key });
                          }}
                        >
                          {typeRows.map((row, index) => (
                            <Cell key={row.key} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <ul className="mt-2 space-y-1">
                  {typeRows.map((row, index) => (
                    <li key={row.key}>
                      <button
                        type="button"
                        onClick={() => onOpen({ kind: "resourceType", key: row.key })}
                        className="flex w-full items-center justify-between gap-2 text-left text-xs"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: CHART_COLORS[index % CHART_COLORS.length] }} />
                          <span className="truncate text-[var(--copper-600)] underline decoration-[var(--copper-400)]/70 underline-offset-2">
                            {row.name}
                          </span>
                        </span>
                        <span className="shrink-0 font-mono">{money(row.monthlyCost)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="border-[var(--border-subtle)] shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Placed by project</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            {projectRows.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">Nobody is placed on a project on the selected day.</p>
            ) : (
              <>
                <div className="max-h-64 overflow-y-auto">
                  <div style={{ height: Math.max(200, projectRows.length * 36) }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={projectRows} layout="vertical" margin={{ left: 8, right: 12, top: 4, bottom: 4 }}>
                        <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                        <YAxis type="category" dataKey="name" width={108} tickFormatter={(value) => clip(String(value))} tick={{ fontSize: 11 }} />
                        <Tooltip
                          formatter={(value, _name, item) => {
                            const payload = item && typeof item === "object" && "payload" in item ? item.payload : null;
                            const cost = payload && typeof payload === "object" && payload && "monthlyCost" in payload
                              ? Number(payload.monthlyCost)
                              : 0;
                            return [`${value} placed · ${money(cost)}`, "On this project"];
                          }}
                        />
                        <Bar
                          dataKey="headcount"
                          name="Placed"
                          radius={[0, 4, 4, 0]}
                          cursor="pointer"
                          onClick={(bar) => {
                            const row = chartPayload(bar);
                            if (typeof row?.projectId === "number") onOpen({ kind: "project", projectId: row.projectId });
                          }}
                        >
                          {projectRows.map((row, index) => (
                            <Cell key={row.key} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <ul className="mt-2 space-y-1">
                  {projectRows.map((row, index) => (
                    <li key={row.key}>
                      <button
                        type="button"
                        onClick={() => onOpen({ kind: "project", projectId: row.projectId })}
                        className="flex w-full items-center justify-between gap-2 text-left text-xs"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: CHART_COLORS[index % CHART_COLORS.length] }} />
                          <span className="truncate text-[var(--copper-600)] underline decoration-[var(--copper-400)]/70 underline-offset-2">
                            {row.name}
                          </span>
                        </span>
                        <span className="shrink-0 font-mono">{row.headcount}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}

function canPlace(person: AllocationPerson) {
  return person.status === "unassigned" || person.status === "overhead";
}

export function AllocationDrillDialog({
  data,
  stack,
  onOpen,
  onJump,
  onClose,
  onPlace,
  onRemove,
  removePending,
}: {
  data: AllocationDashboardData;
  stack: DrillTarget[];
  onOpen: (target: DrillTarget) => void;
  onJump: (index: number) => void;
  onClose: () => void;
  onPlace: (person: AllocationPerson) => void;
  onRemove: (assignmentId: number) => void;
  removePending: boolean;
}) {
  const current = stack[stack.length - 1] ?? null;
  const noun = resourceNoun(data.kind);

  return (
    <Dialog open={current != null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{current ? drillLabel(data, current) : "Allocation"}</DialogTitle>
        </DialogHeader>
        {stack.length > 1 && (
          <nav className="flex flex-wrap items-center gap-1 text-xs text-[var(--text-secondary)]">
            {stack.map((target, index) => {
              const last = index === stack.length - 1;
              return (
                <span key={`${target.kind}-${index}`} className="flex items-center gap-1">
                  {index > 0 && <span aria-hidden="true">/</span>}
                  {last ? (
                    <span className="font-medium text-[var(--text-primary)]">{drillLabel(data, target)}</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onJump(index)}
                      className="text-[var(--copper-600)] underline decoration-[var(--copper-400)]/70 underline-offset-2"
                    >
                      {drillLabel(data, target)}
                    </button>
                  )}
                </span>
              );
            })}
          </nav>
        )}
        {current && (
          <DrillBody
            data={data}
            target={current}
            noun={noun}
            onOpen={onOpen}
            onPlace={onPlace}
            onRemove={onRemove}
            removePending={removePending}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function DrillBody({
  data,
  target,
  noun,
  onOpen,
  onPlace,
  onRemove,
  removePending,
}: {
  data: AllocationDashboardData;
  target: DrillTarget;
  noun: string;
  onOpen: (target: DrillTarget) => void;
  onPlace: (person: AllocationPerson) => void;
  onRemove: (assignmentId: number) => void;
  removePending: boolean;
}) {
  if (target.kind === "bucket" && target.bucket === "strength") {
    const idle: DrillBucket = data.mode === "own" ? "unassigned" : "awaiting";
    const rows: Array<{ bucket: DrillBucket; meta: string; value: string }> = [
      { bucket: "assigned", meta: "Placed on a project, WBS, or work package", value: String(data.summary.assigned) },
      {
        bucket: idle,
        meta: data.mode === "own" ? "Available to place on a work package" : "Hired, still to be placed",
        value: String(data.mode === "own" ? data.summary.unassigned : data.awaitingProject.length),
      },
      { bucket: "away", meta: "Away on the selected day", value: String(data.summary.away) },
    ];
    if (data.mode === "own") {
      rows.push({ bucket: "overhead", meta: "At head office, with no project placement", value: String(data.summary.overhead) });
    }
    return (
      <div>
        <p className="mb-2 text-xs text-[var(--text-secondary)]">
          {data.summary.strength} current {noun}. Open a group to see who is in it.
        </p>
        {rows.map((row) => (
          <DrillRow
            key={row.bucket}
            title={bucketLabel(data, row.bucket)}
            meta={row.meta}
            value={row.value}
            onClick={() => onOpen({ kind: "bucket", bucket: row.bucket })}
          />
        ))}
      </div>
    );
  }

  if (target.kind === "bucket" && target.bucket === "assigned") {
    if (data.projects.length === 0) return <Empty>Nobody is placed on a project on the selected day.</Empty>;
    return (
      <div>
        <p className="mb-2 text-xs text-[var(--text-secondary)]">Open a project to see its WBS and work packages.</p>
        {data.projects.map((project) => (
          <DrillRow
            key={project.projectId}
            title={project.projectName}
            meta={`${project.headcount} placed`}
            value={money(project.monthlyCost)}
            onClick={() => onOpen({ kind: "project", projectId: project.projectId })}
          />
        ))}
      </div>
    );
  }

  if (target.kind === "bucket" && target.bucket === "cost") {
    if (data.resourceTypes.length === 0) return <Empty>No resource types to show.</Empty>;
    return (
      <div>
        <p className="mb-2 text-xs text-[var(--text-secondary)]">
          {money(data.summary.monthlyCost)} for {data.monthLabel}. A person mapped to several types is listed in each. The total counts them once.
        </p>
        {data.resourceTypes.map((type) => (
          <DrillRow
            key={type.key}
            title={type.name}
            meta={`${type.assigned} of ${type.headcount} on a project`}
            value={money(type.monthlyCost)}
            onClick={() => onOpen({ kind: "resourceType", key: type.key })}
          />
        ))}
      </div>
    );
  }

  if (target.kind === "bucket") {
    const people =
      target.bucket === "unassigned"
        ? data.unassigned
        : target.bucket === "awaiting"
          ? data.awaitingProject
          : target.bucket === "away"
            ? data.away
            : target.bucket === "overhead"
              ? data.overhead
              : [];
    if (people.length === 0) return <Empty>Nobody is in this group on the selected day.</Empty>;
    return (
      <PeopleList
        people={people}
        onOpen={onOpen}
        onPlace={onPlace}
      />
    );
  }

  if (target.kind === "resourceType") {
    const type = data.resourceTypes.find((row) => row.key === target.key);
    if (!type || type.people.length === 0) return <Empty>Nobody is mapped to this resource type.</Empty>;
    const people = type.people
      .map((row) => personById(data, row.id))
      .filter((person): person is AllocationPerson => person != null);
    return (
      <div>
        <p className="mb-2 text-xs text-[var(--text-secondary)]">
          {type.assigned} of {type.headcount} on a project · {money(type.monthlyCost)}
        </p>
        <PeopleList people={people.length > 0 ? people : []} onOpen={onOpen} onPlace={onPlace} fallback={type.people} />
      </div>
    );
  }

  if (target.kind === "project") {
    const project = data.projects.find((row) => row.projectId === target.projectId);
    if (!project) return <Empty>This project is not on the dashboard.</Empty>;
    return (
      <div>
        <p className="mb-2 text-xs text-[var(--text-secondary)]">
          {project.headcount} placed · {money(project.monthlyCost)}. Open a WBS to see its work packages.
        </p>
        {project.wbs.map((wbs) => {
          const people = wbs.packages.flatMap((pkg) => pkg.people);
          const count = new Set(people.map((person) => person.id)).size;
          return (
            <DrillRow
              key={wbs.key}
              title={wbs.label}
              meta={`${count} placed · ${wbs.packages.length} work package${wbs.packages.length === 1 ? "" : "s"}`}
              onClick={() => onOpen({ kind: "wbs", projectId: project.projectId, wbsKey: wbs.key })}
            />
          );
        })}
      </div>
    );
  }

  if (target.kind === "wbs") {
    const project = data.projects.find((row) => row.projectId === target.projectId);
    const wbs = project?.wbs.find((row) => row.key === target.wbsKey);
    if (!wbs) return <Empty>This WBS is not on the dashboard.</Empty>;
    return (
      <div>
        <p className="mb-2 text-xs text-[var(--text-secondary)]">Open a work package to see who is placed on it.</p>
        {wbs.packages.map((pkg) => (
          <DrillRow
            key={pkg.key}
            title={pkg.label}
            meta={`${pkg.people.length} placed`}
            value={money(pkg.people.reduce((sum, person) => sum + person.monthlyCost, 0))}
            onClick={() => onOpen({ kind: "package", projectId: target.projectId, wbsKey: wbs.key, packageKey: pkg.key })}
          />
        ))}
      </div>
    );
  }

  if (target.kind === "package") {
    const project = data.projects.find((row) => row.projectId === target.projectId);
    const wbs = project?.wbs.find((row) => row.key === target.wbsKey);
    const pkg = wbs?.packages.find((row) => row.key === target.packageKey);
    if (!pkg) return <Empty>This work package is not on the dashboard.</Empty>;
    if (pkg.people.length === 0) return <Empty>Nobody is placed on this work package.</Empty>;
    return (
      <div>
        {pkg.people.map((person) => (
          <div key={`${pkg.key}-${person.id}`} className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] py-2 last:border-b-0">
            <button type="button" onClick={() => onOpen({ kind: "person", id: person.id })} className="text-left">
              <span className="block text-sm font-medium text-[var(--copper-600)] underline decoration-[var(--copper-400)]/70 underline-offset-2">
                {person.name}
              </span>
              <span className="block text-xs text-[var(--text-secondary)]">
                {person.code} · {person.subtitle} · {person.startDate} to {person.endDate}
              </span>
            </button>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs">{money(person.monthlyCost)}</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                disabled={removePending}
                onClick={() => onRemove(person.assignmentId)}
              >
                Remove
              </Button>
            </div>
          </div>
        ))}
      </div>
    );
  }

  const person = personById(data, target.id);
  if (!person) return <Empty>This record is no longer on the dashboard.</Empty>;
  return (
    <div className="space-y-3 text-sm">
      <p className="text-xs text-[var(--text-secondary)]">
        {person.code} · {person.subtitle}
        {person.poNumber ? ` · ${person.poNumber}` : ""}
        {person.vendor ? ` · ${person.vendor}` : ""}
        {person.serviceStart ? ` · ${person.serviceStart} to ${person.serviceEnd}` : ""}
      </p>
      <p>
        <span className="text-[var(--text-secondary)]">Status. </span>
        {person.statusLabel}
        {person.awayFrom ? ` · ${person.awayFrom} to ${person.awayTo}` : ""}
      </p>
      <p>
        <span className="text-[var(--text-secondary)]">Rate. </span>
        {money(person.hourlyRate)} / hour · {money(person.monthlyCost)} this month
      </p>
      {person.resourceTypes.length > 0 && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-[var(--text-secondary)]">Resource types.</span>
          {person.resourceTypes.map((type) => {
            const next = resourceTypeTarget(data, type);
            return next ? (
              <DrillLink key={type.id} onClick={() => onOpen(next)}>{type.name}</DrillLink>
            ) : (
              <span key={type.id}>{type.name}</span>
            );
          })}
        </p>
      )}
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">Placements</p>
        {person.placements.length === 0 ? (
          <p className="mt-1 text-sm text-[var(--text-secondary)]">Not placed on a project on the selected day.</p>
        ) : (
          <ul className="mt-1 space-y-1">
            {person.placements.map((placement) => (
              <li key={placement.assignmentId} className="text-sm">
                <DrillLink onClick={() => onOpen(placementTarget(data, placement))}>{placement.projectName}</DrillLink>
                <span className="text-[var(--text-secondary)]">
                  {" "}· {placement.wbsLabel} · {placement.wpLabel} · {placement.startDate} to {placement.endDate}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {canPlace(person) && (
        <Button type="button" size="sm" onClick={() => onPlace(person)}>
          Place on a work package
        </Button>
      )}
    </div>
  );
}

function PeopleList({
  people,
  fallback = [],
  onOpen,
  onPlace,
}: {
  people: AllocationPerson[];
  fallback?: Array<{ id: number; name: string; code: string; hourlyRate: number; monthlyCost: number }>;
  onOpen: (target: DrillTarget) => void;
  onPlace: (person: AllocationPerson) => void;
}) {
  if (people.length === 0 && fallback.length === 0) return <Empty>Nobody is listed here.</Empty>;
  if (people.length === 0) {
    return (
      <div>
        {fallback.map((person) => (
          <div key={person.id} className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] py-2 text-sm last:border-b-0">
            <span>{person.name} <span className="text-[var(--text-muted)]">{person.code}</span></span>
            <span className="font-mono text-xs">{money(person.monthlyCost)}</span>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div>
      {people.map((person) => (
        <div key={person.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] py-2 last:border-b-0">
          <button type="button" onClick={() => onOpen({ kind: "person", id: person.id })} className="text-left">
            <span className="block text-sm font-medium text-[var(--copper-600)] underline decoration-[var(--copper-400)]/70 underline-offset-2">
              {person.name}
            </span>
            <span className="block text-xs text-[var(--text-secondary)]">
              {person.code} · {person.subtitle}
              {person.statusLabel ? ` · ${person.statusLabel}` : ""}
            </span>
          </button>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs">{money(person.monthlyCost)}</span>
            {canPlace(person) && (
              <Button type="button" size="sm" className="h-7 text-xs" onClick={() => onPlace(person)}>
                Assign
              </Button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function DrillRow({
  title,
  meta,
  value,
  onClick,
}: {
  title: string;
  meta?: string;
  value?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center justify-between gap-3 border-b border-[var(--border-subtle)] py-2 text-left last:border-b-0 hover:bg-[var(--copper-50)]/50"
    >
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium text-[var(--copper-600)] underline decoration-[var(--copper-400)]/70 underline-offset-2">
          {title}
        </span>
        {meta && <span className="mt-0.5 block text-xs text-[var(--text-secondary)]">{meta}</span>}
      </span>
      {value && <span className="shrink-0 font-mono text-xs">{value}</span>}
    </button>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-[var(--text-secondary)]">{children}</p>;
}
