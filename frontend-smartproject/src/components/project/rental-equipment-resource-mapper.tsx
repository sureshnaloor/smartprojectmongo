import {
  MultiResourceMapper,
  deleteMapping,
  fetchJson,
  postMapping,
  type MappableResource,
  type ResourceMappingRow,
} from "@/components/project/multi-resource-mapper";

interface RentalEquipmentResourceMapperProps {
  rentalEquipmentId: number;
  equipmentDisplayName: string;
  onMappingChanged?: () => void;
}

export function RentalEquipmentResourceMapper({
  rentalEquipmentId,
  equipmentDisplayName,
  onMappingChanged,
}: RentalEquipmentResourceMapperProps) {
  return (
    <MultiResourceMapper
      entityName={equipmentDisplayName}
      dialogTitle="Map rental equipment to resource types"
      resourcesQueryKey={["rentalEquipmentResources"]}
      fetchResources={() => fetchJson<MappableResource[]>("/api/resources/rental_equipment/all")}
      mappingsQueryKey={["rentalEquipmentResourceMapping", rentalEquipmentId]}
      fetchMappings={() =>
        fetchJson<ResourceMappingRow[]>(`/api/rental-equipment/${rentalEquipmentId}/resource-mapping`)
      }
      addMapping={(resourceId) =>
        postMapping(`/api/rental-equipment/${rentalEquipmentId}/map-resource`, resourceId)
      }
      removeMapping={(resourceId) =>
        deleteMapping(`/api/rental-equipment/${rentalEquipmentId}/resource-mapping`, resourceId)
      }
      invalidateKeys={[["/api/allocation/rental-equipment"]]}
      onMappingChanged={onMappingChanged}
      resourceType="rental_equipment"
      emptyListMessage="Create rental equipment resource types under Resource Types → Equipment before mapping."
    />
  );
}