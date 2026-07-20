const REDACTED = "[REDACTED]";

/** Mask a serial while retaining a small suffix useful for support correlation. */
export function maskSerial(value: unknown): string {
  const text = String(value ?? "");
  if (!text) return "";
  if (text.length <= 4) return "X".repeat(text.length);
  return `${"X".repeat(Math.max(4, text.length - 4))}${text.slice(-4)}`;
}

/** Mask a KSN/key identifier; the middle is never exposed in public captures. */
export function maskKsn(value: unknown): string {
  const text = String(value ?? "");
  if (!text) return "";
  if (text.length <= 14) return "*".repeat(text.length);
  // Keep the first ten and last four characters for support correlation while
  // never exposing the encrypted/key-specific middle portion.
  return `${text.slice(0, 10)}${"*".repeat(Math.max(1, text.length - 14))}${text.slice(-4)}`;
}

const SENSITIVE_KEY = /(serial|ksn|key|certificate|cert|private|secret|password|credential|pan|primary.?account|card.?number|track.?data)/i;

/** Recursively remove secrets from a value before writing it to captures/public. */
export function maskSensitive<T>(value: T, keyHint?: string): T {
  if (keyHint && SENSITIVE_KEY.test(keyHint)) {
    const key = keyHint.toLowerCase();
    if (key.includes("serial")) return maskSerial(value) as T;
    if (key.includes("ksn")) return maskKsn(value) as T;
    return REDACTED as T;
  }
  if (Array.isArray(value)) return value.map((v) => maskSensitive(v)) as T;
  if (value && typeof value === "object") {
    const output: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      output[key] = maskSensitive(child, key);
    }
    return output as T;
  }
  return value;
}

export function sanitizeSession<T extends object>(session: T): T {
  return maskSensitive(session);
}
