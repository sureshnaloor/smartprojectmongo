import {
  EMPTY_PROCUREMENT_SCOPE_FILTER,
  type ItemTaxonomy,
  type ProcurementScopeFilter,
  procurementFilterActive,
} from "./procurement-filter-logic";

type ProjectOption = { id: number; name: string };
type WpOption = { id: number; code: string; name: string };

export type ProcurementScopeKind = "material" | "service" | "rental_equipment" | "tools";

const SCOPE_LABELS: Record<
  ProcurementScopeKind,
  { title: string; code: string; type: string; group: string; showClass: boolean }
> = {
  material: {
    title: "Filter by material scope",
    code: "Material",
    type: "Material type",
    group: "Material group",
    showClass: true,
  },
  service: {
    title: "Filter by service scope",
    code: "Service",
    type: "Service type",
    group: "Service group",
    showClass: false,
  },
  rental_equipment: {
    title: "Filter by equipment scope",
    code: "Equipment no.",
    type: "Equipment type",
    group: "Equipment group",
    showClass: false,
  },
  tools: {
    title: "Filter by tool scope",
    code: "Tool no.",
    type: "Tool type",
    group: "Tool group",
    showClass: false,
  },
};

interface ProcurementScopeFiltersProps {
  scopeKind: ProcurementScopeKind;
  value: ProcurementScopeFilter;
  onChange: (next: ProcurementScopeFilter) => void;
  taxonomies: ItemTaxonomy[];
  taxonomyTypes: string[];
  taxonomyGroups: string[];
  projects: ProjectOption[];
  workPackages: WpOption[];
  onProjectChange?: (projectId: string) => void;
}

export function ProcurementScopeFilters({
  scopeKind,
  value,
  onChange,
  taxonomies,
  taxonomyTypes,
  taxonomyGroups,
  projects,
  workPackages,
  onProjectChange,
}: ProcurementScopeFiltersProps) {
  const labels = SCOPE_LABELS[scopeKind];
  const set = (patch: Partial<ProcurementScopeFilter>) => {
    onChange({ ...value, ...patch });
  };

  return (
    <div className="rounded-md border border-zinc-200 bg-zinc-50/80 p-3 space-y-2">
      <p className="text-xs font-semibold text-zinc-700">{labels.title}</p>
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={labels.code}
          className="h-8 min-w-[140px] rounded border bg-white px-2 text-xs"
          value={value.materialCode}
          onChange={(e) => set({ materialCode: e.target.value })}
        >
          <option value="all">All {labels.code.toLowerCase()}s</option>
          {taxonomies.map((m) => (
            <option key={m.code} value={m.code}>
              {m.code} — {m.description}
            </option>
          ))}
        </select>
        <select
          aria-label={labels.type}
          className="h-8 min-w-[120px] rounded border bg-white px-2 text-xs"
          value={value.materialType}
          onChange={(e) =>
            set({
              materialType: e.target.value,
              materialGroup: e.target.value === "all" ? value.materialGroup : "all",
            })
          }
        >
          <option value="all">All types</option>
          {taxonomyTypes.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        {taxonomyGroups.length > 0 && (
          <select
            aria-label={labels.group}
            className="h-8 min-w-[120px] rounded border bg-white px-2 text-xs"
            value={value.materialGroup}
            onChange={(e) => set({ materialGroup: e.target.value })}
          >
            <option value="all">All groups</option>
            {taxonomyGroups.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        )}
        {labels.showClass && (
          <select
            aria-label="Material class"
            className="h-8 min-w-[110px] rounded border bg-white px-2 text-xs"
            value={value.materialClass}
            onChange={(e) => set({ materialClass: e.target.value })}
          >
            <option value="all">All classes</option>
            <option value="common">Common</option>
            <option value="mrp">MRP</option>
            <option value="project">Project</option>
          </select>
        )}
        <select
          aria-label="Project"
          className="h-8 min-w-[140px] rounded border bg-white px-2 text-xs"
          value={value.projectId}
          onChange={(e) => {
            const projectId = e.target.value;
            set({ projectId, wpId: "all" });
            onProjectChange?.(projectId);
          }}
        >
          <option value="all">All projects</option>
          {projects.map((p) => (
            <option key={p.id} value={String(p.id)}>
              {p.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Work package"
          className="h-8 min-w-[140px] rounded border bg-white px-2 text-xs"
          value={value.wpId}
          onChange={(e) => set({ wpId: e.target.value })}
          disabled={value.projectId === "all"}
        >
          <option value="all">All work packages</option>
          {workPackages.map((wp) => (
            <option key={wp.id} value={String(wp.id)}>
              {wp.code} — {wp.name}
            </option>
          ))}
        </select>
        {procurementFilterActive(value) && (
          <button
            type="button"
            className="text-xs text-orange-600 hover:underline"
            onClick={() => onChange({ ...EMPTY_PROCUREMENT_SCOPE_FILTER })}
          >
            Clear filters
          </button>
        )}
      </div>
    </div>
  );
}