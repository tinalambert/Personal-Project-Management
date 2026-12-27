import clsx from "clsx";
import { useDndContext, useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { COLUMN_TITLE_MAX, type BoardData, type Card, type Column } from "@/lib/kanban";
import { ColumnMenu } from "@/components/ColumnMenu";
import { KanbanCard } from "@/components/KanbanCard";
import { NewCardForm } from "@/components/NewCardForm";

type KanbanColumnProps = {
  board: BoardData;
  column: Column;
  index: number;
  cards: Card[];
  onRename: (columnId: string, title: string) => void;
  onMove: (columnId: string, position: number) => void;
  onToggleDone: (columnId: string) => void;
  onDelete: (columnId: string) => void;
  onAddCard: (columnId: string, title: string, details: string) => Promise<boolean>;
  onOpenCard: (cardId: string) => void;
  onDeleteCard: (cardId: string) => void;
};

export const KanbanColumn = ({
  board,
  column,
  index,
  cards,
  onRename,
  onMove,
  onToggleDone,
  onDelete,
  onAddCard,
  onOpenCard,
  onDeleteCard,
}: KanbanColumnProps) => {
  const canEdit = board.role !== "viewer";
  const { over } = useDndContext();
  const { setNodeRef, isOver } = useDroppable({
    id: `column-${column.id}`,
    data: { columnId: column.id },
  });
  const overColumnId = over?.data?.current?.columnId as string | undefined;
  const isColumnOver = isOver || overColumnId === column.id;

  return (
    <section
      ref={setNodeRef}
      className={clsx(
        "flex min-h-[480px] min-w-0 flex-col rounded-2xl border border-t-4 border-[var(--stroke)] border-t-[var(--accent-yellow)] bg-[var(--surface-column)] p-3 transition",
        isColumnOver && "ring-2 ring-[var(--accent-yellow)]"
      )}
      data-testid={`column-${column.id}`}
    >
      <div className="flex items-center gap-2">
        <input
          key={column.title}
          defaultValue={column.title}
          maxLength={COLUMN_TITLE_MAX}
          readOnly={!canEdit}
          onBlur={(event) => {
            const nextTitle = event.currentTarget.value.trim();
            if (nextTitle && nextTitle !== column.title) {
              onRename(column.id, nextTitle);
            } else {
              event.currentTarget.value = column.title;
            }
          }}
          onKeyDown={(event) => {
            // Enter also confirms a word while typing Japanese, Chinese or Korean.
            if (event.nativeEvent.isComposing) {
              return;
            }
            if (event.key === "Escape") {
              event.currentTarget.value = column.title;
            }
            if (event.key === "Enter" || event.key === "Escape") {
              event.currentTarget.blur();
            }
          }}
          className="min-w-0 flex-1 truncate rounded-lg border border-transparent bg-transparent px-1.5 py-1 font-display text-base font-semibold text-[var(--navy-dark)] outline-none transition hover:border-[var(--stroke)] focus:border-[var(--primary-blue)] focus:bg-white"
          aria-label="Column title"
        />
        <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-[var(--gray-text)]">
          {cards.length}
          <span className="sr-only"> cards</span>
        </span>
        {canEdit ? (
          <ColumnMenu
            column={column}
            index={index}
            columnCount={board.columns.length}
            onMove={(position) => onMove(column.id, position)}
            onToggleDone={() => onToggleDone(column.id)}
            onDelete={() => onDelete(column.id)}
          />
        ) : null}
      </div>
      <div className="mt-3 flex flex-1 flex-col gap-2.5">
        <SortableContext
          id={column.id}
          items={cards.map((card) => `card-${card.id}`)}
          strategy={verticalListSortingStrategy}
        >
          {cards.map((card) => (
            <KanbanCard
              key={card.id}
              card={card}
              column={column}
              board={board}
              onOpen={onOpenCard}
              onDelete={onDeleteCard}
            />
          ))}
        </SortableContext>
        {cards.length === 0 && (
          <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--stroke)] px-3 py-6 text-center text-xs font-semibold text-[var(--gray-text)]">
            {column.cardIds.length > 0
              ? "No matching cards"
              : canEdit
                ? "Drop a card here"
                : "No cards"}
          </div>
        )}
      </div>
      {canEdit ? (
        <NewCardForm
          onAdd={(title, details) => onAddCard(column.id, title, details)}
        />
      ) : null}
    </section>
  );
};
