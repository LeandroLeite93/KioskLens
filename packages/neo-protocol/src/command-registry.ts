import { buildFrame } from "./frame.js";

export interface NeoCommandDefinition {
  name: string;
  command: number;
  subcommand: number;
  safe: boolean;
  description?: string;
}

/** Read-only commands currently exercised by KioskLens. Extend as captures are added. */
export const NEO_COMMANDS: readonly NeoCommandDefinition[] = [
  { name: "get-main-firmware", command: 0x09, subcommand: 0x03, safe: true, description: "Main firmware (DF62)" },
  { name: "get-firmware-full", command: 0x29, subcommand: 0x00, safe: true, description: "Full firmware version" },
  { name: "get-key-info", command: 0x81, subcommand: 0x0c, safe: true, description: "RKI key slot metadata" },
  { name: "get-key-info-legacy", command: 0x81, subcommand: 0x0a, safe: true, description: "Kiosk IV legacy key/KSN query" },
  { name: "rtc-set-date", command: 0x25, subcommand: 0x03, safe: false, description: "Set RTC date (requires explicit confirmation)" },
  { name: "rtc-set-time", command: 0x25, subcommand: 0x01, safe: false, description: "Set RTC time (requires explicit confirmation)" },
] as const;

export function findCommand(name: string): NeoCommandDefinition | undefined {
  return NEO_COMMANDS.find((entry) => entry.name === name);
}

export function buildRegisteredCommand(name: string, payload = new Uint8Array()): Uint8Array {
  const definition = findCommand(name);
  if (!definition) throw new Error(`unknown NEO command: ${name}`);
  return buildFrame(definition.command, definition.subcommand, payload);
}

