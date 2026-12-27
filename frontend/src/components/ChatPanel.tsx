"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { SendHorizontal } from "lucide-react";
import type { ChatMessage } from "@/lib/api";
import { CHAT_MESSAGE_MAX } from "@/lib/kanban";

type ChatPanelProps = {
  messages: ChatMessage[];
  onSend: (message: string) => Promise<boolean>;
  isSending?: boolean;
  error?: string | null;
};

export const ChatPanel = ({
  messages,
  onSend,
  isSending = false,
  error,
}: ChatPanelProps) => {
  const [draft, setDraft] = useState("");
  const historyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const history = historyRef.current;
    if (history) {
      history.scrollTop = history.scrollHeight;
    }
  }, [messages]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || isSending) {
      return;
    }
    setDraft("");
    const sent = await onSend(trimmed);
    if (!sent) {
      setDraft((current) => current || trimmed);
    }
  };

  return (
    <aside className="flex flex-col gap-3 rounded-2xl border border-[var(--stroke)] bg-white p-4">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 className="font-display text-base font-semibold text-[var(--navy-dark)]">
          AI Assistant
        </h2>
        <p className="text-sm text-[var(--gray-text)]">
          Ask the assistant to create, move, or update cards.
        </p>
      </div>

      {messages.length > 0 ? (
        <div
          ref={historyRef}
          role="log"
          aria-label="Chat history"
          className="flex max-h-80 flex-col gap-2.5 overflow-y-auto rounded-xl border border-[var(--stroke)] bg-[var(--surface)] p-3"
        >
          {messages.map((message, index) => (
            <div
              key={`${message.role}-${index}`}
              className={
                message.role === "user"
                  ? "max-w-[min(85%,75ch)] self-end rounded-2xl bg-[var(--primary-blue)] px-3.5 py-2.5 text-sm text-white"
                  : "max-w-[min(85%,75ch)] self-start rounded-2xl border border-[var(--stroke)] bg-white px-3.5 py-2.5 text-sm text-[var(--navy-dark)]"
              }
            >
              <p
                className={`text-[11px] font-semibold ${
                  message.role === "user" ? "text-white/70" : "text-[var(--gray-text)]"
                }`}
              >
                {message.role === "user" ? "You" : "Assistant"}
              </p>
              <p className={message.role === "user" ? "mt-1 whitespace-pre-wrap break-words text-white" : "mt-1 whitespace-pre-wrap break-words text-[var(--navy-dark)]"}>
                {message.content}
              </p>
            </div>
          ))}
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-xs font-semibold text-[var(--secondary-purple)]">
          {error}
        </p>
      ) : null}

      <form onSubmit={handleSubmit} className="flex items-end gap-3">
        <textarea
          value={draft}
          maxLength={CHAT_MESSAGE_MAX}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            // Enter also confirms a word while typing Japanese, Chinese or Korean.
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
          placeholder="Ask the assistant"
          rows={2}
          className="min-w-0 flex-1 resize-none rounded-xl border border-[var(--stroke)] bg-white px-3 py-2 text-sm text-[var(--navy-dark)] outline-none transition focus:border-[var(--primary-blue)]"
          aria-label="Chat message"
        />
        <button
          type="submit"
          disabled={isSending}
          className="flex items-center gap-2 rounded-full bg-[var(--secondary-purple)] px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <SendHorizontal size={14} aria-hidden />
          {isSending ? "Sending" : "Send"}
        </button>
      </form>
    </aside>
  );
};
