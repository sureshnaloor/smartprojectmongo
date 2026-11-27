import {
  MultiResourceMapper,
  deleteMapping,
  fetchJson,
  postMapping,
  type MappableResource,
  type ResourceMappingRow,
} from "@/components/project/multi-resource-mapper";

interface EquipmentResourceMapperProps {
  equipmentId: number;
  equipmentName: string;
  onMappingChanged?: () => void;
}

export function EquipmentResourceMapper({
  equipmentId,
  equipmentName,
  onMappingChanged,
}: EquipmentResourceMapperProps) {
  return (
    <MultiResourceMapper
      entityName={equipmentName}
      dialogTitle="Map equipment to resource types"
      resourcesQueryKey={["equipmentResources"]}
      fetchResources={() => fetchJson<MappableResource[]>("/api/resources/equipment/all")}
      mappingsQueryKey={["equipmentResourceMapping", equipmentId]}
      fetchMappings={() =>
        fetchJson<ResourceMappingRow[]>(`/api/equipment/${equipmentId}/resource-mapping`)
      }
      addMapping={(resourceId) => postMapping(`/api/equipment/${equipmentId}/map-resource`, resourceId)}
      removeMapping={(resourceId) =>
        deleteMapping(`/api/equipment/${equipmentId}/resource-mapping`, resourceId)
      }
      invalidateKeys={[["/api/allocation/equipment"]]}
      onMappingChanged={onMappingChanged}
      resourceType="equipment"
      emptyListMessage="Create own equipment resource types under Resource Types → Equipment before mapping."
    />
  );
}
