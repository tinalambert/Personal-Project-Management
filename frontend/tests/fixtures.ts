import { randomUUID } from "node:crypto";
import { test as base, expect, type APIRequestContext } from "@playwright/test";

export const PASSWORD = "e2e password";

export const temporaryUsername = () => `e2e-${randomUUID().slice(0, 12)}`;

type Board = {
  board: { id: string; title: string };
  columns: Array<{ id: string; title: string; cardIds: string[] }>;
  cards: Record<string, { id: string; title: string; dueDate: string | null }>;
};

// A temporary account, signed in through its own API session.
export class Account {
  constructor(
    readonly api: APIRequestContext,
    readonly username: string,
    readonly id: string,
    readonly boardId: string
  ) {}

  async post(path: string, data: unknown): Promise<string> {
    const response = await this.api.post(path, { data });
    expect(response.ok(), `POST ${path}`).toBeTruthy();
    return response.status() === 204 ? "" : (await response.json()).id;
  }

  async board(): Promise<Board> {
    const response = await this.api.get(`/api/boards/${this.boardId}`);
    expect(response.ok()).toBeTruthy();
    return response.json();
  }

  async addCard(columnIndex: number, title: string, fields = {}) {
    const { columns } = await this.board();
    return this.post("/api/cards", {
      column_id: Number(columns[columnIndex].id),
      title,
      ...fields,
    });
  }
}

type Fixtures = {
  createAccount: () => Promise<Account>;
  // An account that the page is signed in to, with an empty starter board.
  account: Account;
};

// Every test uses new accounts and deletes them, so existing data is never touched.
export const test = base.extend<Fixtures>({
  createAccount: async ({ playwright, baseURL }, provide) => {
    const contexts: APIRequestContext[] = [];
    await provide(async () => {
      const api = await playwright.request.newContext({ baseURL });
      const username = temporaryUsername();
      const response = await api.post("/api/auth/register", {
        data: { username, password: PASSWORD },
      });
      expect(response.ok()).toBeTruthy();
      contexts.push(api);
      const { id } = await response.json();
      const [board] = await (await api.get("/api/boards")).json();
      return new Account(api, username, id, board.id);
    });
    for (const api of contexts) {
      await api.post("/api/auth/delete-account", { data: { password: PASSWORD } });
      await api.dispose();
    }
  },

  account: async ({ createAccount, page }, provide) => {
    const account = await createAccount();
    const { cookies } = await account.api.storageState();
    await page.context().addCookies(cookies);
    await provide(account);
  },
});

export { expect };
