import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Workspace } from "@/components/Workspace";
import {
  boardResponse,
  makeCard,
  mockServer,
  noContent,
  rejected,
  serverError,
  user,
} from "@/test/data";
import { click, column, start, withRole, withTitle } from "@/test/workspace";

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
