import { crc16Ccitt } from "./crc16.js";
import { IDTECH_HEADER } from "./types.js";
import type { FrameFields, FrameValidation, ResponseValidationOptions } from "./types.js";

const equalBytes = (a: Uint8Array, b: Uint8Array): boolean =>
  a.length === b.length && a.every((value, index) => value === b[index]);

function concat(...parts: Uint8Array[]): Uint8Array {
  const result = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let offset = 0;
  for (const part of parts) { result.set(part, offset); offset += part.length; }
  return result;
}

/** Build a host command frame. Length is big-endian and command CRC is LSB,MSB. */
export function buildFrame(command: number, subcommand: number, payload: Uint8Array = new Uint8Array()): Uint8Array {
  if (!Number.isInteger(command) || command < 0 || command > 0xff) throw new RangeError("command must be a byte");
  if (!Number.isInteger(subcommand) || subcommand < 0 || subcommand > 0xff) throw new RangeError("subcommand must be a byte");
  if (payload.length > 0xffff) throw new RangeError("payload exceeds 65535 bytes");
  const body = new Uint8Array(4 + payload.length);
  body[0] = command; body[1] = subcommand;
  body[2] = (payload.length >>> 8) & 0xff; body[3] = payload.length & 0xff;
  body.set(payload, 4);
  return buildFrameFromBody(body);
}

/** Build a frame when the 4-byte command/length body is already assembled. */
export function buildFrameFromBody(body: Uint8Array): Uint8Array {
  if (body.length < 4) throw new RangeError("frame body must contain command, subcommand and length");
  const declared = (body[2] << 8) | body[3];
  if (declared !== body.length - 4) throw new RangeError("body length does not match its length field");
  const withoutCrc = concat(IDTECH_HEADER, body);
  const crc = crc16Ccitt(withoutCrc);
  return concat(withoutCrc, new Uint8Array([crc & 0xff, crc >>> 8]));
}

/** Parse a complete device frame. Device response CRC defaults to MSB,LSB. */
export function parseFrame(raw: Uint8Array, options: ResponseValidationOptions = {}): FrameValidation {
  const errors: string[] = [];
  if (raw.length < 16) return { valid: false, errors: ["frame is shorter than minimum 16 bytes"] };
  if (!equalBytes(raw.subarray(0, IDTECH_HEADER.length), IDTECH_HEADER)) errors.push("invalid ViVOtech2 header");
  const payloadLength = (raw[12] << 8) | raw[13];
  const expectedLength = 16 + payloadLength - 0; // 10-byte header + 4-byte command/length + payload + CRC
  if (raw.length < expectedLength) errors.push(`truncated frame: expected ${expectedLength} bytes, got ${raw.length}`);
  if (raw.length > expectedLength) {
    const trailing = raw.subarray(expectedLength);
    if (!(options.allowTrailingZeroPadding ?? true) || trailing.some((value) => value !== 0)) errors.push("unexpected bytes after frame");
  }
  const frameEnd = Math.min(raw.length, expectedLength);
  const payloadEnd = Math.min(frameEnd - 2, 14 + payloadLength);
  const payload = payloadEnd >= 14 ? raw.slice(14, payloadEnd) : new Uint8Array();
  const crcOffset = 14 + payloadLength;
  let crc = 0; let calculatedCrc = 0;
  if (raw.length >= crcOffset + 2) {
    const order = options.crcOrder ?? "msb-lsb";
    crc = order === "msb-lsb" ? (raw[crcOffset] << 8) | raw[crcOffset + 1] : raw[crcOffset] | (raw[crcOffset + 1] << 8);
    calculatedCrc = crc16Ccitt(raw.subarray(0, crcOffset));
    if (crc !== calculatedCrc) errors.push(`CRC mismatch: expected 0x${calculatedCrc.toString(16).padStart(4, "0")}, got 0x${crc.toString(16).padStart(4, "0")}`);
  } else errors.push("missing CRC");
  const frame: FrameFields = { raw: raw.slice(0, frameEnd), command: raw[10], subcommand: raw[11], payloadLength, payload, crc, calculatedCrc, crcValid: crc === calculatedCrc && raw.length >= crcOffset + 2 };
  return { valid: errors.length === 0, errors, frame };
}

export function validateResponse(raw: Uint8Array, options: ResponseValidationOptions = {}): FrameValidation {
  return parseFrame(raw, options);
}
