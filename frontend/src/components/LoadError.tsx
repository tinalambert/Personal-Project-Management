import { errorText, secondaryButton } from "@/lib/ui";

type LoadErrorProps = { message: string; onRetry: () => Promise<void> };

export const LoadError = ({ message, onRetry }: LoadErrorProps) => (
  <div className="flex items-center gap-4">
    <p role="alert" className={errorText}>
      {message}
    </p>
    <button type="button" onClick={() => void onRetry()} className={secondaryButton}>
      Retry
    </button>
  </div>
);
