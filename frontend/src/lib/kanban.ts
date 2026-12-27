// Limits enforced by backend/app/models.py.
export const CARD_TITLE_MAX = 500;
export const CARD_DETAILS_MAX = 5000;
export const COLUMN_TITLE_MAX = 200;
export const CHAT_MESSAGE_MAX = 5000;
export const BOARD_TITLE_MAX = 100;
export const NAME_MAX = 60;
export const PASSWORD_MIN = 8;

export const PRIORITIES = ["none", "low", "medium", "high"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const LABEL_COLORS = ["yellow", "blue", "purple", "navy", "green", "red"] as const;
export type LabelColor = (typeof LABEL_COLORS)[number];

export type Card = {
  id: string;
  title: string;
  details: string;
  priority: Priority;
  dueDate: string | null;
  assigneeId: string | null;
  labelIds: string[];
  commentCount: number;
  checklistTotal: number;
  checklistDone: number;
};

export type Column = {
  id: string;
  title: string;
  isDone: boolean;
  cardIds: string[];
};

export type Label = { id: string; name: string; color: LabelColor };

export type Role = "owner" | "editor" | "viewer";

export type Member = {
  id: string;
  username: string;
  displayName: string;
  role: Role;
};

export type BoardData = {
  id: string;
  title: string;
  description: string;
  role: Role;
  columns: Column[];
  cards: Record<string, Card>;
  labels: Label[];
  members: Member[];
};

export type CardFilter = {
  text: string;
  assignee: string; // A member id, "none" for unassigned, or "" for any.
  label: string;
  priority: string;
  due: "" | "overdue" | "week";
};

export const EMPTY_FILTER: CardFilter = {
  text: "",
  assignee: "",
  label: "",
  priority: "",
  due: "",
};

// Due dates are plain YYYY-MM-DD strings in the user's own time zone, which sort
// and compare correctly as text.
const toDateString = (date: Date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");

export const daysFromToday = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return toDateString(date);
};

export const isOverdue = (dueDate: string | null) =>
  dueDate !== null && dueDate < daysFromToday(0);

export const formatDate = (dueDate: string) =>
  new Date(`${dueDate}T00:00`).toLocaleDateString(undefined, { dateStyle: "medium" });

export const matchesFilter = (card: Card, isDone: boolean, filter: CardFilter) => {
  const text = filter.text.trim().toLowerCase();
  return (
    (!text || `${card.title}\n${card.details}`.toLowerCase().includes(text)) &&
    (!filter.assignee || (card.assigneeId ?? "none") === filter.assignee) &&
    (!filter.label || card.labelIds.includes(filter.label)) &&
    (!filter.priority || card.priority === filter.priority) &&
    (!filter.due ||
      (!isDone &&
        card.dueDate !== null &&
        (filter.due === "overdue"
          ? isOverdue(card.dueDate)
          : card.dueDate >= daysFromToday(0) && card.dueDate <= daysFromToday(7))))
  );
};

const ensurePrefix = (value: string | number, prefix: string) => {
  const stringValue = String(value);
  return stringValue.startsWith(prefix) ? stringValue : `${prefix}${stringValue}`;
};

export const toColumnId = (value: string | number) => ensurePrefix(value, "col-");
export const toCardId = (value: string | number) => ensurePrefix(value, "card-");
export const fromColumnId = (value: string) => value.replace(/^col-/, "");
export const fromCardId = (value: string) => value.replace(/^card-/, "");

const isColumnId = (columns: Column[], id: string) =>
  columns.some((column) => column.id === id);

const findColumnId = (columns: Column[], id: string) => {
  if (isColumnId(columns, id)) {
    return id;
  }
  return columns.find((column) => column.cardIds.includes(id))?.id;
};

export const moveCard = (
  columns: Column[],
  activeId: string,
  overId: string
): Column[] => {
  const activeColumnId = findColumnId(columns, activeId);
  const overColumnId = findColumnId(columns, overId);

  if (!activeColumnId || !overColumnId) {
    return columns;
  }

  const activeColumn = columns.find((column) => column.id === activeColumnId);
  const overColumn = columns.find((column) => column.id === overColumnId);

  if (!activeColumn || !overColumn) {
    return columns;
  }

  const isOverColumn = isColumnId(columns, overId);

  if (activeColumnId === overColumnId) {
    if (isOverColumn) {
      const nextCardIds = activeColumn.cardIds.filter(
        (cardId) => cardId !== activeId
      );
      nextCardIds.push(activeId);
      return columns.map((column) =>
        column.id === activeColumnId
          ? { ...column, cardIds: nextCardIds }
          : column
      );
    }

    const oldIndex = activeColumn.cardIds.indexOf(activeId);
    const newIndex = activeColumn.cardIds.indexOf(overId);

    if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) {
      return columns;
    }

    const nextCardIds = [...activeColumn.cardIds];
    nextCardIds.splice(oldIndex, 1);
    nextCardIds.splice(newIndex, 0, activeId);

    return columns.map((column) =>
      column.id === activeColumnId
        ? { ...column, cardIds: nextCardIds }
        : column
    );
  }

  const activeIndex = activeColumn.cardIds.indexOf(activeId);
  if (activeIndex === -1) {
    return columns;
  }

  const nextActiveCardIds = [...activeColumn.cardIds];
  nextActiveCardIds.splice(activeIndex, 1);

  const nextOverCardIds = [...overColumn.cardIds];
  if (isOverColumn) {
    nextOverCardIds.push(activeId);
  } else {
    const overIndex = overColumn.cardIds.indexOf(overId);
    const insertIndex = overIndex === -1 ? nextOverCardIds.length : overIndex;
    nextOverCardIds.splice(insertIndex, 0, activeId);
  }

  return columns.map((column) => {
    if (column.id === activeColumnId) {
      return { ...column, cardIds: nextActiveCardIds };
    }
    if (column.id === overColumnId) {
      return { ...column, cardIds: nextOverCardIds };
    }
    return column;
  });
};

export const findCardLocation = (columns: Column[], cardId: string) => {
  const column = columns.find((item) => item.cardIds.includes(cardId));
  if (!column) {
    return null;
  }
  return {
    columnId: column.id,
    index: column.cardIds.indexOf(cardId),
  };
};
