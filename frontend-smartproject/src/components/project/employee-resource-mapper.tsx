import {
  MultiResourceMapper,
  deleteMapping,
  fetchJson,
  postMapping,
  type MappableResource,
  type ResourceMappingRow,
} from "@/components/project/multi-resource-mapper";

interface EmployeeResourceMapperProps {
  employeeId: number;
  employeeName: string;
  onMappingChanged?: () => void;
}

export function EmployeeResourceMapper({
  employeeId,
  employeeName,
  onMappingChanged,
}: EmployeeResourceMapperProps) {
  return (
    <MultiResourceMapper
      entityName={employeeName}
      dialogTitle="Map employee to manpower resource types"
      resourcesQueryKey={["manpowerResources"]}
      fetchResources={() => fetchJson<MappableResource[]>("/api/resources/manpower/all")}
      mappingsQueryKey={["employeeResourceMapping", employeeId]}
      fetchMappings={() =>
        fetchJson<ResourceMappingRow[]>(`/api/employee/${employeeId}/resource-mapping`)
      }
      addMapping={(resourceId) => postMapping(`/api/employee/${employeeId}/map-resource`, resourceId)}
      removeMapping={(resourceId) =>
        deleteMapping(`/api/employee/${employeeId}/resource-mapping`, resourceId)
      }
      invalidateKeys={[["/api/allocation/manpower"]]}
      onMappingChanged={onMappingChanged}
      resourceType="manpower"
      emptyListMessage="Create own manpower resource types in Resource Master before mapping employees."
    />
  );
}
