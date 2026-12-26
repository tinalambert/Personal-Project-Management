import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { ChatPanel } from "@/components/ChatPanel";

const baseMessages = [
  { role: "assistant", content: "Hello there." },
  { role: "user", content: "Create a card." },
] as const;

describe("ChatPanel", () => {
  it("renders existing messages", () => {
    render(
      <ChatPanel
        messages={[...baseMessages]}
        onSend={async () => true}
        isSending={false}
      />
    );

    expect(screen.getByText("Hello there.")).toBeInTheDocument();
    expect(screen.getByText("Create a card.")).toBeInTheDocument();
  });

  it("submits a new message", async () => {
    const handleSend = vi.fn().mockResolvedValue(true);
    render(
      <ChatPanel messages={[]} onSend={handleSend} isSending={false} />
    );

    await userEvent.type(screen.getByLabelText("Chat message"), "Add a card");
    await userEvent.click(screen.getByRole("button", { name: /send/i }));

    expect(handleSend).toHaveBeenCalledWith("Add a card");
    expect(screen.getByLabelText("Chat message")).toHaveValue("");
  });

  it("shows errors and disables submission while sending", () => {
    render(
      <ChatPanel
        messages={[]}
        onSend={async () => true}
        isSending
        error="Unable to reach the assistant right now."
      />
    );

    expect(
      screen.getByText("Unable to reach the assistant right now.")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sending" })).toBeDisabled();
  });
});
