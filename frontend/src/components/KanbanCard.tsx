import { useCallback } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import clsx from "clsx";
import { Eye, Pencil, Trash2 } from "lucide-react";
import { CardContent } from "@/components/KanbanCardPreview";
import type { BoardData, Card, Column } from "@/lib/kanban";
import { iconButton } from "@/lib/ui";

type KanbanCardProps = {
  card: Card;
  column: Column;
  board: BoardData;
  onOpen: (cardId: string) => void;
  onDelete: (cardId: string) => void;
};

export const KanbanCard = ({ card, column, board, onOpen, onDelete }: KanbanCardProps) => {
  const canEdit = board.role !== "viewer";
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: `card-${card.id}`,
    data: { cardId: card.id, columnId: column.id },
    disabled: !canEdit,
    // The default role, button, must not contain other buttons.
    attributes: { role: "article" },
  });

  // As the activator, only the card itself starts a keyboard drag, not its buttons.
  const setRefs = useCallback(
    (node: HTMLElement | null) => {
      setNodeRef(node);
      setActivatorNodeRef(node);
    },
    [setNodeRef, setActivatorNodeRef]
  );

  return (
    <article
      ref={setRefs}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={clsx(
        "relative rounded-xl [-webkit-touch-callout:none] pointer-coarse:select-none border border-[var(--stroke)] bg-white p-3 shadow-[0_2px_6px_rgba(3,33,71,0.06)]",
        "transition-all duration-150 hover:shadow-[0_6px_16px_rgba(3,33,71,0.1)]",
        isDragging && "opacity-60 shadow-[0_18px_32px_rgba(3,33,71,0.16)]"
      )}
      {...(canEdit && { ...attributes, ...listeners })}
      data-testid={`card-${card.id}`}
    >
      <CardContent
        card={card}
        isDone={column.isDone}
        labels={board.labels}
        members={board.members}
      />
      <div
        className="absolute right-1.5 top-2 flex"
        onMouseDown={(event) => event.stopPropagation()}
        onTouchStart={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => onOpen(card.id)}
          className={iconButton}
          aria-label={`${canEdit ? "Edit" : "View"} ${card.title}`}
          title={canEdit ? "Edit" : "View"}
        >
          {canEdit ? <Pencil size={14} aria-hidden /> : <Eye size={14} aria-hidden />}
        </button>
        {canEdit ? (
          <button
            type="button"
            onClick={() => onDelete(card.id)}
            className={iconButton}
            aria-label={`Delete ${card.title}`}
            title="Delete"
          >
            <Trash2 size={14} aria-hidden />
          </button>
        ) : null}
      </div>
    </article>
  );
};
