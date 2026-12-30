import clsx from "clsx";
import { LoadError } from "@/components/LoadError";
import { fetchTasks } from "@/lib/api";
import { useLoad } from "@/lib/hooks";
import { formatDate, isOverdue } from "@/lib/kanban";
import { boardHref } from "@/lib/route";
import { pageHeading, panel, priorityColors } from "@/lib/ui";

export const TasksView = () => {
  const { data: tasks, error, reload } = useLoad(fetchTasks, "Unable to load your tasks.");

  return (
    <>
      <h1 className={pageHeading}>My tasks</h1>
      {error ? <LoadError message={error} onRetry={reload} /> : null}
      {tasks?.length === 0 ? (
        <p className="text-sm text-[var(--gray-text)]">
          Nothing to do. Unfinished cards assigned to you on any board appear here.
        </p>
      ) : null}
      {tasks?.length ? (
        <ul className={`${panel} divide-y divide-[var(--stroke)] py-1`}>
          {tasks.map((task) => (
            <li key={task.id}>
              <a
                href={boardHref(task.boardId, task.id)}
                className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-3 text-sm hover:text-[var(--primary-blue)]"
              >
                <span className="min-w-0 flex-1 basis-60 break-words font-semibold">
                  {task.title}
                </span>
                {task.priority === "none" ? null : (
                  <span
                    className={`text-xs font-semibold capitalize ${priorityColors[task.priority]}`}
                  >
                    {task.priority}
                  </span>
                )}
                {task.dueDate ? (
                  <span
                    className={clsx(
                      "text-xs font-semibold",
                      isOverdue(task.dueDate) ? "text-[#b3372f]" : "text-[var(--gray-text)]"
                    )}
                  >
                    {isOverdue(task.dueDate) ? "Overdue" : "Due"} {formatDate(task.dueDate)}
                  </span>
                ) : null}
                <span className="text-xs text-[var(--gray-text)]">
                  {task.board} / {task.column}
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
};
