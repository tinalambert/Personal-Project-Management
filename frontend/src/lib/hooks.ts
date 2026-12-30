import { useCallback, useEffect, useState } from "react";
import { errorMessage } from "@/lib/api";

// Loads data for a view. `load` must keep its identity between renders.
export const useLoad = <T>(load: () => Promise<T>, failure: string) => {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(
    () =>
      load().then(
        (result) => {
          setData(result);
          setError(null);
        },
        (cause) => setError(errorMessage(cause, failure))
      ),
    [load, failure]
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, error, reload };
};

// Tracks one form or group of buttons. `run` resolves to whether the action succeeded.
export const useAction = () => {
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>, failure: string) => {
    setIsBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (cause) {
      setError(errorMessage(cause, failure));
      return false;
    } finally {
      setIsBusy(false);
    }
  };

  return { isBusy, error, run };
};
