cmake_minimum_required(VERSION 3.15)
project(kiosk-lens CXX)

include(CTest)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(PkgConfig REQUIRED)
pkg_check_modules(HIDAPI REQUIRED IMPORTED_TARGET hidapi-libusb)

add_subdirectory(src/idtech)
add_subdirectory(src/probe_hid)
add_subdirectory(src/probe_serial)

if(BUILD_TESTING)
    add_subdirectory(tests)
endif()
