#include "idtech_frame.h"
#include "idtech_devices.h"
#include "idtech_tlv.h"

#include <algorithm>
#include <cassert>
#include <cstdint>
#include <string>
#include <vector>

namespace {

void expect_equal(const std::vector<uint8_t>& actual, const std::vector<uint8_t>& expected) {
    assert(actual == expected);
}

} // namespace

int main() {
    const auto* kiosk_v = idtech_find_device(0x0ACD, 0x4690);
    assert(kiosk_v && kiosk_v->kiosk_v && kiosk_v->generation == 3);
    const auto* skyfall = idtech_find_device(0x03F0, 0x06C9);
    assert(skyfall && skyfall->kiosk_v && skyfall->generation == 3);
    const auto* kiosk_iv = idtech_find_device(0x0ACD, 0x4480);
    assert(kiosk_iv && kiosk_iv->name == std::string("Kiosk IV"));

    // Exact command frames published in NEO 2 IDG rev. 130.2.
    expect_equal(build_idtech_command(0x18, 0x01), {
        0x56,0x69,0x56,0x4F,0x74,0x65,0x63,0x68,0x32,0x00,
        0x18,0x01,0x00,0x00,0xB3,0xCD,
    });
    expect_equal(build_idtech_command(0x12, 0x01), {
        0x56,0x69,0x56,0x4F,0x74,0x65,0x63,0x68,0x32,0x00,
        0x12,0x01,0x00,0x00,0x18,0xA5,
    });
    expect_equal(build_idtech_command(0x09, 0x20), {
        0x56,0x69,0x56,0x4F,0x74,0x65,0x63,0x68,0x32,0x00,
        0x09,0x20,0x00,0x00,0x56,0x11,
    });

    IdtechResponseFrame response;
    std::string error;
    const std::vector<uint8_t> ping = {
        0x56,0x69,0x56,0x4F,0x74,0x65,0x63,0x68,0x32,0x00,
        0x18,0x00,0x00,0x00,0xFA,0x83,
    };
    assert(parse_idtech_response(ping, 0x18, response, error));
    assert(response.protocol == "ViVOtech2");
    assert(response.status == 0);
    assert(response.payload.empty());

    const std::vector<uint8_t> vid_pid = {
        0x56,0x69,0x56,0x4F,0x74,0x65,0x63,0x68,0x32,0x00,
        0x09,0x00,0x00,0x04,0x0A,0xCD,0x43,0x11,0x30,0x0F,
    };
    assert(parse_idtech_response(vid_pid, 0x09, response, error));
    uint16_t vid = 0, pid = 0;
    assert(parse_idtech_vid_pid(response.payload, vid, pid));
    assert(vid == 0x0ACD && pid == 0x4311);

    std::vector<uint8_t> bad_crc = ping;
    bad_crc.back() ^= 0x01;
    assert(!parse_idtech_response(bad_crc, 0x18, response, error));
    assert(error.find("CRC") != std::string::npos);

    const auto keys = parse_idtech_key_slots({0x02,0x00,0x00, 0x02,0x01,0x2C});
    assert(keys.size() == 2);
    assert(keys[1].index == 0x02 && keys[1].slot == 300);

    IdtechKsnInfo ksn;
    assert(parse_idtech_ksn_extended(
        {0x01,0x0A,0xFF,0xFF,0xF1,0x60,0x01,0x00,0x00,0x00,0x00,0x01}, ksn));
    assert(ksn.state == 0x01 && ksn.ksn.size() == 10);
    assert(!parse_idtech_ksn_extended({0x01,0x0A,0xFF}, ksn));

    IdtechCertificateInfo certificates;
    assert(parse_idtech_certificate_info(
        {0x04,'A','1','2','3',0x02,0x14,0x18}, certificates));
    assert(certificates.serial == "A123");
    assert(certificates.certificate_ids == std::vector<uint8_t>({0x14,0x18}));

    const auto blocks = parse_idtech_product_blocks({
        0x01,0x04,'T','E','S','T','\r','\n',
        0x02,0x03,'1','.','0','\r','\n',
    });
    assert(blocks.size() == 2);
    assert(blocks[0].first == 0x01 && blocks[0].second == "TEST");
    return 0;
}
