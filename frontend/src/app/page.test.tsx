import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import Home from "@/app/page";

const mockBoard = {
    board: { id: "1", title: "My Board" },
    columns: [
        { id: "1", title: "Backlog", position: 0, cardIds: [] },
    ],
    cards: {},
};

const mockBoardWithCard = {
    board: { id: "1", title: "My Board" },
    columns: [
        { id: "1", title: "Backlog", position: 0, cardIds: ["9"] },
    ],
    cards: {
        "9": {
            id: "9",
            title: "AI created",
            details: "From chat",
        },
    },
};

describe("Home page", () => {
    it("shows the login screen by default", () => {
        render(<Home />);
        expect(screen.getByText("Welcome back")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /sign in/i })).toBeInTheDocument();
    });

    it("rejects incorrect demo credentials", async () => {
        render(<Home />);
        await userEvent.type(screen.getByPlaceholderText("user"), "wrong");
        await userEvent.type(screen.getByPlaceholderText("password"), "password");
        await userEvent.click(screen.getByRole("button", { name: /sign in/i }));

        expect(screen.getByText("Incorrect username or password.")).toBeInTheDocument();
        expect(screen.getByText("Welcome back")).toBeInTheDocument();
    });

    it("allows signing in with demo credentials", async () => {
        vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
            ok: true,
            status: 200,
            json: async () => mockBoard,
            text: async () => "",
        } as Response);

        render(<Home />);
        await userEvent.type(screen.getByPlaceholderText("user"), "user");
        await userEvent.type(screen.getByPlaceholderText("password"), "password");
        await userEvent.click(screen.getByRole("button", { name: /sign in/i }));

        expect(await screen.findByText("Kanban Studio")).toBeInTheDocument();
        vi.restoreAllMocks();
    });

    it("logs out and clears the authenticated board", async () => {
        vi.spyOn(globalThis, "fetch").mockResolvedValue({
            ok: true,
            status: 200,
            json: async () => mockBoard,
            text: async () => "",
        } as Response);

        render(<Home />);
        await userEvent.type(screen.getByPlaceholderText("user"), "user");
        await userEvent.type(screen.getByPlaceholderText("password"), "password");
        await userEvent.click(screen.getByRole("button", { name: /sign in/i }));
        await screen.findByText("Kanban Studio");
        await userEvent.click(screen.getByRole("button", { name: /log out/i }));

        expect(screen.getByText("Welcome back")).toBeInTheDocument();
        expect(screen.queryByText("Kanban Studio")).not.toBeInTheDocument();
        vi.restoreAllMocks();
    });

    it("shows a retryable error when the board cannot be loaded", async () => {
        vi.spyOn(globalThis, "fetch").mockResolvedValue({
            ok: false,
            status: 404,
            json: async () => ({ detail: "Not found" }),
        } as Response);

        render(<Home />);
        await userEvent.type(screen.getByPlaceholderText("user"), "user");
        await userEvent.type(screen.getByPlaceholderText("password"), "password");
        await userEvent.click(screen.getByRole("button", { name: /sign in/i }));

        expect(
            await screen.findByRole("heading", { name: "Unable to load your board" })
        ).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
        expect(screen.queryByText("Loading your board")).not.toBeInTheDocument();
        vi.restoreAllMocks();
    });

    it("saves card edits with the backend id and reloads the board", async () => {
        let currentBoard = mockBoardWithCard;
        const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
            const url = String(input);
            if (url.includes("/api/board")) {
                return {
                    ok: true,
                    status: 200,
                    json: async () => currentBoard,
                    text: async () => "",
                } as Response;
            }
            if (url.includes("/api/cards/9")) {
                currentBoard = {
                    ...mockBoardWithCard,
                    cards: {
                        "9": {
                            id: "9",
                            title: "Updated from API",
                            details: "Updated details",
                        },
                    },
                };
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({ status: "ok" }),
                    text: async () => "",
                } as Response;
            }
            throw new Error(`Unexpected request: ${url}`);
        });

        render(<Home />);
        await userEvent.type(screen.getByPlaceholderText("user"), "user");
        await userEvent.type(screen.getByPlaceholderText("password"), "password");
        await userEvent.click(screen.getByRole("button", { name: /sign in/i }));
        await screen.findByText("AI created");
        await userEvent.click(screen.getByRole("button", { name: "Edit AI created" }));
        await userEvent.clear(screen.getByLabelText("Card title"));
        await userEvent.type(screen.getByLabelText("Card title"), "Updated from API");
        await userEvent.clear(screen.getByLabelText("Card details"));
        await userEvent.type(screen.getByLabelText("Card details"), "Updated details");
        await userEvent.click(screen.getByRole("button", { name: "Save" }));

        expect(await screen.findByText("Updated from API")).toBeInTheDocument();
        const updateCall = fetchSpy.mock.calls.find(([url]) =>
            String(url).includes("/api/cards/9")
        );
        expect(updateCall?.[1]?.method).toBe("PATCH");
        expect(new Headers(updateCall?.[1]?.headers).get("X-User")).toBe("user");
        expect(JSON.parse(String(updateCall?.[1]?.body))).toEqual({
            title: "Updated from API",
            details: "Updated details",
        });
        vi.restoreAllMocks();
    });

    it("restores the board and shows an error when saving a card fails", async () => {
        vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
            const url = String(input);
            if (url.includes("/api/board")) {
                return {
                    ok: true,
                    status: 200,
                    json: async () => mockBoardWithCard,
                    text: async () => "",
                } as Response;
            }
            if (url.includes("/api/cards/9")) {
                return {
                    ok: false,
                    status: 500,
                    json: async () => ({ detail: "Server error" }),
                } as Response;
            }
            throw new Error(`Unexpected request: ${url}`);
        });

        render(<Home />);
        await userEvent.type(screen.getByPlaceholderText("user"), "user");
        await userEvent.type(screen.getByPlaceholderText("password"), "password");
        await userEvent.click(screen.getByRole("button", { name: /sign in/i }));
        await screen.findByText("AI created");
        await userEvent.click(screen.getByRole("button", { name: "Edit AI created" }));
        await userEvent.clear(screen.getByLabelText("Card title"));
        await userEvent.type(screen.getByLabelText("Card title"), "Unsaved change");
        await userEvent.click(screen.getByRole("button", { name: "Save" }));

        expect(
            await screen.findByText("Unable to save card changes.")
        ).toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
        expect(screen.getByText("AI created")).toBeInTheDocument();
        expect(screen.queryByText("Unsaved change")).not.toBeInTheDocument();
        vi.restoreAllMocks();
    });

    it("applies chat updates to the board", async () => {
        vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
            const url = String(input);
            if (url.includes("/api/board")) {
                return {
                    ok: true,
                    status: 200,
                    json: async () => mockBoard,
                    text: async () => "",
                } as Response;
            }
            if (url.includes("/api/chat")) {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        response: "Created a card.",
                        actions: [{ type: "create_card" }],
                        board: mockBoardWithCard,
                    }),
                    text: async () => "",
                } as Response;
            }
            return {
                ok: false,
                status: 500,
                json: async () => ({ detail: "Unexpected" }),
            } as Response;
        });

        render(<Home />);
        await userEvent.type(screen.getByPlaceholderText("user"), "user");
        await userEvent.type(screen.getByPlaceholderText("password"), "password");
        await userEvent.click(screen.getByRole("button", { name: /sign in/i }));

        expect(await screen.findByText("Kanban Studio")).toBeInTheDocument();

        await userEvent.type(screen.getByLabelText("Chat message"), "Add a card");
        await userEvent.click(screen.getByRole("button", { name: /send/i }));

        expect(await screen.findByText("AI created")).toBeInTheDocument();
        vi.restoreAllMocks();
    });
});
