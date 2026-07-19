# Protocol notes

The implementation is based on the supplied ID TECH documents:

- `NEO 2 IDG_Rev 130.2.pdf`: Protocol 2 frames, CRC, USB HID report transport, serial settings, commands and response layouts;
- `80185501-001 Kiosk V (USB-C) User Manual.pdf`: USB-C HID default mode, Bluetooth BLE 5.0 pairing and Kiosk V behavior;
- `SDK/CHANGELOG.md` and `NEO2_Devices.xml`: reader generations, VID/PID catalog and Kiosk V Skyfall addition.

Important wire details:

- Protocol 2 header is normally `ViVOtech2\0`; responses from some products may use `ViVOpayV2\0` or `ViVOpayV3\0` and are accepted by the parser.
- The command CRC is CRC-16/CCITT initialized to `0xFFFF`, serialized LSB then MSB. Device response CRC is serialized MSB then LSB.
- USB HID reports are exactly 64 bytes: report ID plus 63 payload bytes. IDs 1, 2, 3 and 4 mean single, first, continuation and final report respectively.
- The maximum Protocol 2 command/response is 1500 payload-frame bytes; the encoded frame parser accepts the corresponding 1516-byte envelope.
- Serial is 115200 8N1 with no flow control for the documented profile.

Read-only commands used by KioskLens:

| Command | Purpose |
| --- | --- |
| `18-01` | ping |
| `29-00` | full firmware version |
| `09-03` | main firmware, TLV `DF62` |
| `09-16` | device VID/PID |
| `12-01` | serial number |
| `09-20` | module versions |
| `29-01` | product module blocks |
| `81-0C` | key name index + slot list |
| `81-0B` | key state and extended KSN for a slot |
| `81-0A` with `05` | legacy Kiosk IV DUKPT KSN lookup |
| `81-0E` | certificate serial and certificate IDs |
| `32-03` | NEO 3 activated/locked status |
| `77-82` | Bluetooth name |

`81-0B` KSN values are printed only as identifiers. Key material and sensitive transaction data are never requested or displayed. Commands that mutate keys, firmware, configuration, Bluetooth parameters, transactions or device state are intentionally absent.

The default HID command-line mode is the concise summary (`--summary`), showing firmware, serial, RKI state and KSN/environment. Use `--full` for modules, product blocks, certificates, Bluetooth and other diagnostic details. `Suporte RKI` describes catalog capability; `RKI: SIM` is emitted only after a valid DUKPT key/KSN is confirmed by `81-0B` or the Kiosk IV legacy `81-0A/05` path.
