/** CRC-16/CCITT-FALSE: poly 0x1021, initial value 0xFFFF, no reflection. */
export function crc16Ccitt(data: Uint8Array, initial = 0xffff): number {
  let crc = initial & 0xffff;
  for (const byte of data) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}

