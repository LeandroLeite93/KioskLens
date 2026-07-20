import * as HID from "node-hid";
import { performance } from "node:perf_hooks";
import { CaptureWriter, SessionRecorder, type CaptureEntry, type CaptureSession } from "../../capture-core/src/index";
import { buildFrame, parseFrame } from "../../neo-protocol/src/frame";
import { fragmentFrame, reassembleReports } from "../../neo-protocol/src/hid";
import type { FrameFields } from "../../neo-protocol/src/types";
import { commandById, type CommandDefinition } from "./command-registry";
import { findProfile, type DeviceProfile } from "./profiles";
import type { CommandLog, DeviceSummary, DiagnosticResult } from "./types";

export interface HidDeviceInfo {
  path: string;
  vendorId: number;
  productId: number;
  product?: string;
  manufacturer?: string;
  serialNumber?: string;
  usagePage?: number;
  usage?: number;
  interface?: number;
  profile?: DeviceProfile;
}

export interface ExchangeResult {
  frame: FrameFields;
  tx: Uint8Array;
  rx: Uint8Array;
  durationMs: number;
  fragmentCount: number;
}

function toHex(bytes: Uint8Array | ArrayLike<number>): string {
  return Array.from(bytes, (byte) => Number(byte).toString(16).padStart(2, "0")).join(" ").toUpperCase();
}

function compactCommand(command: CommandDefinition): string {
  return `${command.command.toString(16).padStart(2, "0")}-${command.subcommand.toString(16).padStart(2, "0")}`.toUpperCase();
}

function deviceKey(info: HidDeviceInfo): string {
  return `${info.vendorId.toString(16).padStart(4, "0")}:${info.productId.toString(16).padStart(4, "0")}:${info.serialNumber ?? info.path}`.toUpperCase();
}

function extractKsn(payload: Uint8Array): string | undefined {
  const text = String.fromCharCode(...payload).replace(/[\0\s]/g, "");
  const ascii = text.match(/[0-9A-F]{20}/i)?.[0];
  if (ascii) return ascii.toUpperCase();
  // Some firmware revisions return the DUKPT KSN as ten binary bytes.
  const start = payload.length >= 11 && payload[0] <= 0x01 ? 1 : 0;
  for (let offset = start; offset + 10 <= payload.length; offset++) {
    const candidate = Buffer.from(payload.subarray(offset, offset + 10)).toString("hex").toUpperCase();
    if (!/^0{20}$/.test(candidate)) return candidate;
  }
  return undefined;
}

function keySlotPresent(payload: Uint8Array): boolean {
  if (!payload.length) return false;
  // 81-0C returns [key-index, slot-high, slot-low] triplets. A zero slot is
  // not a loaded key and must not be reported as RKI active.
  const relevant = new Set([0x02, 0x14, 0x51, 0x52, 0x53]);
  for (let offset = 0; offset + 2 < payload.length; offset += 3) {
    if (relevant.has(payload[offset]) && (payload[offset + 1] !== 0 || payload[offset + 2] !== 0)) return true;
  }
  return false;
}

function printablePayload(payload: Uint8Array): string {
  return String.fromCharCode(...payload).replace(/\0/g, "").replace(/\s+/g, " ").trim();
}

function firmwareFromPayload(payload: Uint8Array): string {
  for (let offset = 0; offset + 3 < payload.length; offset++) {
    if (payload[offset] === 0xdf && payload[offset + 1] === 0x62) {
      const length = payload[offset + 2];
      return printablePayload(payload.slice(offset + 3, offset + 3 + length));
    }
  }
  return printablePayload(payload);
}

export function discoverHidDevices(): HidDeviceInfo[] {
  return HID.devices().filter((item) => {
    const profile = findProfile(item.vendorId ?? 0, item.productId ?? 0);
    const text = `${item.manufacturer ?? ""} ${item.product ?? ""}`.toLowerCase();
    return Boolean(item.path) && (Boolean(profile) || text.includes("id tech") || text.includes("idtech") || text.includes("vivopay"));
  }).map((item) => ({
    path: item.path ?? "",
    vendorId: item.vendorId,
    productId: item.productId,
    product: item.product,
    manufacturer: item.manufacturer,
    serialNumber: item.serialNumber,
    usagePage: item.usagePage,
    usage: item.usage,
    interface: item.interface,
    profile: findProfile(item.vendorId, item.productId)
  }));
}

export class PhysicalKioskDevice {
  private handle?: HID.HID;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly info: HidDeviceInfo;
  private readonly recorder?: SessionRecorder;
  private readonly logs: CommandLog[] = [];
  private ksn?: string;
  private rkiConfirmed = false;
  private firmwareMain?: string;
  private firmwareFull?: string;
  private serial?: string;
  private modules?: string;
  private productInfo?: string;

  constructor(info: HidDeviceInfo, recorder?: SessionRecorder) {
    this.info = info;
    this.recorder = recorder;
  }

  static first(vid = 0x0acd, pid = 0x4480): PhysicalKioskDevice {
    const info = discoverHidDevices().find((item) => item.vendorId === vid && item.productId === pid);
    if (!info) throw new Error(`HID ID TECH ${vid.toString(16)}:${pid.toString(16)} nao encontrado`);
    return new PhysicalKioskDevice(info);
  }

  get deviceInfo(): HidDeviceInfo { return this.info; }

  open(): void {
    if (!this.handle) this.handle = new HID.HID(this.info.path);
  }

  close(): void {
    this.handle?.close();
    this.handle = undefined;
  }

  async connect(): Promise<DeviceSummary> {
    // A connection is a new inspection session. Do not carry fields from a
    // previous physical device when the same HID path is reused.
    this.ksn = undefined;
    this.rkiConfirmed = false;
    this.firmwareMain = undefined;
    this.firmwareFull = undefined;
    this.serial = undefined;
    this.modules = undefined;
    this.productInfo = undefined;
    this.open();
    // Populate the dashboard from real read-only responses before returning.
    // Individual unsupported commands do not prevent the remaining queries.
    for (const query of ["firmware-main", "firmware-full", "serial", "modules", "product-contactless", "key-info", "key-ksn-legacy"]) {
      try { await this.execute(query); } catch { /* keep partial truthful data */ }
    }
    return this.summary();
  }

  async disconnect(): Promise<DeviceSummary> {
    this.close();
    return this.summary();
  }

  async exchange(command: CommandDefinition, payload = new Uint8Array(), timeoutMs = 1800): Promise<ExchangeResult> {
    const task = this.queue.then(() => this.exchangeQueued(command, payload, timeoutMs));
    this.queue = task.then(() => undefined, () => undefined);
    return task;
  }

  private async exchangeQueued(command: CommandDefinition, payload: Uint8Array, timeoutMs: number): Promise<ExchangeResult> {
    this.open();
    // A replaced HID device can leave one or more reports queued on the old
    // handle. Drain them before sending a new request so a response from the
    // previous session can never be attributed to this command/device.
    this.drainPendingReports();
    const tx = buildFrame(command.command, command.subcommand, payload);
    const reports = fragmentFrame(tx, { reportDataSize: 63, includeReportId: true, pad: true });
    const started = performance.now();
    for (const report of reports) this.handle!.write(Array.from(report));

    const received: Uint8Array[] = [];
    let response = new Uint8Array();
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const remaining = Math.max(1, Math.min(200, deadline - Date.now()));
      const report = await this.readTimeout(remaining);
      if (!report || report.length < 2) continue;
      const id = report[0];
      if (![1, 2, 3, 4].includes(id)) continue;
      if ((id === 1 || id === 2) && received.length) received.length = 0;
      received.push(Uint8Array.from(report));
      response = new Uint8Array(reassembleReports(received, { reportDataSize: 63, trimPadding: true }));
      const parsed = parseFrame(response);
      if (parsed.frame && response.length >= 16 + parsed.frame.payloadLength) {
        if (!parsed.valid) throw new Error(parsed.errors.join("; "));
        if (parsed.frame.command !== command.command) throw new Error(`resposta 0x${parsed.frame.command.toString(16)} inesperada`);
        const result = { frame: parsed.frame, tx, rx: response, durationMs: Number((performance.now() - started).toFixed(3)), fragmentCount: received.length };
        return result;
      }
      if (id === 1 || id === 4) break;
    }
    throw new Error(`timeout aguardando ${compactCommand(command)}`);
  }

  private drainPendingReports(): void {
    if (!this.handle) return;
    for (let attempt = 0; attempt < 16; attempt += 1) {
      try {
        const pending = this.handle.readTimeout(1);
        if (!pending || pending.length === 0) break;
      } catch { break; }
    }
  }

  private readTimeout(timeoutMs: number): Promise<number[] | null> {
    return new Promise((resolve, reject) => {
      if (!this.handle) return reject(new Error("HID nao conectado"));
      try {
        const report = this.handle.readTimeout(timeoutMs);
        resolve(report && report.length ? report : null);
      } catch (error) { reject(error); }
    });
  }

  async execute(commandId = "firmware-main", payload?: Uint8Array, timeoutMs?: number): Promise<CommandLog> {
    const command = commandById(commandId);
    if (!command.safe) throw new Error(`comando mutavel bloqueado: ${commandId}`);
    const started = performance.now();
    try {
      const result = await this.exchange(command, new Uint8Array(payload ?? command.payload ?? []), timeoutMs);
      const log: CommandLog = {
        timestamp: new Date().toISOString(), commandName: command.name, command: compactCommand(command),
        tx: toHex(result.tx), rx: toHex(result.rx), durationMs: result.durationMs,
        status: result.frame.subcommand === 0 ? "success" : "error", fragmentCount: result.fragmentCount, crcValid: result.frame.crcValid
      };
      this.logs.push(log);
      if (command.category === "security") {
        const payloadBytes = result.frame.payload;
        const commandSucceeded = result.frame.subcommand === 0;
        const isKsnCommand = command.id === "key-ksn-legacy" || command.id === "key-ksn-extended";
        // Error/status responses (for example 81-0A -> 0x90) have no key
        // payload. Never interpret their first byte as a key flag and never
        // retain a KSN from a previous reader/session.
        const detectedKsn = commandSucceeded && isKsnCommand ? extractKsn(payloadBytes) : undefined;
        if (isKsnCommand) {
          this.ksn = detectedKsn;
          this.rkiConfirmed = Boolean(detectedKsn);
        }
        if (command.id === "key-info") this.rkiConfirmed = commandSucceeded && keySlotPresent(payloadBytes);
      }
      if (command.id === "firmware-main") this.firmwareMain = firmwareFromPayload(result.frame.payload);
      if (command.id === "firmware-full") this.firmwareFull = printablePayload(result.frame.payload);
      // The 12-01 response is the authoritative reader serial. HID metadata
      // may be absent, truncated, or belong to a reused path, so never use it
      // as a substitute for a failed device query.
      if (command.id === "serial") this.serial = printablePayload(result.frame.payload) || undefined;
      if (command.id === "modules") this.modules = printablePayload(result.frame.payload);
      if (command.id === "product-contactless") this.productInfo = printablePayload(result.frame.payload);
      this.record(command, log, result.frame.crcValid);
      return log;
    } catch (error) {
      const log: CommandLog = {
        timestamp: new Date().toISOString(), commandName: command.name, command: compactCommand(command), tx: toHex(buildFrame(command.command, command.subcommand, new Uint8Array(payload ?? command.payload ?? []))), rx: "", durationMs: Number((performance.now() - started).toFixed(3)), status: "error", fragmentCount: 0, crcValid: false
      };
      this.logs.push(log);
      this.record(command, log, false, error instanceof Error ? error.message : String(error));
      throw error;
    }
  }

  getLogs(): CommandLog[] { return [...this.logs]; }

  async diagnostics(): Promise<DiagnosticResult[]> {
    const checks: Array<[string, string, string]> = [
      ["discovery", "Device discovery", "ping"],
      ["hid", "HID connection", "ping"],
      ["firmware", "Firmware query", "firmware-main"],
      ["crc", "CRC validation", "firmware-full"],
      ["fragmentation", "Report fragmentation", "modules"],
      ["security-slots", "RKI key slots", "key-info"],
      ["security-ksn", "Legacy Kiosk IV KSN", "key-ksn-legacy"]
    ];
    const results: DiagnosticResult[] = [];
    for (const [id, name, command] of checks) {
      const started = performance.now();
      try {
        const log = await this.execute(command);
        let status: DiagnosticResult["status"] = log.status === "success" && log.crcValid ? "passed" : "warning";
        let message = log.status === "success" ? "Resposta validada" : "Leitora retornou status de erro";
        // Protocol success only means the frame/CRC was valid. Security
        // diagnostics must also report whether a key or KSN was actually
        // present; an empty/unsupported response is not an active RKI.
        if (id === "security-slots" && log.status !== "success" && this.info.profile?.name === "Kiosk IV") {
          status = "skipped";
          message = "81-0C não suportado nesta variante; verificação pelo KSN legado";
        } else if (id === "security-slots" && !this.rkiConfirmed) {
          status = "warning";
          message = "Nenhuma chave DUKPT válida detectada";
        }
        if (id === "security-ksn" && !this.ksn) {
          status = "warning";
          message = "Nenhum KSN DUKPT retornado";
        }
        results.push({ id, name, status, durationMs: Number((performance.now() - started).toFixed(3)), message });
      } catch (error) {
        results.push({ id, name, status: "failed", durationMs: Number((performance.now() - started).toFixed(3)), message: error instanceof Error ? error.message : String(error) });
      }
    }
    // Kiosk IV uses the legacy 81-0A/05 path. If that path returned a KSN,
    // an unsupported 81-0C query must not make the RKI diagnostic look failed.
    if (this.ksn) {
      const slots = results.find((item) => item.id === "security-slots");
      if (slots && slots.status !== "passed") {
        slots.status = "skipped";
        slots.message = "81-0C não suportado; KSN legado confirmou RKI";
      }
      const ksnResult = results.find((item) => item.id === "security-ksn");
      if (ksnResult) { ksnResult.status = "passed"; ksnResult.message = "KSN DUKPT retornado e validado"; }
    }
    return results;
  }

  private record(command: CommandDefinition, log: CommandLog, crcValid: boolean, error?: string): void {
    if (!this.recorder) return;
    const entry: CaptureEntry = {
      timestamp: log.timestamp, commandName: command.name, command: log.command,
      tx: log.tx, rx: log.rx, durationMs: log.durationMs, status: log.status,
      fragmentCount: log.fragmentCount, crcValid, error
    };
    this.recorder.record(entry);
  }

  summary(): DeviceSummary {
    return {
      connected: Boolean(this.handle), source: "physical", deviceKey: this.serial ? `${this.info.vendorId.toString(16).padStart(4, "0")}:${this.info.productId.toString(16).padStart(4, "0")}:${this.serial}`.toUpperCase() : deviceKey(this.info), model: this.info.profile?.product ?? this.info.product ?? "ID TECH",
      family: this.info.profile ? `${this.info.profile.name} / NEO ${this.info.profile.generation}` : "ID TECH",
      firmware: this.firmwareFull || this.firmwareMain || "unknown", firmwareMain: this.firmwareMain, firmwareFull: this.firmwareFull,
      // Keep the physical-session summary truthful and unmasked. Public
      // capture files are masked separately by CaptureWriter.
      serialMasked: this.serial || "[not returned]", serialNumber: this.serial,
      modules: this.modules, productInfo: this.productInfo,
      vidPid: `${this.info.vendorId.toString(16).padStart(4, "0")}:${this.info.productId.toString(16).padStart(4, "0")}`.toUpperCase(),
      rkiSupported: Boolean(this.info.profile?.rkiCatalog && !this.info.profile.bootloader), rkiActive: this.rkiConfirmed,
      ksnMasked: this.ksn, ksn: this.ksn
    };
  }

  async captureSession(name: string, rootDir = "captures"): Promise<string> {
    if (!this.recorder) throw new Error("capture recorder nao configurado");
    const writer = new CaptureWriter({ rootDir });
    return writer.savePrivate(name, this.recorder.finish());
  }
}
