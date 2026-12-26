import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { vi } from "vitest";
import { KanbanBoard } from "@/components/KanbanBoard";
import { initialData, type BoardData } from "@/lib/kanban";

const getFirstColumn = () => screen.getAllByTestId(/^column-/)[0];

const renderBoard = () => {
  const handlers = {
    onLogout: vi.fn(),
    onRenameColumn: vi.fn(),
    onAddCard: vi.fn().mockResolvedValue(true),
    onDeleteCard: vi.fn(),
    onEditCard: vi.fn().mockResolvedValue(true),
    onMoveCard: vi.fn(),
  };
  const Wrapper = () => {
    const [board, setBoard] = useState<BoardData>(initialData);
    return <KanbanBoard board={board} onBoardChange={setBoard} {...handlers} />;
  };

  render(<Wrapper />);
  return handlers;
};

describe("KanbanBoard", () => {
  it("renders five columns", () => {
    renderBoard();
    expect(screen.getAllByTestId(/^column-/)).toHaveLength(5);
  });

  it("saves a column rename on blur", async () => {
    const { onRenameColumn } = renderBoard();
    const input = within(getFirstColumn()).getByLabelText("Column title");
    await userEvent.clear(input);
    await userEvent.type(input, "New Name");
    await userEvent.tab();

    expect(within(getFirstColumn()).getByLabelText("Column title")).toHaveValue(
      "New Name"
    );
    expect(onRenameColumn).toHaveBeenCalledWith("col-backlog", "New Name");
  });

  it.each(["Oops{Escape}", "{Enter}"])(
    "keeps the column title when %s follows clearing it",
    async (keys) => {
      const { onRenameColumn } = renderBoard();
      const input = within(getFirstColumn()).getByLabelText("Column title");
      await userEvent.clear(input);
      await userEvent.type(input, keys);

      expect(input).toHaveValue("Backlog");
      expect(onRenameColumn).not.toHaveBeenCalled();
    }
  );

  it("submits a new card and closes the form", async () => {
    const { onAddCard } = renderBoard();
    const column = within(getFirstColumn());
    await userEvent.click(column.getByRole("button", { name: /add a card/i }));
    await userEvent.type(column.getByLabelText("New card title"), "New card");
    await userEvent.type(column.getByLabelText("New card details"), "Notes");
    await userEvent.click(column.getByRole("button", { name: /add card/i }));

    expect(onAddCard).toHaveBeenCalledWith("col-backlog", "New card", "Notes");
    expect(column.queryByLabelText("New card title")).not.toBeInTheDocument();
  });

  it("removes a card", async () => {
    const { onDeleteCard } = renderBoard();
    await userEvent.click(
      screen.getByRole("button", { name: "Delete Align roadmap themes" })
    );

    expect(screen.queryByText("Align roadmap themes")).not.toBeInTheDocument();
    expect(onDeleteCard).toHaveBeenCalledWith("card-1");
  });

  it("submits edited card fields", async () => {
    const { onEditCard } = renderBoard();
    await userEvent.click(
      screen.getByRole("button", { name: "Edit Align roadmap themes" })
    );
    await userEvent.clear(screen.getByLabelText("Card title"));
    await userEvent.type(screen.getByLabelText("Card title"), "Updated roadmap");
    await userEvent.clear(screen.getByLabelText("Card details"));
    await userEvent.type(screen.getByLabelText("Card details"), "New notes");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onEditCard).toHaveBeenCalledWith(
      "card-1",
      "Updated roadmap",
      "New notes"
    );
    expect(screen.queryByLabelText("Card title")).not.toBeInTheDocument();
  });
});
