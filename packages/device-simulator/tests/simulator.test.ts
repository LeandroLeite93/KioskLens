import { describe, expect, it } from "vitest";
import { KioskSimulator } from "../src/simulator";

describe("KioskSimulator", () => {
  it("replays the public firmware capture", async () => {
    const simulator = new KioskSimulator({ captureFile: "captures/public/demo-device.json" });
    const response = await simulator.execute({ commandName: "Get Firmware Version" });
    expect(response.status).toBe("success");
    expect(response.crcValid).toBe(true);
    expect(response.fragmentCount).toBeGreaterThan(0);
  });

  it("models a timeout explicitly", async () => {
    const simulator = new KioskSimulator({ scenario: "timeout", captureFile: "captures/public/demo-device.json" });
    await expect(simulator.execute({ command: "09-03" }, 1)).rejects.toMatchObject({ code: "timeout" });
  });
});
