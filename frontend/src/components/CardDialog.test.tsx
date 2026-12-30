import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { boardResponse, noContent, serverError } from "@/test/data";
import { click, start } from "@/test/workspace";

describe("card dialog", () => {
  it("saves only the fields that changed", async () => {
    const server = await start(boardResponse, "8");
    server.routes["PATCH /api/cards/8"] = noContent;
    const dialog = within(await screen.findByRole("dialog"));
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
