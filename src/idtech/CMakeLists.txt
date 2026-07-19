add_library(idtech
    idtech_crc.cpp
    idtech_devices.cpp
    idtech_frame.cpp
    idtech_tlv.cpp
)
target_include_directories(idtech PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})
