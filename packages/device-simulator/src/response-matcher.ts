import type { CaptureEntry } from "@kiosklens/capture-core";

export interface SimulatorRequest {
  command?: string;
  commandName?: string;
  tx?: string | Uint8Array;
}

export function asHex(value: string | Uint8Array | undefined): string {
  if (value === undefined) return "";
  if (typeof value === "string") return value.replace(/[^0-9a-f]/gi, "").toUpperCase();
  return Buffer.from(value).toString("hex").toUpperCase();
}

function same(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  return a.replace(/[^0-9a-f]/gi, "").toUpperCase() === b.replace(/[^0-9a-f]/gi, "").toUpperCase();
}

/** Match command name first, then its human-readable command and TX bytes. */
export function findCapture(entries: CaptureEntry[], request: SimulatorRequest): CaptureEntry | undefined {
  if (request.commandName) {
    const byName = entries.find((entry) => entry.commandName.toLowerCase() === request.commandName!.toLowerCase());
    if (byName) return byName;
  }
  if (request.command) {
    const byCommand = entries.find((entry) => same(entry.command, request.command));
    if (byCommand) return byCommand;
  }
  const tx = asHex(request.tx);
  if (tx) return entries.find((entry) => same(entry.tx, tx));
  return undefined;
}
