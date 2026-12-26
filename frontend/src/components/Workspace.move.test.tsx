import type * as DndCore from "@dnd-kit/core";
import type { DragEndEvent } from "@dnd-kit/core";
import { act, render, screen, within } from "@testing-library/react";
import { StrictMode } from "react";
import { vi } from "vitest";
import { Workspace } from "@/components/Workspace";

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

const board = {
  board: { id: "1", title: "My Board" },
  columns: [
    { id: "1", title: "Backlog", position: 0, cardIds: ["9"] },
    { id: "2", title: "Done", position: 1, cardIds: [] },
  ],
  cards: { "9": { id: "9", title: "Moving card", details: "" } },
};

it("sends one request per move and restores the board when it fails", async () => {
  const fetchSpy = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (input) =>
      String(input) === "/api/board"
        ? Response.json(board)
        : Response.json({ detail: "Failed" }, { status: 500 })
    );
  render(
    <StrictMode>
      <Workspace username="user" onLogout={() => undefined} />
    </StrictMode>
  );
  await screen.findByText("Moving card");

  act(() =>
    dnd.endDrag?.({
      active: { data: { current: { cardId: "card-9", columnId: "col-1" } } },
      over: { data: { current: { columnId: "col-2" } } },
    } as unknown as DragEndEvent)
  );
  expect(
    within(screen.getByTestId("column-col-2")).getByText("Moving card")
  ).toBeInTheDocument();

  expect(await screen.findByText("Unable to move the card.")).toBeInTheDocument();
  expect(
    within(screen.getByTestId("column-col-1")).getByText("Moving card")
  ).toBeInTheDocument();
  const moves = fetchSpy.mock.calls.filter(([url]) => url === "/api/cards/9");
  expect(moves).toHaveLength(1);
  expect(JSON.parse(String(moves[0][1]?.body))).toEqual({ column_id: 2, position: 0 });
  vi.restoreAllMocks();
});
