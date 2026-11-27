import { useMemo, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { RESOURCE_HOURLY_UOM } from "@/lib/resource-uom";
import { MASTER_FILTERS } from "@/components/global-masters/constants";
import {
  GlobalMasterFilterBar,
  type FilterState,
} from "@/components/global-masters/global-master-filter-bar";
import { GlobalMasterTableHeader } from "@/components/global-masters/global-master-table-header";
import {
  GlobalMasterDataTable,
  type MasterTableColumn,
} from "@/components/global-masters/global-master-data-table";
import {
  GlobalMasterModal,
  type ModalMode,
} from "@/components/global-masters/global-master-modal";
import {
  MappedEntitiesPanel,
  MappedEntityTable,
} from "@/components/global-masters/mapped-entities-panel";
import {
  encodeMeta,
  parseMeta,
  stripMeta,
  displayStatus,
} from "@/components/global-masters/meta-fields";
import { StatusBadge, TypeBadge, useFilteredRows } from "@/components/global-masters/table-utils";

type EquipmentResourceType = "equipment" | "rental_equipment";

interface Resource {
  id: number;
  type: EquipmentResourceType;
  name: string;
  description?: string;
  unitOfMeasure: string;
  unitRate: number | string;
  remarks?: string;
  createdAt: string;
  updatedAt: string;
}

interface MappedEntities {
  resourceType: string;
  ownEquipment: Array<{ id: number; equipmentNumber: string; equipmentName: string }>;
  rentalEquipment: Array<{ id: number; equipmentNumber: string; equipmentName: string }>;
}

const EQUIPMENT_RESOURCE_TYPES: EquipmentResourceType[] = ["equipment", "rental_equipment"];

async function getResources(): Promise<Resource[]> {
  const response = await fetch("/api/resources");
  if (!response.ok) throw new Error("Failed to fetch resources");
  return response.json();
}

async function createResource(data: Omit<Resource, "id" | "createdAt" | "updatedAt">) {
  const response = await fetch("/api/resources", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || "Failed to create resource type");
  }
  return response.json();
}

async function updateResource(
  id: number,
  data: Partial<Omit<Resource, "id" | "createdAt" | "updatedAt">>
) {
  const response = await fetch(`/api/resources/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || "Failed to update resource type");
  }
  return response.json();
}

async function deleteResource(id: number) {
  const response = await fetch(`/api/resources/${id}`, { method: "DELETE" });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || "Failed to delete resource type");
  }
}

async function getMappedEntities(resourceId: number): Promise<MappedEntities> {
  const response = await fetch(`/api/resources/${resourceId}/mapped-entities`);
  if (!response.ok) throw new Error("Failed to fetch mapped entities");
  return response.json();
}

function resourceToForm(r: Resource): Record<string, unknown> {
  const meta = parseMeta(r.remarks);
  return {
    type: r.type,
    name: r.name,
    description: r.description ?? "",
    unitRate: String(r.unitRate),
    category: meta.category ?? "",
    capacity: meta.capacity ?? "",
    status: displayStatus(meta),
    remarks: stripMeta(r.remarks),
  };
}

function formToPayload(values: Record<string, unknown>) {
  const type = String(values.type ?? "equipment");
  const remarks = encodeMeta(String(values.remarks ?? ""), {
    category: String(values.category ?? ""),
    capacity: String(values.capacity ?? ""),
    status: String(values.status ?? "active"),
  });
  return {
    type: (type === "rental_equipment" ? "rental_equipment" : "equipment") as EquipmentResourceType,
    name: String(values.name),
    description: String(values.description || "") || undefined,
    unitOfMeasure: RESOURCE_HOURLY_UOM,
    unitRate: String(values.unitRate),
    remarks: remarks || undefined,
  };
}

function ownershipLabel(type: string): string {
  return type === "rental_equipment" ? "Rental" : "Own";
}

export default function EquipmentResourceMaster() {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [filters, setFilters] = useState<FilterState>({
    search: "",
    type: "all",
    category: "all",
    status: "all",
  });
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<ModalMode>("create");
  const [editing, setEditing] = useState<Resource | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [flashId, setFlashId] = useState<number | null>(null);

  const { data: resources = [], isLoading } = useQuery({
    queryKey: ["resources"],
    queryFn: getResources,
  });

  const equipmentResources = useMemo(
    () => resources.filter((r) => EQUIPMENT_RESOURCE_TYPES.includes(r.type)),
    [resources]
  );

  const filtered = useFilteredRows(equipmentResources, filters, {
    search: (r, q) =>
      r.name.toLowerCase().includes(q) ||
      (r.description?.toLowerCase().includes(q) ?? false) ||
      (parseMeta(r.remarks).capacity?.toLowerCase().includes(q) ?? false),
    type: (r, t) => r.type === t,
    category: (r, c) => parseMeta(r.remarks).category === c,
    status: (r, s) => displayStatus(parseMeta(r.remarks)) === s,
  });

  const { data: mappedEntities, isLoading: mappedLoading } = useQuery({
    queryKey: ["resources", selectedId, "mapped-entities"],
    queryFn: () => getMappedEntities(selectedId!),
    enabled: selectedId != null,
  });

  const createMutation = useMutation({
    mutationFn: createResource,
    onSuccess: (data: Resource) => {
      queryClient.invalidateQueries({ queryKey: ["resources"] });
      toast.success(`${data.name} created successfully`);
      setFlashId(data.id);
      setTimeout(() => setFlashId(null), 2000);
      setModalOpen(false);
      setEditing(null);
    },
    onError: (err: Error) => toast.error(err.message || "Failed to save. Please try again."),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: ReturnType<typeof formToPayload> }) =>
      updateResource(id, data),
    onSuccess: (data: Resource) => {
      queryClient.invalidateQueries({ queryKey: ["resources"] });
      toast.success("Changes saved");
      setFlashId(data.id);
      setTimeout(() => setFlashId(null), 2000);
      setModalOpen(false);
      setEditing(null);
    },
    onError: (err: Error) => toast.error(err.message || "Failed to save. Please try again."),
  });

  const deleteMutation = useMutation({
    mutationFn: deleteResource,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["resources"] });
      toast.success("Record deleted");
      setSelectedId(null);
    },
    onError: (err: Error) => toast.error(err.message || "Failed to delete record"),
  });

  const columns: MasterTableColumn<Resource>[] = [
    {
      key: "type",
      header: "Ownership",
      width: "100px",
      render: (r) => <TypeBadge label={ownershipLabel(r.type)} />,
    },
    {
      key: "name",
      header: "Resource Type",
      render: (r) => <span className="font-medium text-[var(--text-primary)]">{r.name}</span>,
    },
    {
      key: "description",
      header: "Description",
      render: (r) => (
        <span className="text-sm text-[var(--text-secondary)] line-clamp-2">
          {r.description || "—"}
        </span>
      ),
    },
    {
      key: "category",
      header: "Category",
      width: "140px",
      render: (r) => parseMeta(r.remarks).category || "—",
    },
    {
      key: "capacity",
      header: "Capacity Class",
      width: "120px",
      render: (r) => parseMeta(r.remarks).capacity || "—",
    },
    {
      key: "rate",
      header: "Hourly Rate",
      width: "110px",
      className: "text-right font-mono text-sm",
      render: (r) => `${r.unitRate} / H`,
    },
    {
      key: "status",
      header: "Status",
      width: "110px",
      render: (r) => <StatusBadge status={displayStatus(parseMeta(r.remarks))} />,
    },
  ];

  const selectedResource = resources.find((r) => r.id === selectedId);

  const mappedRows = useMemo(() => {
    if (!mappedEntities) return [];
    return [
      ...(mappedEntities.ownEquipment ?? []).map((e) => ({
        id: `eq-${e.id}`,
        cells: [e.equipmentNumber, e.equipmentName, "Own", <StatusBadge key="s" status="active" />],
      })),
      ...(mappedEntities.rentalEquipment ?? []).map((e) => ({
        id: `req-${e.id}`,
        cells: [e.equipmentNumber, e.equipmentName, "Rental", <StatusBadge key="s" status="active" />],
      })),
    ];
  }, [mappedEntities]);

  const openCreate = () => {
    setEditing(null);
    setModalMode("create");
    setModalOpen(true);
  };

  const openEdit = (r: Resource) => {
    setEditing(r);
    setModalMode("edit");
    setModalOpen(true);
  };

  const openView = (r: Resource) => {
    setEditing(r);
    setModalMode("view");
    setModalOpen(true);
  };

  const handleSubmit = (values: Record<string, unknown>) => {
    const payload = formToPayload(values);
    if (editing && modalMode === "edit") {
      updateMutation.mutate({ id: editing.id, data: payload });
    } else {
      createMutation.mutate(payload);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const csv = event.target?.result as string;
        const lines = csv.split("\n").filter((line) => line.trim());
        const headers = lines[0].split(",").map((h) => h.trim());
        const csvData = lines.slice(1).map((line) => {
          const values = line.split(",").map((v) => v.trim());
          const rawType = values[headers.indexOf("type")] || "equipment";
          const type = rawType === "rental_equipment" ? "rental_equipment" : "equipment";
          const category = values[headers.indexOf("category")] || "";
          const capacity = values[headers.indexOf("capacity")] || "";
          const remarks = encodeMeta(values[headers.indexOf("remarks")] || "", {
            category,
            capacity,
            status: "active",
          });
          return {
            type,
            name: values[headers.indexOf("name")],
            description: values[headers.indexOf("description")] || "",
            unitOfMeasure: RESOURCE_HOURLY_UOM,
            unitRate: values[headers.indexOf("unitRate")] || values[headers.indexOf("hourlyRate")] || "0",
            remarks,
          };
        });
        const response = await fetch("/api/resources/bulk-upload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ csvData }),
        });
        if (!response.ok) throw new Error("Import failed");
        const data = await response.json();
        queryClient.invalidateQueries({ queryKey: ["resources"] });
        toast.success(`${Array.isArray(data) ? data.length : csvData.length} records imported`);
      } catch {
        toast.error("Import failed");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  return (
    <>
      <GlobalMasterTableHeader
        title="Equipment Resource Types"
        count={filtered.length}
        addLabel="Equipment Resource Type"
        onAdd={openCreate}
        onDownloadTemplate={() => {
          const header = "name,description,type,category,capacity,unitRate,remarks\n";
          const sample =
            'Mobile Crane 100T,100 tonne mobile crane class,equipment,Mobile Crane,100T,450,\nMobile Crane 80T,Degraded class a 100T crane can also fill,equipment,Mobile Crane,80T,380,\nRental Mobile Crane 100T,Hired 100 tonne crane class,rental_equipment,Mobile Crane,100T,650,\n';
          const blob = new Blob([header + sample], { type: "text/csv" });
          const link = document.createElement("a");
          link.href = URL.createObjectURL(blob);
          link.download = "equipment-resource-type-template.csv";
          link.click();
          URL.revokeObjectURL(link.href);
        }}
        onImportCsv={() => fileRef.current?.click()}
        onExportAll={() => toast.success("Export complete")}
      />
      <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={handleFileUpload} />

      <GlobalMasterFilterBar
        filters={MASTER_FILTERS.equipmentResource}
        value={filters}
        onChange={setFilters}
      />

      <GlobalMasterDataTable
        columns={columns}
        rows={filtered.map((r) => ({
          id: r.id,
          data: r,
          inactive: displayStatus(parseMeta(r.remarks)) !== "active",
          flash: flashId === r.id,
        }))}
        isLoading={isLoading}
        emptyTypeLabel="Equipment resource type"
        onAdd={openCreate}
        onImport={() => fileRef.current?.click()}
        selectedId={selectedId}
        onSelectRow={(id) => setSelectedId(id as number | null)}
        onEdit={openEdit}
        onDelete={(r) => {
          if (window.confirm(`Delete ${r.name}? This action cannot be undone.`)) {
            deleteMutation.mutate(r.id);
          }
        }}
        onNameClick={openView}
        onBulkDelete={(ids) => ids.forEach((id) => deleteMutation.mutate(id as number))}
      />

      <MappedEntitiesPanel
        entityLabel="Equipment Master"
        resourceName={selectedResource?.name}
        count={mappedRows.length}
        loading={mappedLoading}
        onClose={() => setSelectedId(null)}
      >
        <MappedEntityTable
          columns={["Equipment Code", "Name", "Ownership", "Status"]}
          rows={mappedRows}
        />
      </MappedEntitiesPanel>

      <GlobalMasterModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        masterKey="equipmentResource"
        mode={modalMode}
        typeLabel="Equipment Resource Type"
        resourceName={editing?.name}
        initialValues={editing ? resourceToForm(editing) : { type: "equipment" }}
        isSubmitting={createMutation.isPending || updateMutation.isPending}
        onSubmit={handleSubmit}
        onRequestEdit={() => setModalMode("edit")}
        onDelete={
          editing
            ? () => {
                if (
                  window.confirm(
                    `Delete ${editing.name}? This action cannot be undone. Mapped equipment will need to be unlinked first.`
                  )
                ) {
                  deleteMutation.mutate(editing.id);
                  setModalOpen(false);
                }
              }
            : undefined
        }
      />
    </>
  );
}
