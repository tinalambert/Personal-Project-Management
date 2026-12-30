import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage, fetchBoard, toBoardData } from "@/lib/api";
import type { BoardData } from "@/lib/kanban";

// Loads one board and saves changes to it.
export const useBoard = (boardId: string) => {
  const [board, setBoard] = useState<BoardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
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
          setError(null);
        }
      },
      (cause) => {
        if (load === latestLoad.current) {
          setError(errorMessage(cause, "Unable to load the board from the server."));
        }
      }
    );
  }, [boardId]);

  // Pending saves reload the board themselves.
  const refreshBoard = useCallback(async () => {
    if (pendingSaves.current === 0) {
      await loadBoard();
    }
  }, [loadBoard]);

  // Coming back to the page picks up changes made by other members.
  useEffect(() => {
    const refresh = () => void refreshBoard();
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [refreshBoard]);

  const retryLoad = () => {
    setError(null);
    void loadBoard();
  };

  // Saves run one at a time, because each builds on the result of the one before.
  // The board is reloaded once no other saves are waiting.
  const saveChange = async (save: () => Promise<unknown>, failure: string) => {
    latestLoad.current += 1;
    pendingSaves.current += 1;
    setIsSaving(true);
    setError(null);

    const result = lastSave.current.then(save).then(
      () => true,
      (cause) => {
        failedSave.current = errorMessage(cause, failure);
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
        setError(failedSave.current);
        failedSave.current = null;
      }
    }
    return saved;
  };

  return { board, setBoard, error, isSaving, loadBoard, refreshBoard, retryLoad, saveChange };
};
