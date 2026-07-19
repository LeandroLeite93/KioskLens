# Optional CMake module placeholder for finding hidapi
find_package(PkgConfig QUIET)
pkg_check_modules(HIDAPI hidapi-hidraw hidapi-libusb QUIET)
if (HIDAPI_FOUND)
  set(HIDAPI_LIBRARIES ${HIDAPI_LIBRARIES})
  set(HIDAPI_INCLUDE_DIRS ${HIDAPI_INCLUDE_DIRS})
  set(HIDAPI_FOUND TRUE)
endif()
