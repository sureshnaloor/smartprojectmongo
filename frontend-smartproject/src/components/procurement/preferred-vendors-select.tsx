import { ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

type VendorOption = { id: number; vendorCode: string; vendorName?: string };

interface PreferredVendorsSelectProps {
  vendors: VendorOption[];
  value: string[];
  onChange: (codes: string[]) => void;
  disabled?: boolean;
  className?: string;
}

export function PreferredVendorsSelect({
  vendors,
  value,
  onChange,
  disabled,
  className,
}: PreferredVendorsSelectProps) {
  const label =
    value.length === 0
      ? "Select vendors"
      : value.length === 1
        ? value[0]
        : `${value.length} vendors selected`;

  const toggle = (code: string) => {
    if (value.includes(code)) {
      onChange(value.filter((c) => c !== code));
    } else {
      onChange([...value, code]);
    }
  };

  return (
    <Popover>
      <PopoverTrigger asChild disabled={disabled}>
        <button
          type="button"
          className={cn(
            "flex h-8 w-full min-w-[9rem] max-w-[11rem] items-center justify-between gap-1 rounded-md border border-input bg-background px-2 text-left text-xs text-zinc-800",
            "hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
            disabled && "cursor-not-allowed opacity-50",
            className
          )}
          title={value.length > 0 ? value.join(", ") : undefined}
        >
          <span className="truncate">{label}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-2">
        <p className="mb-2 px-1 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
          Preferred vendors
        </p>
        <div className="max-h-52 overflow-y-auto space-y-0.5">
          {vendors.length === 0 ? (
            <p className="px-1 py-2 text-xs text-zinc-500">No vendors in master.</p>
          ) : (
            vendors.map((v) => {
              const checked = value.includes(v.vendorCode);
              return (
                <label
                  key={v.id}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-xs hover:bg-zinc-100",
                    checked && "bg-emerald-50/80"
                  )}
                >
                  <input
                    type="checkbox"
                    className="h-3.5 w-3.5 rounded border-zinc-300"
                    checked={checked}
                    onChange={() => toggle(v.vendorCode)}
                  />
                  <span className="font-mono text-[11px]">{v.vendorCode}</span>
                  {v.vendorName && (
                    <span className="truncate text-zinc-500">{v.vendorName}</span>
                  )}
                </label>
              );
            })
          )}
        </div>
        {value.length > 0 && (
          <button
            type="button"
            className="mt-2 w-full text-center text-[10px] text-orange-600 hover:underline"
            onClick={() => onChange([])}
          >
            Clear selection
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}