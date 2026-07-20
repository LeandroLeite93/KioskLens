import { discoverHidDevices, PhysicalKioskDevice } from "./physical";

const vid = Number.parseInt(process.argv[process.argv.indexOf("--vid") + 1] ?? "0ACD", 16);
const pid = Number.parseInt(process.argv[process.argv.indexOf("--pid") + 1] ?? "4480", 16);
const info = discoverHidDevices().find((item) => item.vendorId === vid && item.productId === pid);
if (!info) {
  console.error(`Leitora ${vid.toString(16)}:${pid.toString(16)} não encontrada.`);
  process.exitCode = 2;
} else {
  const device = new PhysicalKioskDevice(info);
  device.connect().then((summary) => {
    console.log(JSON.stringify(summary, null, 2));
    device.close();
  }).catch((error) => {
    console.error(error);
    device.close();
    process.exitCode = 1;
  });
}
