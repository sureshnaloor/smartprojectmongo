import { useState, useEffect, useRef, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useToast } from "@/hooks/use-toast";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useLocation } from "wouter";
import {
  EMPTY_PROCUREMENT_SCOPE_FILTER,
  orderMatchesProcurementFilter,
  type ProcurementScopeFilter,
} from "@/components/procurement/procurement-filter-logic";
import { ProcurementScopeFilters } from "@/components/procurement/procurement-scope-filters";
import { PrFormSectionNav, type PrFormSectionKey } from "@/components/procurement/pr-form-section-nav";
import { resolvePoLineItemCode } from "@/components/procurement/procurement-line-resolver";
import {
  buildProcurementTaxonomies,
  taxonomyGroups,
  taxonomyTypes,
} from "@/components/procurement/procurement-taxonomy";
import type { ProcurementScopeKind } from "@/components/procurement/procurement-scope-filters";
import { PreferredVendorsSelect } from "@/components/procurement/preferred-vendors-select";

interface PurchaseRequisition {
  id: number;
  prNumber: string;
  prDate: string;
  requisitionType: "material" | "service" | "rental_equipment" | "tools";
  requestedBy: string | null;
  remarks: string | null;
  status: "open" | "closed";
  itemCount?: number;
  openItemCount?: number;
  items?: Array<{
    itemCode: string;
    itemDescription: string;
    projectId?: number | null;
    wpId?: number | null;
  }>;
}

interface Vendor {
  id: number;
  vendorCode: string;
  vendorName: string;
}

interface MaterialMaster {
  id: number;
  materialCode: string;
  materialDescription: string;
  uom: string;
  materialType?: string;
  materialGroup?: string;
  materialClass?: string;
}

interface ServiceMaster {
  id: number;
  serviceCode: string;
  serviceDescription: string;
  uom: string;
  serviceType?: string;
  serviceGroup?: string;
}

interface RentalEquipmentMaster {
  id: number;
  equipmentNumber: string;
  equipmentName: string;
  equipmentType: string;
  vendorId?: number;
}

interface ToolMasterItem {
  id: number;
  toolNumber: string;
  name: string;
  toolType: string;
}

interface ProjectSummary {
  id: number;
  name: string;
  projectVersion?: string | null;
}

interface WorkPackageSummary {
  id: number;
  projectId: number;
  code: string;
  name: string;
}

interface RequisitionItemInput {
  itemCode: string;
  itemDescription: string;
  quantity: string;
  requiredDate: string;
  longDescription: string;
  remarks: string;
  preferredVendorCodes: string[];
  projectId: string;
  wpId: string;
}

interface PurchaseRequisitionsPageProps {
  requisitionType?: "material" | "service" | "rental_equipment" | "tools";
  pageTitle?: string;
  listTitle?: string;
  emptyHint?: string;
}

function resolveRequisitionType(
  location: string,
  override?: PurchaseRequisitionsPageProps["requisitionType"]
): "material" | "service" | "rental_equipment" | "tools" {
  if (override) return override;
  if (location.startsWith("/service-master")) return "service";
  if (
    location.startsWith("/equipment-master/rental-pr") ||
    location.startsWith("/equipment-master/purchase-requisitions")
  ) {
    return "rental_equipment";
  }
  if (
    location.startsWith("/tool-master/purchase-requisitions") ||
    location.startsWith("/tool-master/rental-pr")
  ) {
    return "tools";
  }
  return "material";
}

export default function PurchaseRequisitionsPage({
  requisitionType: requisitionTypeProp,
  pageTitle,
  listTitle,
  emptyHint,
}: PurchaseRequisitionsPageProps = {}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [location] = useLocation();

  const requisitionType = resolveRequisitionType(location, requisitionTypeProp);

  const [header, setHeader] = useState({
    prNumber: "",
    prDate: new Date().toISOString().split("T")[0],
    requestedBy: "",
    remarks: "",
  });

  const [items, setItems] = useState<RequisitionItemInput[]>([
    {
      itemCode: "",
      itemDescription: "",
      quantity: "",
      requiredDate: "",
      longDescription: "",
      remarks: "",
      preferredVendorCodes: [],
      projectId: "",
      wpId: "",
    },
  ]);

  const [selectedPrId, setSelectedPrId] = useState<number | null>(null);
  const [scopeFilter, setScopeFilter] = useState<ProcurementScopeFilter>(
    EMPTY_PROCUREMENT_SCOPE_FILTER
  );
  const [prFormSection, setPrFormSection] = useState<PrFormSectionKey>("header");
  const [filterWpOptions, setFilterWpOptions] = useState<WorkPackageSummary[]>([]);

  const { data: requisitions = [], isLoading } = useQuery<PurchaseRequisition[]>({
    queryKey: ["/api/purchase-requisitions", requisitionType],
    queryFn: async () => {
      const res = await fetch(
        `/api/purchase-requisitions?requisitionType=${encodeURIComponent(requisitionType)}`
      );
      if (!res.ok) throw new Error("Failed to load requisitions");
      return res.json();
    },
  });

  const { data: vendors = [] } = useQuery<Vendor[]>({
    queryKey: ["/api/vendor-masters"],
    queryFn: async () => {
      const res = await fetch("/api/vendor-masters");
      if (!res.ok) throw new Error("Failed to load vendors");
      return res.json();
    },
  });

  const { data: materials = [] } = useQuery<MaterialMaster[]>({
    queryKey: ["/api/material-masters"],
    queryFn: async () => {
      const res = await fetch("/api/material-masters");
      if (!res.ok) throw new Error("Failed to load materials");
      return res.json();
    },
    enabled: requisitionType === "material",
  });

  const { data: services = [] } = useQuery<ServiceMaster[]>({
    queryKey: ["/api/service-masters"],
    queryFn: async () => {
      const res = await fetch("/api/service-masters");
      if (!res.ok) throw new Error("Failed to load services");
      return res.json();
    },
    enabled: requisitionType === "service",
  });

  const { data: rentalEquipment = [] } = useQuery<RentalEquipmentMaster[]>({
    queryKey: ["/api/rental-equipment"],
    queryFn: async () => {
      const res = await fetch("/api/rental-equipment");
      if (!res.ok) throw new Error("Failed to load rental equipment");
      return res.json();
    },
    enabled: requisitionType === "rental_equipment",
  });

  const { data: toolMasters = [] } = useQuery<ToolMasterItem[]>({
    queryKey: ["/api/tool-masters"],
    queryFn: async () => {
      const res = await fetch("/api/tool-masters");
      if (!res.ok) throw new Error("Failed to load tools");
      return res.json();
    },
    enabled: requisitionType === "tools",
  });

  const { data: projects = [] } = useQuery<ProjectSummary[]>({
    queryKey: ["/api/projects"],
    queryFn: async () => {
      const res = await fetch("/api/projects");
      if (!res.ok) throw new Error("Failed to load projects");
      return res.json();
    },
  });

  const [workPackagesByProject, setWorkPackagesByProject] = useState<
    Record<number, WorkPackageSummary[]>
  >({});

  const loadWorkPackagesForProject = async (projectId: number) => {
    if (!projectId || workPackagesByProject[projectId]) return;
    const res = await fetch(`/api/projects/${projectId}/work-packages`);
    if (!res.ok) {
      toast({ title: "Could not load work packages", variant: "destructive" });
      return;
    }
    const data = (await res.json()) as WorkPackageSummary[];
    setWorkPackagesByProject((prev) => ({ ...prev, [projectId]: data }));
  };

  const { data: selectedPrDetail, isLoading: loadingDetail } = useQuery<{
    requisition: PurchaseRequisition;
    items: Array<{
      id: number;
      lineNumber: number;
      itemCode: string;
      itemDescription: string;
      quantity: string;
      requiredDate: string | null;
      longDescription: string | null;
      remarks: string | null;
      preferredVendorCodes: string[];
      projectId: number | null;
      wpId: number | null;
      status: string;
    }>;
  } | null>({
    queryKey: ["/api/purchase-requisitions", selectedPrId],
    queryFn: async () => {
      if (!selectedPrId) return null;
      const res = await fetch(`/api/purchase-requisitions/${selectedPrId}`);
      if (!res.ok) throw new Error("Failed to load PR");
      return res.json();
    },
    enabled: !!selectedPrId,
  });

  const isEditMode = !!selectedPrId && !!selectedPrDetail;
  const canEdit = selectedPrId && selectedPrDetail?.requisition.status === "open";

  const masters =
    requisitionType === "material"
      ? materials
      : requisitionType === "service"
        ? services
        : requisitionType === "rental_equipment"
          ? rentalEquipment
          : toolMasters;

  const procurementScopeKind: ProcurementScopeKind = requisitionType;

  const taxonomies = useMemo(
    () =>
      buildProcurementTaxonomies(requisitionType, {
        materials,
        services,
        rentalEquipment,
        tools: toolMasters,
      }),
    [requisitionType, materials, services, rentalEquipment, toolMasters]
  );

  const taxonomyTypesList = useMemo(() => taxonomyTypes(taxonomies), [taxonomies]);
  const taxonomyGroupsList = useMemo(
    () => taxonomyGroups(taxonomies, scopeFilter.materialType),
    [taxonomies, scopeFilter.materialType]
  );

  const filteredRequisitions = useMemo(() => {
    return requisitions.filter((pr) =>
      orderMatchesProcurementFilter(pr.items ?? [], scopeFilter, taxonomies, {
        materialClassFilter: requisitionType === "material",
      })
    );
  }, [requisitions, scopeFilter, taxonomies, requisitionType]);

  const resolvePrItemCode = (item: RequisitionItemInput) =>
    resolvePoLineItemCode(
      { itemType: requisitionType, itemCode: item.itemCode, itemDescription: item.itemDescription },
      {
        materials,
        services,
        rentalEquipment,
        tools: toolMasters,
      }
    );

  useEffect(() => {
    setItems((prev) => {
      let changed = false;
      const next = prev.map((item) => {
        if ((item.itemCode ?? "").trim()) return item;
        const resolved = resolvePrItemCode(item);
        if (!resolved) return item;
        changed = true;
        return { ...item, itemCode: resolved };
      });
      return changed ? next : prev;
    });
  }, [materials, services, rentalEquipment, toolMasters, requisitionType]);

  useEffect(() => {
    if (scopeFilter.projectId === "all") {
      setFilterWpOptions([]);
      return;
    }
    const pid = Number(scopeFilter.projectId);
    if (workPackagesByProject[pid]) {
      setFilterWpOptions(workPackagesByProject[pid]);
      return;
    }
    void loadWorkPackagesForProject(pid);
  }, [scopeFilter.projectId, workPackagesByProject]);

  const startNewPr = () => {
    setSelectedPrId(null);
    setHeader({
      prNumber: "",
      prDate: new Date().toISOString().split("T")[0],
      requestedBy: "",
      remarks: "",
    });
    setItems([
      {
        itemCode: "",
        itemDescription: "",
        quantity: "",
        requiredDate: "",
        longDescription: "",
        remarks: "",
        preferredVendorCodes: [],
        projectId: "",
        wpId: "",
      },
    ]);
    setPrFormSection("header");
  };

  const lastSyncedPrIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (!selectedPrId || !selectedPrDetail || loadingDetail) return;
    if (lastSyncedPrIdRef.current === selectedPrId) return;
    lastSyncedPrIdRef.current = selectedPrId;
    const pr = selectedPrDetail.requisition;
    const its = selectedPrDetail.items;
    setHeader({
      prNumber: pr.prNumber,
      prDate: pr.prDate ? new Date(pr.prDate).toISOString().split("T")[0] : "",
      requestedBy: pr.requestedBy ?? "",
      remarks: pr.remarks ?? "",
    });
    setItems(
      its.length > 0
        ? its.map((i) => {
            const row = {
            itemCode: i.itemCode ?? "",
            itemDescription: i.itemDescription ?? "",
            quantity: String(i.quantity ?? ""),
            requiredDate: i.requiredDate ?? "",
            longDescription: i.longDescription ?? "",
            remarks: i.remarks ?? "",
            preferredVendorCodes: i.preferredVendorCodes ?? [],
            projectId: i.projectId != null ? String(i.projectId) : "",
            wpId: i.wpId != null ? String(i.wpId) : "",
            };
            row.itemCode =
              resolvePoLineItemCode(
                {
                  itemType: requisitionType,
                  itemCode: row.itemCode,
                  itemDescription: row.itemDescription,
                },
                { materials, services, rentalEquipment, tools: toolMasters }
              ) || row.itemCode;
            return row;
          })
        : [
            {
              itemCode: "",
              itemDescription: "",
              quantity: "",
              requiredDate: "",
              longDescription: "",
              remarks: "",
              preferredVendorCodes: [],
              projectId: "",
              wpId: "",
            },
          ]
    );
    for (const i of its) {
      if (i.projectId) loadWorkPackagesForProject(i.projectId);
    }
  }, [selectedPrId, selectedPrDetail, loadingDetail]);

  useEffect(() => {
    if (!selectedPrId) lastSyncedPrIdRef.current = null;
  }, [selectedPrId]);

  const updateItem = (index: number, patch: Partial<RequisitionItemInput>) => {
    setItems((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], ...patch };
      return next;
    });
  };

  const vendorById = new Map(vendors.map((v) => [v.id, v]));

  const onRentalEquipmentCodeChange = (index: number, code: string) => {
    const eq = rentalEquipment.find(
      (e) => e.equipmentNumber.toLowerCase() === code.toLowerCase()
    );
    const vendor = eq?.vendorId != null ? vendorById.get(eq.vendorId) : undefined;
    updateItem(index, {
      itemCode: code,
      itemDescription: eq?.equipmentName ?? "",
      preferredVendorCodes: vendor ? [vendor.vendorCode] : [],
    });
  };

  const onItemCodeChange = (index: number, code: string) => {
    if (requisitionType === "material") {
      const mat = materials.find(
        (m) => m.materialCode.toLowerCase() === code.toLowerCase()
      );
      updateItem(index, {
        itemCode: code,
        itemDescription: mat?.materialDescription ?? "",
      });
    } else if (requisitionType === "service") {
      const svc = services.find(
        (s) => s.serviceCode.toLowerCase() === code.toLowerCase()
      );
      updateItem(index, {
        itemCode: code,
        itemDescription: svc?.serviceDescription ?? "",
      });
    } else if (requisitionType === "rental_equipment") {
      onRentalEquipmentCodeChange(index, code);
    } else {
      const tool = toolMasters.find(
        (t) => t.toolNumber.toLowerCase() === code.toLowerCase()
      );
      updateItem(index, {
        itemCode: code,
        itemDescription: tool?.name ?? "",
      });
    }
  };

  const addEmptyItemRow = () => {
    setItems((prev) => [
      ...prev,
      {
        itemCode: "",
        itemDescription: "",
        quantity: "",
        requiredDate: "",
        longDescription: "",
        remarks: "",
        preferredVendorCodes: [],
        projectId: "",
        wpId: "",
      },
    ]);
  };

  const removeItemRow = (index: number) => {
    setItems((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== index)));
  };

  const buildPayloadItems = () =>
    items
      .filter((i) => i.itemCode && i.quantity)
      .map((i, index) => ({
        lineNumber: index + 1,
        itemCode: resolvePrItemCode(i) || i.itemCode,
        itemDescription: i.itemDescription,
        quantity: Number(i.quantity),
        requiredDate: i.requiredDate || undefined,
        longDescription: i.longDescription?.slice(0, 400) || undefined,
        remarks: i.remarks || undefined,
        preferredVendorCodes: i.preferredVendorCodes,
        projectId: i.projectId ? Number(i.projectId) : undefined,
        wpId: i.wpId ? Number(i.wpId) : undefined,
      }));

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!header.prNumber || !header.prDate) {
        throw new Error("PR number and date are required.");
      }
      const body = {
        prNumber: header.prNumber,
        prDate: header.prDate,
        requisitionType,
        requestedBy: header.requestedBy || null,
        remarks: header.remarks || null,
        items: buildPayloadItems(),
      };
      const res = await apiRequest("POST", "/api/purchase-requisitions", body);
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.message || "Failed to create requisition");
      }
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Purchase requisition created" });
      startNewPr();
      queryClient.invalidateQueries({ queryKey: ["/api/purchase-requisitions"] });
    },
    onError: (error: Error) => {
      toast({ title: "Could not save requisition", description: error.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (prId: number) => {
      const res = await apiRequest("DELETE", `/api/purchase-requisitions/${prId}`);
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.message || "Failed to delete requisition");
      }
    },
    onSuccess: () => {
      toast({ title: "Purchase requisition deleted" });
      startNewPr();
      queryClient.invalidateQueries({ queryKey: ["/api/purchase-requisitions"] });
    },
    onError: (error: Error) => {
      toast({ title: "Could not delete requisition", description: error.message, variant: "destructive" });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async () => {
      if (!selectedPrId) throw new Error("No requisition selected");
      const body = {
        prNumber: header.prNumber,
        prDate: header.prDate,
        requestedBy: header.requestedBy || null,
        remarks: header.remarks || null,
        items: buildPayloadItems(),
      };
      const res = await apiRequest("PATCH", `/api/purchase-requisitions/${selectedPrId}`, body);
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.message || "Failed to update requisition");
      }
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Purchase requisition updated" });
      queryClient.invalidateQueries({ queryKey: ["/api/purchase-requisitions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/purchase-requisitions", selectedPrId] });
    },
    onError: (error: Error) => {
      toast({ title: "Could not update requisition", description: error.message, variant: "destructive" });
    },
  });

  const prLineSelect =
    "h-8 w-full min-w-0 rounded-md border border-input bg-background px-2 text-xs";
  const prLineInput = "h-8 text-xs px-2";

  const codeLabel =
    requisitionType === "material"
      ? "Material Code"
      : requisitionType === "service"
        ? "Service Code"
        : requisitionType === "rental_equipment"
          ? "Rental Equipment Number"
          : "Tool Number";

  const heading =
    pageTitle ??
    (requisitionType === "material"
      ? "Material Purchase Requisitions"
      : requisitionType === "service"
        ? "Service Purchase Requisitions"
        : requisitionType === "rental_equipment"
          ? "Rental Equipment Purchase Requisitions"
          : "Tool Purchase Requisitions");

  const listHeading = listTitle ?? heading;

  const emptyMessage =
    emptyHint ??
    (requisitionType === "rental_equipment"
      ? "No rental equipment requisitions yet. Add rental equipment in the master first, then create a PR."
      : requisitionType === "tools"
        ? "No tool requisitions yet. Add tools in Tool Master first, then create a PR."
        : "No requisitions yet.");

  return (
    <div className="flex flex-col gap-4 p-6 h-full min-h-0">
      <Card className="w-full flex-shrink-0">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-lg font-extrabold tracking-tight text-zinc-900">
            {listHeading}
          </CardTitle>
          <Button variant="outline" size="sm" onClick={startNewPr}>
            <Plus className="h-4 w-4 mr-1" />
            New PR
          </Button>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-sm text-zinc-500">Loading requisitions…</div>
          ) : requisitions.length === 0 ? (
            <div className="text-sm text-zinc-500">{emptyMessage}</div>
          ) : (
            <>
              <ProcurementScopeFilters
                scopeKind={procurementScopeKind}
                value={scopeFilter}
                onChange={setScopeFilter}
                taxonomies={taxonomies}
                taxonomyTypes={taxonomyTypesList}
                taxonomyGroups={taxonomyGroupsList}
                projects={projects}
                workPackages={filterWpOptions}
                onProjectChange={(projectId) => {
                  if (projectId !== "all") void loadWorkPackagesForProject(Number(projectId));
                }}
              />
            <ScrollArea className="h-48 pr-2 mt-3">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>PR Number</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Requested By</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Open Lines</TableHead>
                    <TableHead className="w-[88px]" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRequisitions.map((pr) => (
                    <TableRow
                      key={pr.id}
                      className={selectedPrId === pr.id ? "bg-sky-50" : "hover:bg-zinc-50"}
                    >
                      <TableCell
                        className="font-semibold cursor-pointer"
                        onClick={() => setSelectedPrId(pr.id)}
                      >
                        {pr.prNumber}
                      </TableCell>
                      <TableCell className="cursor-pointer" onClick={() => setSelectedPrId(pr.id)}>
                        {pr.prDate ? new Date(pr.prDate).toLocaleDateString() : ""}
                      </TableCell>
                      <TableCell className="cursor-pointer" onClick={() => setSelectedPrId(pr.id)}>
                        {pr.requestedBy || "—"}
                      </TableCell>
                      <TableCell className="cursor-pointer" onClick={() => setSelectedPrId(pr.id)}>
                        <span
                          className={
                            pr.status === "open"
                              ? "text-emerald-700 font-medium"
                              : "text-zinc-500"
                          }
                        >
                          {pr.status}
                        </span>
                      </TableCell>
                      <TableCell className="cursor-pointer" onClick={() => setSelectedPrId(pr.id)}>
                        {pr.openItemCount ?? 0} / {pr.itemCount ?? 0}
                      </TableCell>
                      <TableCell>
                        <div className="flex gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0"
                            disabled={pr.status !== "open"}
                            onClick={() => setSelectedPrId(pr.id)}
                            title="Edit PR"
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0 text-red-500"
                            disabled={pr.status !== "open" || deleteMutation.isPending}
                            onClick={() => {
                              if (window.confirm(`Delete PR ${pr.prNumber}?`)) {
                                deleteMutation.mutate(pr.id);
                              }
                            }}
                            title="Delete PR"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ScrollArea>
            {filteredRequisitions.length === 0 && requisitions.length > 0 && (
                <p className="mt-2 text-xs text-zinc-500">No PRs match the current scope filters.</p>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Card className="w-full flex-1">
        <CardHeader>
          <CardTitle className="text-lg font-extrabold tracking-tight text-emerald-900">
            {isEditMode ? `Edit ${heading}` : `New ${heading}`}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6 text-sm [&_label]:text-xs [&_label]:font-medium">
          <PrFormSectionNav active={prFormSection} onChange={setPrFormSection} />

          {prFormSection === "header" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="prNumber">PR Number</Label>
              <Input
                id="prNumber"
                value={header.prNumber}
                onChange={(e) => setHeader((h) => ({ ...h, prNumber: e.target.value }))}
                placeholder="PR-2026-001"
              />
            </div>
            <div>
              <Label htmlFor="prDate">PR Date</Label>
              <Input
                id="prDate"
                type="date"
                value={header.prDate}
                onChange={(e) => setHeader((h) => ({ ...h, prDate: e.target.value }))}
              />
            </div>
            <div>
              <Label htmlFor="requestedBy">Requested By</Label>
              <Input
                id="requestedBy"
                value={header.requestedBy}
                onChange={(e) => setHeader((h) => ({ ...h, requestedBy: e.target.value }))}
                placeholder="Name or department"
              />
            </div>
            <div className="md:col-span-2">
              <Label htmlFor="remarks">Remarks</Label>
              <Textarea
                id="remarks"
                value={header.remarks}
                onChange={(e) => setHeader((h) => ({ ...h, remarks: e.target.value }))}
                placeholder="Optional header remarks"
                rows={2}
              />
            </div>
          </div>
          )}

          {prFormSection === "lines" && (
          <>
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-zinc-800">Line Items</p>
            <Button type="button" variant="outline" size="sm" onClick={addEmptyItemRow}>
              + Add Row
            </Button>
          </div>


          <div className="overflow-x-auto overflow-y-auto max-h-[min(32rem,65vh)] rounded-md border border-zinc-200 bg-white">
            <Table className="min-w-[1000px] w-max text-xs">
              <TableHeader>
                <TableRow className="hover:bg-transparent border-b border-zinc-200">
                  <TableHead className="w-9 px-1.5 py-1.5 text-[10px] font-semibold uppercase text-zinc-500">#</TableHead>
                  <TableHead className="min-w-[7.5rem] px-1.5 py-1.5 text-[10px] font-semibold uppercase text-zinc-500">{codeLabel}</TableHead>
                  <TableHead className="min-w-[11rem] px-1.5 py-1.5 text-[10px] font-semibold uppercase text-zinc-500">Description</TableHead>
                  <TableHead className="min-w-[4.5rem] px-1.5 py-1.5 text-[10px] font-semibold uppercase text-zinc-500 text-right">Qty</TableHead>
                  <TableHead className="min-w-[8.5rem] px-1.5 py-1.5 text-[10px] font-semibold uppercase text-zinc-500">Required</TableHead>
                  <TableHead className="min-w-[12rem] px-1.5 py-1.5 text-[10px] font-semibold uppercase text-zinc-500">Specification</TableHead>
                  <TableHead className="min-w-[8rem] px-1.5 py-1.5 text-[10px] font-semibold uppercase text-zinc-500">Remarks</TableHead>
                  <TableHead className="min-w-[10rem] px-1.5 py-1.5 text-[10px] font-semibold uppercase text-zinc-500">Vendors</TableHead>
                  <TableHead className="min-w-[9rem] px-1.5 py-1.5 text-[10px] font-semibold uppercase text-zinc-500">Project</TableHead>
                  <TableHead className="min-w-[8rem] px-1.5 py-1.5 text-[10px] font-semibold uppercase text-zinc-500">Work pkg</TableHead>
                  <TableHead className="w-9 px-1 py-1.5" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item, idx) => {
                  const codeValue = resolvePrItemCode(item) || item.itemCode;
                  return (
                    <TableRow key={idx} className="align-top hover:bg-zinc-50/80">
                      <TableCell className="px-1.5 py-1.5 text-[11px] text-zinc-500">{idx + 1}</TableCell>
                      <TableCell className="px-1.5 py-1.5">
                        <select
                          className={prLineSelect + " min-w-[7.5rem] font-mono"}
                          value={codeValue}
                          onChange={(e) => onItemCodeChange(idx, e.target.value)}
                        >
                          <option value="">—</option>
                          {requisitionType === "material" &&
                            codeValue &&
                            !materials.some((m) => m.materialCode === codeValue) && (
                              <option value={codeValue}>{codeValue}</option>
                            )}
                          {requisitionType === "material" &&
                            materials.map((m) => (
                              <option key={m.id} value={m.materialCode}>
                                {m.materialCode}
                              </option>
                            ))}
                          {requisitionType === "service" &&
                            services.map((s) => (
                              <option key={s.id} value={s.serviceCode}>
                                {s.serviceCode}
                              </option>
                            ))}
                          {requisitionType === "rental_equipment" &&
                            rentalEquipment.map((e) => (
                              <option key={e.id} value={e.equipmentNumber}>
                                {e.equipmentNumber}
                              </option>
                            ))}
                          {requisitionType === "tools" &&
                            toolMasters.map((t) => (
                              <option key={t.id} value={t.toolNumber}>
                                {t.toolNumber}
                              </option>
                            ))}
                        </select>
                      </TableCell>
                      <TableCell className="px-1.5 py-1.5">
                        <Input readOnly className={prLineInput + " min-w-[11rem] bg-zinc-50"} value={item.itemDescription} />
                      </TableCell>
                      <TableCell className="px-1.5 py-1.5">
                        <Input
                          value={item.quantity}
                          onChange={(e) => updateItem(idx, { quantity: e.target.value })}
                          className={prLineInput + " w-[4.5rem] text-right"}
                        />
                      </TableCell>
                      <TableCell className="px-1.5 py-1.5">
                        <Input
                          type="date"
                          value={item.requiredDate}
                          onChange={(e) => updateItem(idx, { requiredDate: e.target.value })}
                          className={prLineInput + " w-[8.5rem]"}
                        />
                      </TableCell>
                      <TableCell className="px-1.5 py-1.5">
                        <Textarea
                          value={item.longDescription}
                          onChange={(e) =>
                            updateItem(idx, { longDescription: e.target.value.slice(0, 400) })
                          }
                          maxLength={400}
                          rows={2}
                          className="min-w-[12rem] text-xs leading-snug resize-y min-h-[2.25rem]"
                        />
                      </TableCell>
                      <TableCell className="px-1.5 py-1.5">
                        <Input
                          value={item.remarks}
                          onChange={(e) => updateItem(idx, { remarks: e.target.value })}
                          className={prLineInput + " min-w-[8rem]"}
                        />
                      </TableCell>
                      <TableCell className="px-1.5 py-1.5">
                        <PreferredVendorsSelect
                          vendors={vendors}
                          value={item.preferredVendorCodes}
                          onChange={(codes) =>
                            updateItem(idx, { preferredVendorCodes: codes })
                          }
                        />
                      </TableCell>
                      <TableCell className="px-1.5 py-1.5">
                        <select
                          className={prLineSelect + " min-w-[9rem]"}
                          value={item.projectId}
                          onChange={(e) => {
                            const val = e.target.value;
                            updateItem(idx, { projectId: val, wpId: "" });
                            if (val) void loadWorkPackagesForProject(Number(val));
                          }}
                        >
                          <option value="">—</option>
                          {projects.filter((p) => (p.projectVersion || "execution") === "execution" || String(p.id) === String(item.projectId ?? "")).map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </TableCell>
                      <TableCell className="px-1.5 py-1.5">
                        {item.projectId ? (
                          <select
                            className={prLineSelect + " min-w-[8rem]"}
                            value={item.wpId}
                            onChange={(e) => updateItem(idx, { wpId: e.target.value })}
                          >
                            <option value="">—</option>
                            {(workPackagesByProject[Number(item.projectId)] ?? []).map((wp) => (
                              <option key={wp.id} value={wp.id}>
                                {wp.code}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-zinc-300">—</span>
                        )}
                      </TableCell>
                      <TableCell className="px-1 py-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0 text-zinc-400 hover:text-red-600"
                          disabled={items.length <= 1}
                          onClick={() => removeItemRow(idx)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          </>
          )}

          <div className="flex justify-end">
            <Button
              onClick={() =>
                isEditMode && canEdit ? updateMutation.mutate() : createMutation.mutate()
              }
              disabled={
                createMutation.isPending ||
                updateMutation.isPending ||
                (isEditMode && !canEdit)
              }
            >
              {updateMutation.isPending
                ? "Updating..."
                : createMutation.isPending
                  ? "Saving..."
                  : isEditMode
                    ? "Update Requisition"
                    : "Save Requisition"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
