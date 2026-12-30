import { useState } from "react";
import { ApiError, sendChat, type ChatMessage } from "@/lib/api";

// Holds the conversation about one board. `onSettled` runs after every message.
export const useChat = (boardId: string, onSettled: () => Promise<void>) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  // Failed messages are removed, so the history sent to the assistant only
  // holds completed exchanges.
  const send = async (message: string) => {
    const history = messages;
    const sent: ChatMessage[] = [...history, { role: "user", content: message }];
    setError(null);
    setIsSending(true);
    setMessages(sent);

    try {
      const { response } = await sendChat(boardId, message, history);
      setMessages([...sent, { role: "assistant", content: response }]);
      return true;
    } catch (cause) {
      setMessages(history);
      setError(
        cause instanceof ApiError
          ? cause.message
          : "Unable to reach the assistant right now."
      );
      return false;
    } finally {
      // Even after an error: the server may have changed the board before its
      // response was lost.
      await onSettled();
      setIsSending(false);
    }
  };

  return { messages, error, isSending, send };
};
