export interface TlvNode {
  tag: number;
  length: number;
  value: Uint8Array;
  children?: TlvNode[];
}

export interface AidRecord {
  aid: string;
  label?: string;
  raw: string;
  tags: TlvNode[];
}

export interface CapkRecord {
  rid: string;
  index: number;
  raw: string;
}

export function hex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("").toUpperCase();
}

export function parseTlv(bytes: Uint8Array): TlvNode[] {
  const nodes: TlvNode[] = [];
  let offset = 0;
  while (offset < bytes.length) {
    const start = offset;
    let tag = bytes[offset++];
    if ((tag & 0x1f) === 0x1f) {
      while (offset < bytes.length) {
        const next = bytes[offset++];
        tag = (tag << 8) | next;
        if ((next & 0x80) === 0) break;
      }
    }
    if (offset >= bytes.length) throw new Error(`TLV length ausente em ${start}`);
    let length = bytes[offset++];
    if (length & 0x80) {
      const count = length & 0x7f;
      if (count === 0 || count > 3 || offset + count > bytes.length) throw new Error("TLV length invalido");
      length = 0;
      for (let i = 0; i < count; i++) length = (length << 8) | bytes[offset++];
    }
    if (offset + length > bytes.length) throw new Error(`TLV truncado em ${start}`);
    const value = bytes.slice(offset, offset + length);
    offset += length;
    const constructed = (tag & 0x20) !== 0;
    nodes.push({ tag, length, value, children: constructed ? parseTlv(value) : undefined });
  }
  return nodes;
}

export function parseAidRecords(payload: Uint8Array): AidRecord[] {
  const records: AidRecord[] = [];
  for (const node of parseTlv(payload)) {
    const candidate = node.children?.find((child) => child.tag === 0x4f) ?? node;
    if (candidate.tag !== 0x4f) continue;
    records.push({ aid: hex(candidate.value), raw: hex(node.value), tags: node.children ?? [node] });
  }
  return records;
}

export function parseCapkRecords(payload: Uint8Array): CapkRecord[] {
  const records: CapkRecord[] = [];
  for (const node of parseTlv(payload)) {
    const rid = node.children?.find((child) => child.tag === 0x9f06)?.value ?? node.value.slice(0, 5);
    const indexNode = node.children?.find((child) => child.tag === 0x9f22);
    if (rid.length >= 5 && indexNode?.value.length) records.push({ rid: hex(rid.slice(0, 5)), index: indexNode.value[0], raw: hex(node.value) });
  }
  return records;
}
