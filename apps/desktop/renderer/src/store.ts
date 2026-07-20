import { create } from "zustand";
import type { CommandLog, DeviceSummary, DiagnosticResult } from "../../shared/types";

const webDemo: DeviceSummary = {
  connected: false, source: "simulated", deviceKey: "web-demo", model: "Modo navegador (sem HID)", family: "—",
  firmware: "—", serialMasked: "não disponível", vidPid: "—", rkiSupported: false, rkiActive: false,
  modules: "O navegador não acessa a leitora física.", productInfo: "Abra a janela Electron com KIOSKLENS_SOURCE=physical."
};

const desktopApi = () => window.kioskLens;

interface Store {
  device?: DeviceSummary;
  devices: DeviceSummary[];
  diagnostics: DiagnosticResult[];
  logs: CommandLog[];
  busy: boolean;
  connect(index?: number): Promise<void>;
  disconnect(): Promise<void>;
  refreshDevices(): Promise<void>;
  runDiagnostics(): Promise<void>;
  execute(): Promise<void>;
  refreshLogs(): Promise<void>;
}

export const useDeviceStore = create<Store>((set, get) => ({
  devices: [], diagnostics: [], logs: [], busy: false,
  connect: async (index?) => {
    set({ busy: true });
    const api = desktopApi();
    if (!api) { set({ device: webDemo, devices: [webDemo], busy: false }); return; }
    try {
      const initial = await api.devices.list();
      const current = get().device;
      const currentIndex = current ? initial.findIndex((item) => item.deviceKey === current.deviceKey) : -1;
      const targetIndex = index ?? (currentIndex >= 0 ? currentIndex : 0);
      set({ devices: initial, device: initial[targetIndex] ?? initial[0] });
      const device = await api.devices.connect(targetIndex);
      set({ device });
    } catch {
      const devices = await api.devices.list();
      const targetIndex = index ?? 0;
      set({ devices, device: devices[targetIndex] ?? devices[0] });
    } finally { set({ busy: false }); }
  },
  disconnect: async () => {
    const api = desktopApi();
    if (!api) { set({ device: { ...webDemo, connected: false } }); return; }
    set({ device: await api.devices.disconnect() });
  },
  refreshDevices: async () => {
    const api = desktopApi();
    if (!api) return;
    const devices = await api.devices.list();
    const current = get().device;
    const physicalIndex = devices.findIndex((item) => item.source === "physical" && item.model !== "Nenhuma leitora encontrada");
    // If the previous session was cleared because the reader was unplugged,
    // automatically establish a fresh session when another HID appears.
    // Never reconnect over an explicit user disconnect of an existing reader.
    if (!get().busy && physicalIndex >= 0 && (!current || current.model === "Nenhuma leitora encontrada")) {
      try {
        set({ busy: true, devices });
        const connected = await api.devices.connect(physicalIndex);
        const refreshed = await api.devices.list();
        set({ devices: refreshed, device: connected });
      } catch {
        set({ devices, device: devices[physicalIndex] });
      } finally { set({ busy: false }); }
      return;
    }
    set({ devices, device: (current && devices.find((item) => item.deviceKey === current.deviceKey)) ?? devices[0] });
  },
  runDiagnostics: async () => {
    const api = desktopApi();
    if (!api) { set({ diagnostics: [{ id: "simulator", name: "Web demo simulator", status: "passed", durationMs: 3.4, message: "Captura pública anonimizada" }] }); return; }
    set({ busy: true });
    const diagnostics = await api.diagnostics.run();
    const devices = await api.devices.list();
    set({ diagnostics, devices, device: devices.find((item) => item.connected) ?? devices[0], busy: false });
  },
  execute: async () => {
    const api = desktopApi();
    if (!api) return;
    set({ busy: true });
    await api.command.execute();
    set({ logs: await api.logs.list(), busy: false });
  },
  refreshLogs: async () => { const api = desktopApi(); if (api) set({ logs: await api.logs.list() }); }
}));
