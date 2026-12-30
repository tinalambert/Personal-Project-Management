import type { FormEvent } from "react";
import { X } from "lucide-react";
import { Dialog } from "@/components/Dialog";
import {
  addMember,
  createLabel,
  deleteBoard,
  deleteLabel,
  removeMember,
  updateBoard,
  updateMember,
} from "@/lib/api";
import { useAction } from "@/lib/hooks";
import {
  BOARD_TITLE_MAX,
  CARD_DETAILS_MAX,
  LABEL_COLORS,
  NAME_MAX,
  NOT_BLANK,
  type BoardData,
  type LabelColor,
  type Role,
} from "@/lib/kanban";
import { navigate } from "@/lib/route";
import {
  fieldLabel,
  heading,
  iconButton,
  input,
  labelColors,
  primaryButton,
  secondaryButton,
} from "@/lib/ui";

type BoardSettingsProps = {
  board: BoardData;
  userId: string;
  onSaved: () => Promise<void>;
  onClose: () => void;
};

export const BoardSettings = ({ board, userId, onSaved, onClose }: BoardSettingsProps) => {
  const { isBusy, error, run } = useAction();
  const isOwner = board.role === "owner";
  const canEdit = board.role !== "viewer";

  const change = (action: () => Promise<unknown>) =>
    run(async () => {
      await action();
      await onSaved();
    }, "Unable to save the change.");

  const submit =
    (action: (value: (name: string) => string) => Promise<unknown>, clear = true) =>
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const element = event.currentTarget;
      const form = new FormData(element);
      const saved = await change(() => action((name) => String(form.get(name))));
      if (saved && clear) {
        element.reset();
      }
    };

  // Both end the user's access to this board.
  const leaveFor = (question: string, action: () => Promise<unknown>) => {
    if (window.confirm(question)) {
      void run(async () => {
        await action();
        navigate("#/");
      }, "Unable to save the change.");
    }
  };

  return (
    <Dialog title="Board settings" error={error} onClose={onClose}>
      <div className="flex flex-col gap-7">
        {isOwner ? (
          <form
            onSubmit={submit(
              (value) =>
                updateBoard(board.id, {
                  title: value("title"),
                  description: value("description"),
                }),
              false
            )}
            className="flex flex-col gap-3"
          >
            <label className={fieldLabel}>
              Title
              <input
                name="title"
                defaultValue={board.title}
                maxLength={BOARD_TITLE_MAX}
                pattern={NOT_BLANK}
                title="Enter a title"
                className={input}
                required
              />
            </label>
            <label className={fieldLabel}>
              Description
              <textarea
                name="description"
                defaultValue={board.description}
                maxLength={CARD_DETAILS_MAX}
                rows={2}
                className={input}
              />
            </label>
            <button type="submit" disabled={isBusy} className={`${primaryButton} self-start`}>
              Save details
            </button>
          </form>
        ) : null}

        <section aria-label="Members" className="flex flex-col gap-3">
          <h3 className={heading}>Members</h3>
          <ul className="flex flex-col gap-2">
            {board.members.map((member) => (
              <li
                key={member.id}
                className="flex min-h-9 items-center justify-between gap-3 text-sm"
              >
                <span className="min-w-0 truncate font-semibold">
                  {member.displayName}{" "}
                  <span className="font-normal text-[var(--gray-text)]">{member.username}</span>
                </span>
                {isOwner && member.role !== "owner" ? (
                  <span className="flex items-center gap-1">
                    <select
                      aria-label={`Role of ${member.username}`}
                      value={member.role}
                      disabled={isBusy}
                      onChange={(event) => {
                        const role = event.target.value as Role;
                        void change(() => updateMember(board.id, member.id, role));
                      }}
                      className={`${input} py-1`}
                    >
                      <option value="editor">Editor</option>
                      <option value="viewer">Viewer</option>
                    </select>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void change(() => removeMember(board.id, member.id))}
                      className={iconButton}
                      aria-label={`Remove ${member.username}`}
                      title="Remove"
                    >
                      <X size={16} aria-hidden />
                    </button>
                  </span>
                ) : (
                  <span className="capitalize text-[var(--gray-text)]">{member.role}</span>
                )}
              </li>
            ))}
          </ul>
          {isOwner ? (
            <form
              onSubmit={submit((value) =>
                addMember(board.id, value("username"), value("role") as Role)
              )}
              className="flex flex-wrap gap-2"
            >
              <input
                name="username"
                aria-label="Username to add"
                placeholder="Username"
                autoComplete="off"
                pattern={NOT_BLANK}
                title="Enter a username"
                className={`${input} flex-1 basis-40`}
                required
              />
              <select name="role" aria-label="Role" className={input}>
                <option value="editor">Editor</option>
                <option value="viewer">Viewer</option>
              </select>
              <button type="submit" disabled={isBusy} className={primaryButton}>
                Add member
              </button>
            </form>
          ) : null}
        </section>

        <section aria-label="Labels" className="flex flex-col gap-3">
          <h3 className={heading}>Labels</h3>
          {board.labels.length ? (
            <ul className="flex flex-wrap gap-2">
              {board.labels.map((label) => (
                <li
                  key={label.id}
                  className={`flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${labelColors[label.color]}`}
                >
                  {label.name}
                  {canEdit ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void change(() => deleteLabel(label.id))}
                      aria-label={`Delete label ${label.name}`}
                      title="Delete"
                    >
                      <X size={13} aria-hidden />
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-[var(--gray-text)]">No labels yet.</p>
          )}
          {canEdit ? (
            <form
              onSubmit={submit((value) =>
                createLabel(board.id, value("name"), value("color") as LabelColor)
              )}
              className="flex flex-wrap gap-2"
            >
              <input
                name="name"
                aria-label="Label name"
                placeholder="Label name"
                maxLength={NAME_MAX}
                pattern={NOT_BLANK}
                title="Enter a name"
                className={`${input} flex-1 basis-40`}
                required
              />
              <select name="color" aria-label="Label color" className={`${input} capitalize`}>
                {LABEL_COLORS.map((color) => (
                  <option key={color} value={color}>
                    {color}
                  </option>
                ))}
              </select>
              <button type="submit" disabled={isBusy} className={primaryButton}>
                Add label
              </button>
            </form>
          ) : null}
        </section>

        <button
          type="button"
          disabled={isBusy}
          onClick={() =>
            isOwner
              ? leaveFor(`Delete "${board.title}" and all its cards, for everyone?`, () =>
                  deleteBoard(board.id)
                )
              : leaveFor(`Leave "${board.title}"?`, () => removeMember(board.id, userId))
          }
          className={`${secondaryButton} self-start`}
        >
          {isOwner ? "Delete board" : "Leave board"}
        </button>
      </div>
    </Dialog>
  );
};
