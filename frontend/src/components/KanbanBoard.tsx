"use client";

import { useState } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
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
import {
  matchesFilter,
  moveCard,
  type BoardData,
  type CardFilter,
  type Column,
} from "@/lib/kanban";

type KanbanBoardProps = {
  board: BoardData;
  filter: CardFilter;
  onBoardChange: (board: BoardData) => void;
  onRenameColumn: (columnId: string, title: string) => void;
  onMoveColumn: (columnId: string, position: number) => void;
  onToggleColumnDone: (columnId: string) => void;
  onDeleteColumn: (columnId: string) => void;
  onAddCard: (columnId: string, title: string, details: string) => Promise<boolean>;
  onOpenCard: (cardId: string) => void;
  onDeleteCard: (cardId: string) => void;
  onMoveCard: (cardId: string, nextColumns: Column[]) => void;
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
  filter,
  onBoardChange,
  onRenameColumn,
  onMoveColumn,
  onToggleColumnDone,
  onDeleteColumn,
  onAddCard,
  onOpenCard,
  onDeleteCard,
  onMoveCard,
}: KanbanBoardProps) => {
  const [activeCardId, setActiveCardId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(MouseSensor, {
      activationConstraint: { distance: 6 },
    }),
    // A swipe scrolls, so a card must be held before it can be dragged.
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 8 },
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
    <DndContext
      sensors={sensors}
      measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
      collisionDetection={detectCollisions}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveCardId(null)}
    >
      {/* Columns share the width, and scroll sideways once they would get too narrow. */}
      <section
        aria-label="Board columns"
        className="-mx-4 grid flex-1 auto-cols-[minmax(220px,1fr)] grid-flow-col gap-4 overflow-x-auto px-4 py-1 sm:-mx-6 sm:px-6"
      >
        {board.columns.map((column, index) => (
          <KanbanColumn
            key={column.id}
            board={board}
            column={column}
            index={index}
            // Dragging still works on the full columns, so hidden cards keep their place.
            cards={column.cardIds
              .map((cardId) => board.cards[cardId])
              .filter((card) => matchesFilter(card, column.isDone, filter))}
            onRename={handleRenameColumn}
            onMove={onMoveColumn}
            onToggleDone={onToggleColumnDone}
            onDelete={onDeleteColumn}
            onAddCard={onAddCard}
            onOpenCard={onOpenCard}
            onDeleteCard={handleDeleteCard}
          />
        ))}
      </section>
      <DragOverlay>
        {activeCard ? (
          <KanbanCardPreview
            card={activeCard}
            isDone={false}
            labels={board.labels}
            members={board.members}
          />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
};
