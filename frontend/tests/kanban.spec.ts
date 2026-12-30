import type { Page } from "@playwright/test";
import { expect, test, type Account } from "./fixtures";

const columns = (page: Page) => page.getByTestId(/^column-/);

const openBoard = async (page: Page, account: Account) => {
  await page.goto(`/#/boards/${account.boardId}`);
  await expect(columns(page)).toHaveCount(5);
};

const pageOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test("lays out the board, the card actions and the chat panel", async ({ page, account }) => {
  await account.addCard(0, "A card with a title long enough to wrap onto more lines");
  await page.setViewportSize({ width: 1280, height: 900 });
  await openBoard(page, account);

  const first = (await columns(page).first().boundingBox())!;
  const last = (await columns(page).last().boundingBox())!;
  const chat = (await page.locator("aside").boundingBox())!;
  expect(last.y).toBe(first.y);
  expect(chat.y).toBeGreaterThan(first.y + first.height);
  expect(chat.width).toBeGreaterThan(first.width * 4);
  expect(await pageOverflow(page)).toBeLessThanOrEqual(0);

  // The icons sit side by side in the top right corner of the card.
  const card = (await page.getByRole("article").boundingBox())!;
  const edit = (await page.getByRole("button", { name: /^Edit/ }).boundingBox())!;
  const remove = (await page.getByRole("button", { name: /^Delete A card/ }).boundingBox())!;
  expect(edit.y).toBe(remove.y);
  expect(edit.y).toBeLessThan(card.y + 20);
  expect(edit.x).toBeGreaterThan(card.x + card.width / 2);
  expect(remove.x + remove.width).toBeLessThanOrEqual(card.x + card.width);
});

test("scrolls the columns sideways on a narrow screen", async ({ page, account }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openBoard(page, account);
  expect((await columns(page).first().boundingBox())!.width).toBeGreaterThanOrEqual(220);
  await expect(columns(page).last()).not.toBeInViewport();
  await columns(page).last().scrollIntoViewIfNeeded();
  await expect(columns(page).last()).toBeInViewport({ ratio: 0.3 });
  expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
});

test("adds a card, edits everything on it, and finds it again", async ({ page, account }) => {
  await account.post(`/api/boards/${account.boardId}/labels`, { name: "Bug", color: "red" });
  await openBoard(page, account);
  const backlog = columns(page).first();
  await backlog.getByRole("button", { name: "Add a card" }).click();
  await backlog.getByLabel("New card title").fill("Fix login");
  await backlog.getByRole("button", { name: "Add card" }).click();

  await page.getByRole("button", { name: "Edit Fix login" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Card details").fill("Safari only");
  await dialog.getByLabel("Priority").selectOption("high");
  await dialog.getByLabel("Due date").fill("2020-01-02");
  await dialog.getByLabel("Assignee").selectOption(account.id);
  await dialog.getByRole("button", { name: "Bug" }).click();
  await dialog.getByLabel("New checklist item").fill("Reproduce");
  await dialog.getByRole("button", { name: "Add item" }).click();
  const item = dialog.getByRole("checkbox", { name: "Reproduce" });
  await item.click();
  await expect(item).toBeChecked();
  await dialog.getByLabel("New comment").fill("Seen twice today");
  await dialog.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(dialog.getByText("Seen twice today")).toBeVisible();
  // Using the checklist and comments must not lose the unsaved fields.
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  await page.reload();
  const card = page.getByRole("article");
  for (const text of ["Safari only", "high", "Overdue", "Bug", "1/1", account.username]) {
    await expect(card).toContainText(text);
  }

  await page.getByLabel("Filter by due date").selectOption("overdue");
  await expect(card).toBeVisible();
  await page.getByLabel("Search cards").fill("nothing like this");
  await expect(card).toHaveCount(0);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(card).toBeVisible();

  await page.getByRole("link", { name: "My tasks" }).click();
  await page.getByRole("link", { name: /Fix login/ }).click();
  await expect(dialog.getByLabel("Card title")).toHaveValue("Fix login");
  await dialog.getByLabel("Card title").fill("Not saved");
  page.once("dialog", (question) => void question.dismiss());
  await page.keyboard.press("Escape");
  await expect(dialog.getByLabel("Card title")).toHaveValue("Not saved");
  page.once("dialog", (question) => void question.accept());
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`#/boards/${account.boardId}$`));

  await page.getByRole("button", { name: "Activity" }).click();
  await expect(dialog.getByText('added card "Fix login"')).toBeVisible();
});

test("adds, renames, moves and deletes a column", async ({ page, account }) => {
  await openBoard(page, account);
  await page.getByRole("button", { name: "Add column" }).click();
  await expect(columns(page)).toHaveCount(6);
  const title = columns(page).last().getByLabel("Column title");
  await title.fill("Blocked");
  await title.press("Enter");

  await page.getByLabel("Options for Blocked").click();
  await expect(page.getByRole("button", { name: "Move left" })).toBeVisible();
  await page.getByRole("heading", { name: "My Board" }).click();
  await expect(page.getByRole("button", { name: "Move left" })).toBeHidden();
  await page.getByLabel("Options for Blocked").click();
  await page.getByRole("button", { name: "Move left" }).click();
  await expect(columns(page).nth(4).getByLabel("Column title")).toHaveValue("Blocked");
  await page.reload();
  await expect(columns(page).nth(4).getByLabel("Column title")).toHaveValue("Blocked");

  await page.getByLabel("Options for Blocked").click();
  await page.getByRole("button", { name: "Delete column" }).click();
  await expect(columns(page)).toHaveCount(5);
});

test.describe("card positions", () => {
  // Three cards in the first column, and one in the second.
  let first: string, second: string, third: string, other: string;

  const center = async (page: Page, cardId: string) => {
    const box = (await page.getByTestId(`card-card-${cardId}`).boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };

  const drag = async (
    page: Page,
    from: { x: number; y: number },
    to: { x: number; y: number }
  ) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 10, from.y, { steps: 3 });
    await page.mouse.move(to.x, to.y, { steps: 12 });
    // Let the drop target settle, and any save finish, before continuing.
    await page.waitForTimeout(200);
    await page.mouse.up();
    await page.waitForTimeout(500);
  };

  const order = async (account: Account) =>
    (await account.board()).columns.slice(0, 2).map((column) => column.cardIds);

  test.beforeEach(async ({ page, account }) => {
    await page.setViewportSize({ width: 1400, height: 1000 });
    first = await account.addCard(0, "First");
    second = await account.addCard(0, "Second");
    third = await account.addCard(0, "Third");
    other = await account.addCard(1, "Other");
    await openBoard(page, account);
    await page.getByTestId(`card-card-${first}`).waitFor();
  });

  test("stay the same when a card is released where it started", async ({ page, account }) => {
    const start = await center(page, first);
    await drag(page, start, { x: start.x + 12, y: start.y + 5 });
    expect(await order(account)).toEqual([[first, second, third], [other]]);
  });

  test("stay the same when a card is dropped outside the board", async ({ page, account }) => {
    await drag(page, await center(page, other), { x: 5, y: 5 });
    expect(await order(account)).toEqual([[first, second, third], [other]]);
  });

  test("follow a drag within a column", async ({ page, account }) => {
    await drag(page, await center(page, first), await center(page, third));
    expect(await order(account)).toEqual([[second, third, first], [other]]);
  });

  test("insert before the card dropped on in another column", async ({ page, account }) => {
    await drag(page, await center(page, other), await center(page, second));
    expect(await order(account)).toEqual([[first, other, second, third], []]);
  });

  test("append when dropped below the last card", async ({ page, account }) => {
    const target = await center(page, other);
    await drag(page, await center(page, first), { x: target.x, y: target.y + 80 });
    expect(await order(account)).toEqual([[second, third], [other, first]]);
  });

  test("can be changed with the keyboard", async ({ page, account }) => {
    await page.getByTestId(`card-card-${first}`).focus();
    for (const key of ["Space", "ArrowDown", "Space"]) {
      await page.keyboard.press(key);
      await page.waitForTimeout(400);
    }
    expect(await order(account)).toEqual([[second, first, third], [other]]);
  });
});

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true });
  test.skip(({ browserName }) => browserName !== "chromium", "Touch input needs Chromium.");

  // Touches the card, optionally holds it still, then moves the finger.
  const swipe = async (page: Page, hold: number, dx: number, dy: number) => {
    const box = (await page.getByRole("article").first().boundingBox())!;
    const start = { x: box.x + 40, y: box.y + 20 };
    const client = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", step = 0) =>
      client.send("Input.dispatchTouchEvent", {
        type,
        touchPoints:
          type === "touchEnd"
            ? []
            : [{ x: start.x + (dx * step) / 12, y: start.y + (dy * step) / 12 }],
      });
    await touch("touchStart");
    await page.waitForTimeout(hold);
    for (let step = 1; step <= 12; step += 1) {
      await touch("touchMove", step);
      await page.waitForTimeout(16);
    }
    await page.waitForTimeout(200);
    await touch("touchEnd");
    await page.waitForTimeout(500);
  };

  test("holding a card drags it, and swiping scrolls", async ({ page, account }) => {
    await page.setViewportSize({ width: 800, height: 600 });
    const card = await account.addCard(0, "Touch me");
    await openBoard(page, account);
    await page.getByRole("article").waitFor();

    await swipe(page, 0, 0, -150);
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
    expect((await account.board()).columns[0].cardIds).toEqual([card]);

    await page.evaluate(() => window.scrollTo(0, 0));
    const [from, to] = await Promise.all(
      [0, 1].map((index) => columns(page).nth(index).boundingBox())
    );
    await swipe(page, 400, to!.x - from!.x, 30);
    expect((await account.board()).columns[1].cardIds).toEqual([card]);
  });
});

test("chat shows the reply and the changed board", async ({ page, account }) => {
  await openBoard(page, account);
  // Only the assistant is replaced; the board change is a real one.
  await page.route("**/api/boards/*/chat", async (route) => {
    await account.addCard(0, "Card from the assistant");
    await route.fulfill({ json: { response: "I added the card.", actionCount: 1 } });
  });
  await page.getByLabel("Chat message").fill("Add a card");
  await page.getByRole("button", { name: "Send" }).click();

  await expect(page.getByText("I added the card.")).toBeVisible();
  await expect(page.getByRole("article")).toContainText("Card from the assistant");
});
