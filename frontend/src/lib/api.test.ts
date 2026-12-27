import { vi } from "vitest";
import { errorMessage, fetchBoards, SIGNED_OUT_EVENT, toBoardData, updateCard } from "@/lib/api";
import { boardResponse, mockServer, noContent, rejected, serverError } from "@/test/data";

it("prefixes backend ids for drag-and-drop", () => {
  const board = toBoardData(boardResponse);

  expect(board).toMatchObject({ id: "1", title: "Launch", role: "owner" });
  expect(board.columns[0]).toEqual({
    id: "col-1",
    title: "Backlog",
    isDone: false,
    cardIds: ["card-8", "card-9"],
  });
  expect(board.cards["card-8"].id).toBe("card-8");
});

it("strips the prefix from requests", async () => {
  const { bodies } = mockServer({ "PATCH /api/cards/8": noContent });
  await updateCard("card-8", { due_date: null });
  expect(bodies("PATCH /api/cards/8")).toEqual([{ due_date: null }]);
});

it("announces that the session has ended", async () => {
  mockServer({ "GET /api/boards": rejected("Please sign in.", 401) });
  const listener = vi.fn();
  window.addEventListener(SIGNED_OUT_EVENT, listener);
  await expect(fetchBoards()).rejects.toThrow("Please sign in.");
  window.removeEventListener(SIGNED_OUT_EVENT, listener);
  expect(listener).toHaveBeenCalledOnce();
});

it("shows server messages only for rejected requests", async () => {
  const messageFor = async (handler: () => Response) => {
    mockServer({ "GET /api/boards": handler });
    return errorMessage(await fetchBoards().catch((error) => error), "Fallback");
  };
  expect(await messageFor(rejected("Taken"))).toBe("Taken");
  expect(await messageFor(serverError)).toBe("Fallback");
  // Validation errors have a list of problems instead of a message.
  expect(await messageFor(() => Response.json({ detail: [] }, { status: 422 }))).toBe(
    "Please check what you entered and try again."
  );
  expect(errorMessage(new TypeError("offline"), "Fallback")).toBe("Fallback");
});
