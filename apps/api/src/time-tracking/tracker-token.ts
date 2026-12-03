import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { config } from "../config.js";

const issuer = "pantry-manager";
const audience = "pantry-time-tracker";
const developmentSecret = "local-development-only-secret-change-before-deploy";
const signingKey = createHmac("sha256", config.betterAuthSecret ?? developmentSecret)
  .update("pantry-time-tracker-jwt-v1")
  .digest();

export const setupTokenLifetimeSeconds = 15 * 60;
export const trackerTokenLifetimeSeconds = 90 * 24 * 60 * 60;
export const clockInTokenLifetimeSeconds = 15 * 60;
export const clockOutTokenLifetimeSeconds = 72 * 60 * 60;

export type TimeTrackerTokenClaims =
  | { purpose: "setup"; facilityId: string }
  | { purpose: "tracker"; facilityId: string }
  | {
      purpose: "volunteer-session";
      facilityId: string;
      volunteerId: string;
      action: "clock-in";
    }
  | {
      purpose: "volunteer-session";
      facilityId: string;
      volunteerId: string;
      action: "clock-out";
      entryId: string;
    };

type VerifiedTimeTrackerTokenClaims = TimeTrackerTokenClaims & { exp: number };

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
  const signature = createHmac("sha256", signingKey).update(content).digest("base64url");
  return `${content}.${signature}`;
}

export function verifyTimeTrackerToken(
  token: string,
  expectedPurpose: "setup",
  now?: Date,
): (Extract<TimeTrackerTokenClaims, { purpose: "setup" }> & { exp: number }) | null;
export function verifyTimeTrackerToken(
  token: string,
  expectedPurpose: "tracker",
  now?: Date,
): (Extract<TimeTrackerTokenClaims, { purpose: "tracker" }> & { exp: number }) | null;
export function verifyTimeTrackerToken(
  token: string,
  expectedPurpose: "volunteer-session",
  now?: Date,
): (Extract<TimeTrackerTokenClaims, { purpose: "volunteer-session" }> & { exp: number }) | null;
export function verifyTimeTrackerToken(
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

  if (!isRecord(header) || header.alg !== "HS256" || header.typ !== "JWT") {
    return null;
  }

  const expectedSignature = createHmac("sha256", signingKey)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest();
  const providedSignature = Buffer.from(encodedSignature, "base64url");
  if (
    providedSignature.length !== expectedSignature.length ||
    !timingSafeEqual(providedSignature, expectedSignature)
  ) {
    return null;
  }

  if (!isRecord(payload)) {
    return null;
  }
  const claims = payload;
  const nowSeconds = Math.floor(now.getTime() / 1000);
  if (
    claims.iss !== issuer ||
    claims.aud !== audience ||
    claims.purpose !== expectedPurpose ||
    typeof claims.facilityId !== "string" ||
    typeof claims.iat !== "number" ||
    typeof claims.exp !== "number" ||
    typeof claims.jti !== "string" ||
    !Number.isInteger(claims.iat) ||
    !Number.isInteger(claims.exp) ||
    claims.iat > nowSeconds + 60 ||
    claims.exp <= nowSeconds ||
    claims.exp <= claims.iat
  ) {
    return null;
  }

  if (expectedPurpose !== "volunteer-session") {
    return { purpose: expectedPurpose, facilityId: claims.facilityId, exp: claims.exp };
  }
  if (typeof claims.volunteerId !== "string") {
    return null;
  }
  if (claims.action === "clock-in" && claims.entryId === undefined) {
    return {
      purpose: "volunteer-session",
      facilityId: claims.facilityId,
      volunteerId: claims.volunteerId,
      action: "clock-in",
      exp: claims.exp,
    };
  }
  if (claims.action === "clock-out" && typeof claims.entryId === "string") {
    return {
      purpose: "volunteer-session",
      facilityId: claims.facilityId,
      volunteerId: claims.volunteerId,
      action: "clock-out",
      entryId: claims.entryId,
      exp: claims.exp,
    };
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
