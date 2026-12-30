import { useCallback, useState, type FormEvent } from "react";
import { CardDiscussion } from "@/components/CardDiscussion";
import { confirmDiscard, Dialog } from "@/components/Dialog";
import { fetchDiscussion, updateCard, type CardFields } from "@/lib/api";
import { useAction, useLoad } from "@/lib/hooks";
import {
  CARD_DETAILS_MAX,
  CARD_TITLE_MAX,
  NOT_BLANK,
  PRIORITIES,
  type BoardData,
  type Card,
} from "@/lib/kanban";
import { fieldLabel, input, labelColors, primaryButton, secondaryButton } from "@/lib/ui";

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
              pattern={NOT_BLANK}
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
        <CardDiscussion
          cardId={card.id}
          discussion={discussion}
          canEdit={canEdit}
          isOwner={board.role === "owner"}
          userId={userId}
          isBusy={isBusy}
          onChange={changeDiscussion}
        />
      ) : null}
    </Dialog>
  );
};
