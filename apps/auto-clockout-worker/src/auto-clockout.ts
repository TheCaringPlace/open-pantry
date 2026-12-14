export function startAutoClockOutWorker(
  processDueEntries: () => Promise<void>,
  onError: (error: unknown) => void,
  intervalMs = 5 * 60_000,
): { stop: () => Promise<void> } {
  let stopped = false;
  const isStopped = (): boolean => stopped;
  let timer: NodeJS.Timeout | undefined;
  let currentRun: Promise<void> | undefined;
  const run = async (): Promise<void> => {
    if (isStopped()) {
      return;
    }
    currentRun = (async () => {
      try {
        await processDueEntries();
      } catch (error) {
        onError(error);
      }
    })();
    await currentRun;
    currentRun = undefined;
    if (!isStopped()) {
      timer = setTimeout(() => void run(), intervalMs);
      timer.unref();
    }
  };

  void run();
  return {
    stop: async () => {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
      }
      await currentRun;
    },
  };
}
