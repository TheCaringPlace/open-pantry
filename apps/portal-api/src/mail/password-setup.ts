import { createTransport } from "nodemailer";
import { config } from "@thecaringplace/open-pantry-api-common/config.js";

export async function sendPasswordSetupEmail(to: string, token: string): Promise<void> {
  const { smtp } = config;
  if (!smtp.host || !smtp.fromEmail) {
    throw new Error("SMTP_HOST and SMTP_FROM_EMAIL must be configured before sending email.");
  }

  const setupUrl = new URL("/portal/set-password", config.publicAppUrl);
  setupUrl.searchParams.set("token", token);
  const setupUrlText = setupUrl.toString();

  const transport = createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    requireTLS: smtp.requireTls,
    ...(smtp.user && smtp.password ? { auth: { user: smtp.user, pass: smtp.password } } : {}),
  });

  await transport.sendMail({
    from: smtp.fromEmail,
    to,
    subject: "Set your Open Pantry account password",
    text: `An account has been created for you. Set your password using this one-time link:\n\n${setupUrlText}\n\nThe link expires in one hour. If you weren't expecting this message, you can ignore it.`,
  });
}
