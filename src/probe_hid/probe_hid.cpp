#include <hidapi/hidapi.h>

#include "../idtech/idtech_devices.h"
#include "../idtech/idtech_frame.h"
#include "../idtech/idtech_tlv.h"

#include <algorithm>
#include <chrono>
#include <codecvt>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <iomanip>
#include <iostream>
#include <locale>
#include <sstream>
#include <string>
#include <thread>
#include <utility>
#include <vector>

namespace {

constexpr size_t kHidReportSize = 64;
constexpr size_t kHidPayloadSize = 63;
constexpr size_t kMaximumFrameSize = 1516;

enum class TransportMode {
    unknown,
    protocol2_reports,
    legacy_interrupt_0,
    legacy_interrupt_1,
    legacy_feature_0,
    legacy_feature_1,
};

enum class OutputMode {
    summary,
    full,
};

struct HidCandidate {
    std::string path;
    uint16_t vid = 0;
    uint16_t pid = 0;
    uint16_t usage_page = 0;
    uint16_t usage = 0;
    int interface_number = -1;
    std::string manufacturer;
    std::string product;
    std::string serial;
    const IdtechDeviceProfile* profile = nullptr;
};

struct ProbeResults {
    std::string firmware;
    std::string serial;
    std::vector<IdtechKeySlot> keys;
    std::vector<std::string> ksns;
    size_t valid_keys = 0;
    bool rki_profile_supported = false;
    bool rki_command_responded = false;
};

std::string wide_to_utf8(const wchar_t* value) {
    if (!value) return {};
    try {
        std::wstring_convert<std::codecvt_utf8<wchar_t>> converter;
        return converter.to_bytes(value);
    } catch (...) {
        std::string fallback;
        while (*value) fallback.push_back(static_cast<char>(*value++ & 0x7F));
        return fallback;
    }
}

std::string upper_copy(std::string value) {
    for (char& ch : value) ch = static_cast<char>(std::toupper(static_cast<unsigned char>(ch)));
    return value;
}

std::string hex16(uint16_t value) {
    std::ostringstream out;
    out << std::hex << std::uppercase << std::setw(4) << std::setfill('0') << value;
    return out.str();
}

std::vector<std::pair<std::string, std::string>> ksn_rules() {
    std::vector<std::pair<std::string, std::string>> rules;
    const char* environment = std::getenv("KSN_RULES");
    if (!environment || !*environment) {
        return {
            {"FFFFF16001", "Cielo Connecta - Producao"},
            {"FFFFF99995", "Cielo Connecta - Homologacao"},
            {"6299500049", "Cybersource - Homologacao (IDT-KEYINJ-D58)"},
            {"8888885140", "Cybersource - Homologacao (IDT-KEYINJ-D55)"},
            {"7637970060", "Cybersource - Producao (IDT-KEYINJ-382)"},
        };
    }

    std::string text(environment);
    size_t offset = 0;
    while (offset <= text.size()) {
        const size_t end = text.find(';', offset);
        const std::string item = text.substr(offset, end == std::string::npos ? std::string::npos : end - offset);
        const size_t separator = item.find(':');
        if (separator != std::string::npos) {
            std::string prefix = item.substr(0, separator);
            std::string label = item.substr(separator + 1);
            auto trim = [](std::string& value) {
                const size_t first = value.find_first_not_of(" \t\r\n");
                if (first == std::string::npos) { value.clear(); return; }
                const size_t last = value.find_last_not_of(" \t\r\n");
                value = value.substr(first, last - first + 1);
            };
            trim(prefix);
            trim(label);
            if (!prefix.empty() && !label.empty()) rules.push_back({upper_copy(prefix), label});
        }
        if (end == std::string::npos) break;
        offset = end + 1;
    }
    return rules;
}

std::string classify_ksn(const std::string& ksn) {
    const std::string normalized = upper_copy(ksn);
    for (const auto& rule : ksn_rules()) {
        if (normalized.rfind(rule.first, 0) == 0) return rule.second;
    }
    return "Desconhecido";
}

bool looks_like_idtech(const std::string& value) {
    std::string normalized = upper_copy(value);
    return normalized.find("ID TECH") != std::string::npos ||
           normalized.find("IDTECH") != std::string::npos ||
           normalized.find("VIVOPAY") != std::string::npos;
}

std::vector<HidCandidate> enumerate_candidates(bool all_hid = false) {
    std::vector<HidCandidate> candidates;
    hid_device_info* devices = hid_enumerate(0, 0);
    for (hid_device_info* current = devices; current; current = current->next) {
        const IdtechDeviceProfile* profile = idtech_find_device(current->vendor_id, current->product_id);
        const std::string manufacturer = wide_to_utf8(current->manufacturer_string);
        const std::string product = wide_to_utf8(current->product_string);
        if (!all_hid && !profile && !looks_like_idtech(manufacturer) && !looks_like_idtech(product)) continue;

        HidCandidate candidate;
        candidate.path = current->path ? current->path : "";
        candidate.vid = current->vendor_id;
        candidate.pid = current->product_id;
        candidate.usage_page = current->usage_page;
        candidate.usage = current->usage;
        candidate.interface_number = current->interface_number;
        candidate.manufacturer = manufacturer;
        candidate.product = product;
        candidate.serial = wide_to_utf8(current->serial_number);
        candidate.profile = profile;
        candidates.push_back(std::move(candidate));
    }
    hid_free_enumeration(devices);

    std::stable_sort(candidates.begin(), candidates.end(), [](const HidCandidate& left, const HidCandidate& right) {
        const bool left_protocol = left.usage_page == 0xFF00 && left.usage == 0x0001;
        const bool right_protocol = right.usage_page == 0xFF00 && right.usage == 0x0001;
        return left_protocol > right_protocol;
    });
    return candidates;
}

class HidTransport {
public:
    explicit HidTransport(hid_device* device) : device_(device) {}

    bool exchange(uint8_t command, uint8_t subcommand, const std::vector<uint8_t>& data,
                  IdtechResponseFrame& response, std::string& error) {
        const std::vector<uint8_t> frame = build_idtech_command(command, subcommand, data);
        if (frame.empty()) { error = "comando grande demais"; return false; }

        if (mode_ != TransportMode::unknown) {
            std::vector<uint8_t> encoded;
            if (exchange_mode(mode_, frame, encoded, error) &&
                parse_idtech_response(encoded, command, response, error)) return true;
            return false;
        }

        const TransportMode modes[] = {
            TransportMode::protocol2_reports,
            TransportMode::legacy_interrupt_0,
            TransportMode::legacy_interrupt_1,
            TransportMode::legacy_feature_0,
            TransportMode::legacy_feature_1,
        };
        std::string last_error;
        for (TransportMode candidate : modes) {
            drain_input();
            std::vector<uint8_t> encoded;
            std::string candidate_error;
            if (exchange_mode(candidate, frame, encoded, candidate_error) &&
                parse_idtech_response(encoded, command, response, candidate_error)) {
                mode_ = candidate;
                return true;
            }
            if (!candidate_error.empty()) last_error = candidate_error;
        }
        error = last_error.empty() ? "nenhuma resposta valida" : last_error;
        return false;
    }

    std::string mode_name() const {
        switch (mode_) {
            case TransportMode::protocol2_reports: return "USB HID Protocol 2 (reports 1-4)";
            case TransportMode::legacy_interrupt_0: return "USB HID legado (report 0)";
            case TransportMode::legacy_interrupt_1: return "USB HID legado (report 1)";
            case TransportMode::legacy_feature_0: return "HID feature legado (report 0)";
            case TransportMode::legacy_feature_1: return "HID feature legado (report 1)";
            default: return "nao identificado";
        }
    }

private:
    void drain_input() {
        unsigned char buffer[65];
        while (hid_read_timeout(device_, buffer, sizeof(buffer), 1) > 0) {}
    }

    bool write_protocol2(const std::vector<uint8_t>& frame, std::string& error) {
        size_t offset = 0;
        while (offset < frame.size()) {
            const size_t remaining = frame.size() - offset;
            const size_t chunk = std::min(kHidPayloadSize, remaining);
            uint8_t report_id = 1;
            if (frame.size() > kHidPayloadSize) {
                if (offset == 0) report_id = 2;
                else if (chunk == remaining) report_id = 4;
                else report_id = 3;
            }
            // The ID TECH report is 64 bytes total: one report ID plus 63 data bytes.
            std::vector<unsigned char> report(kHidReportSize, 0);
            report[0] = report_id;
            std::copy_n(frame.begin() + offset, chunk, report.begin() + 1);
            const int written = hid_write(device_, report.data(), report.size());
            if (written < 0) { error = "hid_write falhou"; return false; }
            offset += chunk;
        }
        return true;
    }

    bool read_protocol2(std::vector<uint8_t>& output, std::string& error, int timeout_ms) {
        output.clear();
        const auto deadline = std::chrono::steady_clock::now() + std::chrono::milliseconds(timeout_ms);
        bool started = false;
        while (std::chrono::steady_clock::now() < deadline) {
            unsigned char report[65] = {};
            const int count = hid_read_timeout(device_, report, sizeof(report), 200);
            if (count < 0) { error = "hid_read_timeout falhou"; return false; }
            if (count == 0) continue;

            size_t offset = 0;
            uint8_t report_id = 0;
            if (report[0] >= 1 && report[0] <= 4) { report_id = report[0]; offset = 1; }
            else if (report[0] == 0 && count > 1 && report[1] >= 1 && report[1] <= 4) {
                report_id = report[1]; offset = 2;
            }
            if (!report_id) continue;
            if (report_id == 1 || report_id == 2) { output.clear(); started = true; }
            if (!started) continue;
            output.insert(output.end(), report + offset, report + count);
            if (output.size() > kMaximumFrameSize) { error = "resposta grande demais"; return false; }

            const size_t expected = idtech_expected_frame_size(output);
            if (expected && output.size() >= expected) { output.resize(expected); return true; }
            if (report_id == 1 || report_id == 4) {
                error = "relatorio HID final sem frame completo";
                return false;
            }
        }
        error = "timeout aguardando resposta HID";
        return false;
    }

    bool legacy_interrupt(uint8_t report_id, const std::vector<uint8_t>& frame,
                          std::vector<uint8_t>& output, std::string& error) {
        if (frame.size() > 64) { error = "modo legado nao suporta comando fragmentado"; return false; }
        std::vector<unsigned char> report(65, 0);
        report[0] = report_id;
        std::copy(frame.begin(), frame.end(), report.begin() + 1);
        if (hid_write(device_, report.data(), report.size()) < 0) { error = "hid_write legado falhou"; return false; }

        output.clear();
        const auto deadline = std::chrono::steady_clock::now() + std::chrono::milliseconds(1400);
        while (std::chrono::steady_clock::now() < deadline) {
            unsigned char input[512] = {};
            const int count = hid_read_timeout(device_, input, sizeof(input), 200);
            if (count < 0) { error = "hid_read_timeout legado falhou"; return false; }
            if (count == 0) continue;
            size_t offset = (input[0] == report_id || input[0] == 0) ? 1 : 0;
            output.insert(output.end(), input + offset, input + count);
            const size_t expected = idtech_expected_frame_size(output);
            if (expected && output.size() >= expected) { output.resize(expected); return true; }
        }
        error = "timeout no transporte HID legado";
        return false;
    }

    bool legacy_feature(uint8_t report_id, const std::vector<uint8_t>& frame,
                        std::vector<uint8_t>& output, std::string& error) {
        if (frame.size() > 64) { error = "feature report nao suporta comando fragmentado"; return false; }
        std::vector<unsigned char> report(65, 0);
        report[0] = report_id;
        std::copy(frame.begin(), frame.end(), report.begin() + 1);
        if (hid_send_feature_report(device_, report.data(), report.size()) < 0) {
            error = "hid_send_feature_report falhou";
            return false;
        }
        const auto deadline = std::chrono::steady_clock::now() + std::chrono::milliseconds(1400);
        while (std::chrono::steady_clock::now() < deadline) {
            std::vector<unsigned char> input(65, 0);
            input[0] = report_id;
            const int count = hid_get_feature_report(device_, input.data(), input.size());
            if (count > 1) {
                output.assign(input.begin() + 1, input.begin() + count);
                const size_t expected = idtech_expected_frame_size(output);
                if (expected && output.size() >= expected) { output.resize(expected); return true; }
            }
            std::this_thread::sleep_for(std::chrono::milliseconds(80));
        }
        error = "timeout no feature report legado";
        return false;
    }

    bool exchange_mode(TransportMode mode, const std::vector<uint8_t>& frame,
                       std::vector<uint8_t>& output, std::string& error) {
        drain_input();
        switch (mode) {
            case TransportMode::protocol2_reports:
                return write_protocol2(frame, error) && read_protocol2(output, error, 1800);
            case TransportMode::legacy_interrupt_0: return legacy_interrupt(0, frame, output, error);
            case TransportMode::legacy_interrupt_1: return legacy_interrupt(1, frame, output, error);
            case TransportMode::legacy_feature_0: return legacy_feature(0, frame, output, error);
            case TransportMode::legacy_feature_1: return legacy_feature(1, frame, output, error);
            default: error = "transporte desconhecido"; return false;
        }
    }

    hid_device* device_;
    TransportMode mode_ = TransportMode::unknown;
};

bool query(HidTransport& transport, uint8_t command, uint8_t subcommand,
           const std::vector<uint8_t>& data, const std::string& label,
           IdtechResponseFrame& response, bool quiet_unsupported = true) {
    std::string error;
    if (!transport.exchange(command, subcommand, data, response, error)) {
        if (!quiet_unsupported)
            std::cout << "  " << label << ": sem resposta valida (" << error << ")\n";
        return false;
    }
    if (response.status != 0) {
        if (!quiet_unsupported || (response.status != 0x02 && response.status != 0x03 && response.status != 0x06)) {
            std::cout << "  " << label << ": " << idtech_status_description(response.status) << "\n";
        }
        return false;
    }
    return true;
}

std::string extract_df62_payload(const std::vector<uint8_t>& payload) {
    for (size_t i = 0; i + 3 <= payload.size(); ++i) {
        if (payload[i] != 0xDF || payload[i + 1] != 0x62) continue;
        const size_t length = payload[i + 2];
        if (i + 3 + length <= payload.size()) {
            return idtech_ascii(std::vector<uint8_t>(payload.begin() + i + 3, payload.begin() + i + 3 + length));
        }
    }
    return {};
}

std::string extract_legacy_ksn(const std::vector<uint8_t>& payload) {
    std::string run;
    auto is_hex = [](uint8_t byte) {
        return (byte >= '0' && byte <= '9') ||
               (byte >= 'A' && byte <= 'F') || (byte >= 'a' && byte <= 'f');
    };
    for (uint8_t byte : payload) {
        if (is_hex(byte)) {
            run.push_back(static_cast<char>(std::toupper(byte)));
            continue;
        }
        if (run.size() == 20 || run.size() == 24) return run;
        run.clear();
    }
    if (run.size() == 20 || run.size() == 24) return run;

    // Some Kiosk IV firmware returns the legacy KSN as binary bytes,
    // optionally preceded by a one-byte key/status indicator.
    for (size_t offset : {size_t(0), size_t(1)}) {
        if (payload.size() < offset + 10) continue;
        const size_t available = payload.size() - offset;
        if (available == 10 || available == 12) {
            return idtech_hex(std::vector<uint8_t>(payload.begin() + offset, payload.end()));
        }
    }
    return {};
}

void add_ksn_if_new(ProbeResults& results, const std::string& ksn) {
    if (ksn.empty()) return;
    if (std::find(results.ksns.begin(), results.ksns.end(), ksn) == results.ksns.end())
        results.ksns.push_back(ksn);
    if (results.valid_keys == 0) results.valid_keys = 1;
}

std::string rki_state_text(const ProbeResults& results) {
    const bool supported = results.rki_profile_supported || results.rki_command_responded;
    if (!supported) return "INDETERMINADO (leitor nao confirmou suporte RKI)";
    if (results.valid_keys == 0 && results.keys.empty())
        return "NAO (nenhuma chave DUKPT detectada)";
    if (results.valid_keys == 0)
        return "NAO (" + std::to_string(results.keys.size()) +
               " slot(s) consultado(s), nenhuma chave valida)";
    return "SIM (" + std::to_string(results.valid_keys) +
           " chave(s) DUKPT valida(s), " + std::to_string(results.ksns.size()) + " KSN(s))";
}

ProbeResults run_summary(HidTransport& transport, const HidCandidate& candidate) {
    ProbeResults results;
    results.serial = candidate.serial;
    results.rki_profile_supported = candidate.profile &&
                                    !candidate.profile->bootloader &&
                                    candidate.profile->generation >= 2;
    IdtechResponseFrame response;

    query(transport, 0x18, 0x01, {}, "Ping", response);
    if (query(transport, 0x29, 0x00, {}, "Firmware", response))
        results.firmware = idtech_ascii(response.payload);
    if (query(transport, 0x09, 0x03, {}, "Firmware principal", response)) {
        const std::string main_firmware = extract_df62_payload(response.payload);
        if (results.firmware.empty()) results.firmware = main_firmware;
    }
    if (query(transport, 0x12, 0x01, {}, "Serial", response)) {
        const std::string command_serial = idtech_ascii(response.payload);
        if (!command_serial.empty()) results.serial = command_serial;
    }
    if (query(transport, 0x81, 0x0C, {}, "Chaves", response)) {
        results.rki_command_responded = true;
        results.keys = parse_idtech_key_slots(response.payload);
        for (const auto& key : results.keys) {
            const std::vector<uint8_t> request = {
                key.index,
                static_cast<uint8_t>(key.slot >> 8),
                static_cast<uint8_t>(key.slot & 0xFF),
            };
            IdtechResponseFrame ksn_response;
            if (!query(transport, 0x81, 0x0B, request, "KSN", ksn_response)) continue;
            IdtechKsnInfo info;
            if (!parse_idtech_ksn_extended(ksn_response.payload, info)) continue;
            if (info.state == 0x01) ++results.valid_keys;
            if (info.ksn.empty()) continue;
            std::string compact = idtech_hex(info.ksn);
            compact.erase(std::remove(compact.begin(), compact.end(), ' '), compact.end());
            results.ksns.push_back(compact);
        }
    }
    // Kiosk IV firmware may expose its DUKPT KSN through the legacy 81-0A/05
    // command even when 81-0C reports no slots.
    IdtechResponseFrame legacy_ksn_response;
    if (query(transport, 0x81, 0x0A, {0x05}, "KSN legado", legacy_ksn_response)) {
        results.rki_command_responded = true;
        add_ksn_if_new(results, extract_legacy_ksn(legacy_ksn_response.payload));
    }

    std::cout << "  Protocolo: " << transport.mode_name() << "\n";
    std::cout << "  Firmware: " << (results.firmware.empty() ? "indisponivel" : results.firmware) << "\n";
    std::cout << "  Serial: " << (results.serial.empty() ? "indisponivel" : results.serial) << "\n";
    std::cout << "  RKI: " << rki_state_text(results) << "\n";
    if (results.ksns.empty()) {
        std::cout << "  KSN: indisponivel (nenhuma chave DUKPT retornada)\n";
    } else {
        for (const auto& ksn : results.ksns)
            std::cout << "  KSN: " << ksn << " | Ambiente: " << classify_ksn(ksn) << "\n";
    }
    return results;
}

ProbeResults run_probe(HidTransport& transport, const HidCandidate& candidate) {
    ProbeResults results;
    results.serial = candidate.serial;
    // The SDK changelog documents RKI for NEO 2; NEO 3/4 retain the same
    // key-management family. This is capability, not proof that a key is loaded.
    results.rki_profile_supported = candidate.profile &&
                                    !candidate.profile->bootloader &&
                                    candidate.profile->generation >= 2;
    IdtechResponseFrame response;

    if (query(transport, 0x18, 0x01, {}, "Ping", response, false)) {
        std::cout << "  Protocolo: " << response.protocol << " / " << transport.mode_name() << "\n";
    }
    if (query(transport, 0x29, 0x00, {}, "Firmware", response)) {
        results.firmware = idtech_ascii(response.payload);
        std::cout << "  Firmware: " << (results.firmware.empty() ? idtech_hex(response.payload) : results.firmware) << "\n";
    }
    if (query(transport, 0x09, 0x03, {}, "Firmware principal", response)) {
        const std::string main_firmware = extract_df62_payload(response.payload);
        if (!main_firmware.empty() && main_firmware != results.firmware)
            std::cout << "  Firmware principal: " << main_firmware << "\n";
        if (results.firmware.empty()) results.firmware = main_firmware;
    }
    if (query(transport, 0x09, 0x16, {}, "VID/PID interno", response)) {
        uint16_t vid = 0, pid = 0;
        if (parse_idtech_vid_pid(response.payload, vid, pid))
            std::cout << "  VID/PID informado pelo firmware: " << hex16(vid) << ":" << hex16(pid) << "\n";
    }
    if (query(transport, 0x12, 0x01, {}, "Serial", response)) {
        const std::string command_serial = idtech_ascii(response.payload);
        if (!command_serial.empty()) results.serial = command_serial;
        std::cout << "  Serial: " << (results.serial.empty() ? "indisponivel" : results.serial) << "\n";
    }
    if (query(transport, 0x09, 0x20, {}, "Modulos", response)) {
        const auto lines = parse_idtech_module_lines(response.payload);
        if (!lines.empty()) {
            std::cout << "  Modulos:\n";
            for (const auto& line : lines) std::cout << "    - " << line << "\n";
        }
    }
    if (query(transport, 0x29, 0x01, {0x01}, "Produto contactless", response)) {
        const auto blocks = parse_idtech_product_blocks(response.payload);
        if (!blocks.empty()) {
            std::cout << "  Informacoes do produto:\n";
            for (const auto& block : blocks)
                std::cout << "    - tag 0x" << std::hex << std::uppercase << static_cast<int>(block.first)
                          << std::dec << ": " << block.second << "\n";
        }
    }

    if (query(transport, 0x81, 0x0C, {}, "Chaves", response)) {
        results.rki_command_responded = true;
        results.keys = parse_idtech_key_slots(response.payload);
        std::cout << "  Chaves: " << results.keys.size() << " slot(s)\n";
        const size_t limit = std::min<size_t>(results.keys.size(), 32);
        for (size_t i = 0; i < limit; ++i) {
            const auto& key = results.keys[i];
            std::cout << "    - " << idtech_key_name(key.index) << ", slot 0x" << hex16(key.slot);
            const std::vector<uint8_t> request = {
                key.index,
                static_cast<uint8_t>(key.slot >> 8),
                static_cast<uint8_t>(key.slot & 0xFF),
            };
            IdtechResponseFrame ksn_response;
            if (query(transport, 0x81, 0x0B, request, "KSN", ksn_response)) {
                IdtechKsnInfo info;
                if (parse_idtech_ksn_extended(ksn_response.payload, info)) {
                    std::cout << ", estado " << idtech_key_state_name(info.state);
                    if (info.state == 0x01) ++results.valid_keys;
                    if (!info.ksn.empty()) {
                        const std::string ksn = idtech_hex(info.ksn);
                        std::string compact = ksn;
                        compact.erase(std::remove(compact.begin(), compact.end(), ' '), compact.end());
                        results.ksns.push_back(compact);
                        std::cout << ", KSN " << compact << ", ambiente " << classify_ksn(compact);
                    }
                }
            }
            std::cout << "\n";
        }
    }

    IdtechResponseFrame legacy_ksn_response;
    if (query(transport, 0x81, 0x0A, {0x05}, "KSN legado", legacy_ksn_response)) {
        results.rki_command_responded = true;
        const std::string legacy_ksn = extract_legacy_ksn(legacy_ksn_response.payload);
        if (!legacy_ksn.empty()) {
            add_ksn_if_new(results, legacy_ksn);
            std::cout << "  KSN legado: " << legacy_ksn
                      << " | Ambiente: " << classify_ksn(legacy_ksn) << "\n";
        }
    }

    if (query(transport, 0x81, 0x0E, {}, "Certificados", response)) {
        results.rki_command_responded = true;
        IdtechCertificateInfo info;
        if (parse_idtech_certificate_info(response.payload, info)) {
            std::cout << "  Certificados: " << info.certificate_ids.size();
            if (!info.serial.empty()) std::cout << " (serial " << info.serial << ")";
            std::cout << "\n";
            for (uint8_t id : info.certificate_ids) std::cout << "    - " << idtech_certificate_name(id) << "\n";
        }
    }

    const int generation = candidate.profile ? candidate.profile->generation : 0;
    if (generation >= 3 && query(transport, 0x32, 0x03, {}, "Estado NEO 3", response)) {
        bool activated = false, locked = false;
        if (parse_idtech_device_status(response.payload, activated, locked))
            std::cout << "  Estado NEO 3: " << (activated ? "ativada" : "nao ativada")
                      << ", " << (locked ? "bloqueada" : "desbloqueada") << "\n";
    }
    if (candidate.profile && candidate.profile->kiosk_v &&
        query(transport, 0x77, 0x82, {}, "Nome Bluetooth", response)) {
        std::cout << "  Bluetooth: " << idtech_ascii(response.payload) << "\n";
    }
    return results;
}

void print_profiles() {
    std::cout << "Perfis USB HID conhecidos (SDK Universal ID TECH):\n";
    for (const auto& profile : idtech_device_profiles()) {
        std::cout << "  " << hex16(profile.vid) << ':' << hex16(profile.pid) << "  " << profile.product
                  << "  [" << idtech_generation_name(profile.generation) << ']';
        if (profile.bootloader) std::cout << " bootloader";
        std::cout << "\n";
    }
}

void print_candidate(const HidCandidate& device, size_t index) {
    std::cout << '[' << index << "] " << hex16(device.vid) << ':' << hex16(device.pid) << "  ";
    if (device.profile) std::cout << device.profile->product;
    else if (!device.product.empty()) std::cout << device.product;
    else std::cout << "Dispositivo ID TECH";
    if (device.usage_page || device.usage)
        std::cout << "  usage " << hex16(device.usage_page) << ':' << hex16(device.usage);
    std::cout << "\n";
}

} // namespace

int main(int argc, char** argv) {
    std::cout << "KioskLens - Diagnostico para leitoras ID TECH NEO/Kiosk\n";
    bool list_only = false;
    bool profiles_only = false;
    OutputMode output_mode = OutputMode::summary;
    uint16_t requested_vid = 0, requested_pid = 0;
    try {
        if (argc == 2 && std::string(argv[1]) == "--list") list_only = true;
        else if (argc == 2 && std::string(argv[1]) == "--profiles") profiles_only = true;
        else {
            int first_device_argument = 1;
            if (argc >= 2 && std::string(argv[1]) == "--full") {
                output_mode = OutputMode::full;
                first_device_argument = 2;
            } else if (argc >= 2 && std::string(argv[1]) == "--summary") {
                output_mode = OutputMode::summary;
                first_device_argument = 2;
            }
            if (argc - first_device_argument == 2) {
                requested_vid = static_cast<uint16_t>(std::stoul(argv[first_device_argument], nullptr, 16));
                requested_pid = static_cast<uint16_t>(std::stoul(argv[first_device_argument + 1], nullptr, 16));
            } else if (argc != first_device_argument) {
                std::cerr << "Uso: " << argv[0]
                          << " [--summary|--full] [VID PID]\n"
                          << "     " << argv[0] << " --list\n"
                          << "     " << argv[0] << " --profiles\n";
                return 1;
            }
        }
    } catch (const std::exception&) {
        std::cerr << "VID/PID invalidos; informe em hexadecimal (ex.: 0ACD 4690).\n";
        return 1;
    }

    if (profiles_only) { print_profiles(); return 0; }
    if (hid_init() != 0) { std::cerr << "Falha ao inicializar HIDAPI.\n"; return 2; }
    auto candidates = enumerate_candidates();
    if (requested_vid || requested_pid) {
        candidates.erase(std::remove_if(candidates.begin(), candidates.end(), [&](const HidCandidate& item) {
            return item.vid != requested_vid || item.pid != requested_pid;
        }), candidates.end());
    }
    if (candidates.empty()) {
        std::cerr << "Nenhuma leitora ID TECH HID compativel encontrada.\n";
        hid_exit();
        return 3;
    }
    if (list_only) {
        for (size_t i = 0; i < candidates.size(); ++i) print_candidate(candidates[i], i + 1);
        hid_exit();
        return 0;
    }

    int failures = 0;
    for (size_t i = 0; i < candidates.size(); ++i) {
        std::cout << "\n";
        print_candidate(candidates[i], i + 1);
        if (candidates[i].profile) {
            std::cout << "  Familia: " << candidates[i].profile->name
                      << " / " << idtech_generation_name(candidates[i].profile->generation) << "\n";
            std::cout << "  Suporte RKI (catalogo SDK): "
                      << ((!candidates[i].profile->bootloader && candidates[i].profile->generation >= 2)
                              ? "SIM" : "INDETERMINADO") << "\n";
            if (candidates[i].profile->bootloader) {
                std::cout << "  Modo de atualizacao de firmware; diagnostico ignorado.\n";
                continue;
            }
        }
        hid_device* device = hid_open_path(candidates[i].path.c_str());
        if (!device) { std::cout << "  Nao foi possivel abrir a interface HID.\n"; ++failures; continue; }
        HidTransport transport(device);
        if (output_mode == OutputMode::summary) {
            run_summary(transport, candidates[i]);
            hid_close(device);
            continue;
        }
        const ProbeResults result = run_probe(transport, candidates[i]);
        std::cout << "  Resumo: firmware " << (result.firmware.empty() ? "desconhecido" : result.firmware)
                  << ", serial " << (result.serial.empty() ? "desconhecido" : result.serial)
                  << "\n";
        std::cout << "  RKI: " << rki_state_text(result) << "\n";
        hid_close(device);
    }
    hid_exit();
    return failures ? 4 : 0;
}
