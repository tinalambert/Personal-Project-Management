import { expect, test, type Page } from "@playwright/test";

const userHeaders = { "X-User": "user" };

type BoardPayload = {
  columns: Array<{ id: string; title: string; cardIds: string[] }>;
  cards: Record<string, { title: string; details: string }>;
};

const login = async (page: Page) => {
  await page.goto("/");
  await page.getByPlaceholder("user").fill("user");
  await page.getByPlaceholder("password").fill("password");
  await page.getByRole("button", { name: /sign in/i }).click();
};

const getColumnByTitle = (page: Page, title: string) =>
  page.locator('[data-testid^="column-"]').filter({
    has: page.locator(`input[aria-label="Column title"][value="${title}"]`),
  });

const getBoard = async (page: Page) => {
  const response = await page.request.get("/api/board", { headers: userHeaders });
  expect(response.ok()).toBeTruthy();
  return response.json() as Promise<BoardPayload>;
};

test("loads the kanban board", async ({ page }) => {
  await login(page);
  await expect(page.getByRole("heading", { name: "Kanban Studio" })).toBeVisible();
  await expect(page.locator('[data-testid^="column-"]')).toHaveCount(5);
});

test("places the chat panel below the full-width board", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await login(page);

  const columns = page.locator('[data-testid^="column-"]');
  const columnBoxes = await Promise.all(
    Array.from({ length: 5 }, (_, index) => columns.nth(index).boundingBox())
  );
  const resolvedColumnBoxes = columnBoxes.filter(
    (box): box is NonNullable<typeof box> => box !== null
  );
  const chatBox = await page.locator("aside").boundingBox();

  expect(resolvedColumnBoxes).toHaveLength(5);
  expect(chatBox).not.toBeNull();
  const boardBottom = Math.max(
    ...resolvedColumnBoxes.map((box) => box.y + box.height)
  );
  expect(chatBox!.y).toBeGreaterThan(boardBottom);
  expect(chatBox!.width).toBeGreaterThan(resolvedColumnBoxes[0].width * 4);

  const firstCard = page.locator('[data-testid^="card-"]').first();
  const cardBox = await firstCard.boundingBox();
  const editButtonBox = await firstCard
    .getByRole("button", { name: /^edit /i })
    .boundingBox();
  const removeButtonBox = await firstCard
    .getByRole("button", { name: /^delete /i })
    .boundingBox();
  expect(cardBox).not.toBeNull();
  expect(editButtonBox).not.toBeNull();
  expect(removeButtonBox).not.toBeNull();
  expect(editButtonBox!.x).toBeGreaterThanOrEqual(cardBox!.x);
  expect(removeButtonBox!.x + removeButtonBox!.width).toBeLessThanOrEqual(
    cardBox!.x + cardBox!.width
  );
});

test("rejects invalid credentials and logs out after valid login", async ({ page }) => {
  await page.goto("/");
  await page.getByPlaceholder("user").fill("wrong");
  await page.getByPlaceholder("password").fill("password");
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page.getByText("Incorrect username or password.")).toBeVisible();

  await page.getByPlaceholder("user").fill("user");
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page.getByRole("heading", { name: "Kanban Studio" })).toBeVisible();
  await page.getByRole("button", { name: /log out/i }).click();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
});

test("adds a card to a column", async ({ page }) => {
  await login(page);
  const firstColumn = getColumnByTitle(page, "Backlog");
  const title = `Playwright card ${Date.now()}`;
  let createdCardId: string | undefined;

  try {
    await firstColumn.getByRole("button", { name: /add a card/i }).click();
    await firstColumn.getByPlaceholder("Card title").fill(title);
    await firstColumn.getByPlaceholder("Details").fill("Added via e2e.");
    await firstColumn.getByRole("button", { name: /add card/i }).click();
    await expect(firstColumn.getByText(title)).toBeVisible();

    const board = await getBoard(page);
    createdCardId = Object.keys(board.cards).find(
      (id) => board.cards[id].title === title
    );
    expect(createdCardId).toBeTruthy();
  } finally {
    if (createdCardId) {
      await page.request.delete(`/api/cards/${createdCardId}`, {
        headers: userHeaders,
      });
    }
  }
});

test("moves a card between columns", async ({ page }) => {
  await login(page);
  const board = await getBoard(page);
  const sourceColumn = board.columns.find((column) =>
    column.cardIds.some((id) => board.cards[id].title === "Align roadmap themes")
  );
  const targetColumn = board.columns.find((column) => column.title === "Review");
  const cardId = sourceColumn?.cardIds.find(
    (id) => board.cards[id].title === "Align roadmap themes"
  );
  expect(sourceColumn).toBeTruthy();
  expect(targetColumn).toBeTruthy();
  expect(cardId).toBeTruthy();
  const originalPosition = sourceColumn!.cardIds.indexOf(cardId!);

  try {
    const card = page.locator("article", { hasText: "Align roadmap themes" }).first();
    const target = getColumnByTitle(page, "Review");
    const cardBox = await card.boundingBox();
    const columnBox = await target.boundingBox();
    if (!cardBox || !columnBox) {
      throw new Error("Unable to resolve drag coordinates.");
    }

    await page.mouse.move(
      cardBox.x + cardBox.width / 2,
      cardBox.y + cardBox.height / 2
    );
    await page.mouse.down();
    await page.mouse.move(
      columnBox.x + columnBox.width / 2,
      columnBox.y + 120,
      { steps: 12 }
    );
    await page.mouse.up();
    await expect(target.getByText("Align roadmap themes")).toBeVisible();
  } finally {
    await page.request.patch(`/api/cards/${cardId}`, {
      headers: userHeaders,
      data: { column_id: Number(sourceColumn!.id), position: originalPosition },
    });
  }
});

test("edits a card and renames a column persistently", async ({ page }) => {
  await login(page);
  const board = await getBoard(page);
  const column = board.columns[0];
  const cardId = column.cardIds[0];
  const card = board.cards[cardId];
  const originalTitle = column.title;
  const nextColumnTitle = `${originalTitle} E2E`;
  const nextCardTitle = `${card.title} E2E`;

  try {
    const cardArticle = page.getByTestId(`card-card-${cardId}`);
    await cardArticle.getByRole("button", { name: `Edit ${card.title}` }).click();
    await page.getByLabel("Card title").fill(nextCardTitle);
    await page.getByLabel("Card details").fill(`${card.details} Updated.`);
    await cardArticle.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText(nextCardTitle)).toBeVisible();

    const columnTitle = page.getByLabel("Column title").nth(0);
    await columnTitle.fill(nextColumnTitle);
    await columnTitle.press("Enter");
    await expect(columnTitle).toHaveValue(nextColumnTitle);

    await page.reload();
    await login(page);
    await expect(page.getByText(nextCardTitle)).toBeVisible();
    await expect(page.getByLabel("Column title").nth(0)).toHaveValue(
      nextColumnTitle
    );
  } finally {
    await page.request.patch(`/api/cards/${cardId}`, {
      headers: userHeaders,
      data: { title: card.title, details: card.details },
    });
    await page.request.patch(`/api/columns/${column.id}`, {
      headers: userHeaders,
      data: { title: originalTitle },
    });
  }
});

test("chat displays an AI response and applies its board update", async ({ page }) => {
  await page.route("**/api/chat", (route) =>
    route.fulfill({
      json: {
        response: "I added the requested card.",
        actions: [
          {
            type: "create_card",
            column_id: 1,
            title: "AI-created browser card",
            details: "Created by the mocked assistant.",
            position: 2,
          },
        ],
        board: {
          board: { id: "1", title: "My Board" },
          columns: [
            { id: "1", title: "Backlog", position: 0, cardIds: ["1", "2", "9"] },
            { id: "2", title: "Discovery", position: 1, cardIds: ["3"] },
            { id: "3", title: "In Progress", position: 2, cardIds: ["4", "5"] },
            { id: "4", title: "Review", position: 3, cardIds: ["6"] },
            { id: "5", title: "Done", position: 4, cardIds: ["7", "8"] },
          ],
          cards: {
            "1": {
              id: "1",
              title: "Align roadmap themes",
              details: "Draft quarterly themes with impact statements and metrics.",
            },
            "2": {
              id: "2",
              title: "Gather customer signals",
              details: "Review support tags, sales notes, and churn feedback.",
            },
            "3": {
              id: "3",
              title: "Prototype analytics view",
              details: "Sketch initial dashboard layout and key drill-downs.",
            },
            "4": {
              id: "4",
              title: "Refine status language",
              details: "Standardize column labels and tone across the board.",
            },
            "5": {
              id: "5",
              title: "Design card layout",
              details: "Add hierarchy and spacing for scanning dense lists.",
            },
            "6": {
              id: "6",
              title: "QA micro-interactions",
              details: "Verify hover, focus, and loading states.",
            },
            "7": {
              id: "7",
              title: "Ship marketing page",
              details: "Final copy approved and asset pack delivered.",
            },
            "8": {
              id: "8",
              title: "Close onboarding sprint",
              details: "Document release notes and share internally.",
            },
            "9": {
              id: "9",
              title: "AI-created browser card",
              details: "Created by the mocked assistant.",
            },
          },
        },
      },
    })
  );
  await login(page);

  await page.getByLabel("Chat message").fill("Add a browser card");
  await page.getByRole("button", { name: "Send" }).click();

  await expect(page.getByText("I added the requested card.")).toBeVisible();
  await expect(page.getByText("AI-created browser card")).toBeVisible();
});
