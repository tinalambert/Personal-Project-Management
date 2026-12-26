"use client";

import { useState, type ReactNode } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  closestCenter,
  closestCorners,
  pointerWithin,
  MeasuringStrategy,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { KanbanColumn } from "@/components/KanbanColumn";
import { KanbanCardPreview } from "@/components/KanbanCardPreview";
import { moveCard, type BoardData, type Column } from "@/lib/kanban";

type KanbanBoardProps = {
  board: BoardData;
  onBoardChange: (board: BoardData) => void;
  onLogout: () => void;
  onRenameColumn: (columnId: string, title: string) => void;
  onAddCard: (columnId: string, title: string, details: string) => Promise<boolean>;
  onDeleteCard: (cardId: string) => void;
  onEditCard: (cardId: string, title: string, details: string) => Promise<boolean>;
  onMoveCard: (cardId: string, nextColumns: Column[]) => void;
  chatPanel?: ReactNode;
};

// The pointer must be inside a column. Within it, the target is the nearest card,
// or the column itself when the pointer is below the last card.
const detectCollisions: CollisionDetection = (args) => {
  const pointer = args.pointerCoordinates;
  if (!pointer) {
    return closestCorners(args);
  }
  const collisions = pointerWithin(args);
  if (collisions.length === 0) {
    return [];
  }
  const columnId = collisions[0].data?.droppableContainer.data.current?.columnId;
  const cards = args.droppableContainers.filter(({ id, data }) => {
    const rect = args.droppableRects.get(id);
    return (
      data.current?.cardId &&
      data.current.columnId === columnId &&
      rect &&
      rect.bottom >= pointer.y
    );
  });
  if (cards.length === 0) {
    return collisions;
  }
  const cardUnderPointer = pointerWithin({ ...args, droppableContainers: cards });
  return cardUnderPointer.length > 0
    ? cardUnderPointer
    : closestCenter({ ...args, droppableContainers: cards });
};

export const KanbanBoard = ({
  board,
  onBoardChange,
  onLogout,
  onRenameColumn,
  onAddCard,
  onDeleteCard,
  onEditCard,
  onMoveCard,
  chatPanel,
}: KanbanBoardProps) => {
  const [activeCardId, setActiveCardId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragStart = ({ active }: DragStartEvent) => {
    setActiveCardId(active.data.current?.cardId ?? null);
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    setActiveCardId(null);

    const cardId: string | undefined = active.data.current?.cardId;
    const overId: string | undefined =
      over?.data.current?.cardId ?? over?.data.current?.columnId;
    if (!cardId || !overId || cardId === overId) {
      return;
    }

    const columns = moveCard(board.columns, cardId, overId);
    onBoardChange({ ...board, columns });
    onMoveCard(cardId, columns);
  };

  const handleRenameColumn = (columnId: string, title: string) => {
    onBoardChange({
      ...board,
      columns: board.columns.map((column) =>
        column.id === columnId ? { ...column, title } : column
      ),
    });
    onRenameColumn(columnId, title);
  };

  const handleDeleteCard = (cardId: string) => {
    onBoardChange({
      ...board,
      columns: board.columns.map((column) => ({
        ...column,
        cardIds: column.cardIds.filter((id) => id !== cardId),
      })),
    });
    onDeleteCard(cardId);
  };

  const activeCard = activeCardId ? board.cards[activeCardId] : null;

  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute left-0 top-0 h-[420px] w-[420px] -translate-x-1/3 -translate-y-1/3 rounded-full bg-[radial-gradient(circle,_rgba(32,157,215,0.25)_0%,_rgba(32,157,215,0.05)_55%,_transparent_70%)]" />
      <div className="pointer-events-none absolute bottom-0 right-0 h-[520px] w-[520px] translate-x-1/4 translate-y-1/4 rounded-full bg-[radial-gradient(circle,_rgba(117,57,145,0.18)_0%,_rgba(117,57,145,0.05)_55%,_transparent_75%)]" />

      <main className="relative mx-auto flex min-h-screen max-w-[1500px] flex-col gap-10 px-6 pb-16 pt-12">
        <header className="flex flex-col gap-6 rounded-[32px] border border-[var(--stroke)] bg-white/80 p-8 shadow-[var(--shadow)] backdrop-blur">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.35em] text-[var(--gray-text)]">
                Single Board Kanban
              </p>
              <h1 className="mt-3 font-display text-4xl font-semibold text-[var(--navy-dark)]">
                Kanban Studio
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-[var(--gray-text)]">
                Keep momentum visible. Rename columns, drag cards between stages,
                and capture quick notes without getting buried in settings.
              </p>
            </div>
            <div className="flex flex-col items-start gap-3">
              <button
                type="button"
                onClick={onLogout}
                className="rounded-full border border-[var(--stroke)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--navy-dark)] transition hover:border-[var(--primary-blue)]"
              >
                Log out
              </button>
              <div className="rounded-2xl border border-[var(--stroke)] bg-[var(--surface)] px-5 py-4">
                <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[var(--gray-text)]">
                  Focus
                </p>
                <p className="mt-2 text-lg font-semibold text-[var(--primary-blue)]">
                  One board. Five columns. Zero clutter.
                </p>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            {board.columns.map((column) => (
              <div
                key={`${column.id}-${column.title}`}
                className="flex items-center gap-2 rounded-full border border-[var(--stroke)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--navy-dark)]"
              >
                <span className="h-2 w-2 rounded-full bg-[var(--accent-yellow)]" />
                {column.title}
              </div>
            ))}
          </div>
        </header>

        <DndContext
          sensors={sensors}
          measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
          collisionDetection={detectCollisions}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={() => setActiveCardId(null)}
        >
          <section className="grid gap-6 lg:grid-cols-5">
            {board.columns.map((column) => (
              <KanbanColumn
                key={column.id}
                column={column}
                cards={column.cardIds.map((cardId) => board.cards[cardId])}
                onRename={handleRenameColumn}
                onAddCard={onAddCard}
                onDeleteCard={handleDeleteCard}
                onEditCard={onEditCard}
              />
            ))}
          </section>
          <DragOverlay>
            {activeCard ? (
              <div className="w-[260px]">
                <KanbanCardPreview card={activeCard} />
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
        {chatPanel ? <div>{chatPanel}</div> : null}
      </main>
    </div>
  );
};
