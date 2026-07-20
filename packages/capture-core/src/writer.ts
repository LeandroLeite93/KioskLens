import { mkdir, writeFile } from "node:fs/promises";
import { isAbsolute, resolve, sep } from "node:path";
import { CaptureSession, CaptureWriterOptions } from "./types";
import { sanitizeSession } from "./mask";

function safeName(name: string): string {
  const base = name.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/\.json$/i, "");
  if (!base || base === "." || base === "..") throw new Error("Invalid capture name");
  return `${base}.json`;
}

export class CaptureWriter {
  readonly rootDir: string;
  readonly preserveTransportFrames: boolean;

  constructor(options: CaptureWriterOptions = {}) {
    this.rootDir = resolve(options.rootDir ?? "captures");
    this.preserveTransportFrames = options.preserveTransportFrames ?? false;
  }

  async ensureDirectories(): Promise<void> {
    await Promise.all([
      mkdir(resolve(this.rootDir, "public"), { recursive: true }),
      mkdir(resolve(this.rootDir, "private"), { recursive: true }),
    ]);
  }

  async save(name: string, session: CaptureSession, visibility: "public" | "private" = "public"): Promise<string> {
    await this.ensureDirectories();
    const file = resolve(this.rootDir, visibility, safeName(name));
    const expectedRoot = resolve(this.rootDir, visibility) + sep;
    if (!file.startsWith(expectedRoot) || isAbsolute(name)) throw new Error("Capture path escapes capture directory");
    let payload: CaptureSession = visibility === "public" ? sanitizeSession(session) : session;
    // Raw reports can contain PAN/track data on some commands. Public captures
    // are therefore redacted by default; callers creating a simulator fixture
    // must explicitly opt in after reviewing the command set.
    if (visibility === "public" && !this.preserveTransportFrames) {
      const redact = (record: CaptureSession["records"][number]) => ({ ...record, tx: "[REDACTED]", rx: "[REDACTED]" });
      const records = payload.records.map(redact);
      payload = { ...payload, records, entries: records };
    }
    await writeFile(file, JSON.stringify(payload, null, 2) + "\n", "utf8");
    return file;
  }

  savePublic(name: string, session: CaptureSession): Promise<string> {
    return this.save(name, session, "public");
  }

  savePrivate(name: string, session: CaptureSession): Promise<string> {
    return this.save(name, session, "private");
  }
}
