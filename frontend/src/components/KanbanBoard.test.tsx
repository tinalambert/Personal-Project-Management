import type * as DndCore from "@dnd-kit/core";
import type { DragEndEvent } from "@dnd-kit/core";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { boardResponse, makeCard, noContent, serverError } from "@/test/data";
import { click, column, start } from "@/test/workspace";

// jsdom has no layout, so call the drag handler directly instead of dragging.
const dnd = vi.hoisted(() => ({
  endDrag: undefined as ((event: DragEndEvent) => void) | undefined,
}));

vi.mock("@dnd-kit/core", async (importOriginal) => {
  const core = await importOriginal<typeof DndCore>();
  return {
    ...core,
    DndContext: (props: DndCore.DndContextProps) => {
      dnd.endDrag = props.onDragEnd;
      return <core.DndContext {...props} />;
    },
  };
});

const drop = (cardId: string, over: { cardId?: string; columnId: string }) =>
  act(() =>
    dnd.endDrag?.({
      active: { data: { current: { cardId } } },
      over: { data: { current: over } },
    } as unknown as DragEndEvent)
  );

describe("cards", () => {
  it("adds a card and closes the form", async () => {
    const server = await start();
    server.routes["POST /api/cards"] = () => Response.json({ id: "10" }, { status: 201 });
    await userEvent.click(column("1").getByRole("button", { name: "Add a card" }));
    await userEvent.type(screen.getByLabelText("New card title"), "New card");
    await userEvent.type(screen.getByLabelText("New card details"), "Notes");
    await click("Add card");

    await waitFor(() =>
      expect(screen.queryByLabelText("New card title")).not.toBeInTheDocument()
    );
    expect(server.bodies("POST /api/cards")).toEqual([
      { column_id: 1, title: "New card", details: "Notes" },
    ]);
  });

  it("clears the filters after adding a card, so that it can be seen", async () => {
    const server = await start();
    server.routes["POST /api/cards"] = () => Response.json({ id: "10" }, { status: 201 });
    await userEvent.type(screen.getByLabelText("Search cards"), "card 8");
    await userEvent.click(column("1").getByRole("button", { name: "Add a card" }));
    await userEvent.type(screen.getByLabelText("New card title"), "New card");
    await click("Add card");
    expect(await screen.findByText("Card 9")).toBeInTheDocument();
    expect(screen.getByLabelText("Search cards")).toHaveValue("");
  });

  it("keeps the form and its text when adding a card fails", async () => {
    const server = await start();
    server.routes["POST /api/cards"] = serverError;
    await userEvent.click(column("1").getByRole("button", { name: "Add a card" }));
    await userEvent.type(screen.getByLabelText("New card title"), "My draft");
    await click("Add card");

    expect(await screen.findByText("Unable to add the card.")).toBeInTheDocument();
    expect(screen.getByLabelText("New card title")).toHaveValue("My draft");
  });

  it("restores the card when deleting fails", async () => {
    const server = await start();
    server.routes["DELETE /api/cards/8"] = serverError;
    await click("Delete Card 8");

    expect(await screen.findByText("Unable to remove the card.")).toBeInTheDocument();
    expect(screen.getByText("Card 8")).toBeInTheDocument();
  });

  it("opens a card through the URL", async () => {
    await start();
    await click("Edit Card 8");
    expect(window.location.hash).toBe("#/boards/1/cards/8");
  });

  it("sends one request per move and restores the board when it fails", async () => {
    const server = await start();
    server.routes["PATCH /api/cards/8"] = serverError;
    drop("card-8", { columnId: "col-2" });
    expect(column("2").getByText("Card 8")).toBeInTheDocument();

    expect(await screen.findByText("Unable to move the card.")).toBeInTheDocument();
    expect(column("1").getByText("Card 8")).toBeInTheDocument();
    expect(server.bodies("PATCH /api/cards/8")).toEqual([{ column_id: 2, position: 0 }]);
  });

  it("saves quick successive moves one at a time", async () => {
    const server = await start();
    let finishFirst: (response: Response) => void = () => undefined;
    server.routes["PATCH /api/cards/8"] = () =>
      new Promise((resolve) => {
        finishFirst = resolve;
      });
    server.routes["PATCH /api/cards/9"] = noContent;
    drop("card-8", { columnId: "col-2" });
    drop("card-9", { cardId: "card-8", columnId: "col-2" });
    await waitFor(() => expect(server.bodies("PATCH /api/cards/8")).toHaveLength(1));
    expect(server.bodies("PATCH /api/cards/9")).toEqual([]);

    await act(async () => finishFirst(noContent()));
    await waitFor(() =>
      expect(server.bodies("PATCH /api/cards/9")).toEqual([{ column_id: 2, position: 0 }])
    );
  });

  it("keeps the real position when moving onto a card in a filtered board", async () => {
    const cards = ["7", "8", "9"].map((id) => makeCard(id));
    const server = await start({
      ...boardResponse,
      columns: [
        { ...boardResponse.columns[0], cardIds: ["7", "8"] },
        { ...boardResponse.columns[1], cardIds: ["9"] },
      ],
      cards: Object.fromEntries(cards.map((card) => [card.id, card])),
    });
    server.routes["PATCH /api/cards/9"] = noContent;
    await userEvent.type(screen.getByLabelText("Search cards"), "card 8");
    expect(screen.queryByText("Card 7")).not.toBeInTheDocument();
    expect(screen.getByText("No matching cards")).toBeInTheDocument();
    drop("card-9", { cardId: "card-8", columnId: "col-1" });
    await waitFor(() =>
      expect(server.bodies("PATCH /api/cards/9")).toEqual([{ column_id: 1, position: 1 }])
    );

    await click("Clear filters");
    expect(await screen.findByText("Card 7")).toBeInTheDocument();
  });
});

describe("columns", () => {
  it.each(["Oops{Escape}", "{Enter}"])(
    "keeps the title when %s follows clearing it",
    async (keys) => {
      await start();
      const input = column("1").getByLabelText("Column title");
      await userEvent.clear(input);
      await userEvent.type(input, keys);
      expect(input).toHaveValue("Backlog");
    }
  );

  it("restores the saved title when a rename fails", async () => {
    const server = await start();
    server.routes["PATCH /api/columns/1"] = serverError;
    await userEvent.type(column("1").getByLabelText("Column title"), " changed{Enter}");

    expect(await screen.findByText("Unable to save column changes.")).toBeInTheDocument();
    expect(column("1").getByLabelText("Column title")).toHaveValue("Backlog");
    expect(server.bodies("PATCH /api/columns/1")).toEqual([{ title: "Backlog changed" }]);
  });

  it("adds, moves and marks columns", async () => {
    const server = await start();
    server.routes["POST /api/boards/1/columns"] = () => Response.json({ id: "3" });
    server.routes["PATCH /api/columns/1"] = noContent;
    await click("Add column");
    expect(column("1").getByText("Move left")).toBeDisabled();
    await userEvent.click(column("1").getByText("Move right"));
    await userEvent.click(column("1").getByText("Count cards as done"));

    await waitFor(() =>
      expect(server.bodies("PATCH /api/columns/1")).toEqual([
        { position: 1 },
        { is_done: true },
      ])
    );
    expect(server.bodies("POST /api/boards/1/columns")).toEqual([{ title: "New column" }]);
  });

  it("asks before deleting a column that has cards", async () => {
    const server = await start();
    server.routes["DELETE /api/columns/1"] = noContent;
    server.routes["DELETE /api/columns/2"] = noContent;
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);

    await userEvent.click(column("1").getByText("Delete column"));
    expect(confirm).toHaveBeenCalledWith('Delete "Backlog" and its 2 cards?');
    expect(server.bodies("DELETE /api/columns/1")).toEqual([]);

    await userEvent.click(column("2").getByText("Delete column"));
    await waitFor(() => expect(server.bodies("DELETE /api/columns/2")).toHaveLength(1));
    expect(confirm).toHaveBeenCalledOnce();
  });
});
