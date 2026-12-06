import { describe, expect, it, vi } from "vitest";
import { listenForBadgeScans } from "../src/scanner-input.js";

function sendKey(target: EventTarget, key: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

describe("badge scanner input", () => {
  it.each(["~OP1:", "~OP2:"])("captures %s barcode-framed scans", (prefix) => {
    const onScan = vi.fn();
    const input = document.createElement("input");
    document.body.append(input);
    const stopListening = listenForBadgeScans({ prefix, onScan, target: document });
    const badgeToken = "1".repeat(24);

    for (const key of `${prefix}${badgeToken}`) {
      expect(sendKey(input, key).defaultPrevented).toBe(true);
    }
    expect(sendKey(input, "Enter").defaultPrevented).toBe(true);

    expect(onScan).toHaveBeenCalledOnce();
    expect(onScan).toHaveBeenCalledWith(badgeToken);
    expect(input.value).toBe("");

    stopListening();
    input.remove();
  });

  it("leaves ordinary keyboard input alone and ignores incomplete scans", () => {
    const onScan = vi.fn();
    const stopListening = listenForBadgeScans({ prefix: "~OP1:", onScan, target: document });

    expect(sendKey(document, "A").defaultPrevented).toBe(false);
    for (const key of "~OP1:short") {
      sendKey(document, key);
    }
    sendKey(document, "Enter");

    expect(onScan).not.toHaveBeenCalled();
    stopListening();
    expect(sendKey(document, "~").defaultPrevented).toBe(false);
  });

  it("reports received keys to the optional callback", () => {
    const onKey = vi.fn();
    const stopListening = listenForBadgeScans({
      prefix: "~OP1:",
      onScan: vi.fn(),
      onKey,
      target: document,
    });
    const keys = ["a", "~", "O", "P", "1", ":", "Enter"];

    for (const key of keys) {
      sendKey(document, key);
    }

    expect(onKey.mock.calls.map(([key]) => key)).toEqual(keys);
    stopListening();
  });
});
