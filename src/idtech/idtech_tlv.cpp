#include "idtech_tlv.h"
#include <cstdio>
#include <cstdint>
#include <iostream>
#include <iomanip>
#include <algorithm>
#include <cctype>
#include <sstream>

static inline size_t find_payload_start(const std::vector<uint8_t>& v) {
    // Frame: "ViVOtech2\0" (10 bytes) + cmd(1) + sub(1) + lenMSB(1) + lenLSB(1) => payload começa no offset 14
    if (v.size() <= 14) return v.size();
    return 14;
}
static inline size_t payload_length_from_len(const std::vector<uint8_t>& v) {
    if (v.size() < 14) return 0;
    uint16_t len = ((uint16_t)v[12] << 8) | v[13];
    return (size_t)len; // pode ser 0 => sem payload
}
static inline size_t crc_size() { return 2; } // CRC-16-CCITT no final do frame

std::string extract_tlv_df62(const std::vector<uint8_t>& resp) {
    const size_t start = find_payload_start(resp);
    const size_t len = payload_length_from_len(resp);
    if (start >= resp.size()) return "";
    size_t end = std::min(resp.size(), start + len);
    if (end <= start) return "";

    for (size_t i=start; i+2<end; i++){
        if (resp[i]==0xDF && resp[i+1]==0x62) {
            size_t lenpos = i+2;
            if (lenpos >= end) return "";
            size_t L = resp[lenpos];
            size_t valpos = lenpos+1;
            if (valpos+L <= end) {
                std::string s;
                for (size_t k=0;k<L;k++){
                    uint8_t ch = resp[valpos+k];
                    if (ch==0) break;
                    s.push_back((char)ch);
                }
                return s;
            }
        }
    }
    return "";
}

static inline bool is_relevant_key_index(uint8_t idx) {
    switch (idx) {
        case 0x02: // DEK
        case 0x14: // LCL-KEK
        case 0x51: // Salt Key
        case 0x52: // SmartTap LPTK
        case 0x53: // AppleVas LPTK
            return true;
        default: return false;
    }
}

bool has_rki_from_frame(const std::vector<uint8_t>& resp) {
    const size_t start = find_payload_start(resp);
    const size_t plen  = payload_length_from_len(resp);
    if (start >= resp.size()) return false;
    size_t end = std::min(resp.size(), start + plen);
    if (end <= start) return false; // sem payload => sem chaves

    // Varre tripletas [KeyNameIndex, SlotHigh, SlotLow] dentro do payload 81-0C
    for (size_t off = start; off + 2 < end; off += 3) {
        uint8_t kidx = resp[off];
        if (is_relevant_key_index(kidx)) return true;
    }
    return false;
}

void parse_key_info_resp(const std::vector<uint8_t>& resp) {
    std::cerr << "Key info raw: ";
    for (auto b: resp) std::cerr << std::hex << std::setw(2) << std::setfill('0') << (int)b << " ";
    std::cerr << std::dec << "\n";

    const size_t start = find_payload_start(resp);
    const size_t plen  = payload_length_from_len(resp);
    size_t end = std::min(resp.size(), start + plen);

    if (plen == 0 || end <= start) {
        std::cout << "(81-0C) Sem payload de chaves (len=0) — provavelmente sem chaves injetadas.\n";
        return;
    }

    std::cout << "Triplet scan (payload apenas):\n";
    for (size_t off = start; off + 2 < end; off += 3) {
        uint8_t kidx = resp[off];
        uint16_t slot = (uint16_t)resp[off+1] << 8 | resp[off+2];
        std::cout << "  idx=0x" << std::hex << std::setw(2) << std::setfill('0') << (int)kidx
                  << "  slot=0x" << std::setw(4) << slot << std::dec << "\n";
    }
}

// ===== 81-0A (data=0x05) =====
bool key_exists_81_0A(const std::vector<uint8_t>& resp) {
    const size_t start = find_payload_start(resp);
    const size_t plen  = payload_length_from_len(resp);
    if (start >= resp.size()) return false;
    if (plen == 0) return false; // sem payload => “não existe”
    // considera o primeiro byte do payload como “status”
    uint8_t status = resp[start + 0];
    return status != 0x00;
}

// ===== extra: pegar payload ASCII inteiro (útil p/ 29-00 Firmware Full Version) =====
std::string extract_ascii_payload(const std::vector<uint8_t>& resp) {
    const size_t start = find_payload_start(resp);
    const size_t plen  = payload_length_from_len(resp);
    if (start >= resp.size() || plen == 0) return "";
    size_t end = std::min(resp.size(), start + plen);

    std::string out;
    out.reserve(end - start);
    for (size_t i = start; i < end; ++i) {
        unsigned char c = resp[i];
        if (c == 0x00) break;                    // para em NUL
        if (std::isprint(c) || std::isspace(c))  // mantém texto legível
            out.push_back((char)c);
    }
    // trim
    while (!out.empty() && std::isspace((unsigned char)out.back())) out.pop_back();
    return out;
}

std::vector<IdtechKeySlot> parse_idtech_key_slots(const std::vector<uint8_t>& payload) {
    std::vector<IdtechKeySlot> keys;
    keys.reserve(payload.size() / 3);
    for (size_t offset = 0; offset + 2 < payload.size(); offset += 3) {
        keys.push_back({payload[offset],
                        static_cast<uint16_t>((static_cast<uint16_t>(payload[offset + 1]) << 8) |
                                              payload[offset + 2])});
    }
    return keys;
}

bool parse_idtech_ksn_extended(const std::vector<uint8_t>& payload, IdtechKsnInfo& info) {
    info = {};
    if (payload.empty()) return false;
    info.state = payload[0];
    if (payload.size() == 1) return true;
    const size_t length = payload[1];
    if ((length != 10 && length != 12) || payload.size() < 2 + length) return false;
    info.ksn.assign(payload.begin() + 2, payload.begin() + 2 + length);
    return true;
}

bool parse_idtech_certificate_info(
    const std::vector<uint8_t>& payload,
    IdtechCertificateInfo& info) {
    info = {};
    if (payload.size() < 2) return false;
    const size_t serial_length = payload[0];
    if (payload.size() < 1 + serial_length + 1) return false;
    info.serial.assign(payload.begin() + 1, payload.begin() + 1 + serial_length);
    const size_t count_offset = 1 + serial_length;
    const size_t count = payload[count_offset];
    if (payload.size() < count_offset + 1 + count) return false;
    info.certificate_ids.assign(
        payload.begin() + count_offset + 1,
        payload.begin() + count_offset + 1 + count);
    return true;
}

bool parse_idtech_vid_pid(
    const std::vector<uint8_t>& payload,
    uint16_t& vid,
    uint16_t& pid) {
    if (payload.size() != 4) return false;
    vid = static_cast<uint16_t>((static_cast<uint16_t>(payload[0]) << 8) | payload[1]);
    pid = static_cast<uint16_t>((static_cast<uint16_t>(payload[2]) << 8) | payload[3]);
    return true;
}

bool parse_idtech_device_status(
    const std::vector<uint8_t>& payload,
    bool& activated,
    bool& locked) {
    if (payload.size() != 2 || payload[0] > 1 || payload[1] > 1) return false;
    activated = payload[0] != 0;
    locked = payload[1] != 0;
    return true;
}

std::vector<std::string> parse_idtech_module_lines(const std::vector<uint8_t>& payload) {
    std::vector<std::string> lines;
    std::string current;
    for (uint8_t byte : payload) {
        if (byte == '\r') continue;
        if (byte == '\n' || byte == 0) {
            if (!current.empty()) {
                lines.push_back(current);
                current.clear();
            }
            continue;
        }
        if (std::isprint(static_cast<unsigned char>(byte))) current.push_back(static_cast<char>(byte));
    }
    if (!current.empty()) lines.push_back(current);
    return lines;
}

std::vector<std::pair<uint8_t, std::string>> parse_idtech_product_blocks(
    const std::vector<uint8_t>& payload) {
    std::vector<std::pair<uint8_t, std::string>> blocks;
    size_t offset = 0;
    while (offset + 2 <= payload.size()) {
        const uint8_t tag = payload[offset++];
        const size_t length = payload[offset++];
        if (offset + length > payload.size()) break;
        std::string value;
        value.reserve(length);
        for (size_t i = 0; i < length; ++i) {
            const uint8_t byte = payload[offset + i];
            if (std::isprint(static_cast<unsigned char>(byte)) ||
                std::isspace(static_cast<unsigned char>(byte))) {
                value.push_back(static_cast<char>(byte));
            }
        }
        blocks.push_back({tag, value});
        offset += length;
        if (offset + 1 < payload.size() && payload[offset] == '\r' && payload[offset + 1] == '\n') {
            offset += 2;
        }
    }
    return blocks;
}

std::string idtech_key_name(uint8_t index) {
    switch (index) {
        case 0x01: return "PIN Encryption Key";
        case 0x02: return "Data Encryption Key";
        case 0x05: return "MAC DUKPT Key";
        case 0x0A: return "PCI Pairing Key";
        case 0x14: return "LCL-KEK";
        case 0x51: return "Salt Key";
        case 0x52: return "SmartTap LPTK";
        case 0x53: return "Apple VAS LPTK";
        case 0x54: return "Retail MAC Key";
        default: {
            std::ostringstream out;
            out << "Key 0x" << std::hex << std::uppercase << static_cast<int>(index);
            return out.str();
        }
    }
}

std::string idtech_certificate_name(uint8_t id) {
    switch (id) {
        case 0x00: return "Root CA";
        case 0x0A: return "Device CA";
        case 0x0B: return "Secure Content CA";
        case 0x0C: return "TMS CA";
        case 0x0D: return "Data Key KDH CA";
        case 0x0E: return "PIN Key KDH CA";
        case 0x11: return "Device Encryption Certificate";
        case 0x14: return "Device Certificate";
        case 0x15: return "Firmware Authorization Certificate";
        case 0x16: return "Manufacturing Commands Certificate";
        case 0x17: return "Secure Message Certificate";
        case 0x18: return "TMS Server Certificate";
        case 0x19: return "Data SKDH Authorization Certificate";
        case 0x1A: return "PIN KDH Authorization Certificate";
        case 0x1B: return "Application Authorization Certificate";
        case 0x1C: return "Data SKDH Encryption Certificate";
        case 0x1D: return "PIN KDH Encryption Certificate";
        case 0x1E: return "Data NSKDH Authorization Certificate";
        case 0x1F: return "Data NSKDH Encryption Certificate";
        default: {
            std::ostringstream out;
            out << "Certificate 0x" << std::hex << std::uppercase << static_cast<int>(id);
            return out.str();
        }
    }
}

std::string idtech_key_state_name(uint8_t state) {
    switch (state) {
        case 0x00: return "nao utilizada";
        case 0x01: return "valida";
        case 0x02: return "fim de vida";
        case 0xFF: return "nao disponivel";
        default: return "desconhecida";
    }
}
