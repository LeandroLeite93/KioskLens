/// <reference types="vite/client" />
import type { CommandLog, DeviceSummary, DiagnosticResult } from '../../shared/types'
declare global { interface Window { kioskLens: { devices: { list(): Promise<DeviceSummary[]>; connect(index?: number): Promise<DeviceSummary>; disconnect(): Promise<DeviceSummary> }; diagnostics: { run(): Promise<DiagnosticResult[]> }; command: { execute(name?: string, command?: string): Promise<CommandLog> }; logs: { list(): Promise<CommandLog[]> } } } }
