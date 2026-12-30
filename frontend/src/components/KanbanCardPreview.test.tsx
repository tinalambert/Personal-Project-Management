import { render, screen } from "@testing-library/react";
import { KanbanCardPreview } from "@/components/KanbanCardPreview";
import { daysFromToday } from "@/lib/kanban";
import { boardResponse, makeCard } from "@/test/data";

const { labels, members } = boardResponse;

describe("KanbanCardPreview", () => {
  it("shows only the title of a plain card", () => {
    const { container } = render(
      <KanbanCardPreview card={makeCard("1")} isDone={false} labels={labels} members={members} />
    );
    expect(container).toHaveTextContent(/^Card 1$/);
  });

  it("summarises everything set on a card", () => {
    const card = makeCard("1", {
      details: "Preview details",
      priority: "high",
      dueDate: daysFromToday(-1),
      assigneeId: "2",
      labelIds: ["5"],
      commentCount: 3,
      checklistTotal: 4,
      checklistDone: 1,
    });
    const { rerender } = render(
      <KanbanCardPreview card={card} isDone={false} labels={labels} members={members} />
    );
    for (const text of ["Preview details", "high", "Alice", "Bug", "3", "1/4", /^Overdue/]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }

    rerender(<KanbanCardPreview card={card} isDone labels={labels} members={members} />);
    expect(screen.queryByText(/^Overdue/)).not.toBeInTheDocument();
  });
});
