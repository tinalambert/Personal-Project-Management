import type {
  BoardData,
  Card,
  Column,
  Label,
  LabelColor,
  Member,
  Priority,
  Role,
} from "@/lib/kanban";
import { fromCardId, fromColumnId, toCardId, toColumnId } from "@/lib/kanban";

export type User = {
  id: string;
  username: string;
  displayName: string;
  isAdmin: boolean;
  createdAt: string;
};

export type BoardSummary = {
  id: string;
  title: string;
  description: string;
  owner: string;
  role: Role;
  cardCount: number;
  doneCount: number;
};

export type BoardResponse = {
  board: { id: string; title: string; description: string; role: Role };
  columns: Array<Column & { position: number }>;
  cards: Record<string, Card>;
  labels: Label[];
  members: Member[];
};

export type Task = {
  id: string;
  title: string;
  priority: Priority;
  dueDate: string | null;
  column: string;
  boardId: string;
  board: string;
};

export type Discussion = {
  checklist: Array<{ id: string; text: string; done: boolean }>;
  comments: Array<{
    id: string;
    body: string;
    createdAt: string;
    authorId: string | null;
    author: string | null;
  }>;
};

export type ActivityEntry = {
  id: string;
  user: string | null;
  text: string;
  createdAt: string;
};

export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export type CardFields = {
  title: string;
  details: string;
  priority: Priority;
  due_date: string | null;
  assignee_id: number | null;
  label_ids: number[];
};

// Sent on window when the server no longer accepts the session.
export const SIGNED_OUT_EVENT = "pm:signed-out";

const DEFAULT_TIMEOUT = 30_000;
// Longer than OPENROUTER_TIMEOUT in backend/app/ai.py, so the server gives up first.
const CHAT_TIMEOUT = 60_000;

// An error response from the backend, with a message suitable for display.
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

// Server messages explain rejected requests. Failures get the caller's own message.
export const errorMessage = (error: unknown, fallback: string) =>
  error instanceof ApiError && error.status < 500 ? error.message : fallback;

const request = async <T>(
  method: string,
  path: string,
  body?: unknown,
  timeout = DEFAULT_TIMEOUT
): Promise<T> => {
  const response = await fetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  });

  if (!response.ok) {
    if (response.status === 401) {
      window.dispatchEvent(new Event(SIGNED_OUT_EVENT));
    }
    const payload = await response.json().catch(() => null);
    throw new ApiError(
      typeof payload?.detail === "string"
        ? payload.detail
        : "Please check what you entered and try again.",
      response.status
    );
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
};

export const toBoardData = (payload: BoardResponse): BoardData => ({
  ...payload.board,
  columns: payload.columns.map(({ id, title, isDone, cardIds }) => ({
    id: toColumnId(id),
    title,
    isDone,
    cardIds: cardIds.map(toCardId),
  })),
  cards: Object.fromEntries(
    Object.values(payload.cards).map((card) => [
      toCardId(card.id),
      { ...card, id: toCardId(card.id) },
    ])
  ),
  labels: payload.labels,
  members: payload.members,
});

// Accounts

export const fetchMe = () => request<User>("GET", "/api/auth/me");

export const login = (username: string, password: string) =>
  request<User>("POST", "/api/auth/login", { username, password });

export const register = (username: string, password: string, displayName: string) =>
  request<User>("POST", "/api/auth/register", {
    username,
    password,
    display_name: displayName || null,
  });

export const logout = () => request<void>("POST", "/api/auth/logout");

export const updateProfile = (displayName: string) =>
  request<User>("PATCH", "/api/auth/me", { display_name: displayName });

export const changePassword = (currentPassword: string, newPassword: string) =>
  request<void>("POST", "/api/auth/password", {
    current_password: currentPassword,
    new_password: newPassword,
  });

export const deleteAccount = (password: string) =>
  request<void>("POST", "/api/auth/delete-account", { password });

export const fetchUsers = () => request<User[]>("GET", "/api/users");

export const createUser = (payload: {
  username: string;
  password: string;
  is_admin: boolean;
}) => request<User>("POST", "/api/users", payload);

export const updateUser = (
  id: string,
  payload: { is_admin?: boolean; password?: string }
) => request<User>("PATCH", `/api/users/${id}`, payload);

export const deleteUser = (id: string) => request<void>("DELETE", `/api/users/${id}`);

// Boards

export const fetchBoards = () => request<BoardSummary[]>("GET", "/api/boards");

export const createBoard = (title: string, description: string) =>
  request<{ id: string }>("POST", "/api/boards", { title, description });

export const fetchBoard = (id: string) =>
  request<BoardResponse>("GET", `/api/boards/${id}`);

export const updateBoard = (
  id: string,
  payload: { title?: string; description?: string }
) => request<void>("PATCH", `/api/boards/${id}`, payload);

export const deleteBoard = (id: string) => request<void>("DELETE", `/api/boards/${id}`);

export const fetchActivity = (id: string) =>
  request<ActivityEntry[]>("GET", `/api/boards/${id}/activity`);

export const addMember = (id: string, username: string, role: Role) =>
  request<void>("POST", `/api/boards/${id}/members`, { username, role });

export const updateMember = (id: string, memberId: string, role: Role) =>
  request<void>("PATCH", `/api/boards/${id}/members/${memberId}`, { role });

export const removeMember = (id: string, memberId: string) =>
  request<void>("DELETE", `/api/boards/${id}/members/${memberId}`);

export const createLabel = (id: string, name: string, color: LabelColor) =>
  request<{ id: string }>("POST", `/api/boards/${id}/labels`, { name, color });

export const deleteLabel = (labelId: string) =>
  request<void>("DELETE", `/api/labels/${labelId}`);

// Columns and cards. Ids are the prefixed ones used on the board.

export const createColumn = (id: string, title: string) =>
  request<{ id: string }>("POST", `/api/boards/${id}/columns`, { title });

export const updateColumn = (
  columnId: string,
  payload: { title?: string; position?: number; is_done?: boolean }
) => request<void>("PATCH", `/api/columns/${fromColumnId(columnId)}`, payload);

export const deleteColumn = (columnId: string) =>
  request<void>("DELETE", `/api/columns/${fromColumnId(columnId)}`);

export const createCard = (columnId: string, title: string, details: string) =>
  request<{ id: string }>("POST", "/api/cards", {
    column_id: Number(fromColumnId(columnId)),
    title,
    details,
  });

export const updateCard = (cardId: string, payload: Partial<CardFields>) =>
  request<void>("PATCH", `/api/cards/${fromCardId(cardId)}`, payload);

export const moveCardTo = (cardId: string, columnId: string, position: number) =>
  request<void>("PATCH", `/api/cards/${fromCardId(cardId)}`, {
    column_id: Number(fromColumnId(columnId)),
    position,
  });

export const deleteCard = (cardId: string) =>
  request<void>("DELETE", `/api/cards/${fromCardId(cardId)}`);

export const fetchDiscussion = (cardId: string) =>
  request<Discussion>("GET", `/api/cards/${fromCardId(cardId)}`);

export const addComment = (cardId: string, body: string) =>
  request<{ id: string }>("POST", `/api/cards/${fromCardId(cardId)}/comments`, { body });

export const deleteComment = (id: string) =>
  request<void>("DELETE", `/api/comments/${id}`);

export const addChecklistItem = (cardId: string, text: string) =>
  request<{ id: string }>("POST", `/api/cards/${fromCardId(cardId)}/checklist`, { text });

export const updateChecklistItem = (id: string, done: boolean) =>
  request<void>("PATCH", `/api/checklist/${id}`, { done });

export const deleteChecklistItem = (id: string) =>
  request<void>("DELETE", `/api/checklist/${id}`);

export const fetchTasks = () => request<Task[]>("GET", "/api/tasks");

export const sendChat = (id: string, message: string, history: ChatMessage[]) =>
  request<{ response: string; actionCount: number }>(
    "POST",
    `/api/boards/${id}/chat`,
    { message, history },
    CHAT_TIMEOUT
  );
