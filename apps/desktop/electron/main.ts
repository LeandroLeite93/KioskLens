import { app, BrowserWindow, ipcMain } from 'electron'
import { join } from 'node:path'
import { KioskSimulator } from './mock-device'
import { discoverHidDevices, PhysicalKioskDevice } from '../../../packages/device-core/src/physical'
import type { CommandLog, DeviceSummary, DiagnosticResult } from '../shared/types'
import { channels } from './ipc/channels'
import { validateCommandArgs } from './security/ipc-validation'

// WSLg/VM GPU processes are frequently unavailable. HID diagnostics do not
// require GPU acceleration, so keep the desktop stable in that environment.
app.disableHardwareAcceleration()
app.commandLine.appendSwitch('disable-gpu')
app.commandLine.appendSwitch('disable-gpu-compositing')
app.commandLine.appendSwitch('in-process-gpu')
app.commandLine.appendSwitch('disable-gpu-sandbox')

let window: BrowserWindow | undefined
type RuntimeDevice = {
  summary(): DeviceSummary
  connect(): Promise<DeviceSummary>
  disconnect(): Promise<DeviceSummary>
  diagnostics(): Promise<DiagnosticResult[]>
  execute(name?: string): Promise<CommandLog>
  getLogs(): CommandLog[]
}

class UnavailablePhysicalDevice implements RuntimeDevice {
  summary(): DeviceSummary { return { connected: false, source: 'physical', model: 'Nenhuma leitora encontrada', family: 'ID TECH', firmware: 'indisponível', serialMasked: 'indisponível', vidPid: '—', rkiSupported: false, rkiActive: false } }
  async connect(): Promise<DeviceSummary> { throw new Error('Nenhuma leitora HID ID TECH encontrada') }
  async disconnect(): Promise<DeviceSummary> { return this.summary() }
  async diagnostics(): Promise<DiagnosticResult[]> { return [{ id: 'discovery', name: 'Device discovery', status: 'failed', durationMs: 0, message: 'Nenhuma leitora HID encontrada' }] }
  async execute(): Promise<CommandLog> { throw new Error('Nenhuma leitora conectada') }
  getLogs(): CommandLog[] { return [] }
}

const physicalMode = process.env.KIOSKLENS_SOURCE === 'physical'
let device: RuntimeDevice = physicalMode ? new UnavailablePhysicalDevice() : new KioskSimulator()

function selectPhysical(index?: number): PhysicalKioskDevice | undefined {
  const infos = discoverHidDevices()
  if (!infos.length) { device = new UnavailablePhysicalDevice(); return undefined }
  const requested = Number.isInteger(index) ? index as number : 0
  const safeIndex = requested >= 0 && requested < infos.length ? requested : 0
  const info = infos[safeIndex]
  // Always create a fresh session on connect. Two readers can reuse the same
  // HID path after unplug/replug; retaining the old instance would leak its
  // firmware, RKI and KSN state into the next device.
  void device.disconnect()
  device = new PhysicalKioskDevice(info)
  return device instanceof PhysicalKioskDevice ? device : undefined
}

function createWindow() {
  window = new BrowserWindow({
    width: 1280, height: 820, minWidth: 1024, minHeight: 680,
    // The preload is bundled as an ESM file by electron-vite. Electron's
    // sandboxed preload loader does not execute that bundle in WSL, which
    // leaves window.kioskLens undefined and silently falls back to web demo.
    // Keep context isolation and nodeIntegration disabled; disable only the
    // renderer sandbox so the signed preload can expose the narrow IPC API.
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: false, preload: join(__dirname, '../preload/preload.mjs') }
  })
  window.webContents.on('preload-error', (_event, preloadPath, error) => {
    console.error(`[KioskLens] preload failed: ${preloadPath}`, error)
  })
  if (process.env.ELECTRON_RENDERER_URL) window.loadURL(process.env.ELECTRON_RENDERER_URL)
  else window.loadFile(join(__dirname, '../renderer/index.html'))
}

ipcMain.handle(channels.devicesList, async () => {
  if (!physicalMode) return [device.summary()]
  const infos = discoverHidDevices()
  if (!infos.length) {
    // Do not leave the last physical summary alive after unplug. This is the
    // boundary that prevents a disconnected reader's SN/RKI/KSN from being
    // shown for the next reader.
    await device.disconnect()
    device = new UnavailablePhysicalDevice()
    return [device.summary()]
  }
  // Re-read the serial on the active HID path. A reader can be unplugged and
  // replaced while the Electron process remains alive; without this probe the
  // previous reader's firmware/RKI/KSN would remain visible in the dashboard.
  let activeProbeValid = false
  const activeDevice = device instanceof PhysicalKioskDevice ? device : undefined
  if (activeDevice && activeDevice.summary().connected) {
    const activeInfo = infos.find((info) => info.path === activeDevice.deviceInfo.path)
    const previousSerial = activeDevice.summary().serialNumber
    if (activeInfo) {
      let serialProbeFailed = false
      try { await activeDevice.execute('serial'); activeProbeValid = true } catch { serialProbeFailed = true }
      const currentSerial = activeDevice.summary().serialNumber
      if (serialProbeFailed || (previousSerial && currentSerial && previousSerial !== currentSerial)) {
        // Same HID path may now belong to another physical reader. Dispose of
        // the old object and build a completely new inspection session.
        await activeDevice.disconnect()
        device = new PhysicalKioskDevice(activeInfo)
        try { await device.connect(); activeProbeValid = true } catch { activeProbeValid = false }
      }
    }
  }
  const summaries = infos.map((info) => device instanceof PhysicalKioskDevice && device.deviceInfo.path === info.path && activeProbeValid ? device.summary() : new PhysicalKioskDevice(info).summary())
  console.log('[KioskLens] devices:list', JSON.stringify(summaries));
  return summaries;
})
ipcMain.handle(channels.devicesConnect, async (_event, args: unknown) => {
  console.log('[KioskLens] devices:connect start');
  const index = args && typeof args === 'object' && 'index' in args && typeof (args as { index?: unknown }).index === 'number' ? (args as { index: number }).index : undefined
  if (physicalMode) selectPhysical(index)
  const summary = await device.connect();
  console.log('[KioskLens] devices:connect result', JSON.stringify(summary));
  return summary;
})
ipcMain.handle(channels.devicesDisconnect, async () => { await device.disconnect(); return device.summary() })
ipcMain.handle(channels.diagnosticsRun, () => device.diagnostics())
ipcMain.handle(channels.commandExecute, (_event, args: unknown) => { const safeArgs = validateCommandArgs(args); return device.execute(safeArgs.name) })
ipcMain.handle(channels.logsList, () => device.getLogs())

app.whenReady().then(() => { createWindow(); app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() }) })
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
