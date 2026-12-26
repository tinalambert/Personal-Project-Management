import { toBoardData } from "@/lib/api";

describe("toBoardData", () => {
  it("prefixes backend numeric ids for board drag-and-drop", () => {
    const board = toBoardData({
      board: { id: "1", title: "My Board" },
      columns: [{ id: "2", title: "Backlog", cardIds: ["3"] }],
      cards: {
        "3": { id: "3", title: "Task", details: "Details" },
      },
    });

    expect(board.columns[0].id).toBe("col-2");
    expect(board.columns[0].cardIds).toEqual(["card-3"]);
    expect(board.cards["card-3"]).toEqual({
      id: "card-3",
      title: "Task",
      details: "Details",
    });
  });
});
