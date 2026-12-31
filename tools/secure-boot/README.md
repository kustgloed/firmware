<!--
SPDX-License-Identifier: EUPL-1.2
Copyright (c) 2026 Chura IT Consultancy (Kustgloed)
-->

# Secure boot and flash encryption tools (ESP32-C3)

Host tools that build a hardened bootloader, sign and encrypt images, and test them in QEMU with virtual eFuses.

- **No script here touches a real chip.** They never open a serial port and never burn an eFuse.
- **Keys are never in this repository.** Test runs use throwaway keys that you generate in a scratch folder.
  Production keys live in a separate vault. Only a later installer stage reads them, and only for a hardened unit.
- **The QEMU app build must never be released.** It disables Wi-Fi start and log output and moves the console to UART0.
- Flash encryption comes first; secure boot is optional. The scripts support both.

## Warnings

- **The built `bootloader.bin` is armed.** It is a RELEASE-mode bootloader with secure boot and flash encryption.
  Its first boot on a real chip would burn real eFuses with a per-chip key. Never flash it to a real chip outside the
  documented eFuse plan (`docs/compliance/secure-boot-efuse-plan.md` in the Kustgloed workspace).
- **The QEMU environment and `qemu_stub.c` are never released.** The release check refuses a build log or ELF that
  carries them.
- **`qemu/make-efuse.sh` is virtual only.** It burns a file with `espefuse --virt`, writes the key in clear into that
  file, and burns two QEMU-only fields (`WAFER_VERSION_MINOR_LO`, `BLK_VERSION_MAJOR`) that must never be burned on a
  chip. Its single burn batch is not an order for a real chip. Use throwaway keys only.
- **Check the chip revision first.** The bootloader requires revision 0.3 or newer (`CONFIG_ESP32C3_REV_MIN_3`).
  Run `esptool chip_id` on the unit and confirm that its "Chip is" line shows revision v0.3 or newer before any burn.
  On an older chip the bootloader would refuse to start, and by then the burn cannot be undone.

## Files

| File | Purpose |
| --- | --- |
| `bootloader/` | Minimal ESP-IDF project that builds only the bootloader (secure boot v2, flash encryption release mode) |
| `bootloader/partitions.csv` | Partition table for hardened units; `spiffs` carries the `encrypted` flag, the reset staging partition `kitestage` does not yet. Its build output (`bootloader/build/partition_table/partition-table.bin`) is the input of `sign-and-encrypt.sh` and becomes `table-enc.bin` |
| `build-bootloader.sh` | Fails when `bootloader/partitions.csv` differs from `../partitions-kite-c3.csv` by more than the `encrypted` flag or the `kitestage` row changed, builds the bootloader in the container and checks that it fits below 0x8000 |
| `pad_app.py` | PlatformIO post action that re-runs `elf2image --secure-pad-v2` |
| `sign-and-encrypt.sh` | Checks, signs, verifies, encrypts and merges the images into one 4 MB flash image |
| `qemu/make-efuse.sh` | Burns the planned eFuses into a virtual file and converts it for QEMU |
| `qemu/run.sh` | Boots a flash image in QEMU |
| `qemu/negative-tests.sh` | Boots good and bad images and checks that bad ones are refused |
| `qemu/serial-relay.py` | Lets many short serial clients share one QEMU serial port; `run.sh` starts it in the container |
| `qemu/qemu_stub.c` | QEMU-only test code, compiled into the QEMU app build |

## Requirements

- Docker with the image `espressif/idf:v5.5.4` (ESP-IDF 5.5.4).
- Python with esptool 4.x for the host scripts. The scripts use the underscore command names (`sign_data`).
  Host `espefuse` fails with `bitstring` 5.0.0; the eFuse script uses the container's tools instead.
- PlatformIO with the two environments below.

Variables used in the examples (set them yourself; use a scratch folder outside the repository for `$T`):

```sh
SB=firmware/tools/secure-boot
T=<scratch folder>
PY=<python with esptool 4.x>
```

## Container

The scripts expect a running container named `sb-idf` that mounts this folder as `/work` and `$T` as `/scratch`.
The `-p` option publishes the serial test port to the host loopback only.

```sh
docker run --name sb-idf -d -p 127.0.0.1:5555:5555 -v "$PWD/$SB:/work" -v "$T:/scratch" espressif/idf:v5.5.4 sleep infinity
docker exec sb-idf bash -lc 'python $IDF_PATH/tools/idf_tools.py install qemu-riscv32'
```

Remove the container and the image when done:

```sh
docker rm -f sb-idf && docker rmi espressif/idf:v5.5.4
```

## PlatformIO environments

Define both in the ignored `platformio_override.ini`. Do not edit the upstream `platformio.ini`.

```ini
[env:kite_c3_sb]
extends = env:kite_c3_local
extra_scripts = ${env:kite_c3.extra_scripts}
  post:tools/secure-boot/pad_app.py

[env:kite_c3_sb_qemu]
; QEMU test build only: UART0 console, no Wi-Fi start, no log output. Never release it.
extends = env:kite_c3_sb
build_unflags = ${env:kite_c3.build_unflags}
  -DARDUINO_USB_CDC_ON_BOOT=1
build_flags = ${env:kite_c3_local.build_flags}
  -DARDUINO_USB_CDC_ON_BOOT=0
  -Wl,--wrap=esp_wifi_start
build_src_filter = ${env:kite_c3.build_src_filter}
  +<../tools/secure-boot/qemu/qemu_stub.c>

[env:kite_c3_sb_qemu_log]
; Diagnosis only: like kite_c3_sb_qemu, but keeps the log output (it splits Improv replies). Never release it.
extends = env:kite_c3_sb_qemu
build_flags = ${env:kite_c3_sb_qemu.build_flags}
  -DQEMU_KEEP_LOG
```

Build the padded app: `pio run -e kite_c3_sb`. The output must be a multiple of 64 KiB. Build the QEMU variant with
`-e kite_c3_sb_qemu`, or with `-e kite_c3_sb_qemu_log` to keep the log output for diagnosis. Use the QEMU variants only
inside the QEMU scripts.

## Build the bootloader

```sh
bash $SB/build-bootloader.sh
```

It checks the two partition CSVs, builds (a build failure stops the script), then prints the size with the
signature block and `FIT` or `DOES NOT FIT` against the 0x8000 limit. The outputs (`bootloader/build/`,
`bootloader/sdkconfig`) are ignored by git. See the warning above: the result is armed.

## Generate throwaway test keys

```sh
mkdir -p "$T/keys"
$PY -m espsecure generate_signing_key --version 2 --scheme rsa3072 "$T/keys/sign1.pem"
$PY -m espsecure generate_signing_key --version 2 --scheme rsa3072 "$T/keys/sign2.pem"
head -c 32 /dev/urandom > "$T/keys/flash.bin"
chmod 600 "$T"/keys/*
```

Never print these files. Delete `$T/keys` after the tests. Never use production keys here.

## Sign, encrypt and merge

```sh
bash $SB/sign-and-encrypt.sh "$T/keys/sign1.pem" "$T/keys/flash.bin" \
  <bootloader.bin> <padded app.bin> <partition table.bin> "$T/out"
```

The script signs the bootloader and the app, encrypts both and the table with the flash key, and writes
`$T/out/flash.bin`. Each failed check ends the script with a message and a non-zero status:

- The app size is not a multiple of 65536 (not secure padded).
- The table lacks `app0` at 0x10000 or `app1` at 0x200000 (both 0x1E1000), `kitestage` at 0x1F1000 (0x4000), or `spiffs` is not flagged `encrypted`.
- The signed bootloader exceeds 0x8000 or the signed app exceeds 0x1E1000 bytes.
- `espsecure verify_signature --version 2` fails on a signed output.

Phase A (flash encryption alone) does not need the signature, but the script always signs.

## Run in QEMU

Make a virtual eFuse file that matches the plan, then boot the image. The paths are container paths.

```sh
bash $SB/qemu/make-efuse.sh /scratch/efuse.bin /scratch/keys/sign1.pem /scratch/keys/sign2.pem /scratch/keys/flash.bin
bash $SB/qemu/run.sh /scratch/out/flash.bin /scratch/efuse.bin 40
```

`run.sh` prints the serial log. QEMU writes to the flash image and the eFuse file, so use copies. With a fourth
argument (a TCP port, use 5555) QEMU serves UART0 on the container loopback and `serial-relay.py` serves many short
clients on that port; Docker publishes it to `127.0.0.1` on the host only. Host clients (`socket://127.0.0.1:5555`)
reach the relay. A direct QEMU bind to the container loopback cannot be published. A QEMU launch error ends `run.sh`
with QEMU's status and its stderr tail; only the normal end by timeout counts as success.

## Negative tests

Prepare the work folder `$T/neg` (the container sees it as `/scratch/neg`) with `keys/`, `out/` (from `sign-and-encrypt.sh`), `bootloader-raw.bin`,
`table-raw.bin`, `app-unsigned.bin` (padded, not signed) and `efuse.bin` (from `make-efuse.sh`). Use the QEMU app
build for the app files.

```sh
PY=$PY bash $SB/qemu/negative-tests.sh "$T/neg"
```

Each case boots in QEMU. Good images must boot (marker `Ada`); bad images must not. The summary is in
`$T/neg/logs/summary.txt`; the script exits 1 on any failure. Cases:

- control (good images), spare key signs bootloader and app, spare key signs app only (all boot)
- app signed with an unburned key, tampered app, tampered bootloader, unsigned app, plaintext app in encrypted
  flash (all refused)
- signature-only tamper of the app and of the bootloader: one content byte changed, checksum and SHA-256
  recomputed, old signature block kept. Only the signature check can refuse these; the script first proves that
  the image is otherwise valid (`esptool image_info`) and that the signature no longer verifies.

The script checks that `WORKDIR` is the folder the container sees as `/scratch/neg` and removes the generated
files, including a throwaway private key, on exit. The bootloader log level is `NONE`, so a refused app often shows
only as a reset loop. `run.sh` is called with `|| true` here: the verdict comes from the serial log, and a QEMU
launch error leaves an empty log that fails every case.

## Limits

QEMU is not silicon. It does not cover USB-Serial-JTAG (so not the USB-CDC console transport), power loss during a
burn, or real Wi-Fi. The first burn on a real chip needs its own plan, a dry run with these scripts and the owner's
go-ahead.
