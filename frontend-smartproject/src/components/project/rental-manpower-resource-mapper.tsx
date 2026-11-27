import {
  MultiResourceMapper,
  deleteMapping,
  fetchJson,
  postMapping,
  type MappableResource,
  type ResourceMappingRow,
} from "@/components/project/multi-resource-mapper";

interface RentalManpowerResourceMapperProps {
  rentalManpowerId: number;
  employeeDisplayName: string;
  onMappingChanged?: () => void;
}

export function RentalManpowerResourceMapper({
  rentalManpowerId,
  employeeDisplayName,
  onMappingChanged,
}: RentalManpowerResourceMapperProps) {
  return (
    <MultiResourceMapper
      entityName={employeeDisplayName}
      dialogTitle="Map rental manpower to resource types"
      resourcesQueryKey={["rentalManpowerResources"]}
      fetchResources={() => fetchJson<MappableResource[]>("/api/resources/rental_manpower/all")}
      mappingsQueryKey={["rentalManpowerResourceMapping", rentalManpowerId]}
      fetchMappings={() =>
        fetchJson<ResourceMappingRow[]>(`/api/rental-manpower/${rentalManpowerId}/resource-mapping`)
      }
      addMapping={(resourceId) =>
        postMapping(`/api/rental-manpower/${rentalManpowerId}/map-resource`, resourceId)
      }
      removeMapping={(resourceId) =>
        deleteMapping(`/api/rental-manpower/${rentalManpowerId}/resource-mapping`, resourceId)
      }
      invalidateKeys={[["/api/allocation/rental-manpower"]]}
      onMappingChanged={onMappingChanged}
      resourceType="rental_manpower"
      emptyListMessage="Create rental manpower resource types in Resource Master before mapping."
    />
  );
}
