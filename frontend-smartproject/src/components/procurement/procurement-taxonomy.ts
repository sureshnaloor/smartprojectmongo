import type { ItemTaxonomy } from "./procurement-filter-logic";

type MaterialRow = {
  materialCode: string;
  materialDescription: string;
  materialType?: string;
  materialGroup?: string;
  materialClass?: string;
};

type ServiceRow = {
  serviceCode: string;
  serviceDescription: string;
  serviceType?: string;
  serviceGroup?: string;
};

type RentalEquipmentRow = {
  equipmentNumber: string;
  equipmentName: string;
  equipmentType?: string;
};

type ToolRow = {
  toolNumber: string;
  name: string;
  toolType?: string;
};

export function buildProcurementTaxonomies(
  kind: "material" | "service" | "rental_equipment" | "tools",
  data: {
    materials?: MaterialRow[];
    services?: ServiceRow[];
    rentalEquipment?: RentalEquipmentRow[];
    tools?: ToolRow[];
  }
): ItemTaxonomy[] {
  if (kind === "material") {
    return (data.materials ?? []).map((m) => ({
      code: m.materialCode,
      description: m.materialDescription,
      type: m.materialType,
      group: m.materialGroup,
      class: m.materialClass,
    }));
  }
  if (kind === "service") {
    return (data.services ?? []).map((s) => ({
      code: s.serviceCode,
      description: s.serviceDescription,
      type: s.serviceType,
      group: s.serviceGroup,
    }));
  }
  if (kind === "rental_equipment") {
    return (data.rentalEquipment ?? []).map((e) => ({
      code: e.equipmentNumber,
      description: e.equipmentName,
      type: e.equipmentType,
    }));
  }
  return (data.tools ?? []).map((t) => ({
    code: t.toolNumber,
    description: t.name,
    type: t.toolType,
  }));
}

export function taxonomyTypes(taxonomies: ItemTaxonomy[]): string[] {
  const set = new Set<string>();
  taxonomies.forEach((t) => {
    if (t.type?.trim()) set.add(t.type.trim());
  });
  return Array.from(set).sort();
}

export function taxonomyGroups(taxonomies: ItemTaxonomy[], selectedType: string): string[] {
  const set = new Set<string>();
  taxonomies.forEach((t) => {
    if (selectedType !== "all" && (t.type ?? "") !== selectedType) return;
    if (t.group?.trim()) set.add(t.group.trim());
  });
  return Array.from(set).sort();
}