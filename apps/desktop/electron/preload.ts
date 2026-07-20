import { contextBridge, ipcRenderer } from 'electron'
import { channels } from './ipc/channels'
import type { CommandLog, DeviceSummary, DiagnosticResult } from '../shared/types'

const kioskLens = {
  devices: {
    list: (): Promise<DeviceSummary[]> => ipcRenderer.invoke(channels.devicesList),
    connect: (index?: number): Promise<DeviceSummary> => ipcRenderer.invoke(channels.devicesConnect, { index }),
    disconnect: (): Promise<DeviceSummary> => ipcRenderer.invoke(channels.devicesDisconnect)
  },
  diagnostics: { run: (): Promise<DiagnosticResult[]> => ipcRenderer.invoke(channels.diagnosticsRun) },
  command: { execute: (name?: string, command?: string): Promise<CommandLog> => ipcRenderer.invoke(channels.commandExecute, { name, command }) },
  logs: { list: (): Promise<CommandLog[]> => ipcRenderer.invoke(channels.logsList) }
}

contextBridge.exposeInMainWorld('kioskLens', kioskLens)
