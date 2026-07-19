#pragma once
#include <cstddef>
#include <cstdint>
#include <vector>
uint16_t idtech_crc16_ccitt(const uint8_t *data, size_t len);
std::vector<uint8_t> build_idtech_frame(const std::vector<uint8_t>& payload);
