import { useMemo, useState, type ReactNode } from "react";
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BarChart3 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatCurrency } from "@/lib/utils";
import type { WbsItem, WorkPackage } from "@shared/schema";

type ProgressStatus = "not-started" | "in-progress" | "complete";

type DrillTarget =
  | { kind: "progress"; status: ProgressStatus }
  | { kind: "wbs"; id: number }
  | { kind: "wp"; id: number };

const COLORS = ["#074E84", "#0f766e", "#c17817", "#7c3aed", "#be123c", "#0e7490", "#a16207", "#334155"];
const PROGRESS_COLOR: Record<ProgressStatus, string> = {
  "not-started": "#94a3b8",
  "in-progress": "#c17817",
  complete: "#0f766e",
};
const PROGRESS_LABEL: Record<ProgressStatus, string> = {
  "not-started": "Not started",
  "in-progress": "In progress",
  complete: "Complete",
};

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

function progressOf(wp: WorkPackage): ProgressStatus {
  const percent = amount(wp.percentComplete);
  if (percent >= 100) return "complete";
  if (percent > 0) return "in-progress";
  return "not-started";
}

function chartRoots(items: WbsItem[]): WbsItem[] {
  const ids = new Set(items.map((item) => item.id));
  const roots = items.filter((item) => item.parentId == null || !ids.has(item.parentId));
  if (roots.length === 1) {
    const children = items.filter((item) => item.parentId === roots[0].id);
    if (children.length > 0) return children.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
  }
  return roots.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
}

function descendantIds(rootId: number, items: WbsItem[]): Set<number> {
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

export function ProjectVisualSection({
  wbsItems,
  workPackages,
  currency,
}: {
  wbsItems: WbsItem[];
  workPackages: WorkPackage[];
  currency: string;
}) {
  const [stack, setStack] = useState<DrillTarget[]>([]);
  const open = (target: DrillTarget) => setStack([target]);
  const push = (target: DrillTarget) => setStack((prev) => [...prev, target]);

  const roots = useMemo(() => chartRoots(wbsItems), [wbsItems]);
  const branches = useMemo(
    () =>
      roots.map((root) => {
        const ids = descendantIds(root.id, wbsItems);
        const packages = workPackages.filter((wp) => ids.has(wp.wbsItemId));
        const budget = packages.reduce((sum, wp) => sum + amount(wp.budgetedCost), 0) || amount(root.budgetedCost);
        return { id: root.id, name: root.name, code: root.code, budget, count: packages.length };
      }),
    [roots, wbsItems, workPackages]
  );
  const budgetRows = branches.filter((row) => row.budget > 0);
  const countRows = branches.filter((row) => row.count > 0);
  const progressSlices = (["not-started", "in-progress", "complete"] as const)
    .map((status) => ({
      key: status,
      name: PROGRESS_LABEL[status],
      value: workPackages.filter((wp) => progressOf(wp) === status).length,
    }))
    .filter((slice) => slice.value > 0);

  return (
    <section className="space-y-3">
      <div>
        <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
          <BarChart3 className="h-4 w-4" /> Visual overview
        </h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Budget, work packages, and progress for this project. Bars, slices, and labels open the WBS or work package behind them.
        </p>
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        <ChartCard title="Budget by WBS" empty={budgetRows.length === 0 ? "No WBS budget to chart." : null}>
          <BarBlock
            rows={budgetRows}
            dataKey="budget"
            currency={currency}
            onOpen={(id) => open({ kind: "wbs", id })}
          />
        </ChartCard>
        <ChartCard title="Work packages by WBS" empty={countRows.length === 0 ? "No work packages to chart." : null}>
          <BarBlock rows={countRows} dataKey="count" currency={currency} onOpen={(id) => open({ kind: "wbs", id })} />
        </ChartCard>
        <ChartCard title="Work package progress" empty={progressSlices.length === 0 ? "No work packages to chart." : null}>
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={progressSlices}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={46}
                  outerRadius={68}
                  paddingAngle={2}
                  cursor="pointer"
                  onClick={(slice) => {
                    const row = chartPayload(slice);
                    const key = row?.key;
                    if (key === "not-started" || key === "in-progress" || key === "complete") {
                      open({ kind: "progress", status: key });
                    }
                  }}
                >
                  {progressSlices.map((slice) => (
                    <Cell key={slice.key} fill={PROGRESS_COLOR[slice.key]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <LegendList
            rows={progressSlices.map((slice) => ({
              key: slice.key,
              name: slice.name,
              value: String(slice.value),
              color: PROGRESS_COLOR[slice.key],
              onClick: () => open({ kind: "progress", status: slice.key }),
            }))}
          />
        </ChartCard>
      </div>
      <ProjectDrillDialog
        stack={stack}
        wbsItems={wbsItems}
        workPackages={workPackages}
        currency={currency}
        onOpen={push}
        onJump={(index) => setStack((prev) => prev.slice(0, index + 1))}
        onClose={() => setStack([])}
      />
    </section>
  );
}

function BarBlock({
  rows,
  dataKey,
  currency,
  onOpen,
}: {
  rows: Array<{ id: number; name: string; code: string; budget: number; count: number }>;
  dataKey: "budget" | "count";
  currency: string;
  onOpen: (id: number) => void;
}) {
  return (
    <>
      <div className="max-h-52 overflow-y-auto">
        <div style={{ height: Math.max(160, rows.length * 32) }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 12, top: 4, bottom: 4 }}>
              <XAxis
                type="number"
                allowDecimals={dataKey !== "count"}
                tickFormatter={(value) => (dataKey === "budget" ? compactMoney(Number(value), currency) : String(value))}
                tick={{ fontSize: 11 }}
              />
              <YAxis type="category" dataKey="name" width={108} tickFormatter={(value) => clip(String(value))} tick={{ fontSize: 11 }} />
              <Tooltip
                formatter={(value) =>
                  dataKey === "budget" ? formatCurrency(Number(value), currency) : `${value} work packages`
                }
              />
              <Bar
                dataKey={dataKey}
                radius={[0, 4, 4, 0]}
                cursor="pointer"
                onClick={(bar) => {
                  const row = chartPayload(bar);
                  if (typeof row?.id === "number") onOpen(row.id);
                }}
              >
                {rows.map((row, index) => (
                  <Cell key={row.id} fill={COLORS[index % COLORS.length]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
      <LegendList
        rows={rows.map((row, index) => ({
          key: String(row.id),
          name: `${row.code} ${row.name}`,
          value: dataKey === "budget" ? formatCurrency(row.budget, currency) : String(row.count),
          color: COLORS[index % COLORS.length],
          onClick: () => onOpen(row.id),
        }))}
      />
    </>
  );
}

function ChartCard({ title, empty, children }: { title: string; empty: string | null; children: ReactNode }) {
  return (
    <Card className="border-[var(--border-subtle)] shadow-sm">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">{title}</CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        {empty ? <p className="text-sm text-[var(--text-secondary)]">{empty}</p> : children}
      </CardContent>
    </Card>
  );
}

function LegendList({
  rows,
}: {
  rows: Array<{ key: string; name: string; value: string; color: string; onClick: () => void }>;
}) {
  return (
    <ul className="mt-2 space-y-1">
      {rows.map((row) => (
        <li key={row.key}>
          <button type="button" onClick={row.onClick} className="flex w-full items-center justify-between gap-2 text-left text-xs">
            <span className="flex min-w-0 items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: row.color }} />
              <span className="truncate text-[var(--copper-600)] underline decoration-[var(--copper-400)]/70 underline-offset-2">
                {row.name}
              </span>
            </span>
            <span className="shrink-0 font-mono">{row.value}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function ProjectDrillDialog({
  stack,
  wbsItems,
  workPackages,
  currency,
  onOpen,
  onJump,
  onClose,
}: {
  stack: DrillTarget[];
  wbsItems: WbsItem[];
  workPackages: WorkPackage[];
  currency: string;
  onOpen: (target: DrillTarget) => void;
  onJump: (index: number) => void;
  onClose: () => void;
}) {
  const current = stack[stack.length - 1] ?? null;
  const label = (target: DrillTarget) => {
    if (target.kind === "progress") return PROGRESS_LABEL[target.status];
    if (target.kind === "wbs") return wbsItems.find((item) => item.id === target.id)?.name ?? "WBS";
    return workPackages.find((wp) => wp.id === target.id)?.name ?? "Work package";
  };

  return (
    <Dialog open={current != null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{current ? label(current) : "Project"}</DialogTitle>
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
        {current?.kind === "progress" && (
          <PackageList
            packages={workPackages.filter((wp) => progressOf(wp) === current.status)}
            currency={currency}
            onOpen={onOpen}
            empty="No work packages in this group."
          />
        )}
        {current?.kind === "wbs" && (
          <WbsBody id={current.id} wbsItems={wbsItems} workPackages={workPackages} currency={currency} onOpen={onOpen} />
        )}
        {current?.kind === "wp" && (
          <WpBody id={current.id} wbsItems={wbsItems} workPackages={workPackages} currency={currency} onOpen={onOpen} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function WbsBody({
  id,
  wbsItems,
  workPackages,
  currency,
  onOpen,
}: {
  id: number;
  wbsItems: WbsItem[];
  workPackages: WorkPackage[];
  currency: string;
  onOpen: (target: DrillTarget) => void;
}) {
  const item = wbsItems.find((row) => row.id === id);
  if (!item) return <p className="text-sm text-[var(--text-secondary)]">This WBS is no longer on the project.</p>;
  const children = wbsItems
    .filter((row) => row.parentId === id)
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
  const packages = workPackages
    .filter((wp) => wp.wbsItemId === id)
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
  const branchIds = descendantIds(id, wbsItems);
  const branchPackages = workPackages.filter((wp) => branchIds.has(wp.wbsItemId));
  const branchBudget = branchPackages.reduce((sum, wp) => sum + amount(wp.budgetedCost), 0);
  return (
    <div>
      <p className="mb-2 text-xs text-[var(--text-secondary)]">
        {item.code} · {branchPackages.length} work packages · {formatCurrency(branchBudget, currency)}
      </p>
      {children.length === 0 && packages.length === 0 && (
        <p className="text-sm text-[var(--text-secondary)]">Nothing is nested under this WBS.</p>
      )}
      {children.map((child) => (
        <DrillRow
          key={child.id}
          title={`${child.code} ${child.name}`}
          meta="WBS"
          value={formatCurrency(amount(child.budgetedCost), currency)}
          onClick={() => onOpen({ kind: "wbs", id: child.id })}
        />
      ))}
      {packages.map((wp) => (
        <DrillRow
          key={wp.id}
          title={`${wp.code} ${wp.name}`}
          meta={`${amount(wp.percentComplete)}% complete`}
          value={formatCurrency(amount(wp.budgetedCost), currency)}
          onClick={() => onOpen({ kind: "wp", id: wp.id })}
        />
      ))}
    </div>
  );
}

function WpBody({
  id,
  wbsItems,
  workPackages,
  currency,
  onOpen,
}: {
  id: number;
  wbsItems: WbsItem[];
  workPackages: WorkPackage[];
  currency: string;
  onOpen: (target: DrillTarget) => void;
}) {
  const wp = workPackages.find((row) => row.id === id);
  if (!wp) return <p className="text-sm text-[var(--text-secondary)]">This work package is no longer on the project.</p>;
  const parent = wbsItems.find((item) => item.id === wp.wbsItemId);
  return (
    <div className="space-y-2 text-sm">
      <p className="text-xs text-[var(--text-secondary)]">{wp.code}</p>
      <p>Budget {formatCurrency(amount(wp.budgetedCost), currency)}</p>
      <p>Actual {formatCurrency(amount(wp.actualCost), currency)}</p>
      <p>{amount(wp.percentComplete)}% complete</p>
      {parent && (
        <p>
          <span className="text-[var(--text-secondary)]">WBS. </span>
          <button type="button" className="text-[var(--copper-600)] underline decoration-[var(--copper-400)]/70 underline-offset-2" onClick={() => onOpen({ kind: "wbs", id: parent.id })}>
            {parent.code} {parent.name}
          </button>
        </p>
      )}
    </div>
  );
}

function PackageList({
  packages,
  currency,
  onOpen,
  empty,
}: {
  packages: WorkPackage[];
  currency: string;
  onOpen: (target: DrillTarget) => void;
  empty: string;
}) {
  if (packages.length === 0) return <p className="text-sm text-[var(--text-secondary)]">{empty}</p>;
  return (
    <div>
      {packages.map((wp) => (
        <DrillRow
          key={wp.id}
          title={`${wp.code} ${wp.name}`}
          meta={`${amount(wp.percentComplete)}% complete`}
          value={formatCurrency(amount(wp.budgetedCost), currency)}
          onClick={() => onOpen({ kind: "wp", id: wp.id })}
        />
      ))}
    </div>
  );
}

function DrillRow({ title, meta, value, onClick }: { title: string; meta?: string; value?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center justify-between gap-3 border-b border-[var(--border-subtle)] py-2 text-left last:border-b-0 hover:bg-[var(--copper-50)]/50">
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium text-[var(--copper-600)] underline decoration-[var(--copper-400)]/70 underline-offset-2">{title}</span>
        {meta && <span className="mt-0.5 block text-xs text-[var(--text-secondary)]">{meta}</span>}
      </span>
      {value && <span className="shrink-0 font-mono text-xs">{value}</span>}
    </button>
  );
}
