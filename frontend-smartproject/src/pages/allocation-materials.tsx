import { Fragment, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ChevronDown, ChevronRight, FileText, Package } from "lucide-react";
import { cn } from "@/lib/utils";

interface MaterialAllocationRow {
  allocationId: number;
  source?: "work_package" | "purchase_order";
  level?: "activity" | "work_package" | "wbs" | "project";
  poLineId?: number;
  poId?: number;
  poNumber?: string | null;
  projectId: number;
  projectName: string;
  wbsItemId?: number | null;
  wbsCode?: string | null;
  wbsName?: string | null;
  wpId: number | null;
  wpCode: string;
  wpName: string;
  projectActivityId: number | null;
  activityName: string | null;
  quantity: number;
  estimatedValue?: number;
}

type WorkPackageOption = { id: number; code?: string; name?: string; wbsItemId?: number };

const selectClass = "h-8 rounded-md border border-zinc-200 bg-white px-2 text-xs text-zinc-800";

function assignmentLevel(row: MaterialAllocationRow): "activity" | "work_package" | "wbs" | "project" {
  if (row.level) return row.level;
  if (row.projectActivityId != null) return "activity";
  if (row.wpId) return "work_package";
  if (row.wbsItemId != null || row.wbsCode) return "wbs";
  return "project";
}

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const body = await res.json();
    if (typeof body?.message === "string" && body.message.trim()) return body.message;
  } catch {
    /* not json */
  }
  return fallback;
}

function PoWorkPackagePicker({
  projectId,
  lineId,
  wbsItemId,
  onSaved,
}: {
  projectId: number;
  lineId: number;
  wbsItemId?: number | null;
  onSaved: () => void;
}) {
  const [wpId, setWpId] = useState("");
  const packages = useQuery({
    queryKey: ["/api/projects", projectId, "work-packages"],
    queryFn: async () => {
      const res = await fetch(`/api/projects/${projectId}/work-packages`);
      if (!res.ok) throw new Error(await readError(res, "Work packages are not available for this project."));
      return res.json() as Promise<WorkPackageOption[]>;
    },
  });
  const choices = (packages.data ?? []).filter((wp) => wbsItemId == null || wp.wbsItemId === wbsItemId);
  const save = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/allocation/materials/purchase-order-lines/${lineId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wpId: Number(wpId) }),
      });
      if (!res.ok) throw new Error(await readError(res, "Could not assign the work package."));
    },
    onSuccess: onSaved,
  });
  if (packages.isError) {
    return <p className="text-[11px] text-zinc-500">{(packages.error as Error).message}</p>;
  }
  if (packages.isSuccess && choices.length === 0) {
    return (
      <p className="text-[11px] text-zinc-500">
        {wbsItemId != null ? "No work package on this WBS." : "No work package on this project."}
      </p>
    );
  }
  return (
    <form
      className="flex flex-wrap items-center gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        if (wpId) save.mutate();
      }}
    >
      <select
        className={selectClass + " max-w-[14rem]"}
        value={wpId}
        onChange={(event) => setWpId(event.target.value)}
        aria-label="Work package"
        required
      >
        <option value="">Work package</option>
        {choices.map((wp) => (
          <option key={wp.id} value={wp.id}>
            {wp.code ? `${wp.code} ` : ""}{wp.name ?? `WP ${wp.id}`}
          </option>
        ))}
      </select>
      <Button type="submit" size="sm" className="h-8 px-2 text-[11px]" disabled={!wpId || save.isPending}>
        Assign
      </Button>
      {save.isError && <span className="text-[11px] text-red-600">{(save.error as Error).message}</span>}
    </form>
  );
}

function MoveUpControl({
  allocationId,
  level,
  onSaved,
}: {
  allocationId: number;
  level: "activity" | "work_package" | "wbs" | "project";
  onSaved: () => void;
}) {
  const options = (
    [
      ["work_package", "Work package"],
      ["wbs", "WBS"],
      ["project", "Project"],
    ] as const
  ).filter(([value]) => {
    const rank = { activity: 0, work_package: 1, wbs: 2, project: 3 };
    return rank[value] > rank[level];
  });
  const [target, setTarget] = useState(options[0]?.[0] ?? "");
  const save = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/allocation/materials/work-package-lines/${allocationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ level: target }),
      });
      if (!res.ok) throw new Error(await readError(res, "Could not move the assignment."));
    },
    onSuccess: onSaved,
  });
  if (options.length === 0) return <span className="text-[11px] text-zinc-400">At project</span>;
  return (
    <form
      className="flex flex-wrap items-center gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        if (target) save.mutate();
      }}
    >
      <select
        className={selectClass}
        value={target}
        onChange={(event) => setTarget(event.target.value as typeof target)}
        aria-label="Move assignment up"
      >
        {options.map(([value, label]) => (
          <option key={value} value={value}>{label}</option>
        ))}
      </select>
      <Button type="submit" size="sm" variant="outline" className="h-8 px-2 text-[11px]" disabled={save.isPending}>
        Move up
      </Button>
      {save.isError && <span className="text-[11px] text-red-600">{(save.error as Error).message}</span>}
    </form>
  );
}

interface PoLineDetail {
  id: number;
  lineNumber: number;
  itemDescription: string;
  quantity: string;
  unitOfMeasure: string;
  unitPrice: string;
  totalPrice: string;
  estimatedDeliveryDate: string | null;
  actualDeliveryDate: string | null;
  projectId: number | null;
  wpId: number | null;
}

interface MaterialPurchaseOrder {
  poId: number;
  poNumber: string;
  poDate: string;
  vendor: string;
  remarks: string | null;
  lines: PoLineDetail[];
}

interface MaterialWithAllocation {
  id: number;
  materialCode: string;
  materialDescription: string;
  uom: string;
  materialType: string;
  materialGroup: string;
  materialClass: string;
  baseRate: string | number;
  totalQuantityRequired: number;
  totalQuantityOrdered?: number;
  allocations: MaterialAllocationRow[];
  purchaseOrders?: MaterialPurchaseOrder[];
}

interface AllocationMaterialsResponse {
  materials: MaterialWithAllocation[];
}

function formatQty(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const s = n.toFixed(2).replace(/\.?0+$/, "");
  return s === "" ? "0" : s;
}

export default function AllocationMaterials() {
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [excludeNotRequired, setExcludeNotRequired] = useState(false);
  const [materialId, setMaterialId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [poId, setPoId] = useState("");
  const [poModalMaterial, setPoModalMaterial] = useState<MaterialWithAllocation | null>(null);
  const refreshAllocations = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/allocation/materials"] });
  };

  const { data, isLoading, isError, error } = useQuery<AllocationMaterialsResponse>({
    queryKey: ["/api/allocation/materials"],
    queryFn: async () => {
      const res = await fetch("/api/allocation/materials");
      if (!res.ok) throw new Error("Failed to load allocation data");
      return res.json();
    },
  });

  const { data: projects = [] } = useQuery<{ id: number; name: string }[]>({
    queryKey: ["/api/projects"],
    queryFn: async () => {
      const res = await fetch("/api/projects");
      if (!res.ok) return [];
      return res.json();
    },
  });
  const projectNameById = useMemo(() => {
    const m = new Map<number, string>();
    for (const p of projects) m.set(p.id, p.name);
    return m;
  }, [projects]);

  const materialsAll = data?.materials ?? [];
  const projectOptions = useMemo(() => {
    const byId = new Map<number, string>();
    for (const material of materialsAll) {
      for (const row of material.allocations) {
        if (!byId.has(row.projectId)) byId.set(row.projectId, row.projectName);
      }
    }
    return [...byId.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [materialsAll]);
  const poOptions = useMemo(() => {
    const byId = new Map<number, string>();
    for (const material of materialsAll) {
      for (const order of material.purchaseOrders ?? []) {
        if (!byId.has(order.poId)) byId.set(order.poId, order.poNumber);
      }
    }
    return [...byId.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [materialsAll]);
  const materials = useMemo(() => {
    const selectedMaterial = materialId ? Number(materialId) : null;
    const selectedProject = projectId ? Number(projectId) : null;
    const selectedPo = poId ? Number(poId) : null;
    return materialsAll.filter((material) => {
      if (excludeNotRequired && !(material.allocations.length > 0 && material.totalQuantityRequired > 0)) return false;
      if (selectedMaterial != null && material.id !== selectedMaterial) return false;
      if (selectedProject != null && !material.allocations.some((row) => row.projectId === selectedProject)) return false;
      if (selectedPo != null && !(material.purchaseOrders ?? []).some((order) => order.poId === selectedPo)) return false;
      return true;
    });
  }, [materialsAll, excludeNotRequired, materialId, projectId, poId]);
  const filtersActive = excludeNotRequired || materialId !== "" || projectId !== "" || poId !== "";

  const toggle = (id: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="flex-1 min-w-0 bg-zinc-50">
      <div className="border-b border-zinc-200 bg-white px-4 py-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-center gap-2 text-zinc-900 min-w-0">
            <Package className="h-6 w-6 text-teal-600 shrink-0" />
            <div>
              <h1 className="text-lg font-extrabold tracking-tight">Materials allocation</h1>
              <p className="text-xs text-zinc-500 mt-0.5 max-w-2xl">
                Every material from the global master. Quantity required includes work-package assignments and purchase
                orders that name a project. A purchase order placed only on a project can be assigned here to a work
                package. Assignments already on a work package stay there, and can be moved up to the WBS or the project.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
            <Label
              htmlFor="exclude-not-required"
              className="text-xs font-medium text-zinc-600 cursor-pointer whitespace-nowrap"
            >
              Exclude materials not required
            </Label>
            <Switch
              id="exclude-not-required"
              checked={excludeNotRequired}
              onCheckedChange={setExcludeNotRequired}
            />
          </div>
        </div>
      </div>

      <div className="p-4 sm:p-6 lg:p-8 max-w-[1400px] mx-auto">
        <Card className="border-zinc-200 shadow-sm">
          <CardHeader className="pb-3 space-y-3">
            <div className="flex flex-row items-center justify-between gap-3">
              <CardTitle className="text-sm font-bold text-zinc-800">Material requirements</CardTitle>
              {filtersActive && !isLoading && (
                <span className="text-[10px] font-medium text-zinc-500 uppercase tracking-wide">
                  Showing {materials.length} of {materialsAll.length}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                className={selectClass + " min-w-[14rem]"}
                value={materialId}
                onChange={(event) => setMaterialId(event.target.value)}
                aria-label="Material"
              >
                <option value="">All materials</option>
                {materialsAll.map((material) => (
                  <option key={material.id} value={material.id}>
                    {material.materialCode} — {material.materialDescription}
                  </option>
                ))}
              </select>
              <select
                className={selectClass + " min-w-[12rem]"}
                value={projectId}
                onChange={(event) => setProjectId(event.target.value)}
                aria-label="Project"
              >
                <option value="">All projects</option>
                {projectOptions.map(([id, name]) => (
                  <option key={id} value={id}>{name}</option>
                ))}
              </select>
              <select
                className={selectClass + " min-w-[12rem]"}
                value={poId}
                onChange={(event) => setPoId(event.target.value)}
                aria-label="Purchase order"
              >
                <option value="">All purchase orders</option>
                {poOptions.map(([id, number]) => (
                  <option key={id} value={id}>{number}</option>
                ))}
              </select>
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            {isLoading && (
              <div className="space-y-2">
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
              </div>
            )}
            {isError && (
              <p className="text-sm text-red-600">
                {error instanceof Error ? error.message : "Could not load materials allocation."}
              </p>
            )}
            {!isLoading && !isError && (
              <div className="rounded-md border border-zinc-200 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-zinc-50/80 hover:bg-zinc-50/80">
                      <TableHead className="w-10" />
                      <TableHead className="text-[10px] uppercase tracking-wider font-bold text-zinc-600">
                        Code
                      </TableHead>
                      <TableHead className="text-[10px] uppercase tracking-wider font-bold text-zinc-600 min-w-[180px]">
                        Description
                      </TableHead>
                      <TableHead className="text-[10px] uppercase tracking-wider font-bold text-zinc-600">
                        UOM
                      </TableHead>
                      <TableHead className="text-right text-[10px] uppercase tracking-wider font-bold text-zinc-600">
                        Qty required
                      </TableHead>
                      <TableHead className="text-right text-[10px] uppercase tracking-wider font-bold text-zinc-600">
                        Qty ordered
                      </TableHead>
                      <TableHead className="text-[10px] uppercase tracking-wider font-bold text-zinc-600 text-center">
                        Lines
                      </TableHead>
                      <TableHead className="text-[10px] uppercase tracking-wider font-bold text-zinc-600 text-center w-[72px]">
                        PO
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {materials.map((m) => {
                      const selectedProject = projectId ? Number(projectId) : null;
                      const selectedPo = poId ? Number(poId) : null;
                      const rows = m.allocations.filter((row) => {
                        if (selectedProject != null && row.projectId !== selectedProject) return false;
                        if (selectedPo != null) {
                          return row.source === "purchase_order" && row.poId === selectedPo;
                        }
                        return true;
                      });
                      const hasWp = rows.length > 0;
                      const open = expanded.has(m.id);
                      return (
                        <Fragment key={m.id}>
                          <TableRow className={cn(open && "bg-zinc-50/50")}>
                            <TableCell className="align-middle py-2">
                              {hasWp ? (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8"
                                  onClick={() => toggle(m.id)}
                                  aria-expanded={open}
                                >
                                  {open ? (
                                    <ChevronDown className="h-4 w-4" />
                                  ) : (
                                    <ChevronRight className="h-4 w-4" />
                                  )}
                                </Button>
                              ) : (
                                <span className="inline-block w-8" />
                              )}
                            </TableCell>
                            <TableCell className="font-mono text-xs text-zinc-800">{m.materialCode}</TableCell>
                            <TableCell className="text-xs text-zinc-700 max-w-md">{m.materialDescription}</TableCell>
                            <TableCell className="text-xs text-zinc-600">{m.uom}</TableCell>
                            <TableCell className="text-right text-xs font-semibold tabular-nums text-zinc-900">
                              {formatQty(m.totalQuantityRequired)}
                            </TableCell>
                            <TableCell className="text-right text-xs font-semibold tabular-nums text-zinc-900">
                              {formatQty(m.totalQuantityOrdered ?? 0)}
                            </TableCell>
                            <TableCell className="text-center text-xs text-zinc-600 tabular-nums">
                              {rows.length}
                            </TableCell>
                            <TableCell className="text-center py-1">
                              {(m.purchaseOrders?.length ?? 0) > 0 ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="h-7 px-2 text-[10px] font-semibold gap-1"
                                  onClick={() => setPoModalMaterial(m)}
                                  title="View purchase orders"
                                >
                                  <FileText className="h-3.5 w-3.5" />
                                  PO
                                </Button>
                              ) : (
                                <span className="text-zinc-300 text-xs">—</span>
                              )}
                            </TableCell>
                          </TableRow>
                          {open && hasWp && (
                            <TableRow className="bg-zinc-50/90 hover:bg-zinc-50/90">
                              <TableCell colSpan={8} className="p-0 border-t border-zinc-100">
                                <div className="px-4 py-3 pl-12">
                                  <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-2">
                                    Project / work package / activity breakdown
                                  </p>
                                  <Table>
                                    <TableHeader>
                                      <TableRow className="hover:bg-transparent border-zinc-200">
                                        <TableHead className="text-[10px] h-8">Project</TableHead>
                                        <TableHead className="text-[10px] h-8">WBS</TableHead>
                                        <TableHead className="text-[10px] h-8">WP code</TableHead>
                                        <TableHead className="text-[10px] h-8">Work package</TableHead>
                                        <TableHead className="text-[10px] h-8">Activity</TableHead>
                                        <TableHead className="text-[10px] h-8">Source</TableHead>
                                        <TableHead className="text-right text-[10px] h-8">Quantity</TableHead>
                                        <TableHead className="text-[10px] h-8">Assignment</TableHead>
                                      </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                      {rows.map((a) => (
                                        <TableRow key={`${a.source ?? "work_package"}-${a.allocationId}`} className="border-zinc-100">
                                          <TableCell className="text-xs py-1.5 text-zinc-800">
                                            {a.projectName}
                                          </TableCell>
                                          <TableCell className="text-xs py-1.5 text-zinc-700">
                                            {a.wbsCode ? `${a.wbsCode}${a.wbsName ? ` — ${a.wbsName}` : ""}` : "—"}
                                          </TableCell>
                                          <TableCell className="text-xs py-1.5 font-mono text-zinc-700">
                                            {a.wpCode || "—"}
                                          </TableCell>
                                          <TableCell className="text-xs py-1.5 text-zinc-700">{a.wpName || "—"}</TableCell>
                                          <TableCell className="text-xs py-1.5 text-zinc-600">
                                            {a.activityName ?? "—"}
                                          </TableCell>
                                          <TableCell className="text-xs py-1.5 text-zinc-600">
                                            {a.source === "purchase_order" ? `PO ${a.poNumber ?? ""}`.trim() : "Work package"}
                                          </TableCell>
                                          <TableCell className="text-xs py-1.5 text-right font-medium tabular-nums">
                                            {formatQty(a.quantity)}
                                          </TableCell>
                                          <TableCell className="text-xs py-1.5">
                                            {a.source === "purchase_order" && !a.wpId && a.poLineId ? (
                                              <PoWorkPackagePicker
                                                projectId={a.projectId}
                                                lineId={a.poLineId}
                                                wbsItemId={a.wbsItemId}
                                                onSaved={refreshAllocations}
                                              />
                                            ) : a.source !== "purchase_order" ? (
                                              <MoveUpControl
                                                allocationId={a.allocationId}
                                                level={assignmentLevel(a)}
                                                onSaved={refreshAllocations}
                                              />
                                            ) : (
                                              <span className="text-[11px] text-zinc-400">On a work package</span>
                                            )}
                                          </TableCell>
                                        </TableRow>
                                      ))}
                                    </TableBody>
                                  </Table>
                                </div>
                              </TableCell>
                            </TableRow>
                          )}
                        </Fragment>
                      );
                    })}
                  </TableBody>
                </Table>
                {materials.length === 0 && (
                  <p className="text-sm text-zinc-500 p-4 text-center">
                    {filtersActive && materialsAll.length > 0
                      ? "No materials match the current filters."
                      : "No materials in master."}
                  </p>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={!!poModalMaterial} onOpenChange={(open) => !open && setPoModalMaterial(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col p-0 gap-0">
          <DialogHeader className="px-6 pt-6 pb-2 pr-14">
            <DialogTitle className="text-base">Purchase orders</DialogTitle>
            {poModalMaterial && (
              <p className="text-xs text-zinc-500 font-normal pt-1">
                <span className="font-mono text-zinc-700">{poModalMaterial.materialCode}</span>
                {" — "}
                {poModalMaterial.materialDescription}
              </p>
            )}
          </DialogHeader>
          <ScrollArea className="flex-1 max-h-[calc(85vh-8rem)] px-6 pb-6">
            {poModalMaterial?.purchaseOrders?.map((po) => (
              <div
                key={po.poId}
                className="mb-6 last:mb-0 rounded-lg border border-zinc-200 bg-white overflow-hidden"
              >
                <div className="bg-zinc-50 px-3 py-2 border-b border-zinc-200 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                  <span className="font-bold text-zinc-900">{po.poNumber}</span>
                  <span className="text-zinc-600">Date: {po.poDate}</span>
                  <span className="text-zinc-600">Vendor: {po.vendor}</span>
                </div>
                {po.remarks ? (
                  <p className="text-[11px] text-zinc-500 px-3 py-1 border-b border-zinc-100">
                    Remarks: {po.remarks}
                  </p>
                ) : null}
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="text-[10px] h-8 w-10">#</TableHead>
                      <TableHead className="text-[10px] h-8">Description</TableHead>
                      <TableHead className="text-[10px] h-8 text-right">Qty</TableHead>
                      <TableHead className="text-[10px] h-8">UOM</TableHead>
                      <TableHead className="text-[10px] h-8 text-right">Unit</TableHead>
                      <TableHead className="text-[10px] h-8 text-right">Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {po.lines.map((line) => (
                      <TableRow key={line.id}>
                        <TableCell className="text-xs py-1.5 tabular-nums">{line.lineNumber}</TableCell>
                        <TableCell className="text-xs py-1.5 text-zinc-700 max-w-[200px]">
                          {line.itemDescription}
                        </TableCell>
                        <TableCell className="text-xs py-1.5 text-right tabular-nums">{line.quantity}</TableCell>
                        <TableCell className="text-xs py-1.5">{line.unitOfMeasure}</TableCell>
                        <TableCell className="text-xs py-1.5 text-right tabular-nums">{line.unitPrice}</TableCell>
                        <TableCell className="text-xs py-1.5 text-right font-medium tabular-nums">
                          {line.totalPrice}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {po.lines.some((l) => l.projectId != null || l.wpId != null) ? (
                  <div className="px-3 py-2 bg-zinc-50/80 border-t border-zinc-100 text-[10px] text-zinc-600 space-y-1">
                    <p className="font-semibold text-zinc-700 uppercase tracking-wide">Project / WP on line</p>
                    {po.lines
                      .filter((line) => line.projectId != null || line.wpId != null)
                      .map((line) => (
                        <div key={`meta-${line.id}`} className="flex flex-wrap gap-x-3 gap-y-0.5">
                          <span className="text-zinc-500">Line {line.lineNumber}:</span>
                          {line.projectId != null && (
                            <span>
                              Project: {projectNameById.get(line.projectId) ?? `#${line.projectId}`}
                            </span>
                          )}
                          {line.wpId != null && <span>WP id: {line.wpId}</span>}
                        </div>
                      ))}
                  </div>
                ) : null}
              </div>
            ))}
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </div>
  );
}
