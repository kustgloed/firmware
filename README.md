<!--
SPDX-License-Identifier: EUPL-1.2
Copyright (c) 2026 Chura IT Consultancy (Kustgloed)
-->

# Kustgloed firmware

Firmware for the Kustgloed wind map, based on WLED. It polls the wind map
service and displays conditions on addressable LEDs.

| PlatformIO environment | Target |
| --- | --- |
| `kite_s3` | ESP32-S3 with 16 MB flash and octal PSRAM |
| `kite_c3` | ESP32-C3, 4 MB flash |
| `esp32dev` | Classic ESP32 development board |

## Build from source

Install Git, Node.js and npm, and PlatformIO Core. Install Python tools
in a virtual environment. From a clean clone of this repository, run

```sh
cp platformio_override.sample.ini platformio_override.ini
npm ci
npm run build
pio run -e kite_s3
```

Choose `kite_c3` or `esp32dev` for the corresponding board. The UI build
generates headers from the checked-in UI source. The build uses the
public sample and upstream defaults. Configure device Wi-Fi and service
access after flashing.

## ESP32-C3 build

`kite_c3` polls `GET /device/render` over verified HTTPS, one request per poll,
and decodes the protobuf response from the connection. It uses its own
partition table, `tools/partitions-kite-c3.csv`, with two OTA slots of 0x1E1000
(1,970,176) bytes, a 124 KiB filesystem and a 16 KiB staging partition for the reset wipe. The table
cannot change over OTA. Existing C3 controllers need one USB reflash with a full erase, which wipes
presets and `cfg.json`. A controller that gets this firmware over OTA keeps its old table. It then refuses
the button reset and every further update until that reflash. The reset keeps the identity and a fixed list of factory
settings; every other setting returns to its default. See [reset wipe](usermods/kite_wind/readme.md#reset-wipe).
Judge the image size by the real `firmware.bin` size, not by the PlatformIO "Flash used" figure.
The image must be at most 1,966,080 bytes: the last 4 KiB of each slot hold the
[update record](#signed-updates). The release check requires 40,960 free bytes below that limit.
A hardened build (secure boot, `tools/secure-boot/`) pads `firmware.bin` to a multiple of 64 KiB
and adds a 4 KiB signature sector, so the image before padding must be at most 1,966,080 bytes
(signed size 1,970,176 bytes). Measure the headroom from the size before padding; the padded file
is always 1,966,080 bytes or a smaller multiple of 64 KiB:

```sh
python ~/.platformio/packages/tool-esptoolpy/esptool.py --chip esp32c3 elf2image --flash-mode dio \
  --flash-freq 80m --flash-size 4MB -o /tmp/pre.bin .pio/build/kite_c3/firmware.elf && wc -c < /tmp/pre.bin
```

## Signed updates

The controller installs only signed firmware over the network. A signed file is a 256-byte record
followed by the image. `wled00/kite_update.h` defines the record; the
[usermod guide](usermods/kite_wind/readme.md#signed-updates) describes the rules and the recovery.

The two public keys (active and spare) belong in `wled00/kite_update_keys.h`. The table is empty by
default. Such a developer build accepts firmware over USB only. Print the lines for the table from two
public key files, build, and sign the image:

```sh
python3 tools/sign-firmware.py key-table active.pub spare.pub
python3 tools/sign-firmware.py sign --key <private key file, or - for stdin> firmware.bin firmware.signed.bin
python3 tools/sign-firmware.py verify --key-id <active key ID> firmware.signed.bin
```

The script needs Python 3 and the `openssl` command. It takes the version limits from the image, never
prints key material, and checks its own output with the public key. It refuses images without keys, with
test keys or with an unknown commit. Always pass `--key-id` to `verify`: without it the script checks the
signature only against the key inside the same file. Private keys never belong in this repository.

## Release build check

From the firmware checkout, use Git and Docker to build into an empty output directory.

```sh
output="$(mktemp -d)"
printf '%s\n' "$output"
tools/release-check/run.sh "$output"
```

The check builds `kite_s3`, `kite_c3`, and `esp32dev` in a clean Linux ARM64
container. Without further options it is an **unsigned build check**: it refuses an image that has update
keys. For a signed release, name both expected key IDs. The check then refuses an empty table, test keys
and any other key:

```sh
tools/release-check/run.sh "$output" <revision> --signed <active key ID> <spare key ID>
```

The results name the mode. The check does not sign; the owner signs the published image afterwards.
Only the `kite_c3` images are published. It builds the source at
`HEAD` by default. Pass a commit or tag as the second argument to select
another revision. The source archive excludes working-tree files and local
device settings.

The check tests the notice check and compares `NOTICE.md` with the build
configuration. It works only for revisions that contain
`tools/check-notice.py`. It verifies both
compiler path-map flags and scans the raw and factory images produced by the
build for `/Users` and `/home` paths. A passing run writes the verified
`kite_c3` images under `images/` in the output directory, with build logs and
SHA-256 checksums in `results.txt`.

## Flash

Connect the confirmed board by USB and close any serial monitor using that
port. Find the port with `pio device list`, then upload the image for your
board. For example, run `pio run -e kite_s3 -t upload --upload-port <port>`
with the actual port in place of `<port>`. See the
[usermod setup guide](usermods/kite_wind/readme.md) for controller settings.

## Source and licence

The firmware is distributed under the [EUPL v1.2](LICENSE). This repository
carries the complete firmware source, with a tag for each device firmware
release. Use the tag corresponding to the version supplied with your device.
See the [upstream notice](NOTICE.md), [change list](CHANGES.md), and
[third-party notices](docs/THIRD-PARTY.md) for component terms.

This project is independent and has no affiliation with the WLED project.

Report vulnerabilities using the [security policy](SECURITY.md).
