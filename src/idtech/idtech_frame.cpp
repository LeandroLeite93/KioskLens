#include "idtech_frame.h"

#include "idtech_crc.h"

#include <algorithm>
#include <array>
#include <cctype>
#include <iomanip>
#include <sstream>

namespace {

constexpr size_t kHeaderSize = 10;
constexpr size_t kFixedFrameSize = 14;
constexpr size_t kCrcSize = 2;
constexpr size_t kMaximumEncodedFrameSize = 1516;

const std::array<std::array<uint8_t, kHeaderSize>, 3> kHeaders = {{
    {{'V','i','V','O','t','e','c','h','2',0}},
    {{'V','i','V','O','p','a','y','V','2',0}},
    {{'V','i','V','O','p','a','y','V','3',0}},
}};

const std::array<uint8_t, kHeaderSize>* find_header(const uint8_t* data, size_t size) {
    if (!data || size < kHeaderSize) return nullptr;
    for (const auto& header : kHeaders) {
        if (std::equal(header.begin(), header.end(), data)) return &header;
    }
    return nullptr;
}

std::string protocol_name(const std::array<uint8_t, kHeaderSize>& header) {
    return std::string(reinterpret_cast<const char*>(header.data()), kHeaderSize - 1);
}

} // namespace

std::vector<uint8_t> build_idtech_command(
    uint8_t command,
    uint8_t subcommand,
    const std::vector<uint8_t>& data) {
    if (data.size() > 0xFFFF) return {};
    std::vector<uint8_t> body;
    body.reserve(4 + data.size());
    body.push_back(command);
    body.push_back(subcommand);
    body.push_back(static_cast<uint8_t>((data.size() >> 8) & 0xFF));
    body.push_back(static_cast<uint8_t>(data.size() & 0xFF));
    body.insert(body.end(), data.begin(), data.end());
    return build_idtech_frame(body);
}

size_t idtech_expected_frame_size(const uint8_t* data, size_t size) {
    if (size < kFixedFrameSize || !find_header(data, size)) return 0;
    const size_t payload_size = (static_cast<size_t>(data[12]) << 8) | data[13];
    const size_t total = kFixedFrameSize + payload_size + kCrcSize;
    return total <= kMaximumEncodedFrameSize ? total : 0;
}

size_t idtech_expected_frame_size(const std::vector<uint8_t>& data) {
    return idtech_expected_frame_size(data.data(), data.size());
}

bool parse_idtech_response(
    const std::vector<uint8_t>& encoded,
    uint8_t expected_command,
    IdtechResponseFrame& response,
    std::string& error) {
    response = {};
    error.clear();

    const auto* header = find_header(encoded.data(), encoded.size());
    if (!header) {
        error = "cabecalho ID TECH ausente ou invalido";
        return false;
    }

    const size_t total = idtech_expected_frame_size(encoded);
    if (total == 0) {
        error = "comprimento de frame invalido";
        return false;
    }
    if (encoded.size() < total) {
        error = "frame truncado: esperado " + std::to_string(total) +
                ", recebido " + std::to_string(encoded.size());
        return false;
    }
    if (encoded[10] != expected_command) {
        std::ostringstream out;
        out << "resposta para comando 0x" << std::hex << std::uppercase
            << static_cast<int>(encoded[10]) << ", esperado 0x"
            << static_cast<int>(expected_command);
        error = out.str();
        return false;
    }

    const uint16_t calculated = idtech_crc16_ccitt(encoded.data(), total - kCrcSize);
    // Device responses serialize CRC as MSB,LSB. Host commands use LSB,MSB.
    const uint16_t received =
        (static_cast<uint16_t>(encoded[total - 2]) << 8) | encoded[total - 1];
    if (calculated != received) {
        std::ostringstream out;
        out << "CRC de resposta invalido: calculado 0x" << std::hex
            << std::uppercase << std::setw(4) << std::setfill('0') << calculated
            << ", recebido 0x" << std::setw(4) << received;
        error = out.str();
        return false;
    }

    const size_t payload_size = (static_cast<size_t>(encoded[12]) << 8) | encoded[13];
    response.protocol = protocol_name(*header);
    response.command = encoded[10];
    response.status = encoded[11];
    response.payload.assign(encoded.begin() + 14, encoded.begin() + 14 + payload_size);
    response.encoded_size = total;
    return true;
}

std::string idtech_status_description(uint8_t status) {
    switch (status) {
        case 0x00: return "OK";
        case 0x01: return "cabecalho incorreto";
        case 0x02: return "comando desconhecido";
        case 0x03: return "subcomando desconhecido";
        case 0x04: return "CRC invalido";
        case 0x05: return "parametro incorreto";
        case 0x06: return "parametro nao suportado";
        case 0x07: return "dados malformados";
        case 0x08: return "timeout";
        case 0x0A: return "falha/NACK";
        case 0x0B: return "comando nao permitido";
        case 0x0C: return "subcomando nao permitido";
        case 0x0D: return "buffer excedido";
        case 0x0E: return "evento de interface";
        case 0x10: return "firmware precisa ser limpo";
        case 0x11: return "tipo de comunicacao nao suportado";
        case 0x12: return "interface segura indisponivel";
        case 0x13: return "campo de dados nao e multiplo de 8";
        case 0x14: return "padding 0x80 ausente";
        case 0x15: return "tipo de chave invalido";
        case 0x16: return "nao foi possivel recuperar chave do SAM";
        case 0x17: return "problema no hash";
        case 0x18: return "nao foi possivel armazenar chave no SAM";
        case 0x19: return "frame grande demais";
        case 0x1A: return "autenticacao requer reinicializacao da comunicacao segura";
        case 0x1B: return "EEPROM possivelmente nao inicializada";
        case 0x1C: return "erro ao codificar APDU";
        case 0x1D: return "tamper detectado";
        case 0x1E: return "cartao nao removido";
        case 0x20: return "indice nao suportado/erro SAM";
        case 0x23: return "requer autorizacao online";
        case 0x60: return "dados inexistentes";
        default: {
            std::ostringstream out;
            out << "status 0x" << std::hex << std::uppercase
                << std::setw(2) << std::setfill('0') << static_cast<int>(status);
            return out.str();
        }
    }
}

std::string idtech_hex(const std::vector<uint8_t>& data) {
    std::ostringstream out;
    for (size_t i = 0; i < data.size(); ++i) {
        if (i) out << ' ';
        out << std::hex << std::uppercase << std::setw(2) << std::setfill('0')
            << static_cast<int>(data[i]);
    }
    return out.str();
}

std::string idtech_ascii(const std::vector<uint8_t>& data, bool trim_padding) {
    std::string text;
    text.reserve(data.size());
    for (uint8_t byte : data) {
        if (byte == 0 && trim_padding) break;
        if (std::isprint(static_cast<unsigned char>(byte)) ||
            std::isspace(static_cast<unsigned char>(byte))) {
            text.push_back(static_cast<char>(byte));
        }
    }
    if (trim_padding) {
        while (!text.empty() &&
               (text.back() == '\0' || std::isspace(static_cast<unsigned char>(text.back())))) {
            text.pop_back();
        }
    }
    return text;
}

