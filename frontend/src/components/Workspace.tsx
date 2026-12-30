import { useState } from "react";
import { ActivityDialog } from "@/components/ActivityDialog";
import { BoardSettings } from "@/components/BoardSettings";
import { BoardToolbar } from "@/components/BoardToolbar";
import { CardDialog } from "@/components/CardDialog";
import { ChatPanel } from "@/components/ChatPanel";
import { KanbanBoard } from "@/components/KanbanBoard";
import {
  createCard,
  createColumn,
  deleteCard,
  deleteColumn,
  moveCardTo,
  updateColumn,
  type User,
} from "@/lib/api";
import {
  EMPTY_FILTER,
  findCardLocation,
  fromCardId,
  toCardId,
  type Column,
} from "@/lib/kanban";
import { boardHref, navigate } from "@/lib/route";
import { errorText, pageHeading, panel, primaryButton, secondaryButton } from "@/lib/ui";
import { useBoard } from "@/lib/useBoard";
import { useChat } from "@/lib/useChat";

type WorkspaceProps = {
  user: User;
  boardId: string;
  openCardId: string | null;
};

// One open board. Leaving it unmounts it, which discards its chat and filters.
export const Workspace = ({ user, boardId, openCardId }: WorkspaceProps) => {
  const {
    board,
    setBoard,
    error: boardError,
    isSaving,
    loadBoard,
    refreshBoard,
    retryLoad,
    saveChange,
  } = useBoard(boardId);
  const chat = useChat(boardId, refreshBoard);
  const [chosenFilter, setFilter] = useState(EMPTY_FILTER);
  const [openDialog, setOpenDialog] = useState<"activity" | "settings" | null>(null);

  const handleMoveCard = (cardId: string, nextColumns: Column[]) => {
    const location = findCardLocation(nextColumns, cardId);
    if (location) {
      void saveChange(
        () => moveCardTo(cardId, location.columnId, location.index),
        "Unable to move the card."
      );
    }
  };

  const handleDeleteColumn = (columnId: string) => {
    const column = board!.columns.find((item) => item.id === columnId)!;
    const count = column.cardIds.length;
    if (
      count === 0 ||
      window.confirm(
        `Delete "${column.title}" and its ${count} ${count === 1 ? "card" : "cards"}?`
      )
    ) {
      void saveChange(() => deleteColumn(columnId), "Unable to delete the column.");
    }
  };

  if (!board) {
    return (
      <section className={`${panel} mx-auto mt-16 w-full max-w-lg text-center`}>
        <h1 className={pageHeading}>
          {boardError ? "Unable to load this board" : "Loading the board"}
        </h1>
        {boardError ? (
          <>
            <p role="alert" className="mt-3 text-sm text-[var(--gray-text)]">
              {boardError}
            </p>
            <div className="mt-5 flex justify-center gap-3">
              <button type="button" onClick={retryLoad} className={primaryButton}>
                Retry
              </button>
              <a href="#/" className={secondaryButton}>
                All boards
              </a>
            </div>
          </>
        ) : null}
      </section>
    );
  }

  const openCard = openCardId ? board.cards[toCardId(openCardId)] : undefined;

  // A label or member may be removed while the board is filtered by it.
  const exists = (items: Array<{ id: string }>, id: string) =>
    items.some((item) => item.id === id);
  const filter = {
    ...chosenFilter,
    label: exists(board.labels, chosenFilter.label) ? chosenFilter.label : "",
    assignee:
      chosenFilter.assignee === "none" || exists(board.members, chosenFilter.assignee)
        ? chosenFilter.assignee
        : "",
  };

  return (
    <>
      {boardError ? (
        <p role="alert" className={`${panel} ${errorText} py-3`}>
          {boardError}
        </p>
      ) : null}
      <BoardToolbar
        board={board}
        filter={filter}
        onFilterChange={setFilter}
        onAddColumn={() =>
          void saveChange(
            () => createColumn(boardId, "New column"),
            "Unable to add the column."
          )
        }
        onShowActivity={() => setOpenDialog("activity")}
        onShowSettings={() => setOpenDialog("settings")}
      />
      <KanbanBoard
        board={board}
        filter={filter}
        onBoardChange={setBoard}
        onRenameColumn={(columnId, title) =>
          void saveChange(
            () => updateColumn(columnId, { title }),
            "Unable to save column changes."
          )
        }
        onMoveColumn={(columnId, position) =>
          void saveChange(
            () => updateColumn(columnId, { position }),
            "Unable to move the column."
          )
        }
        onToggleColumnDone={(columnId) => {
          const { isDone } = board.columns.find((column) => column.id === columnId)!;
          void saveChange(
            () => updateColumn(columnId, { is_done: !isDone }),
            "Unable to save column changes."
          );
        }}
        onDeleteColumn={handleDeleteColumn}
        onAddCard={async (columnId, title, details) => {
          const saved = await saveChange(
            () => createCard(columnId, title, details),
            "Unable to add the card."
          );
          if (saved) {
            // The filters could hide the new card.
            setFilter(EMPTY_FILTER);
          }
          return saved;
        }}
        onOpenCard={(cardId) => navigate(boardHref(boardId, fromCardId(cardId)))}
        onDeleteCard={(cardId) =>
          void saveChange(() => deleteCard(cardId), "Unable to remove the card.")
        }
        onMoveCard={handleMoveCard}
      />
      {board.role === "viewer" ? null : (
        <ChatPanel
          messages={chat.messages}
          onSend={chat.send}
          isSending={chat.isSending}
          error={chat.error}
        />
      )}
      {isSaving ? (
        <p className="sr-only" role="status">
          Saving changes
        </p>
      ) : null}
      {openCard ? (
        <CardDialog
          key={openCard.id}
          board={board}
          card={openCard}
          userId={user.id}
          onSaved={loadBoard}
          onClose={() => navigate(boardHref(boardId))}
        />
      ) : null}
      {openDialog === "settings" ? (
        <BoardSettings
          board={board}
          userId={user.id}
          onSaved={loadBoard}
          onClose={() => setOpenDialog(null)}
        />
      ) : null}
      {openDialog === "activity" ? (
        <ActivityDialog boardId={boardId} onClose={() => setOpenDialog(null)} />
      ) : null}
    </>
  );
};
