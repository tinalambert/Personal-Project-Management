import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { errorText, iconButton } from "@/lib/ui";

// Named fields are the uncontrolled ones, such as a comment that is not posted yet.
const hasDrafts = (dialog: HTMLDialogElement) =>
  [
    ...dialog.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      "input[name], textarea[name]"
    ),
  ].some((field) => field.value !== field.defaultValue);

export const confirmDiscard = (dialog: HTMLDialogElement, hasUnsavedChanges = false) =>
  !(hasUnsavedChanges || hasDrafts(dialog)) ||
  window.confirm("Discard your unsaved changes?");

type DialogProps = {
  title: string;
  error?: string | null;
  hasUnsavedChanges?: boolean;
  onClose: () => void;
  children: ReactNode;
};

export const Dialog = ({
  title,
  error,
  hasUnsavedChanges = false,
  onClose,
  children,
}: DialogProps) => {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => ref.current?.showModal(), []);

  const requestClose = () => {
    if (confirmDiscard(ref.current!, hasUnsavedChanges)) {
      onClose();
    }
  };

  return (
    <dialog
      ref={ref}
      aria-label={title}
      // Sent for the Escape key, before the dialog closes.
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
      onClose={onClose}
      className="m-auto max-h-[90vh] w-[min(720px,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-[var(--stroke)] bg-white p-6 text-[var(--navy-dark)] shadow-[var(--shadow)] backdrop:bg-[var(--navy-dark)]/40"
    >
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 className="font-display text-lg font-semibold">{title}</h2>
        <button
          type="button"
          onClick={requestClose}
          className={iconButton}
          aria-label="Close"
          title="Close"
        >
          <X size={18} aria-hidden />
        </button>
      </div>
      {error ? (
        <p role="alert" className={`${errorText} mb-4`}>
          {error}
        </p>
      ) : null}
      {children}
    </dialog>
  );
};
