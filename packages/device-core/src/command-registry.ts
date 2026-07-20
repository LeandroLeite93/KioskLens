export interface CommandDefinition {
  id: string;
  name: string;
  command: number;
  subcommand: number;
  payload?: number[];
  category: "device-information" | "rtc" | "contact-aids" | "contactless-aids" | "capks" | "groups" | "security" | "diagnostics";
  safe: boolean;
  notes?: string;
}

export const COMMANDS: readonly CommandDefinition[] = [
  { id: "ping", name: "Ping", command: 0x18, subcommand: 0x01, category: "diagnostics", safe: true },
  { id: "firmware-main", name: "Get Main Firmware Version", command: 0x09, subcommand: 0x03, category: "device-information", safe: true },
  { id: "firmware-full", name: "Get Full Firmware Version", command: 0x29, subcommand: 0x00, category: "device-information", safe: true },
  { id: "device-vid-pid", name: "Get Device VID/PID", command: 0x09, subcommand: 0x16, category: "device-information", safe: true },
  { id: "serial", name: "Get Serial Number", command: 0x12, subcommand: 0x01, category: "device-information", safe: true },
  { id: "modules", name: "Get Module Version Information", command: 0x09, subcommand: 0x20, category: "device-information", safe: true },
  { id: "product-contactless", name: "Get Product Full Information", command: 0x29, subcommand: 0x01, payload: [0x01], category: "device-information", safe: true },
  { id: "key-info", name: "Retrieve Key Info", command: 0x81, subcommand: 0x0c, category: "security", safe: true },
  { id: "key-ksn-extended", name: "Get DUKPT KSN Extended", command: 0x81, subcommand: 0x0b, category: "security", safe: true },
  { id: "key-ksn-legacy", name: "Get Legacy Kiosk IV KSN", command: 0x81, subcommand: 0x0a, payload: [0x05], category: "security", safe: true },
  { id: "certificate-info", name: "Get Certificate Info", command: 0x81, subcommand: 0x0e, category: "security", safe: true },
  { id: "device-status", name: "Get Device Status", command: 0x32, subcommand: 0x03, category: "security", safe: true },
  { id: "bluetooth-name", name: "Get Bluetooth Name", command: 0x77, subcommand: 0x82, category: "device-information", safe: true },
  { id: "rtc-read", name: "Read RTC", command: 0x25, subcommand: 0x02, category: "rtc", safe: true },
  { id: "rtc-set-date", name: "Set RTC Date", command: 0x25, subcommand: 0x03, category: "rtc", safe: false, notes: "Only execute with explicit user confirmation." },
  { id: "rtc-set-time", name: "Set RTC Time", command: 0x25, subcommand: 0x01, category: "rtc", safe: false, notes: "Only execute with explicit user confirmation." }
];

export function commandById(id: string): CommandDefinition {
  const command = COMMANDS.find((item) => item.id === id);
  if (!command) throw new Error(`Unknown command: ${id}`);
  return command;
}
