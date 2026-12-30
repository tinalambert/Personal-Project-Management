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
import { navigate, useRoute, type Route } from "@/lib/route";

type CurrentViewProps = {
  route: Route;
  user: User;
  onUserChange: (user: User) => void;
};

const CurrentView = ({ route, user, onUserChange }: CurrentViewProps) => {
  switch (route.page) {
    case "board":
      return (
        <Workspace
          key={route.boardId}
          user={user}
          boardId={route.boardId}
          openCardId={route.cardId}
        />
      );
    case "tasks":
      return <TasksView />;
    case "account":
      return <AccountView user={user} onUserChange={onUserChange} />;
    case "users":
      return user.isAdmin ? <UsersView currentUserId={user.id} /> : <BoardList />;
    case "boards":
      return <BoardList />;
  }
};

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
      <CurrentView route={route} user={user} onUserChange={setUser} />
    </AppShell>
  );
}
