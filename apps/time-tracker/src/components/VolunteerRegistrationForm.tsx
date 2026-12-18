import type { TargetedEvent } from "preact";
import type { VolunteerRegistrationRequest } from "@thecaringplace/open-pantry-contracts";
import { Button, RequiredIndicator } from "@thecaringplace/open-pantry-ui";

type RegistrationDetails = Pick<
  VolunteerRegistrationRequest,
  "firstName" | "lastName" | "birthday"
>;

const nameInput = { type: "text", maxLength: 100, pattern: ".*\\S.*" } as const;
const fields = [
  { name: "firstName", label: "First name", input: nameInput },
  { name: "lastName", label: "Last name", input: nameInput },
  { name: "birthday", label: "Date of birth", input: { type: "date" } },
] as const;

export function VolunteerRegistrationForm({
  busy,
  onRegister,
  onCancel,
}: {
  busy: boolean;
  onRegister: (details: RegistrationDetails) => void;
  onCancel: () => void;
}) {
  function handleSubmit(event: TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const firstName = data.get("firstName");
    const lastName = data.get("lastName");
    const birthday = data.get("birthday");
    if (
      typeof firstName === "string" &&
      typeof lastName === "string" &&
      typeof birthday === "string"
    ) {
      onRegister({ firstName: firstName.trim(), lastName: lastName.trim(), birthday });
    }
  }

  return (
    <form autoComplete="off" onSubmit={handleSubmit}>
      <fieldset class="space-y-5" disabled={busy}>
        {fields.map(({ name, label, input }) => (
          <label class="block space-y-2 font-semibold text-slate-800" key={name}>
            <span class="flex items-center gap-2">
              {label}
              <RequiredIndicator />
            </span>
            <input
              class="min-h-12 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-base font-normal focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
              name={name}
              required
              {...input}
            />
          </label>
        ))}
        <div class="space-y-2">
          <Button size="full" type="submit" disabled={busy}>
            {busy ? "Creating account…" : "Create account"}
          </Button>
          <Button size="full" type="button" variant="text" onClick={onCancel} disabled={busy}>
            Back to sign in
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
