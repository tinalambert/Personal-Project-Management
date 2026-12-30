import { useState, type ReactNode } from "react";
import clsx from "clsx";
import { LogOut } from "lucide-react";
import { Backdrop } from "@/components/Backdrop";
import type { User } from "@/lib/api";
import type { Route } from "@/lib/route";
import { errorText, secondaryButton } from "@/lib/ui";

type AppShellProps = {
  user: User;
  route: Route;
  onLogout: () => Promise<void>;
  children: ReactNode;
};

export const AppShell = ({ user, route, onLogout, children }: AppShellProps) => {
  const [logoutFailed, setLogoutFailed] = useState(false);
  const links = [
    { href: "#/", label: "Boards", active: ["boards", "board"].includes(route.page) },
    { href: "#/tasks", label: "My tasks", active: route.page === "tasks" },
    ...(user.isAdmin
      ? [{ href: "#/users", label: "Users", active: route.page === "users" }]
      : []),
    { href: "#/account", label: "Account", active: route.page === "account" },
  ];

  return (
    <div className="relative overflow-hidden">
      <Backdrop />
      <div className="relative mx-auto flex min-h-screen max-w-[1800px] flex-col gap-5 px-4 py-5 sm:px-6">
        <header className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <a
            href="#/"
            className="whitespace-nowrap font-display text-2xl font-semibold text-[var(--navy-dark)]"
          >
            Kanban Studio
          </a>
          <nav aria-label="Main" className="flex flex-1 flex-wrap gap-1">
            {links.map(({ href, label, active }) => (
              <a
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={clsx(
                  "rounded-full px-3 py-1.5 text-sm font-semibold transition hover:bg-white",
                  active ? "bg-white text-[var(--navy-dark)]" : "text-[var(--primary-blue)]"
                )}
              >
                {label}
              </a>
            ))}
          </nav>
          <span className="max-w-48 truncate text-sm font-semibold text-[var(--navy-dark)]">
            {user.displayName}
          </span>
          <button
            type="button"
            onClick={() => {
              setLogoutFailed(false);
              onLogout().catch(() => setLogoutFailed(true));
            }}
            className={secondaryButton}
          >
            <LogOut size={14} aria-hidden />
            Log out
          </button>
        </header>
        {logoutFailed ? (
          <p role="alert" className={errorText}>
            Unable to log out. Please try again.
          </p>
        ) : null}
        <main className="flex flex-1 flex-col gap-5">{children}</main>
      </div>
    </div>
  );
};
