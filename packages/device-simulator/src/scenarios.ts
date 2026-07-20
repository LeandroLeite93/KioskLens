export type SimulatorScenario =
  | "normal"
  | "slow"
  | "timeout"
  | "invalid-crc"
  | "disconnected"
  | "unsupported"
  | "fragmented"
  | "malformed";

export const SCENARIOS: readonly SimulatorScenario[] = [
  "normal",
  "slow",
  "timeout",
  "invalid-crc",
  "disconnected",
  "unsupported",
  "fragmented",
  "malformed",
];

export class SimulatorError extends Error {
  constructor(public readonly code: Exclude<SimulatorScenario, "normal" | "slow" | "fragmented">, message?: string) {
    super(message ?? `Simulator scenario: ${code}`);
    this.name = "SimulatorError";
  }
}
