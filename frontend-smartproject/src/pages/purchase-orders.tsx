import { Fragment, useState, useEffect, useRef, useMemo } from "react";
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
import { Monitor, Pencil, Plus, Printer, Trash2 } from "lucide-react";
import { useLocation } from "wouter";
import {
  PurchaseOrderViewDialog,
  type PoViewMode,
} from "@/components/purchase-order-view";
import { RESOURCE_HOURLY_UOM, isHourlyPoItemType } from "@/lib/resource-uom";
import {
  EMPTY_PROCUREMENT_SCOPE_FILTER,
  orderMatchesProcurementFilter,
  type ProcurementScopeFilter,
} from "@/components/procurement/procurement-filter-logic";
import { ProcurementScopeFilters } from "@/components/procurement/procurement-scope-filters";
import { PoFormSectionNav, type PoFormSectionKey } from "@/components/procurement/po-form-section-nav";
import { VendorDetailCard } from "@/components/procurement/vendor-detail-card";
import { resolvePoLineItemCode } from "@/components/procurement/procurement-line-resolver";
import {
  buildProcurementTaxonomies,
  taxonomyGroups,
  taxonomyTypes,
} from "@/components/procurement/procurement-taxonomy";
import type { ProcurementScopeKind } from "@/components/procurement/procurement-scope-filters";

interface PurchaseOrder {
  id: number;
  poNumber: string;
  poDate: string;
  vendor: string;
  remarks: string | null;
  prId?: number | null;
  deliveryTerms?: string | null;
  incoterms?: string | null;
  paymentTerms?: string | null;
  paymentMode?: string | null;
  vendorCode?: string | null;
  deliveryMode?: string | null;
  isDelivered?: boolean;
  items?: Array<{
    itemType: string;
    itemCode?: string | null;
    itemDescription: string;
    projectId?: number | null;
    wpId?: number | null;
  }>;
}

interface PurchaseOrderAttachment {
  id: number;
  poId: number;
  fileName: string;
  originalName: string;
  displayName?: string | null;
  description?: string | null;
}

interface PrSearchResult {
  id: number;
  prNumber: string;
  prDate: string;
  remarks: string | null;
  items: Array<{
    id: number;
    itemCode: string;
    itemDescription: string;
    quantity: string;
    requiredDate: string | null;
    longDescription: string | null;
    projectId: number | null;
    wpId: number | null;
    preferredVendorCodes: string[];
  }>;
}

interface Vendor {
  id: number;
  vendorCode: string;
  vendorName: string;
  vendorAddress?: string;
  vendorDistrict?: string | null;
  vendorCity?: string;
  vendorCountry?: string;
  vendorZipCode?: string;
  vendorPoBox?: string | null;
  vendorTaxNumber?: string | null;
  vendorCommercialRegistrationNumber?: string | null;
  vendorEmail?: string;
  vendorTelephone?: string;
  vendorFax?: string | null;
  remarks?: string | null;
}

interface MaterialMaster {
  id: number;
  materialCode: string;
  materialDescription: string;
  uom: string;
  baseRate: string | number;
  materialType?: string;
  materialGroup?: string;
  materialClass?: string;
}

interface ServiceMaster {
  id: number;
  serviceCode: string;
  serviceDescription: string;
  uom: string;
  baseRate: string | number;
  serviceType?: string;
  serviceGroup?: string;
}

interface RentalEquipmentMaster {
  id: number;
  equipmentNumber: string;
  equipmentName: string;
  equipmentType?: string;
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

interface Uom {
  id: number;
  name: string;
  description?: string | null;
}

interface ResourceMaster {
  id: number;
  name: string;
  description?: string | null;
  type: string;
  unitOfMeasure: string;
  unitRate: string | number;
}

interface PurchaseOrderItemInput {
  itemType: "material" | "service" | "rental_equipment" | "rental_employee" | "tools" | "";
  itemCode?: string;
  itemDescription: string;
  quantity: string;
  unitOfMeasure: string;
  unitPrice: string;
  totalPrice?: string;
  estimatedDeliveryDate?: string;
  actualDeliveryDate?: string;
  projectId?: string;
  wpId?: string;
  longDescription?: string;
  prItemId?: number;
  serviceStartDate?: string;
  serviceEndDate?: string;
  hireMonths?: string;
  headcount?: string;
  rentalDisplayName?: string;
}

export default function PurchaseOrdersPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [location] = useLocation();

  let filterItemType: "material" | "service" | "rental_equipment" | "rental_employee" | "tools" | null = null;
  if (location.startsWith("/material-master")) {
    filterItemType = "material";
  } else if (location.startsWith("/service-master")) {
    filterItemType = "service";
  } else if (location.startsWith("/equipment-master/rental-po")) {
    filterItemType = "rental_equipment";
  } else if (location.startsWith("/employee-master/rental-po")) {
    filterItemType = "rental_employee";
  } else if (location.startsWith("/tool-master/purchase-orders")) {
    filterItemType = "tools";
  }

  const [creationMode, setCreationMode] = useState<"manual" | "from_pr">("manual");
  const [prSearch, setPrSearch] = useState("");
  const [selectedPrId, setSelectedPrId] = useState<number | null>(null);

  const [header, setHeader] = useState({
    poNumber: "",
    poDate: new Date().toISOString().split("T")[0],
    vendor: "",
    vendorCode: "",
    remarks: "",
    deliveryTerms: "",
    deliveryMode: "",
    incoterms: "",
    paymentTerms: "",
    paymentMode: "",
  });

  const [scopeFilter, setScopeFilter] = useState<ProcurementScopeFilter>({
    ...EMPTY_PROCUREMENT_SCOPE_FILTER,
  });
  const [poFormSection, setPoFormSection] = useState<PoFormSectionKey>("header");
  const [filterWpOptions, setFilterWpOptions] = useState<WorkPackageSummary[]>([]);

  const defaultItemUom = (itemType: string) =>
    isHourlyPoItemType(itemType) ? RESOURCE_HOURLY_UOM : "";

  const [items, setItems] = useState<PurchaseOrderItemInput[]>([
    {
      itemType: filterItemType ?? "",
      itemDescription: "",
      quantity: "",
      unitOfMeasure: defaultItemUom(filterItemType ?? ""),
      unitPrice: "",
    },
  ]);

  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);
  const [viewState, setViewState] = useState<{
    orderId: number;
    mode: PoViewMode;
  } | null>(null);

  const { data: orders = [], isLoading } = useQuery<PurchaseOrder[]>({
    queryKey: ["/api/purchase-orders", filterItemType ?? "all"],
    queryFn: async () => {
      const url = filterItemType
        ? `/api/purchase-orders?itemType=${encodeURIComponent(filterItemType)}` 
        : "/api/purchase-orders";
      const res = await fetch(url);
      if (!res.ok) throw new Error("Failed to load purchase orders");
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
  });

  const { data: services = [] } = useQuery<ServiceMaster[]>({
    queryKey: ["/api/service-masters"],
    queryFn: async () => {
      const res = await fetch("/api/service-masters");
      if (!res.ok) throw new Error("Failed to load services");
      return res.json();
    },
  });

  const { data: rentalEquipmentMasters = [] } = useQuery<RentalEquipmentMaster[]>({
    queryKey: ["/api/rental-equipment"],
    queryFn: async () => {
      const res = await fetch("/api/rental-equipment");
      if (!res.ok) throw new Error("Failed to load rental equipment");
      return res.json();
    },
  });

  const { data: tools = [] } = useQuery<
    Array<{ id: number; toolNumber: string; name: string; toolType?: string; unitOfMeasure: string; unitRate: string }>
  >({
    queryKey: ["/api/tool-masters"],
    queryFn: async () => {
      const res = await fetch("/api/tool-masters");
      if (!res.ok) throw new Error("Failed to load tools");
      return res.json();
    },
  });

  const { data: projects = [] } = useQuery<ProjectSummary[]>({
    queryKey: ["/api/projects"],
    queryFn: async () => {
      const res = await fetch("/api/projects");
      if (!res.ok) throw new Error("Failed to load projects");
      return res.json();
    },
  });

  const { data: uoms = [] } = useQuery<Uom[]>({
    queryKey: ["/api/uoms"],
    queryFn: async () => {
      const res = await fetch("/api/uoms");
      if (!res.ok) throw new Error("Failed to load UOMs");
      return res.json();
    },
  });

  const { data: allResources = [] } = useQuery<ResourceMaster[]>({
    queryKey: ["/api/resources"],
    queryFn: async () => {
      const res = await fetch("/api/resources");
      if (!res.ok) throw new Error("Failed to load resources");
      return res.json();
    },
  });

  const rentalEquipmentResources = allResources.filter(
    (r) => (r.type || "").toLowerCase() === "rental_equipment"
  );
  const rentalManpowerResources = allResources.filter(
    (r) => (r.type || "").toLowerCase() === "manpower"
  );

  const procurementScopeKind: ProcurementScopeKind | null =
    filterItemType && filterItemType !== "rental_employee" ? filterItemType : null;

  const procurementMasters = useMemo(
    () => ({
      materials,
      services,
      rentalEquipment: rentalEquipmentMasters,
      tools,
    }),
    [materials, services, rentalEquipmentMasters, tools]
  );

  const taxonomies = useMemo(() => {
    if (!procurementScopeKind) return [];
    return buildProcurementTaxonomies(procurementScopeKind, {
      materials,
      services,
      rentalEquipment: rentalEquipmentMasters,
      tools,
    });
  }, [procurementScopeKind, materials, services, rentalEquipmentMasters, tools]);

  const taxonomyTypesList = useMemo(() => taxonomyTypes(taxonomies), [taxonomies]);
  const taxonomyGroupsList = useMemo(
    () => taxonomyGroups(taxonomies, scopeFilter.materialType),
    [taxonomies, scopeFilter.materialType]
  );

  const filteredOrders = useMemo(() => {
    if (!procurementScopeKind) return orders;
    return orders.filter((po) =>
      orderMatchesProcurementFilter(po.items ?? [], scopeFilter, taxonomies, {
        materialClassFilter: procurementScopeKind === "material",
      })
    );
  }, [orders, scopeFilter, taxonomies, procurementScopeKind]);

  useEffect(() => {
    setItems((prev) => {
      let changed = false;
      const masters = {
        materials,
        services,
        rentalEquipment: rentalEquipmentMasters,
        tools,
      };
      const next = prev.map((item) => {
        if ((item.itemCode ?? "").trim()) return item;
        const resolved = resolvePoLineItemCode(item, masters);
        if (!resolved) return item;
        changed = true;
        return { ...item, itemCode: resolved };
      });
      return changed ? next : prev;
    });
  }, [materials, services, rentalEquipmentMasters, tools]);

  const selectedVendor = useMemo(() => {
    if (header.vendorCode) {
      return vendors.find((v) => v.vendorCode === header.vendorCode) ?? null;
    }
    return vendors.find((v) => v.vendorName === header.vendor) ?? null;
  }, [vendors, header.vendor, header.vendorCode]);

  const [workPackagesByProject, setWorkPackagesByProject] = useState<
    Record<number, WorkPackageSummary[]>
  >({});

  const loadWorkPackagesForProject = async (projectId: number) => {
    if (!projectId || workPackagesByProject[projectId]) return;
    const res = await fetch(`/api/projects/${projectId}/work-packages`);
    if (!res.ok) {
      toast({
        title: "Could not load work packages",
        description: "Please try again.",
        variant: "destructive",
      });
      return;
    }
    const data = (await res.json()) as WorkPackageSummary[];
    setWorkPackagesByProject((prev) => ({ ...prev, [projectId]: data }));
  };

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

  const requisitionType =
    filterItemType === "service"
      ? "service"
      : filterItemType === "material"
        ? "material"
        : filterItemType === "rental_equipment"
          ? "rental_equipment"
          : filterItemType === "tools"
            ? "tools"
            : null;

  const { data: prSearchResults = [] } = useQuery<PrSearchResult[]>({
    queryKey: ["/api/purchase-requisitions/search", prSearch, requisitionType],
    queryFn: async () => {
      if (!requisitionType) return [];
      const res = await fetch(
        `/api/purchase-requisitions/search?q=${encodeURIComponent(prSearch)}&requisitionType=${requisitionType}`
      );
      if (!res.ok) throw new Error("Failed to search requisitions");
      return res.json();
    },
    enabled: creationMode === "from_pr" && !!requisitionType && !selectedOrderId,
  });

  const { data: attachments = [], refetch: refetchAttachments } = useQuery<PurchaseOrderAttachment[]>({
    queryKey: ["/api/purchase-orders", selectedOrderId, "attachments"],
    queryFn: async () => {
      if (!selectedOrderId) return [];
      const res = await fetch(`/api/purchase-orders/${selectedOrderId}/attachments`);
      if (!res.ok) throw new Error("Failed to load attachments");
      return res.json();
    },
    enabled: !!selectedOrderId,
  });

  const { data: selectedOrderDetail, isLoading: loadingDetail } = useQuery<{
    order: PurchaseOrder;
    items: Array<{
      id: number;
      lineNumber: number;
      itemType: string;
      itemDescription: string;
      quantity: string;
      unitOfMeasure: string;
      unitPrice: string;
      totalPrice: string;
      estimatedDeliveryDate: string | null;
      actualDeliveryDate: string | null;
      projectId: number | null;
      wpId: number | null;
      longDescription: string | null;
      prItemId: number | null;
      serviceStartDate?: string | null;
      serviceEndDate?: string | null;
      hireMonths?: number | null;
      headcount?: number | null;
      rentalDisplayName?: string | null;
    }>;
    attachments?: PurchaseOrderAttachment[];
  } | null>({
    queryKey: ["/api/purchase-orders", selectedOrderId],
    queryFn: async () => {
      if (!selectedOrderId) return null;
      const res = await fetch(`/api/purchase-orders/${selectedOrderId}`);
      if (!res.ok) throw new Error("Failed to load PO");
      return res.json();
    },
    enabled: !!selectedOrderId,
  });

  const isEditMode = !!selectedOrderId && !!selectedOrderDetail;
  const canEditSelected =
    selectedOrderId && selectedOrderDetail && !(orders.find((o) => o.id === selectedOrderId)?.isDelivered);

  const itemTypeOptions = filterItemType
    ? [filterItemType]
    : ["material", "service", "rental_equipment", "rental_employee", "tools"];

  const loadOrderForEdit = (po: PurchaseOrder) => {
    setSelectedOrderId(po.id);
  };

  const openPoView = (po: PurchaseOrder, mode: PoViewMode) => {
    setViewState({ orderId: po.id, mode });
  };

  const startNewPo = () => {
    setSelectedOrderId(null);
    setSelectedPrId(null);
    setCreationMode("manual");
    setPrSearch("");
    setHeader({
      poNumber: "",
      poDate: new Date().toISOString().split("T")[0],
      vendor: "",
      vendorCode: "",
      remarks: "",
      deliveryTerms: "",
      deliveryMode: "",
      incoterms: "",
      paymentTerms: "",
      paymentMode: "",
    });
    setPoFormSection("header");
    const itemType = filterItemType ?? "";
    setItems([
      {
        itemType,
        itemDescription: "",
        quantity: "",
        unitOfMeasure: defaultItemUom(itemType),
        unitPrice: "",
        longDescription: "",
      },
    ]);
  };

  const loadFromPr = (pr: PrSearchResult) => {
    setSelectedPrId(pr.id);
    setHeader((h) => ({
      ...h,
      remarks: pr.remarks ?? h.remarks,
    }));

    const mapped = pr.items.map((line) => {
      let unitOfMeasure = "";
      let unitPrice = "";
      if (filterItemType === "material") {
        const mat = materials.find((m) => m.materialCode === line.itemCode);
        unitOfMeasure = mat?.uom ?? "";
        unitPrice = mat?.baseRate != null ? String(mat.baseRate) : "";
      } else if (filterItemType === "service") {
        const svc = services.find((s) => s.serviceCode === line.itemCode);
        unitOfMeasure = svc?.uom ?? "";
        unitPrice = svc?.baseRate != null ? String(svc.baseRate) : "";
      }

      if (line.projectId) loadWorkPackagesForProject(line.projectId);

      const itemType = (filterItemType ?? "") as PurchaseOrderItemInput["itemType"];
      return {
        itemType,
        itemCode: line.itemCode,
        itemDescription: line.itemDescription,
        quantity: String(line.quantity ?? ""),
        unitOfMeasure: isHourlyPoItemType(itemType) ? RESOURCE_HOURLY_UOM : unitOfMeasure,
        unitPrice,
        estimatedDeliveryDate: line.requiredDate ?? undefined,
        projectId: line.projectId != null ? String(line.projectId) : undefined,
        wpId: line.wpId != null ? String(line.wpId) : undefined,
        longDescription: line.longDescription ?? "",
        prItemId: line.id,
      };
    });

    setItems(
      mapped.length > 0
        ? mapped
        : [
            {
              itemType: filterItemType ?? "",
              itemDescription: "",
              quantity: "",
              unitOfMeasure: "",
              unitPrice: "",
              longDescription: "",
            },
          ]
    );

    if (pr.items[0]?.preferredVendorCodes?.length) {
      const prefCode = pr.items[0].preferredVendorCodes[0];
      const vendor = vendors.find((v) => v.vendorCode === prefCode);
      if (vendor) {
        setHeader((h) => ({ ...h, vendor: vendor.vendorName, vendorCode: vendor.vendorCode }));
      }
    }

    toast({
      title: "Loaded from requisition",
      description: `${pr.prNumber} — ${pr.items.length} line(s) imported.`,
    });
  };

  const lastSyncedPoIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (!selectedOrderId || !selectedOrderDetail || loadingDetail) return;
    if (lastSyncedPoIdRef.current === selectedOrderId) return;
    lastSyncedPoIdRef.current = selectedOrderId;
    const o = selectedOrderDetail.order;
    const its = selectedOrderDetail.items;
    setSelectedPrId(o.prId ?? null);
    setHeader({
      poNumber: o.poNumber,
      poDate: o.poDate ? new Date(o.poDate).toISOString().split("T")[0] : "",
      vendor: o.vendor,
      vendorCode: o.vendorCode ?? "",
      remarks: o.remarks ?? "",
      deliveryTerms: o.deliveryTerms ?? "",
      deliveryMode: o.deliveryMode ?? "",
      incoterms: o.incoterms ?? "",
      paymentTerms: o.paymentTerms ?? "",
      paymentMode: o.paymentMode ?? "",
    });
        setItems(
      its.length > 0
        ? its.map((i) => {
            const row: PurchaseOrderItemInput = {
              itemType: (i.itemType as PurchaseOrderItemInput["itemType"]) || "",
              itemCode: (i as { itemCode?: string }).itemCode ?? "",
              itemDescription: i.itemDescription ?? "",
            quantity: String(i.quantity ?? ""),
            unitOfMeasure: i.unitOfMeasure ?? "",
            unitPrice: String(i.unitPrice ?? ""),
            totalPrice: String(i.totalPrice ?? ""),
            estimatedDeliveryDate: i.estimatedDeliveryDate ?? undefined,
            actualDeliveryDate: i.actualDeliveryDate ?? undefined,
            projectId: i.projectId != null ? String(i.projectId) : undefined,
            wpId: i.wpId != null ? String(i.wpId) : undefined,
            longDescription: i.longDescription ?? "",
            prItemId: i.prItemId ?? undefined,
            serviceStartDate: i.serviceStartDate ?? "",
            serviceEndDate: i.serviceEndDate ?? "",
            hireMonths: i.hireMonths != null ? String(i.hireMonths) : "",
            headcount: i.headcount != null ? String(i.headcount) : "",
            rentalDisplayName: i.rentalDisplayName ?? "",
            };
            row.itemCode =
              resolvePoLineItemCode(row, procurementMasters) || row.itemCode;
            return row;
          })
        : [
            {
              itemType: "" as const,
              itemDescription: "",
              quantity: "",
              unitOfMeasure: "",
              unitPrice: "",
            },
          ]
    );
  }, [selectedOrderId, selectedOrderDetail, loadingDetail]);
  useEffect(() => {
    if (!selectedOrderId) lastSyncedPoIdRef.current = null;
  }, [selectedOrderId]);

  const addEmptyItemRow = () => {
    const itemType = filterItemType ?? "";
    setItems((prev) => [
      ...prev,
      {
        itemType,
        itemDescription: "",
        quantity: "",
        unitOfMeasure: defaultItemUom(itemType),
        unitPrice: "",
      },
    ]);
  };

  const updateItem = (index: number, patch: Partial<PurchaseOrderItemInput>) => {
    setItems((prev) => {
      const next = [...prev];
      const merged = { ...next[index], ...patch };
      if (patch.itemType && isHourlyPoItemType(patch.itemType)) {
        merged.unitOfMeasure = RESOURCE_HOURLY_UOM;
      }
      next[index] = merged;
      return next;
    });
  };

  const removeItemRow = (index: number) => {
    setItems((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== index)));
  };

  const parseCsv = (text: string): PurchaseOrderItemInput[] => {
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length <= 1) return [];
    const [headerLine, ...rows] = lines;
    const headers = headerLine.split(",").map((h) => h.trim().toLowerCase());

    const idx = (name: string) => headers.indexOf(name.toLowerCase());

    return rows.map((row) => {
      const cols = row.split(",").map((c) => c.trim());
      const get = (name: string) =>
        idx(name) >= 0 && idx(name) < cols.length ? cols[idx(name)] : "";

        const quantity = get("quantity");
        const unitPrice = get("unitprice") || get("unit_price");
        const totalPrice =
          get("totalprice") ||
          get("total_price") ||
          (quantity && unitPrice
            ? (Number(quantity || 0) * Number(unitPrice || 0)).toString()
            : "");

        return {
        itemType: (get("itemtype") || get("item_type")) as
          | "material"
          | "service"
          | "rental_equipment"
          | "rental_employee"
          | "",
        itemDescription:
          get("itemdescription") || get("item_description") || "",
        quantity,
        unitOfMeasure:
          get("unitofmeasure") || get("unit_of_measure") || get("uom"),
        unitPrice,
        totalPrice,
        estimatedDeliveryDate:
          get("estimateddeliverydate") || get("estimated_delivery_date") || "",
        projectId: get("projectid") || get("project_id") || "",
        wpId: get("wpid") || get("wp_id") || "",
      };
    });
  };

  const handleCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      const parsedItems = parseCsv(text);
      if (parsedItems.length === 0) {
        toast({
          title: "No items found",
          description:
            "CSV must include at least one data row. Expected headers include: itemType, itemDescription, quantity, unitOfMeasure, unitPrice, totalPrice, estimatedDeliveryDate, actualDeliveryDate, projectId, wpId.",
          variant: "destructive",
        });
        return;
      }
      setItems(parsedItems);
      toast({
        title: "CSV loaded",
        description: `Loaded ${parsedItems.length} line items from CSV.`,
      });
    };
    reader.readAsText(file);
  };

  const rentalPayload = (item: PurchaseOrderItemInput) => {
    if (item.itemType !== "rental_employee" && item.itemType !== "rental_equipment") return {};
    if (!item.serviceStartDate || !item.serviceEndDate) {
      throw new Error("Rental lines need a service start and end date so the calendar can be planned.");
    }
    const hireMonths = Number(item.hireMonths);
    if (!(hireMonths > 0)) {
      throw new Error("Rental lines need hire months. 26 working days is one month.");
    }
    const headcount = item.headcount ? Number(item.headcount) : 1;
    if (!Number.isInteger(headcount) || headcount < 1) {
      throw new Error("Headcount must be a whole number of people or machines.");
    }
    return {
      serviceStartDate: item.serviceStartDate,
      serviceEndDate: item.serviceEndDate,
      hireMonths,
      headcount,
      rentalDisplayName: item.rentalDisplayName?.trim() || null,
    };
  };

  const createOrderMutation = useMutation({
    mutationFn: async () => {
      if (!header.poNumber || !header.poDate || !header.vendor) {
        throw new Error("PO number, date, and vendor are required.");
      }

      const cleanedItems = items
        .filter((i) => i.itemDescription && i.itemType)
        .map((i, index) => {
          const quantity = Number(i.quantity || 0);
          const unitPrice = Number(i.unitPrice || 0);
          const totalPrice = quantity * unitPrice;

          return {
            lineNumber: index + 1,
            itemType: i.itemType,
            itemCode:
              resolvePoLineItemCode(i, procurementMasters) || i.itemCode?.trim() || undefined,
            itemDescription: i.itemDescription,
            quantity,
            unitOfMeasure: i.unitOfMeasure,
            unitPrice,
            totalPrice,
            estimatedDeliveryDate: i.estimatedDeliveryDate || undefined,
            projectId: i.projectId ? Number(i.projectId) : undefined,
            wpId: i.wpId ? Number(i.wpId) : undefined,
            longDescription: i.longDescription?.slice(0, 1000) || undefined,
            prItemId: i.prItemId,
            ...rentalPayload(i),
          };
        });

      const body = {
        poNumber: header.poNumber,
        poDate: header.poDate,
        vendor: header.vendor,
        vendorCode: header.vendorCode || null,
        remarks: header.remarks || null,
        prId: selectedPrId,
        deliveryTerms: header.deliveryTerms || null,
        deliveryMode: header.deliveryMode || null,
        incoterms: header.incoterms || null,
        paymentTerms: header.paymentTerms || null,
        paymentMode: header.paymentMode || null,
        items: cleanedItems,
      };

      const res = await apiRequest("POST", "/api/purchase-orders", body);
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.message || "Failed to create purchase order");
      }
      return res.json();
    },
    onSuccess: () => {
      toast({
        title: "Purchase order created",
        description: "The purchase order and its line items have been saved.",
      });
      startNewPo();
      queryClient.invalidateQueries({ queryKey: ["/api/purchase-orders"] });
      queryClient.invalidateQueries({ queryKey: ["/api/purchase-requisitions"] });
    },
    onError: (error: any) => {
      toast({
        title: "Could not save purchase order",
        description: error?.message ?? "Please try again.",
        variant: "destructive",
      });
    },
  });

  const updateOrderMutation = useMutation({
    mutationFn: async () => {
      if (!selectedOrderId || !header.poNumber || !header.poDate || !header.vendor) {
        throw new Error("PO number, date, and vendor are required.");
      }
      const cleanedItems = items
        .filter((i) => i.itemDescription && i.itemType)
        .map((i, index) => {
          const quantity = Number(i.quantity || 0);
          const unitPrice = Number(i.unitPrice || 0);
          const totalPrice = quantity * unitPrice;
          return {
            lineNumber: index + 1,
            itemType: i.itemType,
            itemCode:
              resolvePoLineItemCode(i, procurementMasters) || i.itemCode?.trim() || undefined,
            itemDescription: i.itemDescription,
            quantity,
            unitOfMeasure: i.unitOfMeasure,
            unitPrice,
            totalPrice,
            estimatedDeliveryDate: i.estimatedDeliveryDate || undefined,
            projectId: i.projectId ? Number(i.projectId) : undefined,
            wpId: i.wpId ? Number(i.wpId) : undefined,
            longDescription: i.longDescription?.slice(0, 1000) || undefined,
            prItemId: i.prItemId,
            ...rentalPayload(i),
          };
        });
      const res = await apiRequest("PATCH", `/api/purchase-orders/${selectedOrderId}`, {
        poNumber: header.poNumber,
        poDate: header.poDate,
        vendor: header.vendor,
        vendorCode: header.vendorCode || null,
        remarks: header.remarks || null,
        prId: selectedPrId,
        deliveryTerms: header.deliveryTerms || null,
        deliveryMode: header.deliveryMode || null,
        incoterms: header.incoterms || null,
        paymentTerms: header.paymentTerms || null,
        paymentMode: header.paymentMode || null,
        items: cleanedItems,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.message || "Failed to update purchase order");
      }
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Purchase order updated" });
      queryClient.invalidateQueries({ queryKey: ["/api/purchase-orders"] });
      queryClient.invalidateQueries({ queryKey: ["/api/purchase-orders", selectedOrderId] });
    },
    onError: (error: any) => {
      toast({
        title: "Could not update purchase order",
        description: error?.message ?? "Please try again.",
        variant: "destructive",
      });
    },
  });

  const handleSave = () => {
    if (selectedOrderId && canEditSelected) {
      updateOrderMutation.mutate();
    } else {
      createOrderMutation.mutate();
    }
  };

  const handleAttachmentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedOrderId) return;

    const formData = new FormData();
    formData.append("file", file);
    formData.append("displayName", file.name);

    try {
      const res = await fetch(`/api/purchase-orders/${selectedOrderId}/attachments/upload`, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.message || "Upload failed");
      }
      toast({ title: "Document uploaded" });
      refetchAttachments();
    } catch (err: unknown) {
      toast({
        title: "Upload failed",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    }
    e.target.value = "";
  };

  const handleDeleteAttachment = async (attachmentId: number) => {
    if (!selectedOrderId) return;
    try {
      const res = await fetch(
        `/api/purchase-orders/${selectedOrderId}/attachments/${attachmentId}`,
        { method: "DELETE" }
      );
      if (!res.ok) throw new Error("Delete failed");
      toast({ title: "Attachment removed" });
      refetchAttachments();
    } catch {
      toast({ title: "Could not remove attachment", variant: "destructive" });
    }
  };

  const poLineSelect =
    "h-8 w-full min-w-0 rounded-md border border-input bg-background px-2 text-xs";
  const poLineInput = "h-8 text-xs px-2";

  const showItemCodeColumn = filterItemType !== "rental_employee";

  const renderItemCodeCell = (idx: number, item: PurchaseOrderItemInput) => {
    const codeValue = resolvePoLineItemCode(item, procurementMasters);
    if (item.itemType === "rental_employee") {
      return <span className="text-zinc-300">—</span>;
    }
    if (item.itemType === "material") {
      return (
        <select
          className={poLineSelect + " min-w-[7.5rem] font-mono"}
          value={codeValue}
          onChange={(e) => {
            const code = e.target.value;
            const mat = materials.find((m) => m.materialCode === code);
            updateItem(idx, {
              itemCode: code,
              itemDescription: mat?.materialDescription ?? item.itemDescription,
              unitOfMeasure: mat?.uom ?? item.unitOfMeasure,
              unitPrice:
                mat?.baseRate !== undefined ? String(mat.baseRate) : item.unitPrice,
            });
          }}
        >
          <option value="">—</option>
          {codeValue &&
            !materials.some((m) => m.materialCode === codeValue) && (
              <option value={codeValue}>{codeValue}</option>
            )}
          {materials.map((m) => (
            <option key={m.id} value={m.materialCode}>
              {m.materialCode}
            </option>
          ))}
        </select>
      );
    }
    if (item.itemType === "service") {
      return (
        <select
          className={poLineSelect + " min-w-[7.5rem] font-mono"}
          value={codeValue}
          onChange={(e) => {
            const code = e.target.value;
            const svc = services.find((s) => s.serviceCode === code);
            updateItem(idx, {
              itemCode: code,
              itemDescription: svc?.serviceDescription ?? item.itemDescription,
              unitOfMeasure: svc?.uom ?? item.unitOfMeasure,
              unitPrice:
                svc?.baseRate !== undefined ? String(svc.baseRate) : item.unitPrice,
            });
          }}
        >
          <option value="">—</option>
          {codeValue &&
            !services.some((s) => s.serviceCode === codeValue) && (
              <option value={codeValue}>{codeValue}</option>
            )}
          {services.map((s) => (
            <option key={s.id} value={s.serviceCode}>
              {s.serviceCode}
            </option>
          ))}
        </select>
      );
    }
    if (item.itemType === "rental_equipment" && rentalEquipmentMasters.length > 0) {
      return (
        <select
          className={poLineSelect + " min-w-[7.5rem] font-mono"}
          value={codeValue}
          onChange={(e) => {
            const code = e.target.value;
            const eq = rentalEquipmentMasters.find((r) => r.equipmentNumber === code);
            updateItem(idx, {
              itemCode: code,
              itemDescription: eq?.equipmentName ?? item.itemDescription,
            });
          }}
        >
          <option value="">—</option>
          {rentalEquipmentMasters.map((r) => (
            <option key={r.id} value={r.equipmentNumber}>
              {r.equipmentNumber}
            </option>
          ))}
        </select>
      );
    }
    if (item.itemType === "tools") {
      return (
        <select
          className={poLineSelect + " min-w-[7.5rem] font-mono"}
          value={codeValue}
          onChange={(e) => {
            const code = e.target.value;
            const tool = tools.find((t) => t.toolNumber === code);
            updateItem(idx, {
              itemCode: code,
              itemDescription: tool?.name ?? item.itemDescription,
              unitOfMeasure: tool?.unitOfMeasure ?? item.unitOfMeasure,
              unitPrice:
                tool?.unitRate !== undefined ? String(tool.unitRate) : item.unitPrice,
            });
          }}
        >
          <option value="">—</option>
          {tools.map((t) => (
            <option key={t.id} value={t.toolNumber}>
              {t.toolNumber}
            </option>
          ))}
        </select>
      );
    }
    return (
      <Input
        value={item.itemCode ?? ""}
        onChange={(e) => updateItem(idx, { itemCode: e.target.value })}
        className={poLineInput + " min-w-[7rem] font-mono"}
        placeholder="Code"
      />
    );
  };

  const renderNonMaterialDescription = (idx: number, item: PurchaseOrderItemInput) => {
    if (item.itemType === "service" && services.length > 0) {
      return (
        <select
          className={poLineSelect + " min-w-[10rem]"}
          value={item.itemDescription}
          onChange={(e) => {
            const val = e.target.value;
            const svc = services.find((s) => s.serviceDescription === val);
            updateItem(idx, {
              itemCode: svc?.serviceCode ?? item.itemCode,
              itemDescription: val,
              unitOfMeasure: svc?.uom ?? item.unitOfMeasure,
              unitPrice: svc?.baseRate !== undefined ? String(svc.baseRate) : item.unitPrice,
            });
          }}
        >
          <option value="">Select service</option>
          {services.map((s) => (
            <option key={s.id} value={s.serviceDescription}>
              {s.serviceCode} — {s.serviceDescription}
            </option>
          ))}
        </select>
      );
    }
    if (item.itemType === "rental_equipment" && rentalEquipmentResources.length > 0) {
      return (
        <select
          className={poLineSelect + " min-w-[10rem]"}
          value={item.itemDescription}
          onChange={(e) => {
            const val = e.target.value;
            const res = rentalEquipmentResources.find((r) => r.name === val);
            updateItem(idx, {
              itemDescription: val,
              unitOfMeasure: RESOURCE_HOURLY_UOM,
              unitPrice:
                res?.unitRate !== undefined && res?.unitRate !== null
                  ? String(res.unitRate)
                  : item.unitPrice,
            });
          }}
        >
          <option value="">Select equipment</option>
          {rentalEquipmentResources.map((r) => (
            <option key={r.id} value={r.name}>
              {r.name}
              {r.description ? ` — ${r.description}` : ""}
            </option>
          ))}
        </select>
      );
    }
    if (item.itemType === "tools" && tools.length > 0) {
      return (
        <select
          className={poLineSelect + " min-w-[10rem]"}
          value={item.itemDescription}
          onChange={(e) => {
            const val = e.target.value;
            const tool = tools.find((t) => t.name === val);
            updateItem(idx, {
              itemDescription: val,
              unitOfMeasure: RESOURCE_HOURLY_UOM,
              unitPrice: tool?.unitRate !== undefined ? String(tool.unitRate) : item.unitPrice,
            });
          }}
        >
          <option value="">Select tool</option>
          {tools.map((t) => (
            <option key={t.id} value={t.name}>
              {t.toolNumber} — {t.name}
            </option>
          ))}
        </select>
      );
    }
    if (item.itemType === "rental_employee" && rentalManpowerResources.length > 0) {
      return (
        <select
          className={poLineSelect + " min-w-[10rem]"}
          value={item.itemDescription}
          onChange={(e) => {
            const val = e.target.value;
            const res = rentalManpowerResources.find((r) => r.name === val);
            updateItem(idx, {
              itemDescription: val,
              unitOfMeasure: RESOURCE_HOURLY_UOM,
              unitPrice:
                res?.unitRate !== undefined && res?.unitRate !== null
                  ? String(res.unitRate)
                  : item.unitPrice,
            });
          }}
        >
          <option value="">Select manpower</option>
          {rentalManpowerResources.map((r) => (
            <option key={r.id} value={r.name}>
              {r.name}
              {r.description ? ` — ${r.description}` : ""}
            </option>
          ))}
        </select>
      );
    }
    return (
      <Input
        value={item.itemDescription}
        onChange={(e) => updateItem(idx, { itemDescription: e.target.value })}
        className={poLineInput + " min-w-[10rem]"}
        placeholder="Description"
      />
    );
  };

  return (
    <div className="flex flex-col gap-4 p-6 h-full min-h-0">
      {/* PO list on top */}
      <Card className="w-full flex-shrink-0 flex flex-col min-w-0">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-lg font-extrabold tracking-tight text-zinc-900">
            Purchase Orders
          </CardTitle>
          <Button variant="outline" size="sm" onClick={startNewPo}>
            <Plus className="h-4 w-4 mr-1" />
            New PO
          </Button>
        </CardHeader>
        <CardContent className="flex-1 overflow-hidden">
          {isLoading ? (
            <div className="text-sm text-zinc-500">Loading purchase orders…</div>
          ) : orders.length === 0 ? (
            <div className="text-sm text-zinc-500">
              No purchase orders yet. Create one using the form on the right.
            </div>
          ) : (
            <>
              {procurementScopeKind && (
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
              )}
            <ScrollArea className="h-64 pr-2 mt-3">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>PO Number</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Vendor</TableHead>
                    <TableHead className="w-[140px]">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(procurementScopeKind ? filteredOrders : orders).map((po) => (
                    <TableRow
                      key={po.id}
                      className={
                        selectedOrderId === po.id
                          ? "bg-sky-50"
                          : "hover:bg-zinc-50"
                      }
                    >
                      <TableCell
                        className="font-semibold cursor-pointer"
                        onClick={() => setSelectedOrderId(po.id)}
                      >
                        {po.poNumber}
                      </TableCell>
                      <TableCell
                        className="cursor-pointer"
                        onClick={() => setSelectedOrderId(po.id)}
                      >
                        {po.poDate
                          ? new Date(po.poDate).toLocaleDateString()
                          : ""}
                      </TableCell>
                      <TableCell
                        className="cursor-pointer truncate max-w-[100px]"
                        onClick={() => setSelectedOrderId(po.id)}
                      >
                        {po.vendor}
                      </TableCell>
                      <TableCell className="w-[140px]" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-0.5">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0"
                            onClick={() => openPoView(po, "screen")}
                            title="Screen view"
                            aria-label="Screen view"
                          >
                            <Monitor className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0"
                            onClick={() => openPoView(po, "print")}
                            title="Print view"
                            aria-label="Print view"
                          >
                            <Printer className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0"
                            disabled={!!po.isDelivered}
                            onClick={() => loadOrderForEdit(po)}
                            title={po.isDelivered ? "Delivered – cannot edit" : "Edit PO"}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ScrollArea>
            {procurementScopeKind && filteredOrders.length === 0 && orders.length > 0 && (
              <p className="mt-2 text-xs text-zinc-500">No POs match the current scope filters.</p>
            )}
            </>
          )}
        </CardContent>
      </Card>

      {/* PO form below, full width */}
      <Card className="w-full flex flex-col min-w-0 flex-1">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-lg font-extrabold tracking-tight text-emerald-900">
            {isEditMode ? "Edit Purchase Order" : "New Purchase Order"}
          </CardTitle>
          {isEditMode && (
            <Button variant="outline" size="sm" onClick={startNewPo}>
              <Plus className="h-4 w-4 mr-1" />
              New PO
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-6 text-sm [&_label]:text-xs [&_label]:font-medium">
          <PoFormSectionNav active={poFormSection} onChange={setPoFormSection} />

          {(poFormSection === "header" || poFormSection === "lines") && !isEditMode && requisitionType && (
            <div className="rounded-md border border-zinc-200 bg-zinc-50 p-4 space-y-3">
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={creationMode === "manual" ? "default" : "outline"}
                  onClick={() => setCreationMode("manual")}
                >
                  Manual PO
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={creationMode === "from_pr" ? "default" : "outline"}
                  onClick={() => setCreationMode("from_pr")}
                >
                  Create from PR
                </Button>
              </div>
              {creationMode === "from_pr" && (
                <div className="space-y-2">
                  <Label>Search requisition (code, description, PR number)</Label>
                  <Input
                    value={prSearch}
                    onChange={(e) => setPrSearch(e.target.value)}
                    placeholder="Type to search open requisitions…"
                  />
                  {prSearchResults.length > 0 && (
                    <ScrollArea className="h-40 border rounded-md bg-white">
                      <div className="p-2 space-y-1">
                        {prSearchResults.map((pr) => (
                          <button
                            key={pr.id}
                            type="button"
                            onClick={() => loadFromPr(pr)}
                            className={`w-full text-left text-sm px-3 py-2 rounded hover:bg-sky-50 border ${
                              selectedPrId === pr.id ? "border-sky-400 bg-sky-50" : "border-transparent"
                            }`}
                          >
                            <span className="font-semibold">{pr.prNumber}</span>
                            <span className="text-zinc-500 ml-2">
                              {pr.items.length} line(s) —{" "}
                              {pr.items.map((i) => i.itemCode).join(", ")}
                            </span>
                          </button>
                        ))}
                      </div>
                    </ScrollArea>
                  )}
                  {prSearch && prSearchResults.length === 0 && (
                    <p className="text-xs text-zinc-500">No matching open requisitions.</p>
                  )}
                </div>
              )}
            </div>
          )}

          {poFormSection === "header" && (
          <div className="space-y-4 [&_input]:h-9 [&_input]:text-sm [&_textarea]:text-sm">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="poNumber">PO Number</Label>
                <Input
                  id="poNumber"
                  value={header.poNumber}
                  onChange={(e) =>
                    setHeader((h) => ({ ...h, poNumber: e.target.value }))
                  }
                  placeholder="PO-2026-001"
                />
              </div>
              <div>
                <Label htmlFor="poDate">PO Date</Label>
                <Input
                  id="poDate"
                  type="date"
                  value={header.poDate}
                  onChange={(e) =>
                    setHeader((h) => ({ ...h, poDate: e.target.value }))
                  }
                />
              </div>
            </div>
            <div>
              <Label htmlFor="remarks">Remarks</Label>
              <Textarea
                id="remarks"
                value={header.remarks}
                onChange={(e) =>
                  setHeader((h) => ({ ...h, remarks: e.target.value }))
                }
                placeholder="Optional notes for this PO"
                rows={2}
              />
            </div>
          </div>
          )}

          {poFormSection === "vendor" && (
            <div className="space-y-4 [&_select]:h-9 [&_select]:text-sm">
              <div>
                <Label htmlFor="vendor">Vendor</Label>
                <select
                  id="vendor"
                  className="w-full border rounded px-2 py-2 text-sm"
                  value={header.vendorCode || header.vendor}
                  onChange={(e) => {
                    const vendor = vendors.find(
                      (v) => v.vendorCode === e.target.value || v.vendorName === e.target.value
                    );
                    setHeader((h) => ({
                      ...h,
                      vendor: vendor?.vendorName ?? e.target.value,
                      vendorCode: vendor?.vendorCode ?? "",
                    }));
                  }}
                >
                  <option value="">Select vendor</option>
                  {vendors.map((v) => (
                    <option key={v.id} value={v.vendorCode}>
                      {v.vendorCode} — {v.vendorName}
                    </option>
                  ))}
                </select>
              </div>
              <VendorDetailCard vendor={selectedVendor} />
            </div>
          )}

          {poFormSection === "delivery" && (
            <div className="space-y-4 rounded-md border border-zinc-200 bg-white p-4 [&_input]:h-9 [&_input]:text-sm [&_textarea]:text-sm">
              <p className="text-sm font-semibold text-zinc-800">Delivery</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="deliveryTerms">Delivery Terms</Label>
                  <Textarea
                    id="deliveryTerms"
                    value={header.deliveryTerms}
                    onChange={(e) =>
                      setHeader((h) => ({ ...h, deliveryTerms: e.target.value }))
                    }
                    placeholder="e.g. Deliver to site warehouse, unloading included"
                    rows={3}
                  />
                </div>
                <div>
                  <Label htmlFor="deliveryMode">Delivery Mode</Label>
                  <Input
                    id="deliveryMode"
                    value={header.deliveryMode}
                    onChange={(e) =>
                      setHeader((h) => ({ ...h, deliveryMode: e.target.value }))
                    }
                    placeholder="e.g. Road freight, courier, ex-works pickup"
                  />
                  <Label className="mt-3 block" htmlFor="incoterms">
                    Incoterms
                  </Label>
                  <Input
                    id="incoterms"
                    value={header.incoterms}
                    onChange={(e) =>
                      setHeader((h) => ({ ...h, incoterms: e.target.value }))
                    }
                    placeholder="e.g. FOB, CIF, DDP"
                  />
                </div>
              </div>
            </div>
          )}

          {poFormSection === "payment" && (
            <div className="space-y-4 rounded-md border border-zinc-200 bg-white p-4 [&_input]:h-9 [&_input]:text-sm [&_textarea]:text-sm">
              <p className="text-sm font-semibold text-zinc-800">Payment</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="paymentTerms">Payment Terms</Label>
                  <Textarea
                    id="paymentTerms"
                    value={header.paymentTerms}
                    onChange={(e) =>
                      setHeader((h) => ({ ...h, paymentTerms: e.target.value }))
                    }
                    placeholder="e.g. Net 30 days from invoice"
                    rows={3}
                  />
                </div>
                <div>
                  <Label htmlFor="paymentMode">Payment Mode</Label>
                  <Input
                    id="paymentMode"
                    value={header.paymentMode}
                    onChange={(e) =>
                      setHeader((h) => ({ ...h, paymentMode: e.target.value }))
                    }
                    placeholder="e.g. Bank transfer, LC, advance"
                  />
                </div>
              </div>
            </div>
          )}

          {poFormSection === "documents" && (
            <div className="rounded-md border border-zinc-200 p-4 space-y-3">
              <p className="text-sm font-semibold text-zinc-800">Documents</p>
              {!selectedOrderId ? (
                <p className="text-sm text-zinc-500">
                  Save the purchase order first, then upload drawings, specifications, or terms here.
                </p>
              ) : (
                <>
                  <p className="text-xs text-zinc-500">
                    Upload drawings, terms &amp; conditions, or other supporting documents.
                  </p>
                  <Input
                    type="file"
                    accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.dwg"
                    onChange={handleAttachmentUpload}
                    className="max-w-sm text-xs"
                  />
                  {attachments.length > 0 && (
                    <ul className="text-sm space-y-1">
                      {attachments.map((a) => (
                        <li key={a.id} className="flex items-center justify-between gap-2">
                          <span className="truncate">{a.displayName || a.originalName}</span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-red-600 h-7"
                            onClick={() => handleDeleteAttachment(a.id)}
                          >
                            Remove
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>
          )}

          {poFormSection === "lines" && (
          <>
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-zinc-800">
                Line Items
              </p>
              <p className="text-xs text-zinc-500">
                Use the table below or upload a CSV to populate items.
                {(filterItemType === "rental_employee" || filterItemType === "rental_equipment") &&
                  " Rental lines need service start and end, hire months (26 working days is one month), and a name or “To be named later”. Saving the PO opens a calendar for each person or machine."}
              </p>
              <p className="text-[11px] text-zinc-500">
                CSV headers: itemType, itemDescription, quantity, unitOfMeasure,
                unitPrice, totalPrice, estimatedDeliveryDate, projectId, wpId.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Input
                type="file"
                accept=".csv"
                onChange={handleCsvUpload}
                className="w-40 text-xs"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addEmptyItemRow}
              >
                + Add Row
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto overflow-y-auto max-h-[min(32rem,65vh)] rounded-md border border-zinc-200 bg-white">
            <Table className="min-w-[1120px] w-max text-xs">
              <TableHeader>
                <TableRow className="hover:bg-transparent border-b border-zinc-200">
                  <TableHead className="w-9 px-1.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                    #
                  </TableHead>
                  <TableHead className="min-w-[6.25rem] px-1.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                    Type
                  </TableHead>
                  {showItemCodeColumn && (
                    <TableHead className="min-w-[7.5rem] px-1.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                      Item code
                    </TableHead>
                  )}
                  <TableHead className="min-w-[11rem] px-1.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                    Description
                  </TableHead>
                  <TableHead className="min-w-[4.5rem] px-1.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-500 text-right">
                    Qty
                  </TableHead>
                  <TableHead className="min-w-[5rem] px-1.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                    UOM
                  </TableHead>
                  <TableHead className="min-w-[6.5rem] px-1.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-500 text-right">
                    Unit price
                  </TableHead>
                  <TableHead className="min-w-[6rem] px-1.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-500 text-right">
                    Total
                  </TableHead>
                  <TableHead className="min-w-[8.5rem] px-1.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                    Est. delivery
                  </TableHead>
                  <TableHead className="min-w-[9rem] px-1.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                    Project
                  </TableHead>
                  <TableHead className="min-w-[9rem] px-1.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                    Work pkg
                  </TableHead>
                  <TableHead className="min-w-[14rem] px-1.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                    Detailed spec
                  </TableHead>
                  <TableHead className="w-9 px-1 py-1.5" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item, idx) => {
                  const lineTotal = (() => {
                    const q = Number(item.quantity) || 0;
                    const p = Number(item.unitPrice) || 0;
                    const t = q * p;
                    return t === 0 ? "" : t.toFixed(2);
                  })();
                  const rentalLine = item.itemType === "rental_employee" || item.itemType === "rental_equipment";
                  return (
                    <Fragment key={idx}>
                    <TableRow className="align-top hover:bg-zinc-50/80">
                      <TableCell className="px-1.5 py-1.5 text-[11px] text-zinc-500 tabular-nums">
                        {idx + 1}
                      </TableCell>
                      <TableCell className="px-1.5 py-1.5">
                        <select
                          className={poLineSelect + " min-w-[6.25rem]"}
                          value={item.itemType}
                          onChange={(e) =>
                            updateItem(idx, {
                              itemType: e.target.value as PurchaseOrderItemInput["itemType"],
                            })
                          }
                          disabled={!!filterItemType}
                        >
                          <option value="">—</option>
                          {itemTypeOptions.includes("material") && (
                            <option value="material">Material</option>
                          )}
                          {itemTypeOptions.includes("service") && (
                            <option value="service">Service</option>
                          )}
                          {itemTypeOptions.includes("rental_equipment") && (
                            <option value="rental_equipment">Rental eq.</option>
                          )}
                          {itemTypeOptions.includes("rental_employee") && (
                            <option value="rental_employee">Rental emp.</option>
                          )}
                          {itemTypeOptions.includes("tools") && (
                            <option value="tools">Tools</option>
                          )}
                        </select>
                      </TableCell>
                      {showItemCodeColumn && (
                        <TableCell className="px-1.5 py-1.5">{renderItemCodeCell(idx, item)}</TableCell>
                      )}
                      <TableCell className="px-1.5 py-1.5">
                        {item.itemType === "material" ? (
                          <select
                            className={poLineSelect + " min-w-[11rem]"}
                            value={item.itemDescription}
                            onChange={(e) => {
                              const val = e.target.value;
                              const mat = materials.find((m) => m.materialDescription === val);
                              updateItem(idx, {
                                itemCode: mat?.materialCode ?? item.itemCode,
                                itemDescription: val,
                                unitOfMeasure: mat?.uom ?? item.unitOfMeasure,
                                unitPrice:
                                  mat?.baseRate !== undefined
                                    ? String(mat.baseRate)
                                    : item.unitPrice,
                              });
                            }}
                          >
                            <option value="">Select material</option>
                            {materials.map((m) => (
                              <option key={m.id} value={m.materialDescription}>
                                {m.materialDescription}
                              </option>
                            ))}
                          </select>
                        ) : (
                          renderNonMaterialDescription(idx, item)
                        )}
                      </TableCell>
                      <TableCell className="px-1.5 py-1.5">
                        <Input
                          value={item.quantity}
                          onChange={(e) => updateItem(idx, { quantity: e.target.value })}
                          className={poLineInput + " w-[4.5rem] text-right"}
                          placeholder="0"
                        />
                      </TableCell>
                      <TableCell className="px-1.5 py-1.5">
                        {isHourlyPoItemType(item.itemType) ? (
                          <span className="text-[11px] text-zinc-600">{RESOURCE_HOURLY_UOM}</span>
                        ) : (
                          <select
                            className={poLineSelect + " min-w-[5rem]"}
                            value={item.unitOfMeasure}
                            onChange={(e) => updateItem(idx, { unitOfMeasure: e.target.value })}
                          >
                            <option value="">—</option>
                            {uoms.map((u) => (
                              <option key={u.id} value={u.name}>
                                {u.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </TableCell>
                      <TableCell className="px-1.5 py-1.5">
                        <Input
                          value={item.unitPrice}
                          onChange={(e) => updateItem(idx, { unitPrice: e.target.value })}
                          className={poLineInput + " w-[6.5rem] text-right"}
                          placeholder="0.00"
                        />
                      </TableCell>
                      <TableCell className="px-1.5 py-1.5 text-right text-[11px] tabular-nums text-zinc-700">
                        {lineTotal || "—"}
                      </TableCell>
                      <TableCell className="px-1.5 py-1.5">
                        <Input
                          type="date"
                          value={item.estimatedDeliveryDate ?? ""}
                          onChange={(e) =>
                            updateItem(idx, { estimatedDeliveryDate: e.target.value })
                          }
                          className={poLineInput + " w-[8.5rem]"}
                        />
                      </TableCell>
                      <TableCell className="px-1.5 py-1.5">
                        <select
                          className={poLineSelect + " min-w-[9rem]"}
                          value={item.projectId ?? ""}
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
                            className={poLineSelect + " min-w-[9rem]"}
                            value={item.wpId ?? ""}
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
                          <Input
                            value={item.wpId ?? ""}
                            onChange={(e) => updateItem(idx, { wpId: e.target.value })}
                            className={poLineInput + " w-[5rem]"}
                            placeholder="WP"
                            disabled
                          />
                        )}
                      </TableCell>
                      <TableCell className="px-1.5 py-1.5">
                        <Textarea
                          value={item.longDescription ?? ""}
                          onChange={(e) =>
                            updateItem(idx, { longDescription: e.target.value.slice(0, 1000) })
                          }
                          maxLength={1000}
                          rows={2}
                          className="min-w-[14rem] text-xs leading-snug resize-y min-h-[2.25rem]"
                          placeholder="Specification…"
                        />
                      </TableCell>
                      <TableCell className="px-1 py-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0 text-zinc-400 hover:text-red-600"
                          disabled={items.length <= 1}
                          onClick={() => removeItemRow(idx)}
                          title="Remove line"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                    {rentalLine && (
                      <TableRow className="bg-amber-50/50">
                        <TableCell colSpan={20} className="px-2 py-2">
                          <div className="flex flex-wrap items-end gap-2">
                            <label className="text-[11px] text-zinc-600">
                              Service start
                              <Input
                                type="date"
                                required
                                value={item.serviceStartDate ?? ""}
                                onChange={(e) => updateItem(idx, { serviceStartDate: e.target.value })}
                                className={poLineInput + " mt-1 w-[8.5rem]"}
                              />
                            </label>
                            <label className="text-[11px] text-zinc-600">
                              Service end
                              <Input
                                type="date"
                                required
                                value={item.serviceEndDate ?? ""}
                                onChange={(e) => updateItem(idx, { serviceEndDate: e.target.value })}
                                className={poLineInput + " mt-1 w-[8.5rem]"}
                              />
                            </label>
                            <label className="text-[11px] text-zinc-600">
                              Months
                              <Input
                                type="number"
                                min="0.01"
                                step="0.01"
                                required
                                value={item.hireMonths ?? ""}
                                onChange={(e) => updateItem(idx, { hireMonths: e.target.value })}
                                className={poLineInput + " mt-1 w-[5rem]"}
                                placeholder="1"
                              />
                            </label>
                            <label className="text-[11px] text-zinc-600">
                              Headcount
                              <Input
                                type="number"
                                min="1"
                                step="1"
                                value={item.headcount ?? ""}
                                onChange={(e) => updateItem(idx, { headcount: e.target.value })}
                                className={poLineInput + " mt-1 w-[5rem]"}
                                placeholder="1"
                              />
                            </label>
                            <label className="text-[11px] text-zinc-600">
                              {item.itemType === "rental_employee" ? "Person" : "Machine"}
                              <Input
                                value={item.rentalDisplayName ?? ""}
                                onChange={(e) => updateItem(idx, { rentalDisplayName: e.target.value })}
                                className={poLineInput + " mt-1 w-[14rem]"}
                                placeholder="To be named later"
                              />
                            </label>
                            <p className="max-w-md text-[11px] text-zinc-500">
                              One weekend day is off each week. 26 working days is one month. The calendar is created when the PO is saved. Project assignment is completed on the rental calendar.
                            </p>
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          </>
          )}

          <div className="flex justify-end">
            <Button
              onClick={handleSave}
              disabled={
                createOrderMutation.isLoading ||
                updateOrderMutation.isLoading ||
                (isEditMode && !canEditSelected)
              }
            >
              {updateOrderMutation.isLoading
                ? "Updating..."
                : createOrderMutation.isLoading
                  ? "Saving PO..."
                  : isEditMode
                    ? "Update Purchase Order"
                    : "Save Purchase Order"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <PurchaseOrderViewDialog
        orderId={viewState?.orderId ?? null}
        mode={viewState?.mode ?? null}
        open={!!viewState}
        onOpenChange={(open) => {
          if (!open) setViewState(null);
        }}
        vendors={vendors}
        projects={projects}
      />
    </div>
  );
}

