import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";

export function ActionMenu({
  children,
  label = "Actions",
}: {
  children: ComponentChildren;
  label?: string;
}) {
  const menuRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const menu = menuRef.current;
    if (!menu) {
      return undefined;
    }

    function closeOnOutsidePointer(event: PointerEvent) {
      const currentMenu = menuRef.current;
      if (currentMenu && event.target instanceof Node && !currentMenu.contains(event.target)) {
        currentMenu.open = false;
      }
    }

    function closeOnFocusOut(event: FocusEvent) {
      const currentMenu = menuRef.current;
      if (
        currentMenu &&
        (!(event.relatedTarget instanceof Node) || !currentMenu.contains(event.relatedTarget))
      ) {
        currentMenu.open = false;
      }
    }

    document.addEventListener("pointerdown", closeOnOutsidePointer);
    menu.addEventListener("focusout", closeOnFocusOut);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      menu.removeEventListener("focusout", closeOnFocusOut);
    };
  }, []);

  return (
    <details class="relative" ref={menuRef}>
      <summary class="flex min-h-11 cursor-pointer list-none items-center rounded-lg border border-slate-300 bg-white px-4 font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-brand-primary [&::-webkit-details-marker]:hidden">
        {label}
      </summary>
      <div class="absolute right-0 z-10 mt-2 min-w-56 rounded-lg border border-slate-200 bg-white p-1.5 shadow-lg">
        {children}
      </div>
    </details>
  );
}

export function MenuItemLink({ href, children }: { href: string; children: ComponentChildren }) {
  return (
    <a
      class="flex min-h-10 w-full items-center rounded-md px-3 text-sm text-slate-800 no-underline hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-brand-primary"
      href={href}
    >
      {children}
    </a>
  );
}
