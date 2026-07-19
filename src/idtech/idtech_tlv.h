#pragma once
#include <vector>
#include <string>
#include <cstdint>
#include <utility>

struct IdtechKeySlot {
    uint8_t index = 0;
    uint16_t slot = 0;
};

struct IdtechKsnInfo {
    uint8_t state = 0xFF;
    std::vector<uint8_t> ksn;
};

struct IdtechCertificateInfo {
    std::string serial;
    std::vector<uint8_t> certificate_ids;
};

std::string extract_tlv_df62(const std::vector<uint8_t>& resp);

// Analisa frame de resposta do 81-0C e imprime detalhes.
// Retorna true se encontrou alguma chave relevante (ex.: DEK/KEK), false caso contrário.
bool has_rki_from_frame(const std::vector<uint8_t>& resp);

// Interpreta a resposta do 81-0A (data=0x05) e retorna true/false para existência de chave.
bool key_exists_81_0A(const std::vector<uint8_t>& resp);

// Extrai o payload ASCII completo do frame (respeita o campo length do protocolo).
// Útil para 29-00 (Firmware Full Version).
std::string extract_ascii_payload(const std::vector<uint8_t>& resp);

// (debug opcional, imprime tripletas do 81-0C)
void parse_key_info_resp(const std::vector<uint8_t>& resp);

// Payload-oriented parsers used by the validated Protocol 2 frame layer.
std::vector<IdtechKeySlot> parse_idtech_key_slots(const std::vector<uint8_t>& payload);
bool parse_idtech_ksn_extended(const std::vector<uint8_t>& payload, IdtechKsnInfo& info);
bool parse_idtech_certificate_info(const std::vector<uint8_t>& payload, IdtechCertificateInfo& info);
bool parse_idtech_vid_pid(const std::vector<uint8_t>& payload, uint16_t& vid, uint16_t& pid);
bool parse_idtech_device_status(const std::vector<uint8_t>& payload, bool& activated, bool& locked);
std::vector<std::string> parse_idtech_module_lines(const std::vector<uint8_t>& payload);
std::vector<std::pair<uint8_t, std::string>> parse_idtech_product_blocks(
    const std::vector<uint8_t>& payload);
std::string idtech_key_name(uint8_t index);
std::string idtech_certificate_name(uint8_t id);
std::string idtech_key_state_name(uint8_t state);
