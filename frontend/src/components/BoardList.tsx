import type { FormEvent } from "react";
import { createBoard, fetchBoards } from "@/lib/api";
import { useAction, useLoad } from "@/lib/hooks";
import { BOARD_TITLE_MAX, CARD_DETAILS_MAX } from "@/lib/kanban";
import { boardHref, navigate } from "@/lib/route";
import { errorText, heading, input, panel, primaryButton, secondaryButton } from "@/lib/ui";

export const BoardList = () => {
  const { data: boards, error: loadError, reload } = useLoad(
    fetchBoards,
    "Unable to load your boards."
  );
  const { isBusy, error, run } = useAction();

  const handleCreate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(async () => {
      const { id } = await createBoard(
        String(form.get("title")),
        String(form.get("description"))
      );
      navigate(boardHref(id));
    }, "Unable to create the board.");
  };

  return (
    <>
      <h1 className="font-display text-xl font-semibold text-[var(--navy-dark)]">Boards</h1>
      {loadError ? (
        <div className="flex items-center gap-4">
          <p role="alert" className={errorText}>
            {loadError}
          </p>
          <button type="button" onClick={() => void reload()} className={secondaryButton}>
            Retry
          </button>
        </div>
      ) : null}
      {boards ? (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {boards.map((board) => (
            <li key={board.id}>
              <a
                href={boardHref(board.id)}
                className={`${panel} flex h-full flex-col gap-2 border-t-4 border-t-[var(--accent-yellow)] transition hover:shadow-[var(--shadow)]`}
              >
                <h2 className={`${heading} break-words`}>{board.title}</h2>
                {board.description ? (
                  <p className="line-clamp-3 break-words text-sm text-[var(--gray-text)]">
                    {board.description}
                  </p>
                ) : null}
                <div className="mt-auto pt-3">
                  <progress
                    aria-label={`${board.title} progress`}
                    value={board.doneCount}
                    max={board.cardCount || 1}
                    className="block h-1.5 w-full appearance-none overflow-hidden rounded-full bg-[var(--surface-column)] [&::-moz-progress-bar]:bg-[var(--primary-blue)] [&::-webkit-progress-bar]:bg-[var(--surface-column)] [&::-webkit-progress-value]:bg-[var(--primary-blue)]"
                  />
                  <p className="mt-1 flex justify-between gap-2 text-xs font-semibold text-[var(--gray-text)]">
                    <span>
                      {board.doneCount} of {board.cardCount} cards done
                    </span>
                    {board.role === "owner" ? null : (
                      <span className="truncate">
                        {board.owner} ({board.role})
                      </span>
                    )}
                  </p>
                </div>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      <form onSubmit={handleCreate} className={`${panel} flex flex-wrap items-center gap-3`}>
        <h2 className={heading}>New board</h2>
        <input
          name="title"
          aria-label="Board title"
          placeholder="Title"
          maxLength={BOARD_TITLE_MAX}
          pattern=".*\S.*"
          title="Enter a title"
          className={`${input} flex-1 basis-48`}
          required
        />
        <input
          name="description"
          aria-label="Board description"
          placeholder="Description (optional)"
          maxLength={CARD_DETAILS_MAX}
          className={`${input} flex-[2] basis-64`}
        />
        <button type="submit" disabled={isBusy} className={primaryButton}>
          Create board
        </button>
        {error ? (
          <p role="alert" className={`${errorText} w-full`}>
            {error}
          </p>
        ) : null}
      </form>
    </>
  );
};
