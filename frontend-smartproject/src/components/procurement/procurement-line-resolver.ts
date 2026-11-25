export type MaterialLike = {
  materialCode: string;
  materialDescription: string;
};

export type ServiceLike = {
  serviceCode: string;
  serviceDescription: string;
};

export type RentalEquipmentLike = {
  equipmentNumber: string;
  equipmentName: string;
};

export type ToolLike = {
  toolNumber: string;
  name: string;
};

function norm(s: string): string {
  return s.trim().toLowerCase();
}

export function resolveMaterialItemCode(
  line: { itemCode?: string; itemDescription?: string },
  materials: MaterialLike[]
): string {
  const code = line.itemCode?.trim() ?? "";
  if (code && materials.some((m) => m.materialCode === code)) return code;
  const desc = line.itemDescription?.trim() ?? "";
  if (!desc) return code;
  const byDesc = materials.find(
    (m) => m.materialDescription === desc || norm(m.materialDescription) === norm(desc)
  );
  if (byDesc) return byDesc.materialCode;
  const byCode = materials.find((m) => m.materialCode === desc || norm(m.materialCode) === norm(desc));
  if (byCode) return byCode.materialCode;
  return code;
}

export function resolveServiceItemCode(
  line: { itemCode?: string; itemDescription?: string },
  services: ServiceLike[]
): string {
  const code = line.itemCode?.trim() ?? "";
  if (code && services.some((s) => s.serviceCode === code)) return code;
  const desc = line.itemDescription?.trim() ?? "";
  if (!desc) return code;
  const byDesc = services.find(
    (s) => s.serviceDescription === desc || norm(s.serviceDescription) === norm(desc)
  );
  if (byDesc) return byDesc.serviceCode;
  const prefix = services.find((s) => desc.startsWith(`${s.serviceCode} —`));
  if (prefix) return prefix.serviceCode;
  return code;
}

export function resolveRentalEquipmentItemCode(
  line: { itemCode?: string; itemDescription?: string },
  equipment: RentalEquipmentLike[]
): string {
  const code = line.itemCode?.trim() ?? "";
  if (code && equipment.some((e) => e.equipmentNumber === code)) return code;
  const desc = line.itemDescription?.trim() ?? "";
  if (!desc) return code;
  const byName = equipment.find(
    (e) => e.equipmentName === desc || norm(e.equipmentName) === norm(desc)
  );
  if (byName) return byName.equipmentNumber;
  return code;
}

export function resolveToolItemCode(
  line: { itemCode?: string; itemDescription?: string },
  tools: ToolLike[]
): string {
  const code = line.itemCode?.trim() ?? "";
  if (code && tools.some((t) => t.toolNumber === code)) return code;
  const desc = line.itemDescription?.trim() ?? "";
  if (!desc) return code;
  const byName = tools.find((t) => t.name === desc || norm(t.name) === norm(desc));
  if (byName) return byName.toolNumber;
  const prefix = tools.find((t) => desc.startsWith(`${t.toolNumber} —`));
  if (prefix) return prefix.toolNumber;
  return code;
}

export function resolvePoLineItemCode(
  item: {
    itemType?: string;
    itemCode?: string;
    itemDescription?: string;
  },
  masters: {
    materials: MaterialLike[];
    services: ServiceLike[];
    rentalEquipment: RentalEquipmentLike[];
    tools: ToolLike[];
  }
): string {
  switch (item.itemType) {
    case "material":
      return resolveMaterialItemCode(item, masters.materials);
    case "service":
      return resolveServiceItemCode(item, masters.services);
    case "rental_equipment":
      return resolveRentalEquipmentItemCode(item, masters.rentalEquipment);
    case "tools":
      return resolveToolItemCode(item, masters.tools);
    default:
      return item.itemCode?.trim() ?? "";
  }
}