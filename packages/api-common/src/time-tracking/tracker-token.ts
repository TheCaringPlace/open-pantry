import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { config, requireSecret } from "../config.js";

const issuer = "pantry-manager";
const audience = "pantry-time-tracker";

// The signing key has no development fallback: the first sign or verify fails fast when
// TIME_TRACKER_TOKEN_SECRET is unset so a misconfigured deployment cannot issue or accept
// credentials signed with a public secret.
let signingKey: Buffer | null = null;
function getSigningKey(): Buffer {
  if (signingKey === null) {
    signingKey = createHmac(
      "sha256",
      requireSecret(config.timeTrackerTokenSecret, "TIME_TRACKER_TOKEN_SECRET"),
    )
      .update("pantry-time-tracker-jwt-v1")
      .digest();
  }
  return signingKey;
}

export const setupTokenLifetimeSeconds = 15 * 60;
export const trackerTokenLifetimeSeconds = 90 * 24 * 60 * 60;
export const clockInTokenLifetimeSeconds = 15 * 60;
export const clockOutTokenLifetimeSeconds = 72 * 60 * 60;

export type TimeTrackerTokenClaims =
  | { purpose: "setup"; facilityId: string }
  | { purpose: "tracker"; facilityId: string }
  | {
      purpose: "person-session";
      facilityId: string;
      personId: string;
      action: "clock-in";
    }
  | {
      purpose: "person-session";
      facilityId: string;
      personId: string;
      action: "clock-out";
      entryId: string;
    }
  | {
      purpose: "client-session";
      facilityId: string;
      clientId: string;
      action: "start-visit";
    }
  | {
      purpose: "client-session";
      facilityId: string;
      clientId: string;
      action: "complete-visit";
      visitId: string;
    };

type VerifiedTimeTrackerTokenClaims = TimeTrackerTokenClaims & { exp: number };

const registeredTokenClaimsShape = {
  iss: z.literal(issuer),
  aud: z.literal(audience),
  facilityId: z.string(),
  iat: z.number().int(),
  exp: z.number().int(),
  jti: z.string(),
};

const tokenClaimsSchema = z.union([
  z.object({
    ...registeredTokenClaimsShape,
    purpose: z.literal("setup"),
  }),
  z.object({
    ...registeredTokenClaimsShape,
    purpose: z.literal("tracker"),
  }),
  z.object({
    ...registeredTokenClaimsShape,
    purpose: z.literal("person-session"),
    personId: z.string(),
    action: z.literal("clock-in"),
    entryId: z.undefined().optional(),
  }),
  z.object({
    ...registeredTokenClaimsShape,
    purpose: z.literal("person-session"),
    personId: z.string(),
    action: z.literal("clock-out"),
    entryId: z.string(),
  }),
  z.object({
    ...registeredTokenClaimsShape,
    purpose: z.literal("client-session"),
    clientId: z.string(),
    action: z.literal("start-visit"),
    visitId: z.undefined().optional(),
  }),
  z.object({
    ...registeredTokenClaimsShape,
    purpose: z.literal("client-session"),
    clientId: z.string(),
    action: z.literal("complete-visit"),
    visitId: z.string(),
  }),
]);

const tokenHeaderSchema = z.object({
  alg: z.literal("HS256"),
  typ: z.literal("JWT"),
});

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

export function signTimeTrackerToken(
  claims: TimeTrackerTokenClaims,
  lifetimeSeconds: number,
  now = new Date(),
): string {
  const issuedAt = Math.floor(now.getTime() / 1000);
  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode({
    ...claims,
    iss: issuer,
    aud: audience,
    iat: issuedAt,
    exp: issuedAt + lifetimeSeconds,
    jti: randomUUID(),
  });
  const content = `${header}.${payload}`;
  const signature = createHmac("sha256", getSigningKey()).update(content).digest("base64url");
  return `${content}.${signature}`;
}

export function verifyTimeTrackerToken<P extends TimeTrackerTokenClaims["purpose"]>(
  token: string,
  expectedPurpose: P,
  now = new Date(),
): (Extract<TimeTrackerTokenClaims, { purpose: P }> & { exp: number }) | null {
  const claims = verifyTimeTrackerTokenClaims(token, expectedPurpose, now);
  return claims && hasPurpose(claims, expectedPurpose) ? claims : null;
}

function verifyTimeTrackerTokenClaims(
  token: string,
  expectedPurpose: TimeTrackerTokenClaims["purpose"],
  now = new Date(),
): VerifiedTimeTrackerTokenClaims | null {
  if (token.length > 8192) {
    return null;
  }
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some((part) => !part)) {
    return null;
  }

  const encodedHeader = parts[0];
  const encodedPayload = parts[1];
  const encodedSignature = parts[2];
  if (!encodedHeader || !encodedPayload || !encodedSignature) {
    return null;
  }
  let header: unknown;
  let payload: unknown;
  try {
    header = JSON.parse(Buffer.from(encodedHeader, "base64url").toString("utf8"));
    payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
  } catch {
    return null;
  }

  if (!tokenHeaderSchema.safeParse(header).success) {
    return null;
  }

  const expectedSignature = createHmac("sha256", getSigningKey())
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest();
  const providedSignature = Buffer.from(encodedSignature, "base64url");
  if (
    providedSignature.length !== expectedSignature.length ||
    !timingSafeEqual(providedSignature, expectedSignature)
  ) {
    return null;
  }

  const nowSeconds = Math.floor(now.getTime() / 1000);
  const parsedClaims = tokenClaimsSchema
    .refine((claims) => claims.purpose === expectedPurpose)
    .refine(
      (claims) =>
        claims.iat <= nowSeconds + 60 && claims.exp > nowSeconds && claims.exp > claims.iat,
    )
    .safeParse(payload);
  if (!parsedClaims.success) {
    return null;
  }
  const claims = parsedClaims.data;

  switch (claims.purpose) {
    case "setup":
    case "tracker":
      return { purpose: claims.purpose, facilityId: claims.facilityId, exp: claims.exp };
    case "person-session":
      if (claims.action === "clock-in") {
        return {
          purpose: claims.purpose,
          facilityId: claims.facilityId,
          personId: claims.personId,
          action: claims.action,
          exp: claims.exp,
        };
      }
      return {
        purpose: claims.purpose,
        facilityId: claims.facilityId,
        personId: claims.personId,
        action: claims.action,
        entryId: claims.entryId,
        exp: claims.exp,
      };
    case "client-session":
      if (claims.action === "start-visit") {
        return {
          purpose: claims.purpose,
          facilityId: claims.facilityId,
          clientId: claims.clientId,
          action: claims.action,
          exp: claims.exp,
        };
      }
      return {
        purpose: claims.purpose,
        facilityId: claims.facilityId,
        clientId: claims.clientId,
        action: claims.action,
        visitId: claims.visitId,
        exp: claims.exp,
      };
  }
  return null;
}

function hasPurpose<P extends TimeTrackerTokenClaims["purpose"]>(
  claims: VerifiedTimeTrackerTokenClaims,
  purpose: P,
): claims is Extract<TimeTrackerTokenClaims, { purpose: P }> & { exp: number } {
  return claims.purpose === purpose;
}
