export type ItemTaxonomy = {
  code: string;
  description: string;
  type?: string;
  group?: string;
  class?: string;
};

/** @deprecated use ItemTaxonomy */
export type MaterialTaxonomy = ItemTaxonomy & {
  id?: number;
  materialCode?: string;
  materialDescription?: string;
  materialType?: string;
  materialGroup?: string;
  materialClass?: string;
};

export type ProcurementScopeFilter = {
  materialCode: string;
  materialType: string;
  materialGroup: string;
  materialClass: string;
  projectId: string;
  wpId: string;
};

export const EMPTY_PROCUREMENT_SCOPE_FILTER: ProcurementScopeFilter = {
  materialCode: "all",
  materialType: "all",
  materialGroup: "all",
  materialClass: "all",
  projectId: "all",
  wpId: "all",
};

export function procurementFilterActive(filter: ProcurementScopeFilter): boolean {
  return Object.values(filter).some((v) => v !== "all");
}

function resolveTaxonomyFromLine(
  taxonomies: ItemTaxonomy[],
  line: { itemCode?: string | null; itemDescription?: string | null }
): ItemTaxonomy | undefined {
  const code = line.itemCode?.trim();
  if (code) {
    const byCode = taxonomies.find((m) => m.code === code);
    if (byCode) return byCode;
  }
  const desc = line.itemDescription?.trim();
  if (!desc) return undefined;
  return taxonomies.find(
    (m) =>
      m.description === desc ||
      desc.startsWith(`${m.code} —`) ||
      desc.includes(m.code)
  );
}

export function lineMatchesProcurementFilter(
  line: {
    itemCode?: string | null;
    itemDescription?: string | null;
    projectId?: number | null;
    wpId?: number | null;
  },
  filter: ProcurementScopeFilter,
  taxonomies: ItemTaxonomy[],
  options?: { materialClassFilter?: boolean }
): boolean {
  if (filter.projectId !== "all") {
    if (String(line.projectId ?? "") !== filter.projectId) return false;
  }
  if (filter.wpId !== "all") {
    if (String(line.wpId ?? "") !== filter.wpId) return false;
  }

  const needsItemScope =
    filter.materialCode !== "all" ||
    filter.materialType !== "all" ||
    filter.materialGroup !== "all" ||
    filter.materialClass !== "all";

  if (!needsItemScope) return true;

  const item = resolveTaxonomyFromLine(taxonomies, line);
  if (!item) return false;

  if (filter.materialCode !== "all" && item.code !== filter.materialCode) return false;
  if (filter.materialType !== "all" && (item.type ?? "") !== filter.materialType) return false;
  if (filter.materialGroup !== "all" && (item.group ?? "") !== filter.materialGroup) return false;
  if (options?.materialClassFilter !== false) {
    const itemClass = (item.class ?? "common").toLowerCase();
    if (filter.materialClass !== "all" && itemClass !== filter.materialClass) return false;
  }

  return true;
}

export function orderMatchesProcurementFilter(
  lines: Array<{
    itemCode?: string | null;
    itemDescription?: string | null;
    projectId?: number | null;
    wpId?: number | null;
  }>,
  filter: ProcurementScopeFilter,
  taxonomies: ItemTaxonomy[],
  options?: { materialClassFilter?: boolean }
): boolean {
  if (!procurementFilterActive(filter)) return true;
  if (lines.length === 0) return false;
  return lines.some((line) => lineMatchesProcurementFilter(line, filter, taxonomies, options));
}