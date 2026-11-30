<!--
SPDX-License-Identifier: EUPL-1.2
Copyright (c) 2026 Chura IT Consultancy (Kustgloed)
-->

# Upstream notice

Kustgloed firmware is based on WLED. Upstream copyright is held by
Christian Schwinne and individual WLED contributors, as recorded in the
[upstream licence](LICENSE).

The base is upstream **development snapshot 17.0.0-devV5**. It precedes an
upstream release and is pinned to commit
[`3cdb5108b924ec26dec81d2c92962b70b185bd01`](https://github.com/wled/WLED/commit/3cdb5108b924ec26dec81d2c92962b70b185bd01).

See the [upstream contributors](https://github.com/wled/WLED/graphs/contributors),
[upstream dependencies](https://github.com/wled/WLED/blob/3cdb5108b924ec26dec81d2c92962b70b185bd01/platformio.ini),
and [third-party notices](docs/THIRD-PARTY.md).

This project is independent and has no affiliation with the WLED project.

## Kustgloed firmware

Kustgloed firmware. Modifications copyright (c) 2026 Chura IT Consultancy
(Kustgloed). Licensed under the [EUPL v1.2](LICENSE). [CHANGES.md](CHANGES.md)
lists the modifications.

## Third-party components

`tools/check-notice.py` compares this table with the PlatformIO pins and the
vendored folders.

- **Builds** names the environments that use a component.
- `all` means that the source is part of the source tree. It does not state
  that every build links it.
- A source ending in a path names the copy in this repository.
- A source ending in `(platform)` names a part of the board packages or
  toolchain. The ESP-IDF component rows come from the linker map of
  `kite_c3`. Other builds were not examined.
- `UNVERIFIED` marks a revision or licence without a confirmed primary source.

The `kite_c3` build does not link SparkFun DMX, ESPDMX, Espalexa, the
DS1307RTC part of Time, NeoESP32RmtHI or the ESP8266 waveform code. It also
leaves out omggif, PixelArtConverter and PixelMagicTool. It links Timezone and
ESPAsyncE131.

Notes on single rows:

- The file headers of ESPAsyncWebServerWLED state LGPL-2.1-or-later. Its
  library metadata states LGPL-3.0.
- The source headers of AsyncTCP and NeoPixelBus state LGPL-3.0-or-later. The
  AsyncTCP library metadata states LGPL-3.0. The NeoPixelBus library metadata
  names no licence, and its `COPYING` file holds LGPL version 3.
- IRremoteESP8266 ships the LGPL 2.1 text. Its files state no "or later"
  option, so the table says LGPL-2.1-only.
- Arduino-ESP32 has component-specific terms. For example, its BLE library
  carries Apache-2.0 and its libb64 code a public domain dedication.
- The ESP-IDF version for `esp32dev` comes from `platformio.ini` and the
  manifest of platform 2026.05.50. The prebuilt libraries in the Tasmota
  Arduino package were not checked against that version.
- The linker map of `kite_c3` also references protobuf-c and the Bluetooth
  controller libraries `btdm_app` and `btbb`. None of their code is linked
  into the image.

<!-- components:start -->
| Component | Version | Licence | Source | Builds |
| --- | --- | --- | --- | --- |
| AsyncTCP | 3.4.10 | LGPL-3.0-or-later | https://github.com/ESP32Async/AsyncTCP | kite_c3, kite_s3, esp32dev |
| ESPAsyncWebServerWLED | ac44e32abf2a69ae650412fb6bc193c59ccac38a | LGPL-2.1-or-later | https://github.com/Aircoookie/ESPAsyncWebServer | kite_c3, kite_s3, esp32dev |
| NeoPixelBus | 76afe832f74b0738a3fa1bba0caf389ade9e7693 | LGPL-3.0-or-later | https://github.com/Makuna/NeoPixelBus | kite_c3, kite_s3, esp32dev |
| AnimatedGIF | ^1.4.7 | Apache-2.0 | https://github.com/bitbank2/AnimatedGIF | kite_s3, esp32dev |
| GifDecoder | bc3af189b6b1e06946569f6b4287f0b79a860f8e | MIT | https://github.com/Aircoookie/GifDecoder | kite_s3, esp32dev |
| esp_dmx | ed12a2909960c92d7f144d368564e2473bd38c63 | MIT | https://github.com/netmindz/esp_dmx | kite_s3, esp32dev |
| IRremoteESP8266 | 2.9.0 | LGPL-2.1-only | https://github.com/crankyoldgit/IRremoteESP8266 | kite_s3, esp32dev |
| AsyncMqttClient | 0.9.0 | MIT | https://github.com/marvinroger/async-mqtt-client | kite_s3, esp32dev |
| ArduinoJson | 6.18.1 | MIT | https://github.com/bblanchon/ArduinoJson (wled00/src/dependencies/json) | all |
| AsyncJson | UNVERIFIED | UNVERIFIED | https://github.com/baggior/ESPAsyncWebServer (wled00/src/dependencies/json) | all |
| ESPAsyncE131 | UNVERIFIED | LicenseRef-ESPAsyncE131 | https://github.com/forkineye/ESPAsyncE131 (wled00/src/dependencies/e131) | all |
| SparkFun DMX | UNVERIFIED | MIT | https://github.com/sparkfun/SparkFunDMX (wled00/src/dependencies/dmx) | all |
| ESPDMX | UNVERIFIED | GPL-3.0-or-later | https://github.com/Rickgg/ESP-Dmx (wled00/src/dependencies/dmx) | all |
| Espalexa | 2.7.1 | MIT | https://github.com/Aircoookie/Espalexa (wled00/src/dependencies/espalexa) | all |
| FastLED subset | 3.6.0 | MIT | https://github.com/FastLED/FastLED (wled00/src/dependencies/fastled_slim) | all |
| WS2812FX | UNVERIFIED | MIT | https://github.com/kitesurfer1404/WS2812FX (wled00/src/dependencies/ws2812fx) | all |
| Toki | UNVERIFIED | MIT | https://github.com/wled/WLED/tree/3cdb5108b924ec26dec81d2c92962b70b185bd01/wled00/src/dependencies/toki (wled00/src/dependencies/toki) | all |
| Time | 1.5 | LGPL-2.1-or-later | https://github.com/PaulStoffregen/Time (wled00/src/dependencies/time) | all |
| Timezone | 1.0 | CC-BY-SA-3.0 | https://github.com/JChristensen/Timezone (wled00/src/dependencies/timezone) | all |
| Network | UNVERIFIED | UNVERIFIED | https://github.com/wled/WLED/tree/3cdb5108b924ec26dec81d2c92962b70b185bd01/wled00/src/dependencies/network (wled00/src/dependencies/network) | all |
| ESP8266 waveform | 7e0d20e2b9034994f573a236364e0aef17fd66de | LGPL-2.1-or-later | https://github.com/esp8266/Arduino (lib/ESP8266PWM) | all |
| NeoESP32RmtHI | UNVERIFIED | LGPL-3.0-or-later | https://github.com/Makuna/NeoPixelBus (lib/NeoESP32RmtHI) | all |
| nanopb | 0.4.9.1 | Zlib | https://github.com/nanopb/nanopb (usermods/kite_wind/nanopb) | all |
| iro.js | 5.5.2 | MPL-2.0 | https://github.com/jaames/iro.js (wled00/data/iro.js) | all |
| rangetouch | 2.0.1 | MIT | https://github.com/sampotts/rangetouch (wled00/data/rangetouch.js) | all |
| omggif | UNVERIFIED | MIT | https://github.com/deanm/omggif (wled00/data/pixelforge/omggif.js) | all |
| PixelArtConverter | 1.0.8 | UNVERIFIED | https://github.com/werkstrom/WLED-PixelArtConverter (wled00/data/pixart) | all |
| PixelMagicTool | UNVERIFIED | UNVERIFIED | https://github.com/ajotanc/PixelMagicTool (wled00/data/pxmagic) | all |
| wled122 icon font | 1.7 | UNVERIFIED | https://github.com/wled/WLED/tree/3cdb5108b924ec26dec81d2c92962b70b185bd01/wled00/data/icons-ui (wled00/data/icons-ui) | all |
| arduino-esp32 | 3.3.9 | LGPL-2.1-or-later | https://github.com/espressif/arduino-esp32/tree/3.3.9 (platform) | kite_c3, kite_s3 |
| arduino-esp32 | 3.3.8.260506 | LGPL-2.1-or-later | https://github.com/tasmota/arduino-esp32/tree/v3.3.8.260506 (platform) | esp32dev |
| ESP-IDF | 5.5.4+sha.735507283d | Apache-2.0 | https://github.com/espressif/esp-idf/tree/735507283d (platform) | kite_c3, kite_s3 |
| ESP-IDF | 5.5.4.260407 | Apache-2.0 | https://github.com/tasmota/esp-idf/tree/v5.5.4.260407 (platform) | esp32dev |
| Mbed TLS | 3.6.5 | Apache-2.0 OR GPL-2.0-or-later | https://github.com/espressif/mbedtls/tree/ffb280bb63c78bfec1e1ab55040671768c85c923 (platform) | kite_c3 |
| lwIP | 2.2.0 | BSD-3-Clause | https://github.com/espressif/esp-lwip/tree/fd432e4ee2cfb7f7f1c7eb7227e0173412e7b84e (platform) | kite_c3 |
| FreeRTOS Kernel | 10.5.1 | MIT | https://github.com/espressif/esp-idf/tree/735507283d/components/freertos/FreeRTOS-Kernel (platform) | kite_c3 |
| wpa_supplicant | 5.5.4+sha.735507283d | BSD-3-Clause | https://github.com/espressif/esp-idf/tree/735507283d/components/wpa_supplicant (platform) | kite_c3 |
| TLSF | 2867f6883a12920b1969ff9624c0ab0e4185c2ce | BSD-3-Clause | https://github.com/espressif/tlsf (platform) | kite_c3 |
| Espressif mDNS | 1.11.1 | Apache-2.0 | https://github.com/espressif/esp-protocols/tree/mdns-v1.11.1/components/mdns (platform) | kite_c3 |
| Espressif network provisioning | 1.0.2 | Apache-2.0 | https://github.com/espressif/idf-extra-components (platform) | kite_c3 |
| Espressif diagnostics | 1.2.1 | Apache-2.0 | https://github.com/espressif/esp-insights (platform) | kite_c3 |
| esp_littlefs | 1.22.1 | MIT | https://github.com/joltwallet/esp_littlefs/tree/v1.22.1 (platform) | kite_c3 |
| littlefs | 2.11 | BSD-3-Clause | https://github.com/littlefs-project/littlefs/tree/6cb4e86540eca0d9ba62500a298385c9d863c8be (platform) | kite_c3 |
| cJSON | 1.7.19 | MIT | https://github.com/DaveGamble/cJSON/tree/c859b25da02955fef659d658b8f324b5cde87be3 (platform) | kite_c3 |
| newlib | 4.3.0 | LicenseRef-newlib | https://github.com/espressif/newlib-esp32 (platform) | kite_c3 |
| libstdc++ | 14.2.0 | GPL-3.0-or-later WITH GCC-exception-3.1 | https://github.com/espressif/gcc (platform) | kite_c3 |
| libgcc | 14.2.0 | GPL-3.0-or-later WITH GCC-exception-3.1 | https://github.com/espressif/gcc (platform) | kite_c3 |
| Espressif Wi-Fi and Bluetooth libraries | 5.5.4+sha.735507283d | UNVERIFIED | https://github.com/espressif/esp-idf/tree/735507283d/components (platform) | kite_c3 |
<!-- components:end -->

## Attribution and replacement

[Timezone](https://github.com/JChristensen/Timezone) by Jack Christensen is
licensed under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
Changes made for this firmware tree keep that licence.

NeoPixelBus is LGPL-3.0-or-later. To replace it in a `kite_c3` build, add
`lib_deps` to the `[env:kite_c3]` section of `platformio_override.ini`. The
option replaces the whole list, so keep the other libraries:

```ini
lib_deps =
  esp32async/AsyncTCP @ 3.4.10
  ESPAsyncWebServerWLED = git+https://github.com/Aircoookie/ESPAsyncWebServer#ac44e32abf2a69ae650412fb6bc193c59ccac38a
  NeoPixelBus = git+https://github.com/Makuna/NeoPixelBus#76afe832f74b0738a3fa1bba0caf389ade9e7693
```

Change the `NeoPixelBus` line to your version, rebuild with the steps in
[README.md](README.md), and upload the image.

## Source for a released version

Each release has a tag `fw-v<version>`. Run `git checkout fw-v<version>` and
follow [README.md](README.md).

A `kite_c3` build reports its version as
`<version>+<short commit>.<environment>`. The controller pages show only the
part before `+`. The controller returns the full string in the `version` field
of `/kite-status`.

## More information

- [Open source (Nederlands)](https://kustgloed.nl/open-source)
- [Open source (English)](https://kustgloed.nl/en/open-source)

WLED and other names belong to their owners. Kustgloed is not affiliated with
them.

Security reports: security@kustgloed.nl.
