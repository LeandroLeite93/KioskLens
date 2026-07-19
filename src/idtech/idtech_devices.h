#pragma once

#include <cstdint>
#include <string>
#include <vector>

struct IdtechDeviceProfile {
    uint16_t vid;
    uint16_t pid;
    const char* product;
    const char* name;
    int generation;
    bool bootloader;
    bool kiosk_v;
};

const std::vector<IdtechDeviceProfile>& idtech_device_profiles();
const IdtechDeviceProfile* idtech_find_device(uint16_t vid, uint16_t pid);
std::string idtech_generation_name(int generation);

