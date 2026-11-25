import { useLocation } from "wouter";
import { Loader2, Mic, RefreshCw, Search, Sparkles, Square, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { TASK_CATALOG_TABS, type TaskCatalogTab } from "./constants";

interface TasksPageHeaderProps {
  projectId: string;
  projectName?: string;
  activeTab: TaskCatalogTab;
  onTabChange: (tab: TaskCatalogTab) => void;
  allCount?: number;
  myCount?: number;
  pendingCount?: number;
  overdueCount?: number;
  search: string;
  onSearchChange: (v: string) => void;
  onImportCsv: () => void;
  onGenerateTasks?: () => void;
  onRefresh: () => void;
  refreshing?: boolean;
  voice?: {
    recording: boolean;
    busy: boolean;
    seconds: number;
    limit: number;
    note: string;
    speaks: boolean;
    onSpeaksChange: (on: boolean) => void;
    onToggle: () => void;
  };
}

export function TasksPageHeader({
  projectId,
  projectName,
  activeTab,
  onTabChange,
  allCount,
  myCount,
  pendingCount,
  overdueCount,
  search,
  onSearchChange,
  onImportCsv,
  onGenerateTasks,
  onRefresh,
  refreshing,
  voice,
}: TasksPageHeaderProps) {
  const [, setLocation] = useLocation();

  const counts: Record<TaskCatalogTab, number | undefined> = {
    all: allCount,
    my: myCount,
    pending: pendingCount,
    overdue: overdueCount,
  };

  return (
    <div className="bg-[var(--bg-cream)] px-3 pb-3 pt-3">
      <p className="mb-2 kanban-body-sm text-[var(--text-secondary)]">
        <button type="button" className="hover:text-[var(--text-primary)]" onClick={() => setLocation("/")}>
          Projects
        </button>
        {" / "}
        <button
          type="button"
          className="hover:text-[var(--text-primary)]"
          onClick={() => setLocation(`/projects/${projectId}`)}
        >
          {projectName ?? "Project"}
        </button>
        {" / "}
        <span className="text-[var(--text-primary)]">Tasks</span>
      </p>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="hse-display-md text-[var(--text-primary)]">Tasks</h1>
          <div
            className="mt-3 inline-flex flex-wrap gap-1.5 rounded-full p-1"
            style={{ backgroundColor: "var(--bg-warm-gray)" }}
          >
            {TASK_CATALOG_TABS.map((tab) => {
              const isActive = activeTab === tab.key;
              const count = counts[tab.key];
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => onTabChange(tab.key)}
                  className={cn(
                    "flex items-center gap-1.5 rounded-full px-4 py-2 kanban-body-sm font-medium transition-all",
                    isActive
                      ? "bg-[var(--bg-white)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  )}
                >
                  {tab.label}
                  {count != null && (
                    <span
                      className="flex h-5 min-w-5 items-center justify-center rounded-full px-1 kanban-caption font-semibold"
                      style={{ backgroundColor: "var(--bg-warm-gray)" }}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {voice && (
            <label className="inline-flex items-center gap-2">
              <span className="kanban-caption font-medium text-[var(--text-secondary)]">
                {voice.speaks ? "Kyla speaks" : "Listen only"}
              </span>
              <Switch
                checked={voice.speaks}
                onCheckedChange={voice.onSpeaksChange}
                aria-label="Kyla speaks"
                className="data-[state=checked]:bg-orange-500"
              />
            </label>
          )}
          {voice && (
            <Button
              type="button"
              variant={voice.recording ? "destructive" : "default"}
              size="sm"
              className={cn(
                "gap-1.5 font-semibold transition-all shadow-sm",
                voice.recording
                  ? "bg-red-600 hover:bg-red-700 text-white"
                  : "bg-orange-500 hover:bg-orange-600 text-white border-0"
              )}
              disabled={voice.busy}
              onClick={voice.onToggle}
            >
              {voice.busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : voice.recording ? (
                <Square className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
              {voice.busy
                ? "Transcribing"
                : voice.recording
                  ? `Stop ${voice.seconds}s`
                  : "Kyla-voice agent"}
            </Button>
          )}
          {onGenerateTasks && (
            <Button variant="outline" size="sm" className="gap-1.5" onClick={onGenerateTasks}>
              <Sparkles className="h-4 w-4" />
              Generate Tasks
            </Button>
          )}
          <Button variant="outline" size="sm" className="gap-1.5" onClick={onImportCsv}>
            <Upload className="h-4 w-4" />
            Import CSV
          </Button>
          <Button variant="ghost" size="sm" className="gap-1.5" onClick={onRefresh} disabled={refreshing}>
            <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
            Refresh
          </Button>
          <div className="relative w-full sm:w-[240px]">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <Input
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search tasks…"
              className="h-9 pl-9"
            />
          </div>
        </div>
      </div>
      {voice && (
        <p className="mt-3 kanban-caption text-[var(--text-secondary)]">
          {voice.note ||
            (voice.speaks
              ? `Speak for up to ${voice.limit} seconds: create a task, show all tasks, show tasks today or on a date, edit the open task, or delete it. Kyla confirms when it is done.`
              : `Speak for up to ${voice.limit} seconds to add, show, edit, or delete. Kyla stays quiet and fills or runs the form.`)}
        </p>
      )}
    </div>
  );
}
