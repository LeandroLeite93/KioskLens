#include "idtech_crc.h"
#include <cstring>
#include <vector>

uint16_t idtech_crc16_ccitt(const uint8_t *data, size_t len) {
    uint16_t crc = 0xFFFF;
    for (size_t i=0;i<len;i++){
        crc ^= (uint16_t)data[i] << 8;
        for (int b=0;b<8;b++){
            if (crc & 0x8000) crc = (crc << 1) ^ 0x1021;
            else crc <<= 1;
        }
    }
    return crc;
}

static const uint8_t IDTECH_HEADER[] = {
    0x56,0x69,0x56,0x4F,0x74,0x65,0x63,0x68,0x32,0x00
};

std::vector<uint8_t> build_idtech_frame(const std::vector<uint8_t>& payload) {
    std::vector<uint8_t> frame;
    frame.insert(frame.end(), std::begin(IDTECH_HEADER), std::end(IDTECH_HEADER));
    frame.insert(frame.end(), payload.begin(), payload.end());
    uint16_t crc = idtech_crc16_ccitt(frame.data(), frame.size());
    frame.push_back((uint8_t)(crc & 0xFF));
    frame.push_back((uint8_t)((crc >> 8) & 0xFF));
    return frame;
}
