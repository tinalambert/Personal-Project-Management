import { vi } from "vitest";
import type { BoardResponse, User } from "@/lib/api";
import type { Card } from "@/lib/kanban";

export const makeCard = (id: string, changes: Partial<Card> = {}): Card => ({
  id,
  title: `Card ${id}`,
  details: "",
  priority: "none",
  dueDate: null,
  assigneeId: null,
  labelIds: [],
  commentCount: 0,
  checklistTotal: 0,
  checklistDone: 0,
  ...changes,
});

export const user: User = {
  id: "1",
  username: "user",
  displayName: "Demo User",
  isAdmin: false,
  createdAt: "2027-01-01T00:00:00Z",
};

// Board 1: Backlog holds cards 8 and 9, and Done is empty.
export const boardResponse: BoardResponse = {
  board: { id: "1", title: "Launch", description: "", role: "owner" },
  columns: [
    { id: "1", title: "Backlog", position: 0, isDone: false, cardIds: ["8", "9"] },
    { id: "2", title: "Done", position: 1, isDone: true, cardIds: [] },
  ],
  cards: { "8": makeCard("8"), "9": makeCard("9") },
  labels: [{ id: "5", name: "Bug", color: "red" }],
  members: [
    { id: "1", username: "user", displayName: "Demo User", role: "owner" },
    { id: "2", username: "alice", displayName: "Alice", role: "editor" },
  ],
};

type Handler = (body: unknown) => Response | Promise<Response>;

export const noContent = () => new Response(null, { status: 204 });
export const serverError = () =>
  Response.json({ detail: "Server detail" }, { status: 500 });
export const rejected = (detail: string, status = 409) => () =>
  Response.json({ detail }, { status });

// Replaces fetch. Routes look like "GET /api/boards", and can be changed mid-test.
export const mockServer = (routes: Record<string, Handler>) => {
  const calls: Array<{ route: string; body: unknown }> = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const route = `${init?.method} ${String(input)}`;
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ route, body });
    if (!routes[route]) {
      throw new Error(`Unexpected request: ${route}`);
    }
    return routes[route](body);
  });
  return {
    routes,
    bodies: (route: string) =>
      calls.filter((call) => call.route === route).map((call) => call.body),
  };
};
