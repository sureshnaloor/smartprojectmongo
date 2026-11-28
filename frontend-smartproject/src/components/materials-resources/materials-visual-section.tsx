import { useMemo, useState, type ReactNode } from "react";
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BarChart3 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatCurrency } from "@/lib/utils";
import type { MaterialItem, WorkPackageItem } from "@/components/materials-resources/constants";

export type MaterialAssignment = {
  id: number;
  materialId?: number | null;
  wpId?: number | null;
  quantity?: string | number | null;
  estimatedValue?: string | number | null;
  materialCode?: string | null;
  materialDescription?: string | null;
  uom?: string | null;
  source?: string | null;
  poNumber?: string | null;
};

type DrillTarget =
  | { kind: "wp"; id: number }
  | { kind: "type"; name: string }
  | { kind: "catalog"; status: "allocated" | "available" }
  | { kind: "material"; id: number };

const COLORS = ["#074E84", "#0f766e", "#c17817", "#7c3aed", "#be123c", "#0e7490", "#a16207", "#334155"];
const CATALOG_COLOR = { allocated: "#0f766e", available: "#c17817" };

const UNASSIGNED_WP = 0;

function amount(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function clip(label: string, max = 18) {
  return label.length > max ? `${label.slice(0, max - 1)}…` : label;
}

function compactMoney(value: number, currency: string) {
  const abs = Math.abs(value);
  if (currency === "INR") {
    if (abs >= 10000000) return `₹${(value / 10000000).toFixed(1)}Cr`;
    if (abs >= 100000) return `₹${(value / 100000).toFixed(1)}L`;
    if (abs >= 1000) return `₹${(value / 1000).toFixed(0)}k`;
  } else if (abs >= 1000000) {
    return `${(value / 1000000).toFixed(1)}M`;
  } else if (abs >= 1000) {
    return `${(value / 1000).toFixed(0)}k`;
  }
  return formatCurrency(value, currency);
}

function chartPayload(input: unknown): Record<string, unknown> | null {
  if (!input || typeof input !== "object") return null;
  const row = input as { payload?: Record<string, unknown> };
  if (row.payload && typeof row.payload === "object") return row.payload;
  return input as Record<string, unknown>;
}

function materialName(row: MaterialAssignment, materials: MaterialItem[]): string {
  if (row.materialDescription) return row.materialDescription;
  const master = materials.find((item) => item.id === row.materialId);
  return master?.materialDescription || row.materialCode || "Material";
}

export function MaterialsVisualSection({
  assignments,
  materials,
  workPackages,
  currency,
}: {
  assignments: MaterialAssignment[];
  materials: MaterialItem[];
  workPackages: WorkPackageItem[];
  currency: string;
}) {
  const [stack, setStack] = useState<DrillTarget[]>([]);
  const open = (target: DrillTarget) => setStack([target]);
  const push = (target: DrillTarget) => setStack((prev) => [...prev, target]);
  const materialById = useMemo(() => new Map(materials.map((item) => [item.id, item])), [materials]);
  const wpById = useMemo(() => new Map(workPackages.map((wp) => [wp.id, wp])), [workPackages]);

  const wpLabel = (id: number) => {
    if (id === UNASSIGNED_WP) return "Not on a work package";
    const wp = wpById.get(id);
    return wp ? `${wp.code} ${wp.name}` : `Work package ${id}`;
  };
  const typeOf = (row: MaterialAssignment) => {
    const master = row.materialId != null ? materialById.get(row.materialId) : undefined;
    return master?.materialType?.trim() || "Unclassified";
  };

  const byWp = useMemo(() => {
    const map = new Map<number, number>();
    for (const row of assignments) {
      const id = row.wpId ?? UNASSIGNED_WP;
      map.set(id, (map.get(id) ?? 0) + amount(row.estimatedValue));
    }
    return Array.from(map.entries())
      .map(([id, value]) => ({ id, name: wpLabel(id), value }))
      .filter((row) => row.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [assignments, wpById]);

  const byType = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of assignments) {
      const name = typeOf(row);
      map.set(name, (map.get(name) ?? 0) + amount(row.estimatedValue));
    }
    return Array.from(map.entries())
      .map(([name, value]) => ({ name, value }))
      .filter((row) => row.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [assignments, materialById]);

  const allocatedIds = useMemo(() => {
    const ids = new Set<number>();
    for (const row of assignments) {
      if (row.materialId != null) ids.add(row.materialId);
    }
    return ids;
  }, [assignments]);
  const catalogSlices = [
    { key: "allocated" as const, name: "Allocated", value: materials.filter((item) => allocatedIds.has(item.id)).length },
    { key: "available" as const, name: "Not allocated", value: materials.filter((item) => !allocatedIds.has(item.id)).length },
  ].filter((slice) => slice.value > 0);

  return (
    <section className="space-y-3">
      <div>
        <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
          <BarChart3 className="h-4 w-4" /> Visual overview
        </h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Material value on this project, and which catalog items are allocated. Bars, slices, and labels open the lines behind them.
        </p>
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        <ChartCard title="Value by work package" empty={byWp.length === 0 ? "No materials are assigned yet." : null}>
          <ValueBars
            rows={byWp.map((row) => ({ key: String(row.id), name: row.name, value: row.value }))}
            currency={currency}
            onOpen={(key) => open({ kind: "wp", id: Number(key) })}
          />
        </ChartCard>
        <ChartCard title="Value by material type" empty={byType.length === 0 ? "No materials are assigned yet." : null}>
          <ValueBars
            rows={byType.map((row) => ({ key: row.name, name: row.name, value: row.value }))}
            currency={currency}
            onOpen={(key) => open({ kind: "type", name: key })}
          />
        </ChartCard>
        <ChartCard title="Catalog allocation" empty={catalogSlices.length === 0 ? "No materials in the catalog." : null}>
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={catalogSlices}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={46}
                  outerRadius={68}
                  paddingAngle={2}
                  cursor="pointer"
                  onClick={(slice) => {
                    const row = chartPayload(slice);
                    const key = row?.key;
                    if (key === "allocated" || key === "available") open({ kind: "catalog", status: key });
                  }}
                >
                  {catalogSlices.map((slice) => (
                    <Cell key={slice.key} fill={CATALOG_COLOR[slice.key]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="space-y-1">
            {catalogSlices.map((slice) => (
              <li key={slice.key}>
                <button type="button" onClick={() => open({ kind: "catalog", status: slice.key })} className="flex w-full items-center justify-between gap-2 text-left text-xs">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: CATALOG_COLOR[slice.key] }} />
                    <span className="truncate text-[var(--copper-600)] underline decoration-[var(--copper-400)]/70 underline-offset-2">{slice.name}</span>
                  </span>
                  <span className="font-mono">{slice.value}</span>
                </button>
              </li>
            ))}
          </ul>
        </ChartCard>
      </div>
      <MaterialsDrillDialog
        stack={stack}
        assignments={assignments}
        materials={materials}
        wpLabel={wpLabel}
        typeOf={typeOf}
        allocatedIds={allocatedIds}
        currency={currency}
        onOpen={push}
        onJump={(index) => setStack((prev) => prev.slice(0, index + 1))}
        onClose={() => setStack([])}
      />
    </section>
  );
}

function ValueBars({
  rows,
  currency,
  onOpen,
}: {
  rows: Array<{ key: string; name: string; value: number }>;
  currency: string;
  onOpen: (key: string) => void;
}) {
  return (
    <>
      <div className="max-h-52 overflow-y-auto">
        <div style={{ height: Math.max(160, rows.length * 32) }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 12, top: 4, bottom: 4 }}>
              <XAxis type="number" tickFormatter={(value) => compactMoney(Number(value), currency)} tick={{ fontSize: 11 }} />
              <YAxis type="category" dataKey="name" width={108} tickFormatter={(value) => clip(String(value))} tick={{ fontSize: 11 }} />
              <Tooltip formatter={(value) => formatCurrency(Number(value), currency)} />
              <Bar
                dataKey="value"
                radius={[0, 4, 4, 0]}
                cursor="pointer"
                onClick={(bar) => {
                  const row = chartPayload(bar);
                  if (typeof row?.key === "string") onOpen(row.key);
                }}
              >
                {rows.map((row, index) => (
                  <Cell key={row.key} fill={COLORS[index % COLORS.length]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
      <ul className="mt-2 space-y-1">
        {rows.map((row, index) => (
          <li key={row.key}>
            <button type="button" onClick={() => onOpen(row.key)} className="flex w-full items-center justify-between gap-2 text-left text-xs">
              <span className="flex min-w-0 items-center gap-2">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: COLORS[index % COLORS.length] }} />
                <span className="truncate text-[var(--copper-600)] underline decoration-[var(--copper-400)]/70 underline-offset-2">{row.name}</span>
              </span>
              <span className="shrink-0 font-mono">{formatCurrency(row.value, currency)}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function ChartCard({ title, empty, children }: { title: string; empty: string | null; children: ReactNode }) {
  return (
    <Card className="border-[var(--border-subtle)] bg-white shadow-sm">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">{title}</CardTitle>
      </CardHeader>
      <CardContent className="pt-0">{empty ? <p className="text-sm text-[var(--text-secondary)]">{empty}</p> : children}</CardContent>
    </Card>
  );
}

function MaterialsDrillDialog({
  stack,
  assignments,
  materials,
  wpLabel,
  typeOf,
  allocatedIds,
  currency,
  onOpen,
  onJump,
  onClose,
}: {
  stack: DrillTarget[];
  assignments: MaterialAssignment[];
  materials: MaterialItem[];
  wpLabel: (id: number) => string;
  typeOf: (row: MaterialAssignment) => string;
  allocatedIds: Set<number>;
  currency: string;
  onOpen: (target: DrillTarget) => void;
  onJump: (index: number) => void;
  onClose: () => void;
}) {
  const current = stack[stack.length - 1] ?? null;
  const label = (target: DrillTarget) => {
    if (target.kind === "wp") return wpLabel(target.id);
    if (target.kind === "type") return target.name;
    if (target.kind === "catalog") return target.status === "allocated" ? "Allocated" : "Not allocated";
    return materialName(
      assignments.find((row) => row.materialId === target.id) ?? { id: target.id, materialId: target.id },
      materials
    );
  };
  const linesFor = (target: DrillTarget) => {
    if (target.kind === "wp") {
      return assignments.filter((row) => (row.wpId ?? UNASSIGNED_WP) === target.id);
    }
    if (target.kind === "type") return assignments.filter((row) => typeOf(row) === target.name);
    if (target.kind === "material") return assignments.filter((row) => row.materialId === target.id);
    return [];
  };

  return (
    <Dialog open={current != null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{current ? label(current) : "Materials"}</DialogTitle>
        </DialogHeader>
        {stack.length > 1 && (
          <nav className="flex flex-wrap items-center gap-1 text-xs text-[var(--text-secondary)]">
            {stack.map((target, index) => {
              const last = index === stack.length - 1;
              return (
                <span key={`${target.kind}-${index}`} className="flex items-center gap-1">
                  {index > 0 && <span aria-hidden="true">/</span>}
                  {last ? (
                    <span className="font-medium text-[var(--text-primary)]">{label(target)}</span>
                  ) : (
                    <button type="button" className="text-[var(--copper-600)] underline decoration-[var(--copper-400)]/70 underline-offset-2" onClick={() => onJump(index)}>
                      {label(target)}
                    </button>
                  )}
                </span>
              );
            })}
          </nav>
        )}
        {current?.kind === "material" && linesFor(current).length === 0 && (
          <CatalogMaterial material={materials.find((item) => item.id === current.id) ?? null} />
        )}
        {current && current.kind !== "catalog" && !(current.kind === "material" && linesFor(current).length === 0) && (
          <AssignmentList rows={linesFor(current)} materials={materials} currency={currency} wpLabel={wpLabel} onOpen={onOpen} />
        )}
        {current?.kind === "catalog" && (
          <CatalogList
            materials={materials.filter((item) =>
              current.status === "allocated" ? allocatedIds.has(item.id) : !allocatedIds.has(item.id)
            )}
            onOpen={onOpen}
            empty={current.status === "allocated" ? "No catalog materials are allocated yet." : "Every catalog material is allocated."}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function AssignmentList({
  rows,
  materials,
  currency,
  wpLabel,
  onOpen,
}: {
  rows: MaterialAssignment[];
  materials: MaterialItem[];
  currency: string;
  wpLabel: (id: number) => string;
  onOpen: (target: DrillTarget) => void;
}) {
  if (rows.length === 0) return <p className="text-sm text-[var(--text-secondary)]">No material lines in this group.</p>;
  return (
    <div>
      {rows.map((row) => (
        <button
          key={row.id}
          type="button"
          disabled={row.materialId == null}
          onClick={() => row.materialId != null && onOpen({ kind: "material", id: row.materialId })}
          className="flex w-full items-center justify-between gap-3 border-b border-[var(--border-subtle)] py-2 text-left last:border-b-0 hover:bg-[var(--copper-50)]/50 disabled:hover:bg-transparent"
        >
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-[var(--copper-600)] underline decoration-[var(--copper-400)]/70 underline-offset-2">
              {materialName(row, materials)}
            </span>
            <span className="mt-0.5 block text-xs text-[var(--text-secondary)]">
              {row.materialCode ? `${row.materialCode} · ` : ""}
              {amount(row.quantity)} {row.uom ?? ""} · {wpLabel(row.wpId ?? UNASSIGNED_WP)}
              {row.poNumber ? ` · ${row.poNumber}` : ""}
            </span>
          </span>
          <span className="shrink-0 font-mono text-xs">{formatCurrency(amount(row.estimatedValue), currency)}</span>
        </button>
      ))}
    </div>
  );
}

function CatalogMaterial({ material }: { material: MaterialItem | null }) {
  if (!material) return <p className="text-sm text-[var(--text-secondary)]">This material is no longer in the catalog.</p>;
  return (
    <div className="space-y-1 text-sm">
      <p className="text-xs text-[var(--text-secondary)]">{material.materialCode}</p>
      <p>{material.materialType || "Unclassified"}{material.materialGroup ? ` · ${material.materialGroup}` : ""}</p>
      <p>
        {formatCurrency(amount(material.baseRate), "INR")} / {material.uom}
      </p>
      <p className="text-xs text-[var(--text-secondary)]">Not allocated to a work package on this project.</p>
    </div>
  );
}

function CatalogList({
  materials,
  onOpen,
  empty,
}: {
  materials: MaterialItem[];
  onOpen: (target: DrillTarget) => void;
  empty: string;
}) {
  if (materials.length === 0) return <p className="text-sm text-[var(--text-secondary)]">{empty}</p>;
  return (
    <div>
      {materials.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onOpen({ kind: "material", id: item.id })}
          className="flex w-full items-center justify-between gap-3 border-b border-[var(--border-subtle)] py-2 text-left last:border-b-0 hover:bg-[var(--copper-50)]/50"
        >
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-[var(--copper-600)] underline decoration-[var(--copper-400)]/70 underline-offset-2">
              {item.materialDescription}
            </span>
            <span className="mt-0.5 block text-xs text-[var(--text-secondary)]">
              {item.materialCode}
              {item.materialType ? ` · ${item.materialType}` : ""}
            </span>
          </span>
          <span className="shrink-0 font-mono text-xs">{formatCurrency(amount(item.baseRate), "INR")} / {item.uom}</span>
        </button>
      ))}
    </div>
  );
}
