import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomInt,
  randomUUID,
} from "node:crypto";

const nonceLength = 12;
const tagLength = 16;

export function createBadgeCredential(key: string) {
  // Decimal tokens let Code 128 use compact Code Set C with about 80 bits of entropy.
  const token = Array.from({ length: 24 }, () => randomInt(0, 10)).join("");
  const nonce = randomBytes(nonceLength);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(key, "hex"), nonce);
  const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);

  return {
    token,
    badge: {
      id: randomUUID(),
      tokenHash: createHash("sha256").update(token).digest("hex"),
      tokenCiphertext: Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]).toString(
        "base64url",
      ),
    },
  };
}

export function decryptBadgeToken(key: string, value: string): string {
  const stored = Buffer.from(value, "base64url");
  const tagEnd = nonceLength + tagLength;
  const decipher = createDecipheriv(
    "aes-256-gcm",
    Buffer.from(key, "hex"),
    stored.subarray(0, nonceLength),
    { authTagLength: tagLength },
  );
  decipher.setAuthTag(stored.subarray(nonceLength, tagEnd));
  return Buffer.concat([decipher.update(stored.subarray(tagEnd)), decipher.final()]).toString(
    "utf8",
  );
}
