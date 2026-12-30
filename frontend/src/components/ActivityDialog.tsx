import { useCallback } from "react";
import { Dialog } from "@/components/Dialog";
import { fetchActivity } from "@/lib/api";
import { useLoad } from "@/lib/hooks";

type ActivityDialogProps = { boardId: string; onClose: () => void };

export const ActivityDialog = ({ boardId, onClose }: ActivityDialogProps) => {
  const load = useCallback(() => fetchActivity(boardId), [boardId]);
  const { data: entries, error } = useLoad(load, "Unable to load the activity.");

  return (
    <Dialog title="Activity" error={error} onClose={onClose}>
      {entries?.length === 0 ? (
        <p className="text-sm text-[var(--gray-text)]">No changes yet.</p>
      ) : null}
      <ul className="flex flex-col gap-3">
        {entries?.map((entry) => (
          <li key={entry.id} className="text-sm">
            <p className="break-words">
              <strong>{entry.user ?? "Deleted user"}</strong> {entry.text}
            </p>
            <time dateTime={entry.createdAt} className="text-xs text-[var(--gray-text)]">
              {new Date(entry.createdAt).toLocaleString()}
            </time>
          </li>
        ))}
      </ul>
    </Dialog>
  );
};
