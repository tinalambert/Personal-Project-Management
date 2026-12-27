"use client";

import { useEffect, useState } from "react";
import { AccountView } from "@/components/AccountView";
import { AppShell } from "@/components/AppShell";
import { AuthForm } from "@/components/AuthForm";
import { BoardList } from "@/components/BoardList";
import { TasksView } from "@/components/TasksView";
import { UsersView } from "@/components/UsersView";
import { Workspace } from "@/components/Workspace";
import { fetchMe, logout, SIGNED_OUT_EVENT, type User } from "@/lib/api";
import { navigate, useRoute } from "@/lib/route";

export default function Home() {
  // Undefined until the server says whether there is a session.
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const route = useRoute();

  useEffect(() => {
    const handleSignedOut = () => setUser(null);
    window.addEventListener(SIGNED_OUT_EVENT, handleSignedOut);
    fetchMe().then(setUser, handleSignedOut);
    return () => window.removeEventListener(SIGNED_OUT_EVENT, handleSignedOut);
  }, []);

  const handleLogout = async () => {
    // Without a connection the session survives, so stay signed in on screen too.
    await logout();
    navigate("");
    setUser(null);
  };

  if (user === undefined) {
    return (
      <p role="status" className="p-10 text-center text-sm text-[var(--gray-text)]">
        Loading Kanban Studio
      </p>
    );
  }
  if (user === null) {
    return <AuthForm onSignedIn={setUser} />;
  }

  return (
    <AppShell user={user} route={route} onLogout={handleLogout}>
      {route.page === "board" ? (
        <Workspace
          key={route.boardId}
          user={user}
          boardId={route.boardId}
          openCardId={route.cardId}
        />
      ) : route.page === "tasks" ? (
        <TasksView />
      ) : route.page === "account" ? (
        <AccountView user={user} onUserChange={setUser} />
      ) : route.page === "users" && user.isAdmin ? (
        <UsersView currentUserId={user.id} />
      ) : (
        <BoardList />
      )}
    </AppShell>
  );
}
