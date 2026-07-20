import { randomUUID } from "node:crypto";
import { CaptureEntry, CaptureSession } from "./types";

export class SessionRecorder {
  readonly session: CaptureSession;

  constructor(device?: CaptureSession["device"], metadata?: Record<string, unknown>, source: CaptureSession["source"] = "physical") {
    this.session = {
      schemaVersion: "1.0",
      sessionId: randomUUID(),
      startedAt: new Date().toISOString(),
      source,
      device,
      records: [],
      entries: [],
      metadata,
    };
  }

  record(entry: CaptureEntry): CaptureEntry {
    this.session.entries.push({ ...entry });
    this.session.records.push({ ...entry });
    return entry;
  }

  finish(): CaptureSession {
    this.session.completedAt = new Date().toISOString();
    return this.session;
  }
}
