import { useState, type FormEvent } from "react";
import { Backdrop } from "@/components/Backdrop";
import { login, register, type User } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import { NAME_MAX, PASSWORD_MIN } from "@/lib/kanban";
import { errorText, fieldLabel, input, primaryButton } from "@/lib/ui";

type AuthFormProps = { onSignedIn: (user: User) => void };

export const AuthForm = ({ onSignedIn }: AuthFormProps) => {
  const [isRegistering, setIsRegistering] = useState(false);
  const { isBusy, error, run } = useAction();

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "");
    void run(async () => {
      const user = isRegistering
        ? await register(
            value("username").trim(),
            value("password"),
            value("displayName").trim()
          )
        : await login(value("username"), value("password"));
      onSignedIn(user);
    }, "Unable to reach the server. Please try again.");
  };

  return (
    <div className="relative min-h-screen overflow-hidden">
      <Backdrop />
      <main className="relative mx-auto flex min-h-screen max-w-xl items-center px-6 py-16">
        <section className="w-full rounded-[32px] border border-[var(--stroke)] bg-white/90 p-8 shadow-[var(--shadow)] backdrop-blur">
          <p className="text-sm font-semibold text-[var(--gray-text)]">Kanban Studio</p>
          <h1 className="mt-2 font-display text-3xl font-semibold text-[var(--navy-dark)]">
            {isRegistering ? "Create your account" : "Welcome back"}
          </h1>

          {/* The key clears the fields when switching between the two forms. */}
          <form
            key={String(isRegistering)}
            onSubmit={handleSubmit}
            className="mt-6 flex flex-col gap-4"
          >
            <label className={fieldLabel}>
              Username
              <input
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                className={input}
                {...(isRegistering && {
                  pattern: "[a-zA-Z0-9_.\\-]{3,30}",
                  title: "3 to 30 letters, numbers, dots, dashes or underscores",
                })}
                required
              />
            </label>
            {isRegistering ? (
              <label className={fieldLabel}>
                Display name (optional)
                <input
                  name="displayName"
                  autoComplete="name"
                  maxLength={NAME_MAX}
                  className={input}
                />
              </label>
            ) : null}
            <label className={fieldLabel}>
              {isRegistering ? `Password (at least ${PASSWORD_MIN} characters)` : "Password"}
              <input
                name="password"
                type="password"
                autoComplete={isRegistering ? "new-password" : "current-password"}
                minLength={isRegistering ? PASSWORD_MIN : undefined}
                className={input}
                required
              />
            </label>
            {error ? (
              <p role="alert" className={errorText}>
                {error}
              </p>
            ) : null}
            <button type="submit" disabled={isBusy} className={`${primaryButton} py-3`}>
              {isRegistering ? "Create account" : "Sign in"}
            </button>
          </form>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-[var(--gray-text)]">
            <button
              type="button"
              onClick={() => setIsRegistering(!isRegistering)}
              className="font-semibold text-[var(--primary-blue)] hover:underline"
            >
              {isRegistering ? "I already have an account" : "Create an account"}
            </button>
            {isRegistering ? null : <p>Demo credentials: user / password</p>}
          </div>
        </section>
      </main>
    </div>
  );
};
