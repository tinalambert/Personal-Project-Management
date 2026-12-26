"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChatPanel } from "@/components/ChatPanel";
import { KanbanBoard } from "@/components/KanbanBoard";
import {
  ApiError,
  createCard,
  deleteCard,
  fetchBoard,
  sendChat,
  toBoardData,
  updateCard,
  updateColumn,
  type ChatMessage,
} from "@/lib/api";
import {
  findCardLocation,
  fromCardId,
  fromColumnId,
  type BoardData,
  type Column,
} from "@/lib/kanban";

type WorkspaceProps = {
  username: string;
  onLogout: () => void;
};

const logError = (error: unknown) => {
  if (process.env.NODE_ENV === "development") console.error(error);
};

// The signed-in view. Logging out unmounts it, which discards all board and chat state.
export const Workspace = ({ username, onLogout }: WorkspaceProps) => {
  const [board, setBoard] = useState<BoardData | null>(null);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatError, setChatError] = useState<string | null>(null);
  const [isChatSending, setIsChatSending] = useState(false);
  const latestLoad = useRef(0);
  const pendingSaves = useRef(0);

  // Only the latest load may update the board, so a slow response cannot
  // overwrite newer changes.
  const loadBoard = useCallback(() => {
    const load = ++latestLoad.current;
    return fetchBoard(username).then(
      (payload) => {
        if (load === latestLoad.current) {
          setBoard(toBoardData(payload));
        }
      },
      (error) => {
        logError(error);
        if (load === latestLoad.current) {
          setBoardError("Unable to load the board from the server.");
        }
      }
    );
  }, [username]);

  useEffect(() => {
    void loadBoard();
  }, [loadBoard]);

  const handleRetry = () => {
    setBoardError(null);
    void loadBoard();
  };

  // Saves a change, then reloads the board once no other saves are in progress.
  const saveChange = async (save: () => Promise<unknown>, errorMessage: string) => {
    latestLoad.current += 1;
    pendingSaves.current += 1;
    setIsSaving(true);
    setBoardError(null);

    let saved = true;
    try {
      await save();
    } catch (error) {
      logError(error);
      saved = false;
    }

    pendingSaves.current -= 1;
    if (pendingSaves.current === 0) {
      await loadBoard();
      setIsSaving(pendingSaves.current > 0);
    }
    if (!saved) {
      setBoardError(errorMessage);
    }
    return saved;
  };

  const handleRenameColumn = (columnId: string, title: string) =>
    saveChange(
      () => updateColumn(Number(fromColumnId(columnId)), { title }, username),
      "Unable to save column changes."
    );

  const handleAddCard = (columnId: string, title: string, details: string) =>
    saveChange(
      () =>
        createCard(
          { column_id: Number(fromColumnId(columnId)), title, details },
          username
        ),
      "Unable to add the card."
    );

  const handleDeleteCard = (cardId: string) =>
    saveChange(
      () => deleteCard(Number(fromCardId(cardId)), username),
      "Unable to remove the card."
    );

  const handleEditCard = (cardId: string, title: string, details: string) =>
    saveChange(
      () => updateCard(Number(fromCardId(cardId)), { title, details }, username),
      "Unable to save card changes."
    );

  const handleMoveCard = (cardId: string, nextColumns: Column[]) => {
    const location = findCardLocation(nextColumns, cardId);
    if (!location) {
      return;
    }
    void saveChange(
      () =>
        updateCard(
          Number(fromCardId(cardId)),
          {
            column_id: Number(fromColumnId(location.columnId)),
            position: location.index,
          },
          username
        ),
      "Unable to move the card."
    );
  };

  // Failed messages are removed, so the history sent to the assistant only
  // holds completed exchanges.
  const handleSendChat = async (message: string) => {
    const history = chatMessages;
    setChatError(null);
    setIsChatSending(true);
    setChatMessages([...history, { role: "user", content: message }]);

    try {
      const response = await sendChat(
        { message, history, apply_updates: true },
        username
      );
      setChatMessages([
        ...history,
        { role: "user", content: message },
        { role: "assistant", content: response.response },
      ]);
      if (response.board) {
        latestLoad.current += 1;
        setBoard(toBoardData(response.board));
      }
      return true;
    } catch (error) {
      logError(error);
      setChatMessages(history);
      setChatError(
        error instanceof ApiError
          ? error.message
          : "Unable to reach the assistant right now."
      );
      // The server may have changed the board even if its response was lost.
      await loadBoard();
      return false;
    } finally {
      setIsChatSending(false);
    }
  };

  if (!board) {
    const loadingFailed = Boolean(boardError);

    return (
      <div className="relative min-h-screen overflow-hidden">
        <div className="pointer-events-none absolute left-0 top-0 h-[420px] w-[420px] -translate-x-1/3 -translate-y-1/3 rounded-full bg-[radial-gradient(circle,_rgba(32,157,215,0.25)_0%,_rgba(32,157,215,0.05)_55%,_transparent_70%)]" />
        <main className="relative mx-auto flex min-h-screen max-w-xl items-center px-6 py-16">
          <section className="w-full rounded-[32px] border border-[var(--stroke)] bg-white/90 p-8 text-center shadow-[var(--shadow)] backdrop-blur">
            <h1 className="font-display text-2xl font-semibold text-[var(--navy-dark)]">
              {loadingFailed ? "Unable to load your board" : "Loading your board"}
            </h1>
            <p className="mt-3 text-sm text-[var(--gray-text)]">
              {boardError ?? "Fetching the latest updates from the server."}
            </p>
            {loadingFailed ? (
              <button
                type="button"
                onClick={handleRetry}
                className="mt-5 rounded-full bg-[var(--secondary-purple)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-white transition hover:brightness-110"
              >
                Retry
              </button>
            ) : null}
          </section>
        </main>
      </div>
    );
  }

  return (
    <div>
      {boardError ? (
        <div className="mx-auto max-w-[1500px] px-6 pt-6">
          <div className="rounded-2xl border border-[var(--stroke)] bg-white/90 px-4 py-3 text-sm text-[var(--secondary-purple)] shadow-[var(--shadow)]">
            {boardError}
          </div>
        </div>
      ) : null}
      <KanbanBoard
        board={board}
        onBoardChange={setBoard}
        onLogout={onLogout}
        onRenameColumn={handleRenameColumn}
        onAddCard={handleAddCard}
        onDeleteCard={handleDeleteCard}
        onEditCard={handleEditCard}
        onMoveCard={handleMoveCard}
        chatPanel={(
          <ChatPanel
            messages={chatMessages}
            onSend={handleSendChat}
            isSending={isChatSending}
            error={chatError}
          />
        )}
      />
      {isSaving ? (
        <p className="sr-only" role="status">
          Saving changes
        </p>
      ) : null}
    </div>
  );
}
