import type * as DndCore from "@dnd-kit/core";
import type { DragEndEvent } from "@dnd-kit/core";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { vi } from "vitest";
import { Workspace } from "@/components/Workspace";
import type { BoardResponse } from "@/lib/api";
import type { Role } from "@/lib/kanban";
import {
  boardResponse,
  makeCard,
  mockServer,
  noContent,
  rejected,
  serverError,
  user,
} from "@/test/data";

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

const withRole = (role: Role): BoardResponse => ({
  ...boardResponse,
  board: { ...boardResponse.board, role },
});

const withTitle = (title: string): BoardResponse => ({
  ...boardResponse,
  columns: [{ ...boardResponse.columns[0], title }, boardResponse.columns[1]],
});

const start = async (board = boardResponse, openCardId: string | null = null) => {
  const server = mockServer({
    "GET /api/boards/1": () => Response.json(board),
    "GET /api/cards/8": () => Response.json({ checklist: [], comments: [] }),
  });
  render(
    <StrictMode>
      <Workspace user={user} boardId="1" openCardId={openCardId} />
    </StrictMode>
  );
  await screen.findByText("Card 8");
  return server;
};

const column = (id: string) => within(screen.getByTestId(`column-col-${id}`));
const click = (name: string | RegExp) =>
  userEvent.click(screen.getByRole("button", { name }));

const sendChat = async (message: string) => {
  await userEvent.type(screen.getByLabelText("Chat message"), message);
  await click("Send");
};

describe("loading", () => {
  it("offers a retry when the board cannot be loaded", async () => {
    const server = mockServer({ "GET /api/boards/1": rejected("Board not found.", 404) });
    render(<Workspace user={user} boardId="1" openCardId={null} />);
    expect(await screen.findByText("Board not found.")).toBeInTheDocument();

    server.routes["GET /api/boards/1"] = () => Response.json(boardResponse);
    await click("Retry");
    expect(await screen.findByRole("heading", { name: "Launch" })).toBeInTheDocument();
  });

  it("picks up changes by others when the page regains focus", async () => {
    const server = await start();
    server.routes["GET /api/boards/1"] = () => Response.json(withTitle("Renamed"));
    fireEvent.focus(window);
    expect(await screen.findByDisplayValue("Renamed")).toBeInTheDocument();
  });

  it("ignores a board response that is older than a later change", async () => {
    const server = await start();
    let finishStaleLoad: (response: Response) => void = () => undefined;
    server.routes["PATCH /api/columns/1"] = noContent;
    server.routes["GET /api/boards/1"] = () =>
      new Promise((resolve) => {
        finishStaleLoad = resolve;
      });
    await userEvent.type(column("1").getByLabelText("Column title"), " one{Enter}");
    await waitFor(() => expect(server.bodies("PATCH /api/columns/1")).toHaveLength(1));

    const staleLoad = finishStaleLoad;
    server.routes["GET /api/boards/1"] = () => Response.json(withTitle("Backlog one two"));
    await userEvent.type(column("1").getByLabelText("Column title"), " two{Enter}");
    staleLoad(Response.json(boardResponse));

    await waitFor(() =>
      expect(screen.queryByText("Saving changes")).not.toBeInTheDocument()
    );
    expect(column("1").getByLabelText("Column title")).toHaveValue("Backlog one two");
  });
});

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

it("drops a filter whose label or member has gone", async () => {
  const server = await start({
    ...boardResponse,
    cards: { ...boardResponse.cards, "8": makeCard("8", { labelIds: ["5"], assigneeId: "2" }) },
  });
  await userEvent.selectOptions(screen.getByLabelText("Filter by label"), "Bug");
  await userEvent.selectOptions(screen.getByLabelText("Filter by assignee"), "Alice");
  expect(screen.queryByText("Card 9")).not.toBeInTheDocument();

  server.routes["GET /api/boards/1"] = () =>
    Response.json({ ...boardResponse, labels: [], members: [boardResponse.members[0]] });
  fireEvent.focus(window);
  expect(await screen.findByText("Card 9")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();
});

it("gives viewers a read-only board", async () => {
  await start(withRole("viewer"));
  expect(screen.getByText("View only")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "View Card 8" })).toBeInTheDocument();
  expect(column("1").getByLabelText("Column title")).toHaveAttribute("readonly");
  expect(screen.queryByLabelText("Chat message")).not.toBeInTheDocument();
  for (const name of [/^Delete/, "Add a card", "Add column"]) {
    expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
  }
});

it("shows the activity", async () => {
  const server = await start();
  server.routes["GET /api/boards/1/activity"] = () =>
    Response.json([
      { id: "2", user: null, text: 'deleted card "Old"', createdAt: "2027-01-01T00:00:00Z" },
    ]);
  await click("Activity");
  expect(await screen.findByText('deleted card "Old"')).toBeInTheDocument();
  expect(screen.getByText("Deleted user")).toBeInTheDocument();
  await click("Close");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

describe("chat", () => {
  it("reloads the board after a reply, and clears an earlier board error", async () => {
    const server = await start();
    server.routes["DELETE /api/cards/8"] = serverError;
    await click("Delete Card 8");
    await screen.findByText("Unable to remove the card.");

    server.routes["POST /api/boards/1/chat"] = () => {
      server.routes["GET /api/boards/1"] = () => Response.json(withTitle("After chat"));
      return Response.json({ response: "Done.", actionCount: 1 });
    };
    await sendChat("Change it");
    expect(await screen.findByText("Done.")).toBeInTheDocument();
    expect(await screen.findByDisplayValue("After chat")).toBeInTheDocument();
    expect(screen.queryByText("Unable to remove the card.")).not.toBeInTheDocument();
  });

  it("recovers after a failed message", async () => {
    const server = await start();
    const loads = server.bodies("GET /api/boards/1").length;
    server.routes["POST /api/boards/1/chat"] = serverError;
    await sendChat("First");
    expect(await screen.findByText("Server detail")).toBeInTheDocument();
    expect(await screen.findByDisplayValue("First")).toBeInTheDocument();
    expect(server.bodies("GET /api/boards/1")).toHaveLength(loads + 1);

    server.routes["POST /api/boards/1/chat"] = () =>
      Response.json({ response: "Hello", actionCount: 0 });
    await userEvent.clear(screen.getByLabelText("Chat message"));
    await sendChat("Second");
    expect(await screen.findByText("Hello")).toBeInTheDocument();
    expect(server.bodies("POST /api/boards/1/chat")[1]).toEqual({
      message: "Second",
      history: [],
    });
    expect(screen.queryByText("Server detail")).not.toBeInTheDocument();
  });

  it("does not send while a word is being composed", async () => {
    const server = await start();
    const input = screen.getByLabelText("Chat message");
    await userEvent.type(input, "nihon");
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    expect(input).toHaveValue("nihon");
    expect(server.bodies("POST /api/boards/1/chat")).toEqual([]);
  });
});

describe("card dialog", () => {
  it("saves only the fields that changed", async () => {
    const server = await start(boardResponse, "8");
    server.routes["PATCH /api/cards/8"] = noContent;
    const dialog = within(screen.getByRole("dialog"));
    await userEvent.selectOptions(dialog.getByLabelText("Priority"), "high");
    await userEvent.selectOptions(dialog.getByLabelText("Assignee"), "Alice");
    fireEvent.change(dialog.getByLabelText("Due date"), { target: { value: "2027-02-03" } });
    await userEvent.click(dialog.getByRole("button", { name: "Bug" }));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(server.bodies("PATCH /api/cards/8")).toEqual([
        { priority: "high", assignee_id: 2, due_date: "2027-02-03", label_ids: [5] },
      ])
    );
  });

  it("sends nothing when nothing changed", async () => {
    window.location.hash = "#/boards/1/cards/8";
    const server = await start(boardResponse, "8");
    await click("Save");
    await waitFor(() => expect(window.location.hash).toBe("#/boards/1"));
    expect(server.bodies("PATCH /api/cards/8")).toEqual([]);
  });

  it("asks before closing with unsaved changes", async () => {
    window.location.hash = "#/boards/1/cards/8";
    await start(boardResponse, "8");
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await userEvent.type(screen.getByLabelText("Card title"), " changed");
    await click("Close");
    // The browser sends this event for the Escape key.
    const cancelled = fireEvent(
      screen.getByRole("dialog"),
      new Event("cancel", { cancelable: true })
    );
    expect(cancelled).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(window.location.hash).toBe("#/boards/1/cards/8");

    confirm.mockReturnValue(true);
    await click("Close");
    expect(window.location.hash).toBe("#/boards/1");
  });

  it("keeps an unposted comment when the card is saved", async () => {
    window.location.hash = "#/boards/1/cards/8";
    const server = await start(boardResponse, "8");
    server.routes["PATCH /api/cards/8"] = noContent;
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await userEvent.type(await screen.findByLabelText("New comment"), "Draft");
    await userEvent.type(screen.getByLabelText("Card title"), " changed");
    await click("Save");
    await waitFor(() => expect(confirm).toHaveBeenCalledOnce());
    expect(server.bodies("PATCH /api/cards/8")).toEqual([{ title: "Card 8 changed" }]);
    expect(screen.getByLabelText("New comment")).toHaveValue("Draft");
    expect(window.location.hash).toBe("#/boards/1/cards/8");

    // The title is saved, so saving again must not send it again.
    confirm.mockReturnValue(true);
    await click("Save");
    await waitFor(() => expect(window.location.hash).toBe("#/boards/1"));
    expect(server.bodies("PATCH /api/cards/8")).toHaveLength(1);
  });

  it("closes without asking when nothing changed", async () => {
    window.location.hash = "#/boards/1/cards/8";
    await start(boardResponse, "8");
    const confirm = vi.spyOn(window, "confirm");
    await click("Close");
    expect(window.location.hash).toBe("#/boards/1");
    expect(confirm).not.toHaveBeenCalled();
  });

  it("stays open with its text when saving fails", async () => {
    const server = await start(boardResponse, "8");
    server.routes["PATCH /api/cards/8"] = serverError;
    await userEvent.type(screen.getByLabelText("Card title"), " changed");
    await click("Save");
    expect(await screen.findByText("Unable to save card changes.")).toBeInTheDocument();
    expect(screen.getByLabelText("Card title")).toHaveValue("Card 8 changed");
  });

  it("manages the checklist and comments", async () => {
    const server = await start(boardResponse, "8");
    const discussion = {
      checklist: [{ id: "3", text: "Step one", done: false }],
      comments: [
        {
          id: "4",
          body: "Looks good",
          createdAt: "2027-01-01T00:00:00Z",
          authorId: null,
          author: null,
        },
      ],
    };
    server.routes["GET /api/cards/8"] = () => Response.json(discussion);
    server.routes["POST /api/cards/8/checklist"] = () => Response.json({ id: "3" });
    server.routes["PATCH /api/checklist/3"] = noContent;
    server.routes["DELETE /api/checklist/3"] = noContent;
    server.routes["POST /api/cards/8/comments"] = () => Response.json({ id: "4" });
    server.routes["DELETE /api/comments/4"] = noContent;

    await userEvent.type(await screen.findByLabelText("New checklist item"), "Step one{Enter}");
    await userEvent.click(await screen.findByLabelText("Step one"));
    await waitFor(() =>
      expect(server.bodies("PATCH /api/checklist/3")).toEqual([{ done: true }])
    );
    await waitFor(() => expect(screen.getByLabelText("Step one")).toBeEnabled());
    await click("Delete item Step one");
    await waitFor(() => expect(server.bodies("DELETE /api/checklist/3")).toHaveLength(1));

    await waitFor(() => expect(screen.getByRole("button", { name: "Comment" })).toBeEnabled());
    await userEvent.type(screen.getByLabelText("New comment"), "Looks good");
    await click("Comment");
    await waitFor(() => expect(screen.getByLabelText("New comment")).toHaveValue(""));
    expect(server.bodies("POST /api/cards/8/comments")).toEqual([{ body: "Looks good" }]);
    // The board owner may delete anyone's comment.
    await click("Delete comment");
    await waitFor(() => expect(server.bodies("DELETE /api/comments/4")).toHaveLength(1));
  });
});

describe("board settings", () => {
  const openSettings = async (role: Role = "owner") => {
    const server = await start(withRole(role));
    await click("Settings");
    return server;
  };

  it("saves the title and description", async () => {
    const server = await openSettings();
    server.routes["PATCH /api/boards/1"] = noContent;
    await userEvent.type(screen.getByLabelText("Title"), " 2");
    await userEvent.type(screen.getByLabelText("Description"), "Spring");
    await click("Save details");
    await waitFor(() =>
      expect(server.bodies("PATCH /api/boards/1")).toEqual([
        { title: "Launch 2", description: "Spring" },
      ])
    );
  });

  it("asks before closing with unsaved text", async () => {
    await openSettings();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await userEvent.type(screen.getByLabelText("Description"), "Draft");
    await click("Close");
    expect(confirm).toHaveBeenCalledOnce();
    expect(screen.getByLabelText("Description")).toHaveValue("Draft");
    await userEvent.clear(screen.getByLabelText("Description"));
    await click("Close");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("manages members", async () => {
    const server = await openSettings();
    server.routes["POST /api/boards/1/members"] = rejected("User not found.", 404);
    server.routes["PATCH /api/boards/1/members/2"] = noContent;
    server.routes["DELETE /api/boards/1/members/2"] = noContent;
    await userEvent.type(screen.getByLabelText("Username to add"), "bob");
    await click("Add member");
    expect(await screen.findByText("User not found.")).toBeInTheDocument();
    expect(screen.getByLabelText("Username to add")).toHaveValue("bob");

    await userEvent.selectOptions(screen.getByLabelText("Role of alice"), "viewer");
    await waitFor(() => expect(screen.getByLabelText("Role of alice")).toBeEnabled());
    await click("Remove alice");
    await waitFor(() =>
      expect(server.bodies("DELETE /api/boards/1/members/2")).toHaveLength(1)
    );
    expect(server.bodies("PATCH /api/boards/1/members/2")).toEqual([{ role: "viewer" }]);
  });

  it("lets editors manage labels but not members or details", async () => {
    const server = await openSettings("editor");
    server.routes["POST /api/boards/1/labels"] = () => Response.json({ id: "6" });
    server.routes["DELETE /api/labels/5"] = noContent;
    expect(screen.queryByLabelText("Username to add")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save details" })).not.toBeInTheDocument();

    await userEvent.type(screen.getByLabelText("Label name"), "Idea");
    await userEvent.selectOptions(screen.getByLabelText("Label color"), "blue");
    await click("Add label");
    await waitFor(() => expect(screen.getByLabelText("Label name")).toHaveValue(""));
    await click("Delete label Bug");
    await waitFor(() => expect(server.bodies("DELETE /api/labels/5")).toHaveLength(1));
    expect(server.bodies("POST /api/boards/1/labels")).toEqual([
      { name: "Idea", color: "blue" },
    ]);
  });

  it.each([
    ["owner", "Delete board", "DELETE /api/boards/1"],
    ["viewer", "Leave board", "DELETE /api/boards/1/members/1"],
  ] as const)("lets the %s use %s", async (role, button, route) => {
    window.location.hash = "#/boards/1";
    const server = await openSettings(role);
    server.routes[route] = noContent;
    vi.spyOn(window, "confirm").mockReturnValue(true);
    await click(button);
    await waitFor(() => expect(window.location.hash).toBe("#/"));
    expect(server.bodies(route)).toHaveLength(1);
  });
});
