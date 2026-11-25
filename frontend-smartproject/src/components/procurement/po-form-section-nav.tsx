import { cn } from "@/lib/utils";

export const PO_FORM_SECTIONS = [
  { key: "header", label: "Header" },
  { key: "vendor", label: "Vendor" },
  { key: "delivery", label: "Delivery" },
  { key: "payment", label: "Payment" },
  { key: "lines", label: "Line items" },
  { key: "documents", label: "Documents" },
] as const;

export type PoFormSectionKey = (typeof PO_FORM_SECTIONS)[number]["key"];

interface PoFormSectionNavProps {
  active: PoFormSectionKey;
  onChange: (key: PoFormSectionKey) => void;
}

export function PoFormSectionNav({ active, onChange }: PoFormSectionNavProps) {
  return (
    <nav
      className="flex flex-wrap gap-4 border-b border-zinc-200"
      aria-label="Purchase order sections"
    >
      {PO_FORM_SECTIONS.map((section) => {
        const isActive = section.key === active;
        return (
          <button
            key={section.key}
            type="button"
            onClick={() => onChange(section.key)}
            className={cn(
              "pb-2.5 pt-1 text-xs font-semibold transition-colors border-b-2 -mb-px",
              isActive
                ? "border-orange-500 text-zinc-900"
                : "border-transparent text-zinc-500 hover:text-zinc-800"
            )}
          >
            {section.label}
          </button>
        );
      })}
    </nav>
  );
}