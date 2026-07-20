import type { CaptureEntry } from "@kiosklens/capture-core";
import { performance } from "node:perf_hooks";
import { loadCapture } from "./session-loader";
import { findCapture, SimulatorRequest } from "./response-matcher";
import { SimulatorError, SimulatorScenario } from "./scenarios";

export interface SimulatorOptions {
  scenario?: SimulatorScenario;
  responseDelayMs?: number;
  reportSize?: number;
  captureFile?: string;
  entries?: CaptureEntry[];
}

export interface SimulatorResponse {
  command: string;
  commandName: string;
  rx: string;
  durationMs: number;
  status: "success";
  crcValid: boolean;
  fragmentCount: number;
  fragments: string[];
  captured: CaptureEntry | null;
}

function corruptHex(hex: string): string {
  const clean = hex.replace(/[^0-9a-f]/gi, "");
  if (clean.length < 2) return "00";
  const last = clean.slice(-2);
  const replacement = last.toUpperCase() === "00" ? "FF" : "00";
  return clean.slice(0, -2) + replacement;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

export class KioskSimulator {
  private scenario: SimulatorScenario;
  private responseDelayMs: number;
  private reportSize: number;
  private entries: CaptureEntry[];
  private loaded = false;
  private captureFile?: string;

  constructor(options: SimulatorOptions = {}) {
    this.scenario = options.scenario ?? "normal";
    this.responseDelayMs = options.responseDelayMs ?? 5;
    this.reportSize = options.reportSize ?? 64;
    this.entries = options.entries ?? [];
    this.captureFile = options.captureFile;
  }

  setScenario(scenario: SimulatorScenario): void {
    this.scenario = scenario;
  }

  async load(): Promise<void> {
    if (!this.captureFile || this.loaded) return;
    const source = await loadCapture(this.captureFile);
    this.entries = source.entries;
    this.loaded = true;
  }

  async execute(request: SimulatorRequest, timeoutMs = 1000): Promise<SimulatorResponse> {
    await this.load();
    const started = performance.now();
    const scenario = this.scenario;
    if (scenario === "timeout") {
      await delay(timeoutMs);
      throw new SimulatorError("timeout", `Timeout after ${timeoutMs}ms`);
    }
    if (scenario === "disconnected") throw new SimulatorError("disconnected", "Simulated device disconnected");
    if (scenario === "unsupported") throw new SimulatorError("unsupported", "Command is not supported by simulated device");

    const captured = findCapture(this.entries, request);
    if (!captured) throw new SimulatorError("unsupported", `No capture matches ${request.commandName ?? request.command ?? "request"}`);
    // A replayed capture can describe a transport failure without requiring a
    // separate scenario switch.
    if (scenario === "normal" && captured.status === "timeout") {
      throw new SimulatorError("timeout", "Replayed timeout capture");
    }
    if (scenario === "normal" && captured.status === "disconnected") {
      throw new SimulatorError("disconnected", "Replayed disconnected-device capture");
    }
    if (scenario === "normal" && captured.status === "unsupported") {
      throw new SimulatorError("unsupported", "Replayed unsupported-command capture");
    }
    if (scenario === "slow") await delay(this.responseDelayMs);

    let rx = (captured.rx ?? "").replace(/[^0-9a-f]/gi, "").toUpperCase();
    if (scenario === "invalid-crc") rx = corruptHex(rx);
    if (scenario === "malformed") rx = rx.length > 4 ? rx.slice(0, Math.floor(rx.length / 2)) : "FF";
    const fragments: string[] = [];
    for (let offset = 0; offset < rx.length; offset += this.reportSize * 2) fragments.push(rx.slice(offset, offset + this.reportSize * 2));
    if (!fragments.length) fragments.push("");
    // A fragmented-response scenario must exercise the assembler even when the
    // captured response is shorter than one HID report.
    if (scenario === "fragmented" && fragments.length < 2) {
      const split = Math.max(2, Math.floor(rx.length / 2));
      fragments.splice(0, fragments.length, rx.slice(0, split), rx.slice(split));
    }
    const durationMs = Number((performance.now() - started).toFixed(3));
    return {
      command: captured.command,
      commandName: captured.commandName,
      rx,
      durationMs,
      status: "success",
      crcValid: scenario === "invalid-crc" ? false : captured.crcValid !== false,
      fragmentCount: fragments.length,
      fragments,
      captured,
    };
  }
}
