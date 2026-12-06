const SCAN_PREFIX = "~OP2:";
const MAX_BADGE_TOKEN_LENGTH = 24;
const MAX_INTER_KEY_DELAY_MS = 1500;
const BADGE_TOKEN_PATTERN = /^\d{24}$/;

function consume(event: KeyboardEvent) {
  event.preventDefault();
  event.stopPropagation();
}

/** Capture only client-badge frames, leaving volunteer badge scans to the time tracker. */
export function listenForClientBadgeScans(onScan: (token: string) => void, target: Document) {
  let prefix = "";
  let token = "";
  let scanning = false;
  let lastKeyAt = 0;
  let scanCompletedAt = 0;

  const reset = () => {
    prefix = "";
    token = "";
    scanning = false;
  };
  const handleKeyDown = (event: KeyboardEvent) => {
    const now = Date.now();
    if (scanCompletedAt) {
      const scannerEnter = event.key === "Enter" && now - scanCompletedAt <= MAX_INTER_KEY_DELAY_MS;
      scanCompletedAt = 0;
      if (scannerEnter) {
        consume(event);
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
      consume(event);
      if (/^\d$/.test(event.key) && token.length < MAX_BADGE_TOKEN_LENGTH) {
        token += event.key;
        if (BADGE_TOKEN_PATTERN.test(token)) {
          const found = token;
          reset();
          scanCompletedAt = now;
          onScan(found);
        }
      } else {
        reset();
      }
      return;
    }
    if (!prefix && event.key !== SCAN_PREFIX[0]) {
      return;
    }
    consume(event);
    prefix += event.key;
    if (!SCAN_PREFIX.startsWith(prefix)) {
      reset();
      return;
    }
    if (prefix === SCAN_PREFIX) {
      prefix = "";
      token = "";
      scanning = true;
    }
  };
  target.addEventListener("keydown", handleKeyDown, true);
  return () => {
    target.removeEventListener("keydown", handleKeyDown, true);
    reset();
  };
}
