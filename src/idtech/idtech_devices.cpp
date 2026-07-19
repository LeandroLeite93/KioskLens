#include "idtech_devices.h"

const std::vector<IdtechDeviceProfile>& idtech_device_profiles() {
    // Source: ID TECH Universal SDK 1.0.35.044 NEO2_Devices.xml.
    // Kiosk IV is retained from the original KioskLens deployment profile.
    static const std::vector<IdtechDeviceProfile> profiles = {
        {0x0ACD, 0x4480, "Kiosk IV", "Kiosk IV", 2, false, false},
        {0x0ACD, 0x4311, "VP3600", "VP3600", 2, false, false},
        {0x0ACD, 0x4451, "VP5300 NSRED", "VP5300", 2, false, false},
        {0x0ACD, 0x4450, "VP5300", "VP5300", 2, false, false},
        {0x0ACD, 0x4440, "VP6300", "VP6300", 2, false, false},
        {0x0ACD, 0x4441, "VP6300", "VP6300", 2, false, false},
        {0x0ACD, 0x4442, "VP6300", "VP6300", 2, false, false},
        {0x0ACD, 0x4443, "VP6300", "VP6300", 2, false, false},
        {0x0ACD, 0x4470, "Firmware Update", "FW_UPDATE", 2, true, false},
        {0x0ACD, 0x4650, "VP3350", "VP3350", 3, false, false},
        {0x0ACD, 0x4651, "VP3350 NSRED", "VP3350 NSRED", 3, false, false},
        {0x0ACD, 0x4740, "AP3880P USB HID", "AP3880P", 4, false, false},
        {0x0ACD, 0x4471, "NEOII MSD", "NEOII MSD", 2, false, false},
        {0x0ACD, 0x4472, "VP5200", "VP5200", 2, false, false},
        {0x0ACD, 0x4490, "VP3310", "VP3310", 2, false, false},
        {0x0ACD, 0x4500, "VP6800", "VP6800", 2, false, false},
        {0x0ACD, 0x4501, "VP6800", "VP6800", 2, false, false},
        {0x0ACD, 0x4690, "Kiosk V SRED (VP6100)", "Kiosk V", 3, false, true},
        {0x0ACD, 0x4691, "Kiosk V Non-SRED (VP6100S)", "Kiosk V", 3, false, true},
        {0x03F0, 0x06C9, "Kiosk V Skyfall", "Kiosk V", 3, false, true},
        {0x0ACD, 0x4610, "VP5300M", "VP5300M", 2, false, false},
        {0x0ACD, 0x4510, "VP3320 SCRP", "VP3320 SCRP", 2, false, false},
        {0x0ACD, 0x4511, "VP3320 SRED", "VP3320 SRED", 2, false, false},
        {0x0ACD, 0x4620, "VP6810", "VP6810", 2, false, false},
        {0x0ACD, 0x4630, "VP6820", "VP6820", 2, false, false},
        {0x0ACD, 0x4670, "VP6825", "VP6825", 3, false, false},
        {0x0ACD, 0x4680, "VP8810 (WhiteSand)", "WhiteSand", 3, false, false},
        {0x0ACD, 0x4700, "VP7200", "VP7200", 3, false, false},
        {0x0ACD, 0x4710, "AP6800", "AP6800", 3, false, false},
        {0x0ACD, 0x4720, "VP8810P", "VP8810P", 3, false, false},
    };
    return profiles;
}

const IdtechDeviceProfile* idtech_find_device(uint16_t vid, uint16_t pid) {
    for (const auto& profile : idtech_device_profiles()) {
        if (profile.vid == vid && profile.pid == pid) return &profile;
    }
    return nullptr;
}

std::string idtech_generation_name(int generation) {
    if (generation <= 0) return "desconhecida";
    return "NEO " + std::to_string(generation);
}

