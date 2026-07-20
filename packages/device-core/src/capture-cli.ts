import { SessionRecorder, CaptureWriter } from "../../capture-core/src/index";
import { discoverHidDevices, PhysicalKioskDevice } from "./physical";

function arg(name: string, fallback?: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

async function main(): Promise<void> {
  const vid = Number.parseInt(arg("--vid", "0ACD")!, 16);
  const pid = Number.parseInt(arg("--pid", "4480")!, 16);
  const name = arg("--name", "complete-session")!;
  const rootDir = arg("--out", "captures")!;
  const publicCapture = process.argv.includes("--public");
  const reviewedTransport = process.argv.includes("--reviewed-transport");
  const info = discoverHidDevices().find((item) => item.vendorId === vid && item.productId === pid);
  if (!info) {
    console.error(`Leitora ${vid.toString(16)}:${pid.toString(16)} nao encontrada.`);
    process.exitCode = 2;
    return;
  }
  const recorder = new SessionRecorder({
    model: info.profile?.product ?? info.product,
    family: info.profile?.name,
    vid: vid.toString(16).padStart(4, "0").toUpperCase(),
    pid: pid.toString(16).padStart(4, "0").toUpperCase(),
    serialNumber: info.serialNumber
  }, { captureCommand: "safe-read-only baseline" });
  const device = new PhysicalKioskDevice(info, recorder);
  const commands = ["ping", "firmware-main", "firmware-full", "serial", "modules", "product-contactless", "key-info", "key-ksn-legacy", "certificate-info"];
  try {
    device.open();
    for (const command of commands) {
      try {
        const log = await device.execute(command);
        console.log(`${log.command} ${log.status} ${log.durationMs}ms fragments=${log.fragmentCount}`);
      } catch (error) {
        console.warn(`${command} failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  } finally {
    device.close();
  }
  const session = recorder.finish();
  const writer = new CaptureWriter({ rootDir, preserveTransportFrames: publicCapture && reviewedTransport });
  const file = publicCapture ? await writer.savePublic(name, session) : await writer.savePrivate(name, session);
  const categories: Record<string, string[]> = {
    "device-information": ["18-01", "09-03", "29-00", "12-01", "09-20", "29-01"],
    firmware: ["09-03", "29-00"],
    security: ["81-0C", "81-0B", "81-0A", "81-0E"],
    "contactless-aids": ["29-01"]
  };
  for (const [category, commandsForCategory] of Object.entries(categories)) {
    const records = session.records.filter((record) => commandsForCategory.includes(record.command));
    if (!records.length) continue;
    const categorySession = { ...session, sessionId: `${session.sessionId}-${category}`, records, entries: records };
    await (publicCapture ? writer.savePublic(category, categorySession) : writer.savePrivate(category, categorySession));
  }
  console.log(`Capture salva em ${file}`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
