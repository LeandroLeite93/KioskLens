export interface DeviceProfile {
  vid: number;
  pid: number;
  product: string;
  name: string;
  generation: number;
  bootloader?: boolean;
  kioskV?: boolean;
  /** Explicitly documented/catalogued RKI capability; unknown models stay false. */
  rkiCatalog?: boolean;
}

export const DEVICE_PROFILES: readonly DeviceProfile[] = [
  { vid: 0x0acd, pid: 0x4480, product: "Kiosk IV", name: "Kiosk IV", generation: 2, rkiCatalog: true },
  { vid: 0x0acd, pid: 0x4311, product: "VP3600", name: "VP3600", generation: 2 },
  { vid: 0x0acd, pid: 0x4450, product: "VP5300", name: "VP5300", generation: 2 },
  { vid: 0x0acd, pid: 0x4451, product: "VP5300 NSRED", name: "VP5300", generation: 2 },
  { vid: 0x0acd, pid: 0x4650, product: "VP3350", name: "VP3350", generation: 3 },
  { vid: 0x0acd, pid: 0x4651, product: "VP3350 NSRED", name: "VP3350 NSRED", generation: 3 },
  { vid: 0x0acd, pid: 0x4690, product: "Kiosk V SRED", name: "Kiosk V", generation: 3, kioskV: true },
  { vid: 0x0acd, pid: 0x4691, product: "Kiosk V Non-SRED", name: "Kiosk V", generation: 3, kioskV: true },
  { vid: 0x03f0, pid: 0x06c9, product: "Kiosk V Skyfall", name: "Kiosk V", generation: 3, kioskV: true },
  { vid: 0x0acd, pid: 0x4740, product: "AP3880P USB HID", name: "AP3880P", generation: 4 },
  { vid: 0x0acd, pid: 0x4470, product: "Firmware Update", name: "FW_UPDATE", generation: 2, bootloader: true },
  { vid: 0x0acd, pid: 0x4472, product: "VP5200", name: "VP5200", generation: 2 },
  { vid: 0x0acd, pid: 0x4490, product: "VP3310", name: "VP3310", generation: 2 },
  { vid: 0x0acd, pid: 0x4500, product: "VP6800", name: "VP6800", generation: 2 },
  { vid: 0x0acd, pid: 0x4501, product: "VP6800", name: "VP6800", generation: 2 },
  { vid: 0x0acd, pid: 0x4510, product: "VP3320 SCRP", name: "VP3320", generation: 2 },
  { vid: 0x0acd, pid: 0x4511, product: "VP3320 SRED", name: "VP3320", generation: 2 },
  { vid: 0x0acd, pid: 0x4620, product: "VP6810", name: "VP6810", generation: 2 },
  { vid: 0x0acd, pid: 0x4630, product: "VP6820", name: "VP6820", generation: 2 },
  { vid: 0x0acd, pid: 0x4670, product: "VP6825", name: "VP6825", generation: 3 },
  { vid: 0x0acd, pid: 0x4700, product: "VP7200", name: "VP7200", generation: 3 },
  { vid: 0x0acd, pid: 0x4710, product: "AP6800", name: "AP6800", generation: 3 }
];

export function findProfile(vid: number, pid: number): DeviceProfile | undefined {
  return DEVICE_PROFILES.find((profile) => profile.vid === vid && profile.pid === pid);
}
