/** Fixed ViVOtech2/ID TECH NEO protocol header (ASCII `ViVOtech2` + NUL). */
export const IDTECH_HEADER = new Uint8Array([
  0x56, 0x69, 0x56, 0x4f, 0x74, 0x65, 0x63, 0x68, 0x32, 0x00,
]);

export const IDTECH_HEADER_TEXT = "ViVOtech2";
/** ID TECH reports are 64 bytes total: one ID byte plus 63 data bytes. */
export const HID_REPORT_DATA_SIZE = 63;
export const HID_REPORT_IDS = [1, 2, 3, 4] as const;
export type HidReportId = (typeof HID_REPORT_IDS)[number];

export interface FrameFields {
  raw: Uint8Array;
  command: number;
  subcommand: number;
  payloadLength: number;
  payload: Uint8Array;
  crc: number;
  calculatedCrc: number;
  crcValid: boolean;
}

export interface FrameValidation {
  valid: boolean;
  errors: string[];
  frame?: FrameFields;
}

export interface HidFragmentOptions {
  /** HID report id. NEO devices commonly use reports 1-4. */
  reportId?: HidReportId | number;
  /** Data bytes per report. ID byte is in addition when includeReportId=true. */
  reportDataSize?: number;
  /** Include the report id as byte zero (node-hid generally expects this). */
  includeReportId?: boolean;
  /** Pad each report to a fixed data length. Defaults to true. */
  pad?: boolean;
}

export interface ReassembleOptions {
  includeReportId?: boolean;
  reportDataSize?: number;
  expectedReportId?: number;
  /** Permit report id zero, used by HID stacks that omit/normalise IDs. */
  allowZeroReportId?: boolean;
  /** Ignore trailing zero padding after the declared frame length. */
  trimPadding?: boolean;
}

export interface ResponseValidationOptions {
  allowTrailingZeroPadding?: boolean;
  /** Device responses use MSB,LSB; host command frames use LSB,MSB. */
  crcOrder?: "msb-lsb" | "lsb-msb";
}
