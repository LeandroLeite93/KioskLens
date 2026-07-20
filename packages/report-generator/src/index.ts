import type { CaptureSession } from "@kiosklens/capture-core";

/** Generate a self-contained, escaped HTML report from a captured session. */
export function sessionToHtml(session: CaptureSession, title = "KioskLens Studio report"): string {
  const rows = session.records.map((record) => `<tr><td>${escapeHtml(record.timestamp)}</td><td>${escapeHtml(record.commandName)}</td><td>${escapeHtml(record.command)}</td><td>${record.durationMs.toFixed(2)}</td><td>${escapeHtml(record.status)}</td><td>${record.fragmentCount ?? 0}</td><td>${record.crcValid ? "yes" : "no"}</td></tr>`).join("");
  const device = session.device ? `<p><strong>Device:</strong> ${escapeHtml(String(session.device.model ?? "unknown"))} · <strong>Firmware:</strong> ${escapeHtml(String(session.device.firmware ?? "unknown"))}</p>` : "";
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>body{font:14px system-ui;margin:32px;color:#17202a}table{border-collapse:collapse;width:100%}td,th{border:1px solid #d9e2ec;padding:6px;text-align:left}code{font-family:ui-monospace}</style></head><body><h1>${escapeHtml(title)}</h1><p>Mode: ${escapeHtml(session.source)} · Started: ${escapeHtml(session.startedAt)}</p>${device}<p>Transport payloads are intentionally omitted from this report.</p><table><thead><tr><th>Timestamp</th><th>Command</th><th>Code</th><th>ms</th><th>Status</th><th>Fragments</th><th>CRC</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
}

export function sessionToCsv(session: CaptureSession): string {
  const lines = ["timestamp,commandName,command,durationMs,status,fragmentCount,crcValid"];
  for (const record of session.records) lines.push([record.timestamp, record.commandName, record.command, record.durationMs.toFixed(3), record.status, record.fragmentCount ?? 0, record.crcValid ?? false].map(csv).join(","));
  return `${lines.join("\n")}\n`;
}

function csv(value: unknown): string { return `"${String(value).replaceAll('"', '""')}"`; }
function escapeHtml(value: string): string { return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;"); }
