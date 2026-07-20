export type DeviceSource = 'physical' | 'simulated'

export interface DeviceSummary {
  connected: boolean
  source: DeviceSource
  deviceKey?: string
  model: string
  family: string
  firmware: string
  firmwareMain?: string
  firmwareFull?: string
  serialNumber?: string
  serialMasked: string
  vidPid: string
  rkiSupported: boolean
  rkiActive: boolean
  ksnMasked?: string
  ksn?: string
  modules?: string
  productInfo?: string
}

export interface DiagnosticResult {
  id: string
  name: string
  status: 'passed' | 'warning' | 'failed' | 'skipped'
  durationMs: number
  message: string
}

export interface CommandLog {
  timestamp: string
  commandName: string
  command: string
  tx: string
  rx: string
  durationMs: number
  status: 'success' | 'error' | 'timeout'
  fragmentCount: number
  crcValid: boolean
}
