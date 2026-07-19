# Utilitário auxiliar para instalações Kiosk IV conectadas via serial.
add_executable(kiosk_lens_serial probe_serial.cpp)
set_target_properties(kiosk_lens_serial PROPERTIES OUTPUT_NAME "kiosk-lens-serial")
target_link_libraries(kiosk_lens_serial PRIVATE idtech)
