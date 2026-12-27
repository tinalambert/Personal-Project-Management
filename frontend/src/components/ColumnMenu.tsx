import { useEffect, useRef } from "react";
import { EllipsisVertical } from "lucide-react";
import type { Column } from "@/lib/kanban";
import { iconButton } from "@/lib/ui";

type ColumnMenuProps = {
  column: Column;
  index: number;
  columnCount: number;
  onMove: (position: number) => void;
  onToggleDone: () => void;
  onDelete: () => void;
};

export const ColumnMenu = ({
  column,
  index,
  columnCount,
  onMove,
  onToggleDone,
  onDelete,
}: ColumnMenuProps) => {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) {
        ref.current!.open = false;
      }
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, []);

  const items = [
    { label: "Move left", onClick: () => onMove(index - 1), disabled: index === 0 },
    {
      label: "Move right",
      onClick: () => onMove(index + 1),
      disabled: index === columnCount - 1,
    },
    {
      label: column.isDone ? "Stop counting as done" : "Count cards as done",
      onClick: onToggleDone,
    },
    { label: "Delete column", onClick: onDelete },
  ];

  return (
    <details
      ref={ref}
      className="relative"
      onBlur={(event) => {
        // Safari does not focus a clicked button, so there is no relatedTarget even
        // when the click is on a menu item.
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
          event.currentTarget.open = false;
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.currentTarget.open = false;
        }
      }}
    >
      <summary
        className={`${iconButton} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}
        aria-label={`Options for ${column.title}`}
        title="Column options"
      >
        <EllipsisVertical size={16} aria-hidden />
      </summary>
      <div className="absolute right-0 z-10 mt-1 flex w-48 flex-col rounded-xl border border-[var(--stroke)] bg-white p-1 shadow-[var(--shadow)]">
        {items.map(({ label, onClick, disabled }) => (
          <button
            key={label}
            type="button"
            disabled={disabled}
            onClick={() => {
              ref.current!.open = false;
              onClick();
            }}
            className="rounded-lg px-3 py-2 text-left text-xs font-semibold hover:bg-[var(--surface)] disabled:opacity-40"
          >
            {label}
          </button>
        ))}
      </div>
    </details>
  );
};
