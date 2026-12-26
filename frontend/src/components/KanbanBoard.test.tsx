import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { vi } from "vitest";
import { KanbanBoard } from "@/components/KanbanBoard";
import { initialData, type BoardData } from "@/lib/kanban";

const getFirstColumn = () => screen.getAllByTestId(/column-/i)[0];

describe("KanbanBoard", () => {
  const renderBoard = (
    onEditCard?: (cardId: string, title: string, details: string) => void,
    onRenameColumn?: (columnId: string, title: string) => void
  ) => {
    const Wrapper = () => {
      const [board, setBoard] = useState<BoardData>(() => initialData);
      return (
        <KanbanBoard
          board={board}
          onBoardChange={setBoard}
          onEditCard={onEditCard}
          onRenameColumn={onRenameColumn}
        />
      );
    };

    render(<Wrapper />);
  };

  it("renders five columns", () => {
    renderBoard();
    expect(screen.getAllByTestId(/column-/i)).toHaveLength(5);
  });

  it("saves a column rename on blur", async () => {
    const onRenameColumn = vi.fn();
    renderBoard(undefined, onRenameColumn);
    const column = getFirstColumn();
    const input = within(column).getByLabelText("Column title");
    await userEvent.clear(input);
    await userEvent.type(input, "New Name");
    await userEvent.tab();

    expect(input).toHaveValue("New Name");
    expect(onRenameColumn).toHaveBeenCalledWith("col-backlog", "New Name");
  });

  it("adds and removes a card", async () => {
    renderBoard();
    const column = getFirstColumn();
    const addButton = within(column).getByRole("button", {
      name: /add a card/i,
    });
    await userEvent.click(addButton);

    const titleInput = within(column).getByPlaceholderText(/card title/i);
    await userEvent.type(titleInput, "New card");
    const detailsInput = within(column).getByPlaceholderText(/details/i);
    await userEvent.type(detailsInput, "Notes");

    await userEvent.click(within(column).getByRole("button", { name: /add card/i }));

    expect(within(column).getByText("New card")).toBeInTheDocument();

    const deleteButton = within(column).getByRole("button", {
      name: /delete new card/i,
    });
    await userEvent.click(deleteButton);

    expect(within(column).queryByText("New card")).not.toBeInTheDocument();
  });

  it("submits edited card fields", async () => {
    const onEditCard = vi.fn();
    renderBoard(onEditCard);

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
  });
});
