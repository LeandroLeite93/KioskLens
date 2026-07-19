#include "../idtech/idtech_frame.h"
#include "../idtech/idtech_tlv.h"

#include <fcntl.h>
#include <termios.h>
#include <unistd.h>

#include <algorithm>
#include <chrono>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <iostream>
#include <string>
#include <vector>

namespace {

int open_serial(const char* path, speed_t baud) {
    const int fd = open(path, O_RDWR | O_NOCTTY | O_SYNC);
    if (fd < 0) { perror("open"); return -1; }
    termios tty{};
    if (tcgetattr(fd, &tty) != 0) { perror("tcgetattr"); close(fd); return -1; }
    cfmakeraw(&tty);
    cfsetospeed(&tty, baud);
    cfsetispeed(&tty, baud);
    tty.c_cflag = (tty.c_cflag & ~CSIZE) | CS8;
    tty.c_cflag |= CLOCAL | CREAD;
    tty.c_cflag &= ~PARENB;
    tty.c_cflag &= ~CSTOPB;
    tty.c_cc[VMIN] = 0;
    tty.c_cc[VTIME] = 2;
    if (tcsetattr(fd, TCSANOW, &tty) != 0) { perror("tcsetattr"); close(fd); return -1; }
    return fd;
}

bool write_all(int fd, const std::vector<uint8_t>& bytes) {
    size_t offset = 0;
    while (offset < bytes.size()) {
        const ssize_t written = write(fd, bytes.data() + offset, bytes.size() - offset);
        if (written <= 0) return false;
        offset += static_cast<size_t>(written);
    }
    return true;
}

bool exchange(int fd, uint8_t command, uint8_t subcommand,
              const std::vector<uint8_t>& data, IdtechResponseFrame& response,
              std::string& error) {
    const auto request = build_idtech_command(command, subcommand, data);
    if (request.empty()) { error = "comando grande demais"; return false; }
    tcflush(fd, TCIFLUSH);
    if (!write_all(fd, request)) { error = "falha ao escrever na serial"; return false; }

    std::vector<uint8_t> encoded;
    const auto deadline = std::chrono::steady_clock::now() + std::chrono::milliseconds(1800);
    while (std::chrono::steady_clock::now() < deadline) {
        uint8_t byte = 0;
        const ssize_t count = read(fd, &byte, 1);
        if (count == 1) {
            encoded.push_back(byte);
            if (encoded.size() > 1516) { error = "resposta grande demais"; return false; }
            const size_t expected = idtech_expected_frame_size(encoded);
            if (expected && encoded.size() >= expected) {
                encoded.resize(expected);
                return parse_idtech_response(encoded, command, response, error);
            }
        }
    }
    error = "timeout aguardando resposta serial";
    return false;
}

std::string extract_df62_payload(const std::vector<uint8_t>& payload) {
    for (size_t i = 0; i + 3 <= payload.size(); ++i) {
        if (payload[i] != 0xDF || payload[i + 1] != 0x62) continue;
        const size_t length = payload[i + 2];
        if (i + 3 + length <= payload.size()) {
            return idtech_ascii(std::vector<uint8_t>(payload.begin() + i + 3,
                                                     payload.begin() + i + 3 + length));
        }
    }
    return {};
}

void print_query(int fd, uint8_t command, uint8_t subcommand,
                 const std::string& label, const std::vector<uint8_t>& data = {}) {
    IdtechResponseFrame response;
    std::string error;
    if (!exchange(fd, command, subcommand, data, response, error)) {
        std::cout << label << ": " << error << "\n";
        return;
    }
    if (response.status != 0) {
        std::cout << label << ": " << idtech_status_description(response.status) << "\n";
        return;
    }
    if (command == 0x09 && subcommand == 0x03) {
        const std::string firmware = extract_df62_payload(response.payload);
        std::cout << label << ": " << (firmware.empty() ? idtech_hex(response.payload) : firmware) << "\n";
    } else if (command == 0x81 && subcommand == 0x0C) {
        const auto keys = parse_idtech_key_slots(response.payload);
        std::cout << label << ": " << keys.size() << " slot(s)\n";
        for (const auto& key : keys)
            std::cout << "  - " << idtech_key_name(key.index) << ", slot 0x"
                      << std::hex << std::uppercase << key.slot << std::dec << "\n";
    } else if (command == 0x81 && subcommand == 0x0E) {
        IdtechCertificateInfo info;
        if (parse_idtech_certificate_info(response.payload, info)) {
            std::cout << label << ": " << info.certificate_ids.size() << " certificado(s)\n";
            for (uint8_t id : info.certificate_ids)
                std::cout << "  - " << idtech_certificate_name(id) << "\n";
        } else {
            std::cout << label << ": payload " << idtech_hex(response.payload) << "\n";
        }
    } else if (command == 0x09 && subcommand == 0x20) {
        std::cout << label << ":\n";
        for (const auto& line : parse_idtech_module_lines(response.payload))
            std::cout << "  - " << line << "\n";
    } else {
        std::cout << label << ": " << idtech_ascii(response.payload) << "\n";
        if (response.payload.empty()) std::cout << "  payload: " << idtech_hex(response.payload) << "\n";
    }
}

} // namespace

int main(int argc, char** argv) {
    std::cout << "KioskLens Serial - Diagnostico para leitoras ID TECH NEO/Kiosk\n";
    if (argc < 2 || argc > 3) {
        std::cerr << "Uso: " << argv[0] << " /dev/ttyUSB0 [baud]\n";
        return 1;
    }
    speed_t baud = B115200;
    if (argc == 3 && std::string(argv[2]) != "115200") {
        std::cerr << "Somente 115200 baud e suportado pelo perfil documentado.\n";
        return 1;
    }
    const int fd = open_serial(argv[1], baud);
    if (fd < 0) return 2;

    print_query(fd, 0x18, 0x01, "Ping");
    print_query(fd, 0x29, 0x00, "Firmware");
    print_query(fd, 0x09, 0x03, "Firmware principal (DF62)");
    print_query(fd, 0x12, 0x01, "Serial");
    print_query(fd, 0x09, 0x20, "Modulos");
    print_query(fd, 0x81, 0x0C, "Chaves");
    print_query(fd, 0x81, 0x0E, "Certificados");

    close(fd);
    return 0;
}
