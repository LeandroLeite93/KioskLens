import { describe, expect, it } from "vitest";
import { buildFrame, crc16Ccitt, fragmentFrame, parseFrame, reassembleReports, IDTECH_HEADER } from "../src/index.js";

describe("neo-protocol", () => {
  it("computes CRC-16/CCITT-FALSE", () => {
    expect(crc16Ccitt(new TextEncoder().encode("123456789"))).toBe(0x29b1);
  });

  it("builds and validates a frame", () => {
    const frame = buildFrame(0x09, 0x03, new Uint8Array());
    expect(Array.from(frame.subarray(0, 10))).toEqual(Array.from(IDTECH_HEADER));
    const parsed = parseFrame(frame, { crcOrder: "lsb-msb" });
    expect(parsed.valid).toBe(true);
    expect(parsed.frame?.command).toBe(0x09);
    expect(parsed.frame?.subcommand).toBe(0x03);
  });

  it("round trips multi-report HID frames", () => {
    const frame = buildFrame(0x29, 0x00, Uint8Array.from({ length: 130 }, (_, i) => i));
    const reports = fragmentFrame(frame, { reportId: 1 });
    expect(reports.length).toBe(3);
    expect(reassembleReports(reports)).toEqual(frame);
  });

  it("detects corrupted CRC", () => {
    const frame = buildFrame(0x09, 0x03);
    frame[10] ^= 0x01;
    expect(parseFrame(frame).valid).toBe(false);
  });
});
