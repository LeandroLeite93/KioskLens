import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { mkdir } from "node:fs/promises";
import type { CaptureSession } from "@kiosklens/capture-core";
import { sessionToCsv, sessionToHtml } from "./index";

function arg(name: string, fallback: string): string {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] ?? fallback : fallback;
}

async function main(): Promise<void> {
  const input = resolve(arg("--input", "captures/private/complete-session.json"));
  const output = resolve(arg("--output", "reports/private/kiosklens-report.html"));
  const format = arg("--format", "html");
  const session = JSON.parse(await readFile(input, "utf8")) as CaptureSession;
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, format === "csv" ? sessionToCsv(session) : sessionToHtml(session), "utf8");
  console.log(`Relatório salvo em ${output}`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
