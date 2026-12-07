const MAX_BADGE_TOKEN_LENGTH = 24;
const MAX_INTER_KEY_DELAY_MS = 1500;
const BADGE_TOKEN_PATTERN = /^\d{24}$/;

function consumeKeyEvent(event: KeyboardEvent) {
  event.preventDefault();
  event.stopPropagation();
}

export function listenForBadgeScans({
  prefix,
  onScan,
  target,
  onKey,
}: {
  prefix: string;
  onScan: (token: string) => void;
  target: Document;
  onKey?: (key: string) => void;
}): () => void {
  let prefixCandidate = "";
  let token = "";
  let scanning = false;
  let lastKeyAt = 0;
  let scanCompletedAt = 0;

  function reset() {
    prefixCandidate = "";
    token = "";
    scanning = false;
  }

  function handleKeyDown(event: KeyboardEvent) {
    onKey?.(event.key);

    const now = Date.now();
    if (scanCompletedAt) {
      const isScannerEnter =
        event.key === "Enter" && now - scanCompletedAt <= MAX_INTER_KEY_DELAY_MS;
      scanCompletedAt = 0;
      if (isScannerEnter) {
        consumeKeyEvent(event);
        return;
      }
    }

    if (event.ctrlKey || event.altKey || event.metaKey) {
      reset();
      return;
    }
    if (event.key === "Shift" || event.key === "CapsLock") {
      return;
    }

    if (lastKeyAt && now - lastKeyAt > MAX_INTER_KEY_DELAY_MS) {
      reset();
    }
    lastKeyAt = now;

    if (scanning) {
      consumeKeyEvent(event);
      if (/^\d$/.test(event.key) && token.length < MAX_BADGE_TOKEN_LENGTH) {
        token += event.key;
        if (BADGE_TOKEN_PATTERN.test(token)) {
          const completedToken = token;
          reset();
          scanCompletedAt = now;
          onScan(completedToken);
        }
      } else {
        reset();
      }
      return;
    }

    if (!prefixCandidate && event.key !== prefix[0]) {
      return;
    }
    consumeKeyEvent(event);
    prefixCandidate += event.key;
    if (!prefix.startsWith(prefixCandidate)) {
      reset();
      return;
    }
    if (prefixCandidate === prefix) {
      prefixCandidate = "";
      token = "";
      scanning = true;
    }
  }

  target.addEventListener("keydown", handleKeyDown, true);
  return () => {
    target.removeEventListener("keydown", handleKeyDown, true);
    reset();
  };
}
