import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { Workspace } from "@/components/Workspace";
import type { BoardResponse } from "@/lib/api";
import type { Role } from "@/lib/kanban";
import { boardResponse, mockServer, user } from "@/test/data";

export const withRole = (role: Role): BoardResponse => ({
  ...boardResponse,
  board: { ...boardResponse.board, role },
});

export const withTitle = (title: string): BoardResponse => ({
  ...boardResponse,
  columns: [{ ...boardResponse.columns[0], title }, boardResponse.columns[1]],
});

// Opens board 1, and one of its cards if given.
export const start = async (board = boardResponse, openCardId: string | null = null) => {
  const server = mockServer({
    "GET /api/boards/1": () => Response.json(board),
    "GET /api/cards/8": () => Response.json({ checklist: [], comments: [] }),
  });
  render(
    <StrictMode>
      <Workspace user={user} boardId="1" openCardId={openCardId} />
    </StrictMode>
  );
  await screen.findByText("Card 8");
  return server;
};

export const column = (id: string) => within(screen.getByTestId(`column-col-${id}`));

export const click = (name: string | RegExp) =>
  userEvent.click(screen.getByRole("button", { name }));
