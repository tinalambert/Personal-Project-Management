import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { AccountView } from "@/components/AccountView";
import { BoardList } from "@/components/BoardList";
import { TasksView } from "@/components/TasksView";
import { UsersView } from "@/components/UsersView";
import { SIGNED_OUT_EVENT, type User } from "@/lib/api";
import { daysFromToday } from "@/lib/kanban";
import { mockServer, noContent, rejected, serverError, user } from "@/test/data";

const click = (name: string | RegExp) =>
  userEvent.click(screen.getByRole("button", { name }));

describe("BoardList", () => {
  it("creates a board and opens it", async () => {
    const server = mockServer({
      "GET /api/boards": () => Response.json([]),
      "POST /api/boards": () => Response.json({ id: "7" }, { status: 201 }),
    });
    render(<BoardList />);
    await userEvent.type(screen.getByLabelText("Board title"), "Launch");
    await click("Create board");

    await waitFor(() => expect(window.location.hash).toBe("#/boards/7"));
    expect(server.bodies("POST /api/boards")).toEqual([{ title: "Launch", description: "" }]);
  });

  it("can retry after failing to load", async () => {
    const server = mockServer({ "GET /api/boards": serverError });
    render(<BoardList />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to load your boards.");

    server.routes["GET /api/boards"] = () =>
      Response.json([
        {
          id: "2",
          title: "Team",
          description: "",
          owner: "Alice",
          role: "viewer",
          cardCount: 0,
          doneCount: 0,
        },
      ]);
    await click("Retry");
    expect(await screen.findByText("Alice (viewer)")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("TasksView", () => {
  it("links to each card and marks overdue ones", async () => {
    const task = { priority: "none", column: "Backlog", boardId: "3", board: "Launch" };
    mockServer({
      "GET /api/tasks": () =>
        Response.json([
          { ...task, id: "9", title: "Late", dueDate: daysFromToday(-1), priority: "high" },
          { ...task, id: "10", title: "Later", dueDate: null },
        ]),
    });
    render(<TasksView />);

    const late = await screen.findByRole("link", { name: /Late.*high.*Overdue/ });
    expect(late).toHaveAttribute("href", "#/boards/3/cards/9");
    expect(screen.getByRole("link", { name: /Later/ })).not.toHaveTextContent("Overdue");
  });

  it("explains an empty list", async () => {
    mockServer({ "GET /api/tasks": () => Response.json([]) });
    render(<TasksView />);
    expect(await screen.findByText(/Nothing to do/)).toBeInTheDocument();
  });
});

describe("AccountView", () => {
  it("saves the display name", async () => {
    const onUserChange = vi.fn();
    const saved = { ...user, displayName: "Sam" };
    const server = mockServer({ "PATCH /api/auth/me": () => Response.json(saved) });
    render(<AccountView user={user} onUserChange={onUserChange} />);
    await userEvent.clear(screen.getByLabelText("Display name"));
    await userEvent.type(screen.getByLabelText("Display name"), "Sam");
    await click("Save profile");

    expect(await screen.findByText("Profile saved.")).toBeInTheDocument();
    expect(onUserChange).toHaveBeenCalledWith(saved);
    expect(server.bodies("PATCH /api/auth/me")).toEqual([{ display_name: "Sam" }]);
  });

  it("changes the password", async () => {
    const server = mockServer({
      "POST /api/auth/password": rejected("Your password is incorrect.", 400),
    });
    render(<AccountView user={user} onUserChange={vi.fn()} />);
    await userEvent.type(screen.getByLabelText("Current password"), "old password");
    await userEvent.type(screen.getByLabelText(/^New password/), "new password");
    await click("Change password");
    expect(await screen.findByRole("alert")).toHaveTextContent("Your password is incorrect.");

    server.routes["POST /api/auth/password"] = noContent;
    await click("Change password");
    expect(await screen.findByText(/^Password changed/)).toBeInTheDocument();
    expect(server.bodies("POST /api/auth/password")[1]).toEqual({
      current_password: "old password",
      new_password: "new password",
    });
    expect(screen.getByLabelText("Current password")).toHaveValue("");
  });

  it("deletes the account only once confirmed", async () => {
    const server = mockServer({ "POST /api/auth/delete-account": noContent });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const signedOut = vi.fn();
    window.addEventListener(SIGNED_OUT_EVENT, signedOut);
    render(<AccountView user={user} onUserChange={vi.fn()} />);

    await userEvent.type(screen.getByLabelText("Confirm your password"), "password");
    await click("Delete account");
    expect(server.bodies("POST /api/auth/delete-account")).toEqual([]);

    confirm.mockReturnValue(true);
    await click("Delete account");
    await waitFor(() => expect(signedOut).toHaveBeenCalled());
    expect(server.bodies("POST /api/auth/delete-account")).toEqual([
      { password: "password" },
    ]);
    window.removeEventListener(SIGNED_OUT_EVENT, signedOut);
  });
});

describe("UsersView", () => {
  const bob: User = { ...user, id: "2", username: "bob", displayName: "Bob" };

  const renderUsers = async () => {
    const server = mockServer({
      "GET /api/users": () => Response.json([user, bob]),
      "POST /api/users": () => Response.json(bob, { status: 201 }),
      "PATCH /api/users/2": () => Response.json(bob),
      "DELETE /api/users/2": noContent,
    });
    render(<UsersView currentUserId="1" />);
    await screen.findByRole("listitem", { name: "bob" });
    return server;
  };

  it("does not offer changes to your own account", async () => {
    await renderUsers();
    const own = within(screen.getByRole("listitem", { name: "user" }));
    expect(own.getByText("You")).toBeInTheDocument();
    expect(own.queryByRole("button")).not.toBeInTheDocument();
  });

  it("adds, promotes and deletes users", async () => {
    const server = await renderUsers();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    await userEvent.type(screen.getByLabelText("Username"), "carol");
    await userEvent.type(screen.getByLabelText("Password"), "long enough");
    await userEvent.click(screen.getByLabelText("Administrator"));
    await click("Add user");
    await waitFor(() => expect(screen.getByLabelText("Username")).toHaveValue(""));
    expect(server.bodies("POST /api/users")).toEqual([
      { username: "carol", password: "long enough", is_admin: true },
    ]);

    await click("Make administrator");
    await click("Delete");
    await waitFor(() => expect(server.bodies("DELETE /api/users/2")).toHaveLength(1));
    expect(server.bodies("PATCH /api/users/2")).toEqual([{ is_admin: true }]);
  });

  it("resets a password", async () => {
    const server = await renderUsers();
    await click("Reset password");
    await userEvent.type(screen.getByLabelText("New password for bob"), "new password");
    await click("Set password");
    await waitFor(() =>
      expect(screen.queryByLabelText("New password for bob")).not.toBeInTheDocument()
    );
    expect(server.bodies("PATCH /api/users/2")).toEqual([{ password: "new password" }]);
  });

  it("shows why a change was refused", async () => {
    const server = await renderUsers();
    server.routes["POST /api/users"] = rejected("That username is taken.");
    await userEvent.type(screen.getByLabelText("Username"), "bob");
    await userEvent.type(screen.getByLabelText("Password"), "long enough");
    await click("Add user");
    expect(await screen.findByRole("alert")).toHaveTextContent("That username is taken.");
    expect(screen.getByLabelText("Username")).toHaveValue("bob");
  });
});
