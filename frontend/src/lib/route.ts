import { useSyncExternalStore } from "react";

// The app is one static page, so the current view is kept in the URL hash.
export type Route =
  | { page: "boards" | "tasks" | "account" | "users" }
  | { page: "board"; boardId: string; cardId: string | null };

export const boardHref = (boardId: string, cardId?: string) =>
  `#/boards/${boardId}${cardId ? `/cards/${cardId}` : ""}`;

export const parseRoute = (hash: string): Route => {
  const board = hash.match(/^#\/boards\/(\d+)(?:\/cards\/(\d+))?$/);
  if (board) {
    return { page: "board", boardId: board[1], cardId: board[2] ?? null };
  }
  const page = hash.match(/^#\/(tasks|account|users)$/)?.[1];
  return { page: (page as "tasks" | "account" | "users") ?? "boards" };
};

export const navigate = (href: string) => {
  window.location.hash = href;
};

const subscribe = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};

export const useRoute = () =>
  parseRoute(
    useSyncExternalStore(
      subscribe,
      () => window.location.hash,
      () => ""
    )
  );
