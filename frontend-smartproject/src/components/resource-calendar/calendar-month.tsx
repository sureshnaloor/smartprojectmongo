import { format, getDay, parseISO } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DAY_META, type CalendarDay } from "@/lib/resource-calendar";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

type Props = {
  year: number;
  month: number;
  days: CalendarDay[];
  selectedDate: string | null;
  onSelectDate: (date: string) => void;
  onPrev: () => void;
  onNext: () => void;
};

export function CalendarMonth({
  year,
  month,
  days,
  selectedDate,
  onSelectDate,
  onPrev,
  onNext,
}: Props) {
  const byDate = new Map(days.map((day) => [day.date, day]));
  const first = days[0]?.date ? parseISO(days[0].date) : new Date(year, month - 1, 1);
  const lead = (getDay(first) + 6) % 7;
  const title = format(new Date(year, month - 1, 1), "MMMM yyyy");

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Button type="button" variant="outline" size="icon" className="h-8 w-8" onClick={onPrev} aria-label="Previous month">
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <p className="text-sm font-semibold text-[var(--text-primary)]">{title}</p>
        <Button type="button" variant="outline" size="icon" className="h-8 w-8" onClick={onNext} aria-label="Next month">
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {WEEKDAYS.map((label) => (
          <div key={label} className="px-1 py-1 text-center text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
            {label}
          </div>
        ))}
        {Array.from({ length: lead }, (_, index) => (
          <div key={`lead-${index}`} className="min-h-[4.5rem] rounded-md bg-transparent" />
        ))}
        {days.map((day) => {
          const info = byDate.get(day.date)!;
          const meta = DAY_META[info.classification];
          const selected = selectedDate === day.date;
          const caption =
            info.classification === "holiday"
              ? info.holidayName
              : info.classification === "assigned"
                ? info.assignments[0]?.projectName
                : info.classification === "overhead"
                  ? "Head office"
                  : meta.label;
          return (
            <button
              key={day.date}
              type="button"
              onClick={() => onSelectDate(day.date)}
              className={cn(
                "flex min-h-[4.5rem] flex-col items-start rounded-md border px-1.5 py-1 text-left transition-shadow",
                meta.cell,
                selected && "ring-2 ring-[var(--copper-500)] ring-offset-1"
              )}
            >
              <span className="text-xs font-semibold">{Number(day.date.slice(8, 10))}</span>
              <span className="mt-0.5 line-clamp-2 text-[10px] leading-tight">{caption}</span>
              {info.assignments.length > 1 && (
                <span className="text-[10px] opacity-70">+{info.assignments.length - 1}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
