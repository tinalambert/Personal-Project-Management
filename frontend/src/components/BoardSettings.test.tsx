import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import type { Role } from "@/lib/kanban";
import { noContent, rejected } from "@/test/data";
import { click, start, withRole } from "@/test/workspace";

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

  it("does not send blank names", async () => {
    const server = await openSettings();
    for (const [field, button, route] of [
      ["Title", "Save details", "PATCH /api/boards/1"],
      ["Username to add", "Add member", "POST /api/boards/1/members"],
      ["Label name", "Add label", "POST /api/boards/1/labels"],
    ] as const) {
      server.routes[route] = noContent;
      await userEvent.clear(screen.getByLabelText(field));
      await userEvent.type(screen.getByLabelText(field), "  ");
      await click(button);
      expect(server.bodies(route)).toEqual([]);
    }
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
