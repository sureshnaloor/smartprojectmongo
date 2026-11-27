import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { formatHourlyRate } from "@/lib/resource-uom";
import { useMapSuccessAutoClose } from "@/hooks/use-map-success-auto-close";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { CheckCircle2, Link2 } from "lucide-react";

export interface MappableResource {
  id: number;
  name: string;
  description?: string;
  type: string;
  unitOfMeasure: string;
  unitRate: string;
}

function ownershipTag(type: string): string {
  if (type === "rental_equipment" || type === "rental_manpower") return "Rental";
  if (type === "equipment" || type === "manpower") return "Own";
  return type;
}

export interface ResourceMappingRow {
  id: number;
  resourceId: number;
}

interface MultiResourceMapperProps {
  entityName: string;
  dialogTitle: string;
  resourcesQueryKey: unknown[];
  fetchResources: () => Promise<MappableResource[]>;
  mappingsQueryKey: unknown[];
  fetchMappings: () => Promise<ResourceMappingRow[]>;
  addMapping: (resourceId: number) => Promise<unknown>;
  removeMapping: (resourceId: number) => Promise<unknown>;
  invalidateKeys?: unknown[][];
  onMappingChanged?: () => void;
  emptyListMessage: string;
  /** Only resource types of this catalog entry are listed. */
  resourceType: string;
}

function asMappings(data: unknown): ResourceMappingRow[] {
  if (Array.isArray(data)) return data.filter((row) => row && typeof row.resourceId === "number");
  if (data && typeof data === "object" && "resourceId" in data) {
    return [data as ResourceMappingRow];
  }
  return [];
}

export function MultiResourceMapper({
  entityName,
  dialogTitle,
  resourcesQueryKey,
  fetchResources,
  mappingsQueryKey,
  fetchMappings,
  addMapping,
  removeMapping,
  invalidateKeys = [],
  onMappingChanged,
  emptyListMessage,
  resourceType,
}: MultiResourceMapperProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const { mapSuccess, beginSuccessAndScheduleClose, handleDialogOpenChange } =
    useMapSuccessAutoClose();

  const { data: fetchedResources = [], isLoading: resourcesLoading, error: resourcesError } = useQuery({
    queryKey: resourcesQueryKey,
    queryFn: fetchResources,
  });
  const resources = fetchedResources.filter((resource) => resource.type === resourceType);

  const {
    data: mappingData,
    isLoading: mappingLoading,
    refetch: refetchMapping,
  } = useQuery({
    queryKey: mappingsQueryKey,
    queryFn: fetchMappings,
  });

  const mappings = useMemo(() => asMappings(mappingData), [mappingData]);
  const mappedIds = useMemo(() => mappings.map((m) => Number(m.resourceId)), [mappings]);

  useEffect(() => {
    if (isOpen) setSelectedIds(mappedIds);
  }, [isOpen, mappedIds.join("|")]);

  const mappedResources = resources.filter((r) => mappedIds.includes(r.id));

  const saveMutation = useMutation({
    mutationFn: async (nextIds: number[]) => {
      const current = new Set(mappedIds);
      const next = new Set(nextIds);
      const toAdd = nextIds.filter((id) => !current.has(id));
      const toRemove = mappedIds.filter((id) => !next.has(id));
      for (const resourceId of toAdd) await addMapping(resourceId);
      for (const resourceId of toRemove) await removeMapping(resourceId);
    },
    onSuccess: () => {
      toast({ title: "Resource types updated" });
      queryClient.invalidateQueries({ queryKey: mappingsQueryKey });
      for (const key of invalidateKeys) {
        queryClient.invalidateQueries({ queryKey: key });
      }
      refetchMapping();
      onMappingChanged?.();
      beginSuccessAndScheduleClose(() => setIsOpen(false));
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const toggle = (resourceId: number) => {
    setSelectedIds((prev) =>
      prev.includes(resourceId) ? prev.filter((id) => id !== resourceId) : [...prev, resourceId]
    );
  };

  const dirty =
    selectedIds.length !== mappedIds.length || selectedIds.some((id) => !mappedIds.includes(id));

  return (
    <Dialog open={isOpen} onOpenChange={(open) => handleDialogOpenChange(open, setIsOpen)}>
      <div className="flex items-center gap-1.5 flex-wrap max-w-[220px]">
        {mappedResources.slice(0, 2).map((resource) => (
          <span
            key={resource.id}
            className="inline-flex max-w-[140px] truncate rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-800"
            title={resource.name}
          >
            {resource.name}
          </span>
        ))}
        {mappedResources.length > 2 && (
          <span className="text-[10px] text-muted-foreground">+{mappedResources.length - 2}</span>
        )}
        <DialogTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5 h-7 px-2 text-xs"
            title="Assign one or more resource types"
          >
            <Link2 className="h-3.5 w-3.5" />
            {mappedResources.length > 0 ? "Edit" : "Map"}
          </Button>
        </DialogTrigger>
      </div>

      <DialogContent className="max-w-2xl duration-500">
        <DialogHeader>
          <DialogTitle>{dialogTitle}</DialogTitle>
          {!mapSuccess && (
            <p className="text-sm text-gray-500 mt-2">
              {entityName}
              <span className="block text-xs mt-1">
                Select every resource type this record can fill. A person or machine can cover more than one.
              </span>
            </p>
          )}
        </DialogHeader>

        {mapSuccess ? (
          <div className="flex flex-col items-center justify-center py-14 px-4 text-center">
            <CheckCircle2 className="h-14 w-14 text-green-600 shrink-0" aria-hidden />
            <p className="mt-4 text-lg font-medium text-foreground">Resource types updated</p>
            <p className="mt-2 text-sm text-muted-foreground">Closing shortly…</p>
          </div>
        ) : resourcesLoading || mappingLoading ? (
          <div className="text-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" />
          </div>
        ) : resourcesError ? (
          <p className="text-center py-4 text-red-600">Error loading resource types</p>
        ) : resources.length === 0 ? (
          <p className="text-center py-4 text-gray-500">{emptyListMessage}</p>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-2 max-h-96 overflow-y-auto">
              {resources.map((resource) => {
                const checked = selectedIds.includes(resource.id);
                return (
                  <label
                    key={resource.id}
                    className={`flex items-start gap-3 border rounded-lg p-3 cursor-pointer ${
                      checked ? "border-blue-500 bg-blue-50" : "border-gray-200 bg-white hover:bg-gray-50"
                    }`}
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={() => toggle(resource.id)}
                      className="mt-0.5"
                    />
                    <span className="flex-1 min-w-0">
                      <span className="block font-semibold text-gray-900">
                        {resource.name}
                        <span className="ml-2 text-[10px] font-medium uppercase tracking-wide text-gray-500">
                          {ownershipTag(resource.type)}
                        </span>
                      </span>
                      {resource.description && (
                        <span className="block text-sm text-gray-600 mt-0.5">{resource.description}</span>
                      )}
                      <span className="block text-xs text-gray-500 mt-1">
                        {formatHourlyRate(resource.unitRate)}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t">
              <Button variant="outline" onClick={() => setIsOpen(false)} disabled={saveMutation.isPending}>
                Cancel
              </Button>
              <Button
                onClick={() => saveMutation.mutate(selectedIds)}
                disabled={!dirty || saveMutation.isPending}
              >
                {saveMutation.isPending ? "Saving..." : `Save ${selectedIds.length} resource type${selectedIds.length === 1 ? "" : "s"}`}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

async function readError(response: Response, fallback: string): Promise<never> {
  const body = await response.json().catch(() => ({}));
  throw new Error(body.message || fallback);
}

export async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) await readError(response, "Request failed");
  return response.json();
}

export async function postMapping(url: string, resourceId: number): Promise<void> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ resourceId }),
  });
  if (!response.ok) await readError(response, "Failed to map resource type");
}

export async function deleteMapping(url: string, resourceId: number): Promise<void> {
  const response = await fetch(`${url}?resourceId=${resourceId}`, { method: "DELETE" });
  if (!response.ok) await readError(response, "Failed to remove resource type");
}
