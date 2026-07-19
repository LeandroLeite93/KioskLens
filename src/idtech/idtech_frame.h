#pragma once

#include <cstddef>
#include <cstdint>
#include <string>
#include <vector>

struct IdtechResponseFrame {
    std::string protocol;
    uint8_t command = 0;
    uint8_t status = 0;
    std::vector<uint8_t> payload;
    size_t encoded_size = 0;
};

std::vector<uint8_t> build_idtech_command(
    uint8_t command,
    uint8_t subcommand,
    const std::vector<uint8_t>& data = {});

// Returns zero until a valid 14-byte ID TECH header is available.
size_t idtech_expected_frame_size(const uint8_t* data, size_t size);
size_t idtech_expected_frame_size(const std::vector<uint8_t>& data);

bool parse_idtech_response(
    const std::vector<uint8_t>& encoded,
    uint8_t expected_command,
    IdtechResponseFrame& response,
    std::string& error);

std::string idtech_status_description(uint8_t status);
std::string idtech_hex(const std::vector<uint8_t>& data);
std::string idtech_ascii(const std::vector<uint8_t>& data, bool trim_padding = true);

