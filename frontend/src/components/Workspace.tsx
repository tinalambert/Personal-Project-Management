import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityDialog } from "@/components/ActivityDialog";
import { BoardSettings } from "@/components/BoardSettings";
import { BoardToolbar } from "@/components/BoardToolbar";
import { CardDialog } from "@/components/CardDialog";
import { ChatPanel } from "@/components/ChatPanel";
import { KanbanBoard } from "@/components/KanbanBoard";
import {
  ApiError,
  createCard,
  createColumn,
  deleteCard,
  deleteColumn,
  errorMessage,
  fetchBoard,
  moveCardTo,
  sendChat,
  toBoardData,
  updateColumn,
  type ChatMessage,
  type User,
} from "@/lib/api";
import {
  EMPTY_FILTER,
  findCardLocation,
  fromCardId,
  toCardId,
  type BoardData,
  type Column,
} from "@/lib/kanban";
import { boardHref, navigate } from "@/lib/route";
import { errorText, panel, primaryButton, secondaryButton } from "@/lib/ui";

type WorkspaceProps = {
  user: User;
  boardId: string;
  openCardId: string | null;
};

// One open board. Leaving it unmounts it, which discards its chat and filters.
export const Workspace = ({ user, boardId, openCardId }: WorkspaceProps) => {
  const [board, setBoard] = useState<BoardData | null>(null);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [chosenFilter, setFilter] = useState(EMPTY_FILTER);
  const [openDialog, setOpenDialog] = useState<"activity" | "settings" | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatError, setChatError] = useState<string | null>(null);
  const [isChatSending, setIsChatSending] = useState(false);
  const latestLoad = useRef(0);
  const pendingSaves = useRef(0);
  const lastSave = useRef<Promise<unknown>>(Promise.resolve());
  const failedSave = useRef<string | null>(null);

  // Only the latest load may update the board, so a slow response cannot
  // overwrite newer changes.
  const loadBoard = useCallback(() => {
    const load = ++latestLoad.current;
    return fetchBoard(boardId).then(
      (payload) => {
        if (load === latestLoad.current) {
          setBoard(toBoardData(payload));
          setBoardError(null);
        }
      },
      (error) => {
        if (load === latestLoad.current) {
          setBoardError(
            errorMessage(error, "Unable to load the board from the server.")
          );
        }
      }
    );
  }, [boardId]);

  // Coming back to the page picks up changes made by other members.
  useEffect(() => {
    const refresh = () => {
      if (pendingSaves.current === 0) {
        void loadBoard();
      }
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [loadBoard]);

  // Saves run one at a time, because each builds on the result of the one before.
  // The board is reloaded once no other saves are waiting.
  const saveChange = async (save: () => Promise<unknown>, failure: string) => {
    latestLoad.current += 1;
    pendingSaves.current += 1;
    setIsSaving(true);
    setBoardError(null);

    const result = lastSave.current.then(save).then(
      () => true,
      (error) => {
        failedSave.current = errorMessage(error, failure);
        return false;
      }
    );
    lastSave.current = result;
    const saved = await result;

    pendingSaves.current -= 1;
    if (pendingSaves.current === 0) {
      await loadBoard();
      setIsSaving(pendingSaves.current > 0);
      if (failedSave.current) {
        setBoardError(failedSave.current);
        failedSave.current = null;
      }
    }
    return saved;
  };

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

  // Failed messages are removed, so the history sent to the assistant only
  // holds completed exchanges.
  const handleSendChat = async (message: string) => {
    const history = chatMessages;
    const sent: ChatMessage[] = [...history, { role: "user", content: message }];
    setChatError(null);
    setIsChatSending(true);
    setChatMessages(sent);

    try {
      const { response } = await sendChat(boardId, message, history);
      setChatMessages([...sent, { role: "assistant", content: response }]);
      return true;
    } catch (error) {
      setChatMessages(history);
      setChatError(
        error instanceof ApiError
          ? error.message
          : "Unable to reach the assistant right now."
      );
      return false;
    } finally {
      // Even after an error: the server may have changed the board before its
      // response was lost. Pending saves reload the board themselves.
      if (pendingSaves.current === 0) {
        await loadBoard();
      }
      setIsChatSending(false);
    }
  };

  if (!board) {
    return (
      <section className={`${panel} mx-auto mt-16 w-full max-w-lg text-center`}>
        <h1 className="font-display text-xl font-semibold text-[var(--navy-dark)]">
          {boardError ? "Unable to load this board" : "Loading the board"}
        </h1>
        {boardError ? (
          <>
            <p role="alert" className="mt-3 text-sm text-[var(--gray-text)]">
              {boardError}
            </p>
            <div className="mt-5 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setBoardError(null);
                  void loadBoard();
                }}
                className={primaryButton}
              >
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
          messages={chatMessages}
          onSend={handleSendChat}
          isSending={isChatSending}
          error={chatError}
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
