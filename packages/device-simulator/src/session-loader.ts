import { readFile } from "node:fs/promises";
import type { CaptureEntry, CaptureSession } from "@kiosklens/capture-core";

export interface CaptureSource {
  session: CaptureSession;
  entries: CaptureEntry[];
}

/** Loads both complete sessions and the compact single-entry capture format. */
export async function loadCapture(file: string): Promise<CaptureSource> {
  const parsed: unknown = JSON.parse(await readFile(file, "utf8"));
  if (Array.isArray(parsed)) {
    const entries = parsed as CaptureEntry[];
    return {
      entries,
      session: {
        schemaVersion: "1.0",
        sessionId: "loaded-session",
        startedAt: new Date(0).toISOString(),
        source: "simulated",
        records: entries,
        entries,
      },
    };
  }
  if (!parsed || typeof parsed !== "object") {
    throw new Error(`Invalid capture file: ${file}`);
  }
  const raw = parsed as Partial<CaptureSession>;
  const entries = raw.entries ?? raw.records;
  if (!Array.isArray(entries)) throw new Error(`Invalid capture file: ${file}`);
  const session: CaptureSession = {
    schemaVersion: "1.0",
    sessionId: raw.sessionId ?? "loaded-session",
    startedAt: raw.startedAt ?? new Date(0).toISOString(),
    completedAt: raw.completedAt,
    source: raw.source ?? "simulated",
    device: raw.device,
    metadata: raw.metadata,
    records: entries,
    entries,
  };
  return { session, entries };
}
