import { discoverHidDevices, PhysicalKioskDevice } from "./physical";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

function arg(name: string, fallback: string): string {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] ?? fallback : fallback;
}

async function main(): Promise<void> {
  const vid = Number.parseInt(arg("--vid", "0ACD"), 16);
  const pid = Number.parseInt(arg("--pid", "4480"), 16);
  const executions = Math.min(100, Math.max(50, Number(arg("--executions", "50"))));
  const info = discoverHidDevices().find((item) => item.vendorId === vid && item.productId === pid);
  if (!info) throw new Error("Kiosk IV nao encontrada");
  const device = new PhysicalKioskDevice(info);
  const durations: number[] = [];
  let success = 0;
  let failures = 0;
  const started = Date.now();
  device.open();
  try {
    for (let i = 0; i < executions; i++) {
      try {
        const result = await device.execute("firmware-full");
        durations.push(result.durationMs);
        success++;
      } catch { failures++; }
    }
  } finally { device.close(); }
  durations.sort((a, b) => a - b);
  const at = (p: number) => durations.length ? durations[Math.min(durations.length - 1, Math.ceil(durations.length * p) - 1)] : 0;
  const result = {
    command: "Get Full Firmware", executions, success, failures,
    minimumMs: durations[0] ?? 0,
    averageMs: durations.length ? durations.reduce((sum, value) => sum + value, 0) / durations.length : 0,
    medianMs: at(0.5), p95Ms: at(0.95), maximumMs: durations[durations.length - 1] ?? 0,
    elapsedMs: Date.now() - started
  };
  const output = arg("--out", "captures/private/benchmark.json");
  await mkdir(dirname(resolve(output)), { recursive: true });
  await writeFile(resolve(output), JSON.stringify(result, null, 2) + "\n", "utf8");
  console.log(JSON.stringify(result, null, 2));
  console.log(`Benchmark salvo em ${resolve(output)}`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
