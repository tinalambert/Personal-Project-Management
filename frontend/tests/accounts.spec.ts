import { randomUUID } from "node:crypto";
import { expect, PASSWORD, test } from "./fixtures";

test("registers, signs out, signs in and deletes the account", async ({ page }) => {
  const username = `e2e-${randomUUID().slice(0, 12)}`;
  await page.goto("/");
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Display name").fill("Robin");
  await page.getByLabel(/^Password/).fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("link", { name: /My Board/ })).toBeVisible();
  await expect(page.getByText("Robin")).toBeVisible();

  // The session survives a reload, but not signing out.
  await page.reload();
  await expect(page.getByRole("link", { name: /My Board/ })).toBeVisible();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();

  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill("wrong password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Incorrect username or password.")).toBeVisible();
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();

  await page.getByRole("link", { name: "Account" }).click();
  await page.getByLabel("Confirm your password").fill(PASSWORD);
  page.on("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Delete account" }).click();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
});

test("creates, renames and deletes boards", async ({ page, account }) => {
  await page.goto("/");
  await page.getByLabel("Board title").fill("Launch");
  await page.getByLabel("Board description").fill("Spring release");
  await page.getByRole("button", { name: "Create board" }).click();
  await expect(page.getByRole("heading", { name: "Launch" })).toBeVisible();
  await expect(page.getByTestId(/^column-/)).toHaveCount(5);

  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("textbox", { name: "Title", exact: true }).fill("Relaunch");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByRole("heading", { name: "Relaunch" })).toBeVisible();

  page.on("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Delete board" }).click();
  await expect(page.getByRole("heading", { name: "Boards" })).toBeVisible();
  await expect(page.getByRole("link", { name: /cards done/ })).toHaveCount(1);
  expect((await account.board()).board.title).toBe("My Board");
});

test("shares a board with an editor, then a viewer", async ({
  page,
  account,
  createAccount,
}) => {
  const owner = await createAccount();
  await owner.addCard(0, "Shared card");
  await owner.post(`/api/boards/${owner.boardId}/members`, {
    username: account.username,
    role: "editor",
  });

  await page.goto(`/#/boards/${owner.boardId}`);
  await page.getByRole("button", { name: "Edit Shared card" }).click();
  await page.getByLabel("Card title").fill("Edited by a member");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  expect(Object.values((await owner.board()).cards)[0].title).toBe("Edited by a member");

  await owner.api.patch(`/api/boards/${owner.boardId}/members/${account.id}`, {
    data: { role: "viewer" },
  });
  await page.reload();
  await expect(page.getByText("View only")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add a card" })).toHaveCount(0);

  // Without edit access the card cannot be dragged.
  const card = (await page.getByRole("article").boundingBox())!;
  await page.mouse.move(card.x + 40, card.y + 15);
  await page.mouse.down();
  await page.mouse.move(card.x + 400, card.y + 60, { steps: 10 });
  await page.mouse.up();
  await expect(page.getByTestId(/^column-/).first().getByRole("article")).toHaveCount(1);

  await page.getByRole("button", { name: "View Edited by a member" }).click();
  await expect(page.getByLabel("Card title")).toBeDisabled();
});

test("an administrator adds, promotes and deletes a user", async ({ page }) => {
  await page.goto("/");
  const login = await page.request.post("/api/auth/login", {
    data: { username: "user", password: "password" },
  });
  test.skip(!login.ok(), "Needs the demo administrator with its original password.");
  await page.goto("/#/users");
  await page.reload();

  const username = `e2e-${randomUUID().slice(0, 12)}`;
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Add user" }).click();
  const row = page.getByRole("listitem", { name: username });
  await row.getByRole("button", { name: "Make administrator" }).click();
  await expect(row.getByText(/administrator/).first()).toBeVisible();
  await expect(row.getByRole("button", { name: "Remove administrator" })).toBeVisible();

  await row.getByRole("button", { name: "Reset password" }).click();
  await row.getByLabel(`New password for ${username}`).fill("another password");
  await row.getByRole("button", { name: "Set password" }).click();
  await expect(row.getByRole("button", { name: "Reset password" })).toBeVisible();

  page.on("dialog", (dialog) => void dialog.accept());
  await row.getByRole("button", { name: "Delete" }).click();
  await expect(row).toHaveCount(0);
  await page.request.post("/api/auth/logout");
});
