import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Home from "@/app/page";
import { SIGNED_OUT_EVENT } from "@/lib/api";
import { boardResponse, mockServer, noContent, rejected, user } from "@/test/data";

const summary = {
  id: "1",
  title: "Launch",
  description: "Spring release",
  owner: "Demo User",
  role: "owner",
  cardCount: 4,
  doneCount: 1,
};

const start = (signedIn: boolean, isAdmin = false) => {
  const server = mockServer({
    "GET /api/auth/me": signedIn
      ? () => Response.json({ ...user, isAdmin })
      : rejected("Please sign in.", 401),
    "GET /api/boards": () => Response.json([summary]),
    "GET /api/boards/1": () => Response.json(boardResponse),
    "GET /api/tasks": () => Response.json([]),
    "GET /api/users": () => Response.json([user]),
    "POST /api/auth/logout": noContent,
  });
  render(<Home />);
  return server;
};

const signIn = async (password: string) => {
  await userEvent.type(await screen.findByLabelText("Username"), "user");
  await userEvent.type(screen.getByLabelText("Password"), password);
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
};

describe("Home page", () => {
  it("signs in and lists the boards", async () => {
    const server = start(false);
    server.routes["POST /api/auth/login"] = () => Response.json(user);
    await signIn("password");

    expect(await screen.findByRole("link", { name: /Launch/ })).toHaveAttribute(
      "href",
      "#/boards/1"
    );
    expect(screen.getByText("1 of 4 cards done")).toBeInTheDocument();
    expect(server.bodies("POST /api/auth/login")).toEqual([
      { username: "user", password: "password" },
    ]);
  });

  it("shows why signing in failed", async () => {
    const server = start(false);
    server.routes["POST /api/auth/login"] = rejected("Incorrect username or password.", 400);
    await signIn("wrong");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Incorrect username or password."
    );
    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
  });

  it("registers a new account", async () => {
    const server = start(false);
    server.routes["POST /api/auth/register"] = () =>
      Response.json({ ...user, displayName: "Alice" });
    await userEvent.click(await screen.findByRole("button", { name: "Create an account" }));
    await userEvent.type(screen.getByLabelText("Username"), "alice");
    await userEvent.type(screen.getByLabelText(/^Password/), "long enough");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByText("Alice")).toBeInTheDocument();
    expect(server.bodies("POST /api/auth/register")).toEqual([
      { username: "alice", password: "long enough", display_name: null },
    ]);
  });

  it("keeps an existing session, and logs out", async () => {
    start(true);
    await userEvent.click(await screen.findByRole("button", { name: "Log out" }));
    expect(await screen.findByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
  });

  it("stays signed in when logging out fails", async () => {
    const server = start(true);
    server.routes["POST /api/auth/logout"] = rejected("Failed", 500);
    await userEvent.click(await screen.findByRole("button", { name: "Log out" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to log out");
    expect(screen.getByRole("navigation")).toBeInTheDocument();
  });

  it("returns to the login form when the session ends", async () => {
    start(true);
    await screen.findByRole("navigation");
    act(() => void window.dispatchEvent(new Event(SIGNED_OUT_EVENT)));
    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
  });

  it("opens the view in the URL", async () => {
    start(true);
    expect(await screen.findByRole("heading", { name: "Boards" })).toBeInTheDocument();
    window.location.hash = "#/boards/1";
    expect(await screen.findByRole("heading", { name: "Launch", level: 1 })).toBeInTheDocument();
    window.location.hash = "#/tasks";
    expect(await screen.findByRole("heading", { name: "My tasks" })).toBeInTheDocument();
    window.location.hash = "#/account";
    expect(await screen.findByRole("heading", { name: "Account" })).toBeInTheDocument();
  });

  it("shows user management to administrators only", async () => {
    window.location.hash = "#/users";
    start(true);
    expect(await screen.findByRole("heading", { name: "Boards" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Users" })).not.toBeInTheDocument();
  });

  it("lets administrators open user management", async () => {
    window.location.hash = "#/users";
    start(true, true);
    expect(await screen.findByRole("heading", { name: "Users" })).toBeInTheDocument();
  });
});
