import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, vi } from "vitest";
import { Workspace } from "@/components/Workspace";

const board = {
  board: { id: "1", title: "My Board" },
  columns: [{ id: "1", title: "Backlog", position: 0, cardIds: ["9"] }],
  cards: { "9": { id: "9", title: "Existing card", details: "" } },
};

type Handler = (init?: RequestInit) => Response | Promise<Response>;

const serverError = () => Response.json({ detail: "Server detail" }, { status: 500 });

let routes: Record<string, Handler>;
let boardLoads: number;

const renderWorkspace = async () => {
  const view = render(<Workspace username="user" onLogout={() => undefined} />);
  await screen.findByText("Existing card");
  return view;
};

const sendChat = async (message: string) => {
  await userEvent.type(screen.getByLabelText("Chat message"), message);
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
};

describe("Workspace", () => {
  beforeEach(() => {
    boardLoads = 0;
    routes = {
      "/api/board": () => {
        boardLoads += 1;
        return Response.json(board);
      },
    };
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) =>
      routes[String(input)](init)
    );
  });

  afterEach(() => vi.restoreAllMocks());

  it("keeps the form and its text when adding a card fails", async () => {
    routes["/api/cards"] = serverError;
    await renderWorkspace();
    await userEvent.click(screen.getByRole("button", { name: /add a card/i }));
    await userEvent.type(screen.getByLabelText("New card title"), "My draft");
    await userEvent.click(screen.getByRole("button", { name: "Add card" }));

    expect(await screen.findByText("Unable to add the card.")).toBeInTheDocument();
    expect(screen.getByLabelText("New card title")).toHaveValue("My draft");
  });

  it("keeps the edit form and its text when saving fails", async () => {
    routes["/api/cards/9"] = serverError;
    await renderWorkspace();
    await userEvent.click(screen.getByRole("button", { name: "Edit Existing card" }));
    await userEvent.type(screen.getByLabelText("Card title"), " changed");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(
      await screen.findByText("Unable to save card changes.")
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Card title")).toHaveValue("Existing card changed");
  });

  it("restores the saved title when a column rename fails", async () => {
    routes["/api/columns/1"] = serverError;
    await renderWorkspace();
    await userEvent.type(screen.getByLabelText("Column title"), " changed{Enter}");

    expect(
      await screen.findByText("Unable to save column changes.")
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Column title")).toHaveValue("Backlog");
  });

  it("restores the card when deleting fails", async () => {
    routes["/api/cards/9"] = serverError;
    await renderWorkspace();
    await userEvent.click(
      screen.getByRole("button", { name: "Delete Existing card" })
    );

    expect(await screen.findByText("Unable to remove the card.")).toBeInTheDocument();
    expect(screen.getByText("Existing card")).toBeInTheDocument();
  });

  it("recovers after a failed chat message", async () => {
    routes["/api/chat"] = serverError;
    await renderWorkspace();
    await sendChat("First");

    expect(await screen.findByText("Server detail")).toBeInTheDocument();
    expect(screen.getByLabelText("Chat message")).toHaveValue("First");
    expect(boardLoads).toBe(2);

    let body = {};
    routes["/api/chat"] = (init) => {
      body = JSON.parse(String(init?.body));
      return Response.json({ response: "Hello", actions: [], board });
    };
    await userEvent.clear(screen.getByLabelText("Chat message"));
    await sendChat("Second");

    expect(await screen.findByText("Hello")).toBeInTheDocument();
    expect(body).toMatchObject({ message: "Second", history: [] });
    expect(screen.queryByText("Server detail")).not.toBeInTheDocument();
  });

  it("ignores a board response that is older than a later change", async () => {
    await renderWorkspace();
    let finishStaleLoad: (response: Response) => void = () => undefined;
    routes["/api/columns/1"] = () => Response.json({ status: "ok" });
    routes["/api/board"] = () =>
      new Promise((resolve) => {
        finishStaleLoad = resolve;
      });
    await userEvent.type(screen.getByLabelText("Column title"), " one{Enter}");

    const staleLoad = finishStaleLoad;
    const renamed = {
      ...board,
      columns: [{ ...board.columns[0], title: "Backlog one two" }],
    };
    routes["/api/board"] = () => Response.json(renamed);
    await userEvent.type(screen.getByLabelText("Column title"), " two{Enter}");
    staleLoad(Response.json(board));

    await waitFor(() =>
      expect(screen.queryByText("Saving changes")).not.toBeInTheDocument()
    );
    expect(screen.getByLabelText("Column title")).toHaveValue("Backlog one two");
  });
});
