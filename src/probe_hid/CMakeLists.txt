find_package(PkgConfig REQUIRED)
# preferir explicitamente o backend libusb
pkg_check_modules(HIDAPI REQUIRED hidapi-libusb)
add_executable(kiosk_lens probe_hid.cpp)
set_target_properties(kiosk_lens PROPERTIES OUTPUT_NAME "kiosk-lens")
target_include_directories(kiosk_lens PRIVATE ../idtech ${HIDAPI_INCLUDE_DIRS})
target_link_libraries(kiosk_lens PRIVATE idtech ${HIDAPI_LIBRARIES})
