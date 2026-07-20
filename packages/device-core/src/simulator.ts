import type { CommandLog, DeviceSummary, DiagnosticResult } from './types'

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export class KioskSimulator {
  private connected = false
  private logs: CommandLog[] = []

  async connect(): Promise<DeviceSummary> {
    await wait(80)
    this.connected = true
    return this.summary()
  }

  async disconnect(): Promise<void> {
    this.connected = false
  }

  summary(): DeviceSummary {
    return { connected: this.connected, source: 'simulated', model: 'Kiosk IV', family: 'Kiosk IV / NEO 2', firmware: 'Kiosk IV V1.30.152', serialMasked: 'XXXXXX00000', vidPid: '0ACD:4480', rkiSupported: true, rkiActive: true, ksnMasked: 'FFFFF1**********0204' }
  }

  getLogs(): CommandLog[] { return [...this.logs] }

  async diagnostics(): Promise<DiagnosticResult[]> {
    if (!this.connected) await this.connect()
    const tests: DiagnosticResult[] = []
    for (const [id, name] of [['discovery', 'Device discovery'], ['hid', 'HID connection'], ['firmware', 'Firmware query'], ['crc', 'CRC validation'], ['fragmentation', 'Report fragmentation'], ['rtc', 'RTC read'], ['emv', 'EMV configuration read']] as const) {
      const started = performance.now(); await wait(3)
      tests.push({ id, name, status: 'passed', durationMs: Number((performance.now() - started).toFixed(1)), message: 'Simulator response valid' })
    }
    return tests
  }

  async execute(commandName = 'Get Firmware', command = '09-03'): Promise<CommandLog> {
    if (!this.connected) await this.connect()
    const started = performance.now(); await wait(4)
    const log: CommandLog = { timestamp: new Date().toISOString(), commandName, command, tx: '01 09 03', rx: '02 00 4B 69 6F 73 6B', durationMs: Number((performance.now() - started).toFixed(1)), status: 'success', fragmentCount: 1, crcValid: true }
    this.logs.push(log); return log
  }
}
