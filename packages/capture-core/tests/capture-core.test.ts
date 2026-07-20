import { describe, expect, it } from "vitest";
import { sanitizeSession } from "../src/mask";
import { SessionRecorder } from "../src/session-recorder";

describe("capture safety", () => {
  it("masks serial, KSN and nested sensitive values", () => {
    const recorder = new SessionRecorder({ serialNumber: "326H48526200000", ksn: "FFFF9876543210987654" });
    recorder.record({ timestamp: new Date().toISOString(), commandName: "KSN", command: "81-0A", tx: "AA", rx: "BB", durationMs: 1, status: "success", crcValid: true });
    const masked = sanitizeSession(recorder.finish());
    expect(masked.device?.serialNumber).toBe("XXXXXXXXXXX0000");
    expect(masked.device?.ksn).toBe("FFFF987654******7654");
  });
});
