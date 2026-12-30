import { boardHref, parseRoute } from "@/lib/route";

it.each([
  ["", { page: "boards" }],
  ["#/unknown", { page: "boards" }],
  ["#/tasks", { page: "tasks" }],
  ["#/users", { page: "users" }],
  [boardHref("3"), { page: "board", boardId: "3", cardId: null }],
  [boardHref("3", "9"), { page: "board", boardId: "3", cardId: "9" }],
])("parses %s", (hash, route) => {
  expect(parseRoute(hash)).toEqual(route);
});
