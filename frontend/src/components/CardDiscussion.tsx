import type { FormEvent } from "react";
import { X } from "lucide-react";
import {
  addChecklistItem,
  addComment,
  deleteChecklistItem,
  deleteComment,
  updateChecklistItem,
  type Discussion,
} from "@/lib/api";
import { CARD_DETAILS_MAX, CARD_TITLE_MAX } from "@/lib/kanban";
import { heading, iconButton, input, secondaryButton } from "@/lib/ui";

type CardDiscussionProps = {
  cardId: string;
  discussion: Discussion;
  canEdit: boolean;
  isOwner: boolean;
  userId: string;
  isBusy: boolean;
  // Resolves to whether the action succeeded.
  onChange: (action: () => Promise<unknown>) => Promise<boolean>;
};

// The checklist and comments of a card, which save separately from its fields.
export const CardDiscussion = ({
  cardId,
  discussion,
  canEdit,
  isOwner,
  userId,
  isBusy,
  onChange,
}: CardDiscussionProps) => {
  const submitText =
    (action: (text: string) => Promise<unknown>) =>
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const element = event.currentTarget;
      const text = String(new FormData(element).get("text")).trim();
      if (text && (await onChange(() => action(text)))) {
        element.reset();
      }
    };

  return (
    <div className="mt-6 flex flex-col gap-6 border-t border-[var(--stroke)] pt-5">
      <section aria-label="Checklist" className="flex flex-col gap-2">
        <h3 className={heading}>Checklist</h3>
        <ul>
          {discussion.checklist.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-2">
              <label className="flex min-w-0 items-center gap-2 py-1 text-sm">
                <input
                  type="checkbox"
                  checked={item.done}
                  disabled={!canEdit || isBusy}
                  onChange={() =>
                    void onChange(() => updateChecklistItem(item.id, !item.done))
                  }
                />
                <span
                  className={`min-w-0 break-words ${item.done ? "text-[var(--gray-text)] line-through" : ""}`}
                >
                  {item.text}
                </span>
              </label>
              {canEdit ? (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void onChange(() => deleteChecklistItem(item.id))}
                  className={iconButton}
                  aria-label={`Delete item ${item.text}`}
                  title="Delete"
                >
                  <X size={14} aria-hidden />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
        {canEdit ? (
          <form
            onSubmit={submitText((text) => addChecklistItem(cardId, text))}
            className="flex gap-2"
          >
            <input
              name="text"
              aria-label="New checklist item"
              placeholder="Add an item"
              maxLength={CARD_TITLE_MAX}
              className={`${input} flex-1`}
            />
            <button type="submit" disabled={isBusy} className={secondaryButton}>
              Add item
            </button>
          </form>
        ) : null}
      </section>

      <section aria-label="Comments" className="flex flex-col gap-3">
        <h3 className={heading}>Comments</h3>
        <ul className="flex flex-col gap-3">
          {discussion.comments.map((comment) => (
            <li key={comment.id} className="rounded-xl bg-[var(--surface)] p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-[var(--gray-text)]">
                  <strong className="text-[var(--navy-dark)]">
                    {comment.author ?? "Deleted user"}
                  </strong>{" "}
                  {new Date(comment.createdAt).toLocaleString()}
                </p>
                {canEdit && (comment.authorId === userId || isOwner) ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void onChange(() => deleteComment(comment.id))}
                    className={iconButton}
                    aria-label="Delete comment"
                    title="Delete"
                  >
                    <X size={14} aria-hidden />
                  </button>
                ) : null}
              </div>
              <p className="mt-1 whitespace-pre-wrap break-words">{comment.body}</p>
            </li>
          ))}
        </ul>
        {canEdit ? (
          <form
            onSubmit={submitText((text) => addComment(cardId, text))}
            className="flex items-end gap-2"
          >
            <textarea
              name="text"
              aria-label="New comment"
              placeholder="Write a comment"
              rows={2}
              maxLength={CARD_DETAILS_MAX}
              className={`${input} flex-1`}
            />
            <button type="submit" disabled={isBusy} className={secondaryButton}>
              Comment
            </button>
          </form>
        ) : null}
      </section>
    </div>
  );
};
