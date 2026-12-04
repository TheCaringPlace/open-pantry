import type { TargetedEvent } from "preact";
import { useState } from "preact/hooks";
import { BirthdayField, Button, RequiredIndicator } from "@thecaringplace/open-pantry-ui";
import { Search, UserRound } from "lucide-preact";

export function UserLookupForm({
  busy,
  onLookup,
}: {
  busy: boolean;
  onLookup: (lastName: string, birthday: string) => void;
}) {
  const [birthday, setBirthday] = useState("");

  function handleSubmit(event: TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const lastName = formData.get("lastName");
    if (typeof lastName === "string" && birthday.length === 5) {
      onLookup(lastName.trim(), birthday);
    }
  }

  return (
    <form autoComplete="off" class="space-y-5" onSubmit={handleSubmit}>
      <label class="block space-y-2 font-semibold text-slate-800">
        <span class="flex items-center gap-2">
          <UserRound aria-hidden="true" size={16} />
          Last name
          <RequiredIndicator />
        </span>
        <input
          class="min-h-12 w-full rounded-lg border border-slate-300 px-3 text-base font-normal focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
          name="lastName"
          required
          type="text"
        />
      </label>
      <BirthdayField onChange={setBirthday} value={birthday} />
      <Button variant="primary" size="full" disabled={busy} type="submit">
        <Search aria-hidden="true" class="mr-2" size={18} />
        {busy ? "Checking…" : "Continue"}
      </Button>
    </form>
  );
}
