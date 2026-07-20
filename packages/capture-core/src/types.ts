/** Public, serialisable representation of a diagnostic command exchange. */
export type CaptureStatus =
  | "success"
  | "error"
  | "timeout"
  | "disconnected"
  | "unsupported"
  | "invalid-crc";

export interface CaptureEntry {
  timestamp: string;
  commandName: string;
  /** Human readable command/subcommand (for example `09-03`). */
  command: string;
  tx: string;
  rx?: string;
  durationMs: number;
  status: CaptureStatus;
  fragmentCount?: number;
  crcValid?: boolean;
  error?: string;
  metadata?: Record<string, unknown>;
}

export interface CaptureDevice {
  model?: string;
  family?: string;
  vid?: string;
  pid?: string;
  serialNumber?: string;
  ksn?: string;
  firmware?: string;
  [key: string]: unknown;
}

export interface CaptureSession {
  schemaVersion: "1.0";
  sessionId: string;
  startedAt: string;
  /** Source is useful in generated reports and may be physical or simulated. */
  source: "physical" | "simulated";
  completedAt?: string;
  device?: CaptureDevice;
  /** Canonical name used by reports; entries is retained as a protocol-friendly alias. */
  records: CaptureEntry[];
  entries: CaptureEntry[];
  metadata?: Record<string, unknown>;
}

export interface CaptureWriterOptions {
  rootDir?: string;
  /** Keep protocol frames usable by the simulator. Defaults to false for safety. */
  preserveTransportFrames?: boolean;
}
