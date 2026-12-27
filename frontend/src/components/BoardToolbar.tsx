import { Columns3, History, Settings } from "lucide-react";
import { EMPTY_FILTER, PRIORITIES, type BoardData, type CardFilter } from "@/lib/kanban";
import { input, secondaryButton } from "@/lib/ui";

type BoardToolbarProps = {
  board: BoardData;
  filter: CardFilter;
  onFilterChange: (filter: CardFilter) => void;
  onAddColumn: () => void;
  onShowActivity: () => void;
  onShowSettings: () => void;
};

export const BoardToolbar = ({
  board,
  filter,
  onFilterChange,
  onAddColumn,
  onShowActivity,
  onShowSettings,
}: BoardToolbarProps) => {
  const isFiltering = Object.values(filter).some(Boolean);
  const selects: Array<{
    key: Exclude<keyof CardFilter, "text">;
    label: string;
    options: Array<[value: string, text: string]>;
  }> = [
    {
      key: "assignee",
      label: "Assignee",
      options: [
        ["none", "Unassigned"],
        ...board.members.map((member): [string, string] => [member.id, member.displayName]),
      ],
    },
    {
      key: "label",
      label: "Label",
      options: board.labels.map((label) => [label.id, label.name]),
    },
    {
      key: "priority",
      label: "Priority",
      options: PRIORITIES.map((priority) => [
        priority,
        priority[0].toUpperCase() + priority.slice(1),
      ]),
    },
    {
      key: "due",
      label: "Due date",
      options: [
        ["overdue", "Overdue"],
        ["week", "Next 7 days"],
      ],
    },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="break-words font-display text-xl font-semibold text-[var(--navy-dark)]">
            {board.title}
          </h1>
          {board.description ? (
            <p className="break-words text-sm text-[var(--gray-text)]">{board.description}</p>
          ) : null}
        </div>
        {board.role === "viewer" ? (
          <span className="text-xs font-semibold text-[var(--gray-text)]">View only</span>
        ) : (
          <button type="button" onClick={onAddColumn} className={secondaryButton}>
            <Columns3 size={14} aria-hidden />
            Add column
          </button>
        )}
        <button type="button" onClick={onShowActivity} className={secondaryButton}>
          <History size={14} aria-hidden />
          Activity
        </button>
        <button type="button" onClick={onShowSettings} className={secondaryButton}>
          <Settings size={14} aria-hidden />
          Settings
        </button>
      </div>
      <div role="search" aria-label="Filter cards" className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={filter.text}
          onChange={(event) => onFilterChange({ ...filter, text: event.target.value })}
          placeholder="Search cards"
          aria-label="Search cards"
          className={`${input} flex-1 basis-48 sm:max-w-72`}
        />
        {selects.map(({ key, label, options }) => (
          <select
            key={key}
            aria-label={`Filter by ${label.toLowerCase()}`}
            value={filter[key]}
            onChange={(event) => onFilterChange({ ...filter, [key]: event.target.value })}
            className={`${input} max-w-44`}
          >
            <option value="">{label}: any</option>
            {options.map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        ))}
        {isFiltering ? (
          <button
            type="button"
            onClick={() => onFilterChange(EMPTY_FILTER)}
            className={secondaryButton}
          >
            Clear filters
          </button>
        ) : null}
      </div>
    </div>
  );
};
