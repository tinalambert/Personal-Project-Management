import { useState, type FormEvent } from "react";
import { createUser, deleteUser, fetchUsers, updateUser, type User } from "@/lib/api";
import { useAction, useLoad } from "@/lib/hooks";
import { PASSWORD_MIN } from "@/lib/kanban";
import { errorText, heading, input, panel, primaryButton, secondaryButton } from "@/lib/ui";

export const UsersView = ({ currentUserId }: { currentUserId: string }) => {
  const { data: users, error: loadError, reload } = useLoad(
    fetchUsers,
    "Unable to load the users."
  );
  const { isBusy, error, run } = useAction();
  const [resettingId, setResettingId] = useState<string | null>(null);

  const change = (action: () => Promise<unknown>) =>
    run(async () => {
      await action();
      await reload();
    }, "Unable to save the change.");

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const created = await change(() =>
      createUser({
        username: String(form.get("username")).trim(),
        password: String(form.get("password")),
        is_admin: form.has("isAdmin"),
      })
    );
    if (created) {
      element.reset();
    }
  };

  const handleReset = async (event: FormEvent<HTMLFormElement>, user: User) => {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password"));
    if (await change(() => updateUser(user.id, { password }))) {
      setResettingId(null);
    }
  };

  const handleDelete = (user: User) => {
    if (window.confirm(`Delete ${user.username} and every board they own?`)) {
      void change(() => deleteUser(user.id));
    }
  };

  return (
    <>
      <h1 className="font-display text-xl font-semibold text-[var(--navy-dark)]">Users</h1>
      {loadError || error ? (
        <p role="alert" className={errorText}>
          {loadError ?? error}
        </p>
      ) : null}
      <ul className={`${panel} divide-y divide-[var(--stroke)] py-1`}>
        {users?.map((user) => (
          <li
            key={user.id}
            aria-label={user.username}
            className="flex flex-wrap items-center gap-3 py-3"
          >
            <p className="min-w-0 flex-1 basis-40 truncate text-sm font-semibold">
              {user.displayName}
              <span className="ml-2 font-normal text-[var(--gray-text)]">
                {user.username}
                {user.isAdmin ? ", administrator" : ""}
              </span>
            </p>
            {/* Administrators manage their own account on the account page. */}
            {user.id === currentUserId ? (
              <span className="text-xs font-semibold text-[var(--gray-text)]">You</span>
            ) : resettingId === user.id ? (
              <form
                onSubmit={(event) => void handleReset(event, user)}
                className="flex flex-wrap gap-2"
              >
                <input
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  aria-label={`New password for ${user.username}`}
                  placeholder="New password"
                  minLength={PASSWORD_MIN}
                  className={input}
                  required
                />
                <button type="submit" disabled={isBusy} className={primaryButton}>
                  Set password
                </button>
                <button
                  type="button"
                  onClick={() => setResettingId(null)}
                  className={secondaryButton}
                >
                  Cancel
                </button>
              </form>
            ) : (
              <>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() =>
                    void change(() => updateUser(user.id, { is_admin: !user.isAdmin }))
                  }
                  className={secondaryButton}
                >
                  {user.isAdmin ? "Remove administrator" : "Make administrator"}
                </button>
                <button
                  type="button"
                  onClick={() => setResettingId(user.id)}
                  className={secondaryButton}
                >
                  Reset password
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleDelete(user)}
                  className={secondaryButton}
                >
                  Delete
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      <form
        onSubmit={(event) => void handleCreate(event)}
        className={`${panel} flex flex-wrap items-center gap-3`}
      >
        <h2 className={heading}>Add user</h2>
        <input
          name="username"
          aria-label="Username"
          placeholder="Username"
          autoComplete="off"
          pattern="[a-zA-Z0-9_.\-]{3,30}"
          title="3 to 30 letters, numbers, dots, dashes or underscores"
          className={`${input} flex-1 basis-40`}
          required
        />
        <input
          name="password"
          type="password"
          aria-label="Password"
          placeholder={`Password (at least ${PASSWORD_MIN} characters)`}
          autoComplete="new-password"
          minLength={PASSWORD_MIN}
          className={`${input} flex-1 basis-56`}
          required
        />
        <label className="flex items-center gap-2 text-sm">
          <input name="isAdmin" type="checkbox" />
          Administrator
        </label>
        <button type="submit" disabled={isBusy} className={primaryButton}>
          Add user
        </button>
      </form>
    </>
  );
};
