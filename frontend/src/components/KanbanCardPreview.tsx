import clsx from "clsx";
import { CalendarDays, Flag, MessageSquare, SquareCheck } from "lucide-react";
import { formatDate, isOverdue, type Card, type Label, type Member } from "@/lib/kanban";
import { labelColors, priorityColors } from "@/lib/ui";

type CardContentProps = {
  card: Card;
  isDone: boolean;
  labels: Label[];
  members: Member[];
};

// Shared by the card and its drag preview so that text wraps the same in both.
// The title leaves room for the action icons in the top right corner.
export const CardContent = ({ card, isDone, labels, members }: CardContentProps) => {
  const assignee = members.find((member) => member.id === card.assigneeId);
  const overdue = !isDone && isOverdue(card.dueDate);

  return (
    <>
      <h2 className="break-words pr-14 font-display text-[15px] font-semibold leading-5 text-[var(--navy-dark)]">
        {card.title}
      </h2>
      {card.details ? (
        <p className="mt-2 line-clamp-4 whitespace-pre-wrap break-words text-[13px] leading-5 text-[var(--gray-text)]">
          {card.details}
        </p>
      ) : null}
      {card.labelIds.length ? (
        <ul aria-label="Labels" className="mt-2 flex flex-wrap gap-1">
          {labels
            .filter((label) => card.labelIds.includes(label.id))
            .map((label) => (
              <li
                key={label.id}
                className={`max-w-full truncate rounded-full px-2 py-0.5 text-[11px] font-semibold ${labelColors[label.color]}`}
              >
                {label.name}
              </li>
            ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-[var(--gray-text)] [&>span]:mt-2 [&>span]:flex [&>span]:items-center [&>span]:gap-1">
        {card.priority === "none" ? null : (
          <span className={`capitalize ${priorityColors[card.priority]}`}>
            <Flag size={12} aria-hidden />
            {card.priority}
          </span>
        )}
        {card.dueDate ? (
          <span className={clsx(overdue && "text-[#b3372f]")}>
            <CalendarDays size={12} aria-hidden />
            {overdue ? "Overdue " : ""}
            {formatDate(card.dueDate)}
          </span>
        ) : null}
        {card.checklistTotal ? (
          <span title="Checklist">
            <SquareCheck size={12} aria-hidden />
            {card.checklistDone}/{card.checklistTotal}
          </span>
        ) : null}
        {card.commentCount ? (
          <span title="Comments">
            <MessageSquare size={12} aria-hidden />
            {card.commentCount}
          </span>
        ) : null}
        {assignee ? (
          <span className="min-w-0 text-[var(--navy-dark)]" title="Assignee">
            <span className="truncate">{assignee.displayName}</span>
          </span>
        ) : null}
      </div>
    </>
  );
};

export const KanbanCardPreview = (props: CardContentProps) => (
  <article className="rounded-xl border border-[var(--stroke)] bg-white p-3 shadow-[0_18px_32px_rgba(3,33,71,0.16)]">
    <CardContent {...props} />
  </article>
);
