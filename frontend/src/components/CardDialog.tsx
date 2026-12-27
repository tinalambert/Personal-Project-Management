import { useCallback, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { confirmDiscard, Dialog } from "@/components/Dialog";
import {
  addChecklistItem,
  addComment,
  deleteChecklistItem,
  deleteComment,
  fetchDiscussion,
  updateCard,
  updateChecklistItem,
  type CardFields,
} from "@/lib/api";
import { useAction, useLoad } from "@/lib/hooks";
import {
  CARD_DETAILS_MAX,
  CARD_TITLE_MAX,
  PRIORITIES,
  type BoardData,
  type Card,
} from "@/lib/kanban";
import {
  fieldLabel,
  heading,
  iconButton,
  input,
  labelColors,
  primaryButton,
  secondaryButton,
} from "@/lib/ui";

type CardDialogProps = {
  board: BoardData;
  card: Card;
  userId: string;
  onSaved: () => Promise<void>;
  onClose: () => void;
};

const toFields = (card: Card): CardFields => ({
  title: card.title,
  details: card.details,
  priority: card.priority,
  due_date: card.dueDate,
  assignee_id: card.assigneeId ? Number(card.assigneeId) : null,
  label_ids: card.labelIds.map(Number),
});

export const CardDialog = ({ board, card, userId, onSaved, onClose }: CardDialogProps) => {
  const [original, setOriginal] = useState(() => toFields(card));
  const [fields, setFields] = useState(original);
  const canEdit = board.role !== "viewer";
  const { isBusy, error, run } = useAction();
  const loadDiscussion = useCallback(() => fetchDiscussion(card.id), [card.id]);
  const {
    data: discussion,
    error: loadError,
    reload,
  } = useLoad(loadDiscussion, "Unable to load the checklist and comments.");

  const set = (changes: Partial<CardFields>) =>
    setFields((current) => ({ ...current, ...changes }));

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const dialog = event.currentTarget.closest("dialog")!;
    const next = { ...fields, title: fields.title.trim(), details: fields.details.trim() };
    // Send only what was changed here, so that edits by others are not undone.
    const changes = Object.fromEntries(
      Object.entries(next).filter(
        ([key, value]) =>
          JSON.stringify(value) !== JSON.stringify(original[key as keyof CardFields])
      )
    );
    if (Object.keys(changes).length > 0) {
      const saved = await run(async () => {
        await updateCard(card.id, changes);
        await onSaved();
      }, "Unable to save card changes.");
      if (!saved) {
        return;
      }
      setOriginal(next);
      setFields(next);
    }
    // The card is saved, but there may be a comment that is not posted yet.
    if (confirmDiscard(dialog)) {
      onClose();
    }
  };

  const changeDiscussion = (action: () => Promise<unknown>) =>
    run(async () => {
      await action();
      await Promise.all([reload(), onSaved()]);
    }, "Unable to save the change.");

  const submitText =
    (action: (text: string) => Promise<unknown>) =>
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const element = event.currentTarget;
      const text = String(new FormData(element).get("text")).trim();
      if (text && (await changeDiscussion(() => action(text)))) {
        element.reset();
      }
    };

  return (
    <Dialog
      title={canEdit ? "Edit card" : "Card"}
      error={error ?? loadError}
      hasUnsavedChanges={JSON.stringify(fields) !== JSON.stringify(original)}
      onClose={onClose}
    >
      <form onSubmit={(event) => void handleSave(event)}>
        <fieldset disabled={!canEdit} className="flex flex-col gap-4">
          <label className={fieldLabel}>
            Title
            <input
              value={fields.title}
              onChange={(event) => set({ title: event.target.value })}
              aria-label="Card title"
              maxLength={CARD_TITLE_MAX}
              pattern=".*\S.*"
              title="Enter a title"
              className={input}
              required
            />
          </label>
          <label className={fieldLabel}>
            Details
            <textarea
              value={fields.details}
              onChange={(event) => set({ details: event.target.value })}
              aria-label="Card details"
              maxLength={CARD_DETAILS_MAX}
              rows={4}
              className={input}
            />
          </label>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className={fieldLabel}>
              Priority
              <select
                value={fields.priority}
                onChange={(event) =>
                  set({ priority: event.target.value as Card["priority"] })
                }
                className={`${input} capitalize`}
              >
                {PRIORITIES.map((priority) => (
                  <option key={priority} value={priority}>
                    {priority}
                  </option>
                ))}
              </select>
            </label>
            <label className={fieldLabel}>
              Due date
              <input
                type="date"
                value={fields.due_date ?? ""}
                onChange={(event) => set({ due_date: event.target.value || null })}
                max="9999-12-31"
                className={input}
              />
            </label>
            <label className={fieldLabel}>
              Assignee
              <select
                value={fields.assignee_id ?? ""}
                onChange={(event) =>
                  set({ assignee_id: Number(event.target.value) || null })
                }
                className={input}
              >
                <option value="">Unassigned</option>
                {board.members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.displayName}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div role="group" aria-label="Labels" className="flex flex-wrap gap-2">
            {board.labels.map((label) => {
              const id = Number(label.id);
              const isOn = fields.label_ids.includes(id);
              return (
                <button
                  key={label.id}
                  type="button"
                  aria-pressed={isOn}
                  onClick={() =>
                    set({
                      label_ids: isOn
                        ? fields.label_ids.filter((other) => other !== id)
                        : [...fields.label_ids, id],
                    })
                  }
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${labelColors[label.color]} ${
                    isOn
                      ? "ring-2 ring-[var(--primary-blue)] ring-offset-2"
                      : "opacity-40 hover:opacity-80"
                  }`}
                >
                  {label.name}
                </button>
              );
            })}
            {board.labels.length === 0 ? (
              <p className="text-xs text-[var(--gray-text)]">
                Add labels in the board settings.
              </p>
            ) : null}
          </div>
          {canEdit ? (
            <div className="flex gap-2">
              <button type="submit" disabled={isBusy} className={primaryButton}>
                Save
              </button>
              <button type="button" onClick={onClose} className={secondaryButton}>
                Cancel
              </button>
            </div>
          ) : null}
        </fieldset>
      </form>

      {discussion ? (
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
                        void changeDiscussion(() => updateChecklistItem(item.id, !item.done))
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
                      onClick={() => void changeDiscussion(() => deleteChecklistItem(item.id))}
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
                onSubmit={submitText((text) => addChecklistItem(card.id, text))}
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
                    {canEdit && (comment.authorId === userId || board.role === "owner") ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void changeDiscussion(() => deleteComment(comment.id))}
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
                onSubmit={submitText((text) => addComment(card.id, text))}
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
      ) : null}
    </Dialog>
  );
};
