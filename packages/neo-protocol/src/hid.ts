import { HID_REPORT_DATA_SIZE } from "./types.js";
import type { HidFragmentOptions, ReassembleOptions } from "./types.js";

const bytes = (value: Uint8Array | ArrayLike<number>): Uint8Array => value instanceof Uint8Array ? value : Uint8Array.from(value);

/** Split a frame into ID TECH reports. Each report is 64 bytes total. */
export function fragmentFrame(frame: Uint8Array, options: HidFragmentOptions = {}): Uint8Array[] {
  const reportDataSize = options.reportDataSize ?? HID_REPORT_DATA_SIZE;
  if (!Number.isInteger(reportDataSize) || reportDataSize <= 0) throw new RangeError("reportDataSize must be positive");
  const reportId = options.reportId ?? 1;
  if (!Number.isInteger(reportId) || reportId < 0 || reportId > 0xff) throw new RangeError("reportId must be a byte");
  const includeReportId = options.includeReportId ?? true;
  const pad = options.pad ?? true;
  const result: Uint8Array[] = [];
  for (let offset = 0; offset < frame.length || (offset === 0 && frame.length === 0); offset += reportDataSize) {
    const chunk = frame.subarray(offset, Math.min(frame.length, offset + reportDataSize));
    const data = new Uint8Array(pad ? reportDataSize : chunk.length); data.set(chunk);
    let id = reportId;
    if (includeReportId && frame.length > reportDataSize) {
      id = offset === 0 ? 2 : (offset + reportDataSize >= frame.length ? 4 : 3);
    }
    result.push(includeReportId ? Uint8Array.from([id, ...data]) : data);
    if (frame.length === 0) break;
  }
  return result;
}

/** Reassemble HID reports and remove fixed-size trailing zero padding. */
export function reassembleReports(reports: Array<Uint8Array | ArrayLike<number>>, options: ReassembleOptions = {}): Uint8Array {
  if (!reports.length) return new Uint8Array();
  const includeReportId = options.includeReportId ?? true;
  const chunks: Uint8Array[] = [];
  for (const reportLike of reports) {
    const report = bytes(reportLike);
    if (includeReportId) {
      if (!report.length) throw new Error("empty HID report");
      const id = report[0];
      if (options.expectedReportId !== undefined && id !== options.expectedReportId && !(options.allowZeroReportId && id === 0)) throw new Error(`unexpected HID report id ${id}`);
      chunks.push(report.subarray(1));
    } else chunks.push(report);
  }
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const assembled = new Uint8Array(total); let offset = 0;
  for (const chunk of chunks) { assembled.set(chunk, offset); offset += chunk.length; }
  if (options.trimPadding !== false && assembled.length >= 14 && assembled[0] === 0x56 && assembled[1] === 0x69) {
    const payloadLength = (assembled[12] << 8) | assembled[13];
    const frameLength = 16 + payloadLength;
    if (assembled.length >= frameLength) return assembled.slice(0, frameLength);
  }
  return assembled;
}
