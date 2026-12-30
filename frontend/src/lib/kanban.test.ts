import {
  daysFromToday,
  EMPTY_FILTER,
  isOverdue,
  matchesFilter,
  moveCard,
  type Column,
} from "@/lib/kanban";
import { makeCard } from "@/test/data";

describe("moveCard", () => {
  const baseColumns: Column[] = [
    { id: "col-a", title: "A", isDone: false, cardIds: ["card-1", "card-2"] },
    { id: "col-b", title: "B", isDone: false, cardIds: ["card-3"] },
  ];

  it("reorders cards in the same column", () => {
    const result = moveCard(baseColumns, "card-2", "card-1");
    expect(result[0].cardIds).toEqual(["card-2", "card-1"]);
  });

  it("moves cards to another column", () => {
    const result = moveCard(baseColumns, "card-2", "card-3");
    expect(result[0].cardIds).toEqual(["card-1"]);
    expect(result[1].cardIds).toEqual(["card-2", "card-3"]);
  });

  it("drops cards to the end of a column", () => {
    const result = moveCard(baseColumns, "card-1", "col-b");
    expect(result[0].cardIds).toEqual(["card-2"]);
    expect(result[1].cardIds).toEqual(["card-3", "card-1"]);
  });

  it("moves a card to the end of its own column", () => {
    expect(moveCard(baseColumns, "card-1", "col-a")[0].cardIds).toEqual([
      "card-2",
      "card-1",
    ]);
  });

  it("ignores unknown cards", () => {
    expect(moveCard(baseColumns, "card-9", "col-a")).toBe(baseColumns);
  });
});

describe("due dates", () => {
  it("treats only days before today as overdue", () => {
    expect(isOverdue(daysFromToday(-1))).toBe(true);
    expect(isOverdue(daysFromToday(0))).toBe(false);
    expect(isOverdue(null)).toBe(false);
  });
});

describe("matchesFilter", () => {
  const card = makeCard("1", {
    title: "Fix login",
    details: "Safari only",
    priority: "high",
    assigneeId: "2",
    labelIds: ["5"],
    dueDate: daysFromToday(-1),
  });

  it.each([
    [{}, true],
    [{ text: " LOGIN " }, true],
    [{ text: "safari" }, true],
    [{ text: "chrome" }, false],
    [{ assignee: "2" }, true],
    [{ assignee: "none" }, false],
    [{ label: "5", priority: "high" }, true],
    [{ label: "5", priority: "low" }, false],
    [{ due: "overdue" as const }, true],
    [{ due: "week" as const }, false],
  ])("%o gives %s", (changes, expected) => {
    expect(matchesFilter(card, false, { ...EMPTY_FILTER, ...changes })).toBe(expected);
  });

  it("finds unassigned cards", () => {
    const filter = { ...EMPTY_FILTER, assignee: "none" };
    expect(matchesFilter(makeCard("2"), false, filter)).toBe(true);
  });

  it.each([
    [0, true],
    [7, true],
    [8, false],
  ])("due in %i days is within the next week: %s", (days, expected) => {
    const filter = { ...EMPTY_FILTER, due: "week" as const };
    const due = makeCard("3", { dueDate: daysFromToday(days) });
    expect(matchesFilter(due, false, filter)).toBe(expected);
  });

  it("never counts finished cards as overdue", () => {
    expect(matchesFilter(card, true, { ...EMPTY_FILTER, due: "overdue" })).toBe(false);
  });
});
