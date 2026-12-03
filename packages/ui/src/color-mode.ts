export type ColorMode = "system" | "light" | "dark";

/** Apply the signed-in user's color preference; CSS resolves system mode from prefers-color-scheme. */
export function applyColorMode(mode: ColorMode): void {
  document.documentElement.dataset.colorMode = mode;
}
