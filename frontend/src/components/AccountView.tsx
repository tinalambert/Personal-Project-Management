import { useState, type FormEvent } from "react";
import {
  changePassword,
  deleteAccount,
  SIGNED_OUT_EVENT,
  updateProfile,
  type User,
} from "@/lib/api";
import { useAction } from "@/lib/hooks";
import { NAME_MAX, PASSWORD_MIN } from "@/lib/kanban";
import { errorText, fieldLabel, heading, input, panel, primaryButton, secondaryButton } from "@/lib/ui";

type AccountViewProps = { user: User; onUserChange: (user: User) => void };

export const AccountView = ({ user, onUserChange }: AccountViewProps) => {
  const { isBusy, error, run } = useAction();
  const [notice, setNotice] = useState<string | null>(null);

  const submit =
    (action: (value: (name: string) => string) => Promise<void>, done: string) =>
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const element = event.currentTarget;
      const form = new FormData(element);
      setNotice(null);
      const saved = await run(
        () => action((name) => String(form.get(name))),
        "Unable to save your changes."
      );
      if (saved) {
        setNotice(done);
        element.reset();
      }
    };

  const handleDelete = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password"));
    setNotice(null);
    if (window.confirm("Delete your account and every board you own, for everyone?")) {
      void run(async () => {
        await deleteAccount(password);
        window.dispatchEvent(new Event(SIGNED_OUT_EVENT));
      }, "Unable to delete your account.");
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
      <h1 className="font-display text-xl font-semibold text-[var(--navy-dark)]">Account</h1>
      {error ? (
        <p role="alert" className={errorText}>
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="text-sm font-semibold text-[var(--navy-dark)]">
          {notice}
        </p>
      ) : null}

      <form
        onSubmit={submit(
          async (value) => onUserChange(await updateProfile(value("displayName"))),
          "Profile saved."
        )}
        className={`${panel} flex flex-col gap-4`}
      >
        <h2 className={heading}>Profile</h2>
        <p className="text-sm text-[var(--gray-text)]">Signed in as {user.username}.</p>
        <label className={fieldLabel}>
          Display name
          <input
            key={user.displayName}
            name="displayName"
            defaultValue={user.displayName}
            maxLength={NAME_MAX}
            className={input}
            required
          />
        </label>
        <button type="submit" disabled={isBusy} className={`${primaryButton} self-start`}>
          Save profile
        </button>
      </form>

      <form
        onSubmit={submit(
          (value) => changePassword(value("current"), value("next")),
          "Password changed. Your other devices have been signed out."
        )}
        className={`${panel} flex flex-col gap-4`}
      >
        <h2 className={heading}>Password</h2>
        <label className={fieldLabel}>
          Current password
          <input
            name="current"
            type="password"
            autoComplete="current-password"
            className={input}
            required
          />
        </label>
        <label className={fieldLabel}>
          New password (at least {PASSWORD_MIN} characters)
          <input
            name="next"
            type="password"
            autoComplete="new-password"
            minLength={PASSWORD_MIN}
            className={input}
            required
          />
        </label>
        <button type="submit" disabled={isBusy} className={`${primaryButton} self-start`}>
          Change password
        </button>
      </form>

      <form onSubmit={handleDelete} className={`${panel} flex flex-col gap-4`}>
        <h2 className={heading}>Delete account</h2>
        <p className="text-sm text-[var(--gray-text)]">
          This also deletes the boards you own, including shared ones.
        </p>
        <label className={fieldLabel}>
          Confirm your password
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            className={input}
            required
          />
        </label>
        <button type="submit" disabled={isBusy} className={`${secondaryButton} self-start`}>
          Delete account
        </button>
      </form>
    </div>
  );
};
