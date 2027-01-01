<!--
SPDX-License-Identifier: EUPL-1.2
Copyright (c) 2026 Chura IT Consultancy (Kustgloed)
-->

# Secure boot and flash encryption tools (ESP32-C3)

Host tools that build a hardened bootloader, sign and encrypt images, and test them in QEMU with virtual eFuses.

- **No script here touches a real chip.** They never open a serial port and never burn an eFuse. `guard.sh` ends every
  shell script when an argument or a variable names a port, or when the container can reach a host device.
- **Keys are never in this repository.** Test runs use throwaway keys that you generate in a scratch folder.
  Production keys live in a separate vault. Only a later installer stage reads them, and only for a hardened unit.
- **The QEMU app build must never be released.** It disables Wi-Fi start and log output and moves the console to UART0.
- Flash encryption comes first; secure boot is optional. The scripts support both. For flash encryption alone, read
  [Flash encryption without secure boot](#flash-encryption-without-secure-boot).

## Warnings

- **The secure-boot `bootloader.bin` is armed.** It is a RELEASE-mode bootloader with secure boot and flash encryption.
  Its first boot on a real chip would burn real eFuses with a per-chip key. Never flash it to a real chip outside the
  documented eFuse plan (`docs/compliance/secure-boot-efuse-plan.md` in the Kustgloed workspace). The bootloader of
  `build-bootloader.sh encryption` contains no code that burns an eFuse.
- **Encryption is not authentication.** It hides flash content. It does not prove that the content is unchanged. See
  [what a changed ciphertext does](#what-a-changed-ciphertext-does).
- **The QEMU environment, `qemu_stub.c` and `qemu_stub_feed.cpp` are never released.** The release check refuses a build log or ELF that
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
| `bootloader/sdkconfig.encryption` | Bootloader configuration with flash encryption only. It burns nothing and refuses a chip without encryption |
| `bootloader/partitions.csv` | Partition table for hardened units; `spiffs` and the reset staging partition `kitestage` carry the `encrypted` flag, `nvs` cannot. Its build output (`partition_table/partition-table.bin` in the build folder) is the input of the encrypt scripts |
| `build-bootloader.sh` | Fails when `bootloader/partitions.csv` differs from `../partitions-kite-c3.csv` by more than the `encrypted` flags or the `kitestage` row changed, builds the bootloader in the container and checks that it fits below 0x8000. Copies only the two images out of the container, because the IDF build also stores ready flash commands |
| `guard.sh` | Sourced by the shell scripts; refuses ports and a container with host devices |
| `encrypt-image.py` | Checks and encrypts bootloader, table, otadata, app and update record for flash encryption alone. No signature block, no padding |
| `pad_app.py` | PlatformIO post action that re-runs `elf2image --secure-pad-v2` |
| `sign-and-encrypt.sh` | Checks, signs, verifies, encrypts and merges the images into one 4 MB flash image |
| `qemu/make-efuse.sh` | Burns the planned eFuses into a virtual file and converts it for QEMU |
| `qemu/run.sh` | Boots a flash image in QEMU |
| `qemu/negative-tests.sh` | Boots good and bad images and checks that bad ones are refused |
| `qemu/serial-relay.py` | Lets many short serial clients share one QEMU serial port; `run.sh` starts it in the container |
| `qemu/qemu_stub.c` | QEMU-only test code, compiled into the QEMU app build |
| `qemu/encryption-tests.py`, `qemu/run-until.sh` | Start encrypted units in QEMU, change them, cut the power and search the flash |
| `qemu/qemu_stub_feed.cpp`, `qemu/test-build.py` | QEMU-only test driver for updates, crashes and power cuts, and the configuration that builds it |

## Requirements

- Docker with the image `espressif/idf:v5.5.4` (ESP-IDF 5.5.4).
- Python with esptool 4.x for the host scripts. The scripts use the underscore command names (`sign_data`). Version 5.3
  also works; it prints a warning for each of these names.
  Host `espefuse` fails with `bitstring` 5.0.0; the eFuse script uses the container's tools instead.
- PlatformIO. Secure boot also needs the environments below; the test app for flash encryption has its own configuration.
- The web build of the firmware: run `npm ci` once in the firmware folder.
- `openssl` for the throwaway update keys.

Run every command in the firmware folder. Variables used in the examples (set them yourself; use a scratch folder
outside the repository for `$T`):

```sh
SB=tools/secure-boot
T=<scratch folder>      # without spaces; the container sees it as /scratch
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

Copy `platformio_override.sample.ini` to the ignored `platformio_override.ini` and add these environments at its end.
Do not edit the upstream `platformio.ini`.

```ini
[env:kite_c3_sb]
extends = env:kite_c3
extra_scripts = ${env:kite_c3.extra_scripts}
  post:tools/secure-boot/pad_app.py

[env:kite_c3_sb_qemu]
; QEMU test build only: UART0 console, no Wi-Fi start, no log output. Never release it.
extends = env:kite_c3_sb
build_unflags = ${env:kite_c3.build_unflags}
  -DARDUINO_USB_CDC_ON_BOOT=1
build_flags = ${env:kite_c3.build_flags}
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

This script is for secure boot; flash encryption alone uses `encrypt-image.py`. The script signs the bootloader and the app, encrypts both and the table with the flash key, and writes
`$T/out/flash.bin`. Each failed check ends the script with a message and a non-zero status:

- The app size is not a multiple of 65536 (not secure padded).
- The table lacks `app0` at 0x10000 or `app1` at 0x200000 (both 0x1E1000), `kitestage` at 0x1F1000 (0x4000), or `kitestage` or `spiffs` is not flagged `encrypted`.
- The signed bootloader exceeds 0x8000 or the signed app exceeds 0x1E1000 bytes.
- `espsecure verify_signature --version 2` fails on a signed output.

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
B=$SB/bootloader/build
APP=.pio/build/kite_c3_sb_qemu/firmware.bin
mkdir -p "$T/neg/keys"
cp "$T/keys/sign1.pem" "$T/keys/sign2.pem" "$T/keys/flash.bin" "$T/neg/keys/"
PY=$PY bash $SB/sign-and-encrypt.sh "$T/neg/keys/sign1.pem" "$T/neg/keys/flash.bin" \
  $B/bootloader/bootloader.bin $APP $B/partition_table/partition-table.bin "$T/neg/out"
cp $B/bootloader/bootloader.bin "$T/neg/bootloader-raw.bin"
cp $B/partition_table/partition-table.bin "$T/neg/table-raw.bin"
cp $APP "$T/neg/app-unsigned.bin"
K=/scratch/neg/keys
bash $SB/qemu/make-efuse.sh /scratch/neg/efuse.bin $K/sign1.pem $K/sign2.pem $K/flash.bin
PY=$PY bash $SB/qemu/negative-tests.sh "$T/neg"
```

Afterwards delete `$SB/bootloader/build` and `$T/neg`: both hold the armed bootloader.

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

## Flash encryption without secure boot

Flash encryption in release mode starts in QEMU without secure boot, with two bootloaders: the one of the normal Arduino
build and the one of `build-bootloader.sh encryption`. Neither burns an eFuse. Release mode is a state of the eFuses
(`SPI_BOOT_CRYPT_CNT` 7 and the bits in `qemu/make-efuse.sh`), not of the bootloader. The own bootloader also refuses to
start an app on a chip without encryption.

```sh
bash $SB/build-bootloader.sh encryption
python3 tools/sign-firmware.py sign --key <private key> --record-sector "$T/record.bin" firmware.bin "$T/firmware.signed.bin"
$PY $SB/encrypt-image.py --key "$T/keys/flash.bin" --bootloader $SB/bootloader/build-encryption/bootloader/bootloader.bin \
  --table $SB/bootloader/build-encryption/partition_table/partition-table.bin --app firmware.bin --record-sector "$T/record.bin" "$T/flash.bin"
```

`encrypt-image.py` writes a 4 MB image and refuses:

- a key that is not 32 bytes or that other users can read
- a bootloader that burns eFuses, or one without log text, which cannot be judged
- another partition table, or `kitestage` or `spiffs` without the `encrypted` flag
- an app that does not match its signed record

It leaves `nvs`, `kitestage`, `app1` and `spiffs` erased. The firmware formats and encrypts `spiffs` on its first start.
`otadata` selects `app0`, as after a normal USB installation.

What the firmware sees on an encrypted unit:

- App slots and `otadata` are always encrypted, also without a flag in the table.
- Erased flash reads back as noise. Only a raw read shows that a partition is blank.
- A partition that was encrypted while it was empty is not blank in raw flash, but reads back as 0xFF. The reset code
  accepts both forms of an empty `kitestage`.
- `nvs` stays plaintext.

### Run the tests

The tests need the running container, `$T/keys/flash.bin` from the key step above and the bootloader of
`build-bootloader.sh encryption`. Do the steps in this order.

1. Create throwaway update keys and build the test app:

   ```sh
   for k in update1 update2; do
     openssl ecparam -name prime256v1 -genkey -noout -out "$T/keys/$k.pem"
     openssl pkey -in "$T/keys/$k.pem" -pubout -out "$T/keys/$k.pub"
   done
   chmod 600 "$T"/keys/*
   python3 tools/sign-firmware.py key-table --test "$T/keys/update1.pub" "$T/keys/update2.pub" > "$T/test-keys.h"
   python3 $SB/qemu/test-build.py "$T" "$T/test-keys.h"
   pio run -c "$T/pio.ini" -e kite_c3
   ```

2. Fill the work folder. `BOOT` is the bootloader under test:

   ```sh
   APP="$T/pio-build/kite_c3/firmware.bin"
   BOOT="$T/pio-build/kite_c3/bootloader.bin"                            # Arduino bootloader
   # BOOT=$SB/bootloader/build-encryption/bootloader/bootloader.bin      # own bootloader
   mkdir -p "$T/enc"
   python3 tools/sign-firmware.py sign --allow-test-keys --key "$T/keys/update1.pem" \
     --record-sector "$T/record.bin" "$APP" "$T/firmware.signed.bin"
   $PY $SB/encrypt-image.py --allow-test-keys --key "$T/keys/flash.bin" --bootloader "$BOOT" \
     --table $SB/bootloader/build-encryption/partition_table/partition-table.bin \
     --app "$APP" --record-sector "$T/record.bin" "$T/enc/flash.bin"
   cp "$APP" "$T/enc/app.bin"
   install -m 600 "$T/keys/flash.bin" "$T/enc/flash-key.bin"
   ```

3. Create the planted NVS image and the virtual eFuse files:

   ```sh
   printf '%s\n' key,type,encoding,value nvs.net80211,namespace,, sta.ssid,data,string,KTNVSNET \
     sta.pswd,data,string,KTNVSPASSWORD > "$T/nvs.csv"
   docker exec sb-idf bash -lc '. $IDF_PATH/export.sh >/dev/null 2>&1; python \
     $IDF_PATH/components/nvs_flash/nvs_partition_generator/nvs_partition_gen.py generate /scratch/nvs.csv /scratch/enc/nvs.bin 0x5000'
   head -c 32 /dev/urandom > "$T/keys/wrong.bin"
   chmod 600 "$T/keys/wrong.bin"
   bash $SB/qemu/make-efuse.sh --encryption /scratch/enc/efuse.bin /scratch/keys/flash.bin
   bash $SB/qemu/make-efuse.sh --encryption /scratch/enc/efuse-wrong.bin /scratch/keys/wrong.bin
   bash $SB/qemu/make-efuse.sh --blank /scratch/enc/efuse-blank.bin
   ```

4. Run the cases. Add `--arduino-bootloader` when `BOOT` is the Arduino one:

   ```sh
   $PLATFORMIO_PYTHON $SB/qemu/encryption-tests.py "$T/enc" --arduino-bootloader
   ```

`$PLATFORMIO_PYTHON` is the Python of PlatformIO (`~/.platformio/penv/bin/python`); it has the needed modules. The
eFuse files hold the test keys in clear, so delete `$T` afterwards. Every run deletes `$T/enc/logs` first, so copy the
logs of a run that matters. A full run takes about 15 minutes.

The tests run one QEMU at a time. They wait below 15 GB of free disk space and stop below 10 GB. Raise `--jobs` only
with enough memory and disk for QEMU, Docker and the images.

### Ordered flash reads

`run.sh` and `run-until.sh` open the flash image with `copy-on-read=on`. Keep that option in every QEMU command.

- The flash model of QEMU 9.2.2 (`hw/block/m25p80.c`) changes its copy in memory and writes the image file in the
  background. The guest sees a finished write at once.
- The cache model (`hw/misc/esp32c3_cache.c`) fills a mapped page from the image file and does not wait for these writes.
  ESP-IDF reads encrypted partitions through that cache.
- So a read right after a write could still see erased flash. The firmware then refused its own update with result 8, 9,
  11 or 13, depending on the first missing block of the record. The flash itself held the right data.
- With `copy-on-read=on` a read waits for pending writes to the same place. The image has no backing file, so nothing is
  copied, and the option changes no data. The `update-lost` cases show that a write that is really lost is still refused.
- A chip has no image file: its cache reads the flash chip itself, and ESP-IDF waits until a write has ended. That
  follows from the source code. No update has run on an encrypted chip yet.

### Files read beside the update record

ESP-IDF reads an encrypted partition through a 64 KiB page: map, copy, unmap. It does not count a second task that uses
the same page. The record of `app1` (0x3E0F00) and the start of `spiffs` (0x3E1000) share the page 0x3E0000.

- Normally the web task (priority 10) ends its read before the loop task (priority 1) continues. But a task keeps an
  inherited priority until it holds no mutex at all. A file read holds the LittleFS lock, and often the JSON lock too. After
  the web task has waited for one of them, or for the mapping lock, both tasks can run at priority 10 and alternate.
- Then the record could read wrong: a good update or a return to `app1` was refused. A file read could fail the same way.
  Each refusal kept the running slot.
- `wled00/kite_flash_read.cpp` lets one task at a time read an encrypted partition. The linker option
  `--wrap=esp_partition_read` sends LittleFS and the Update library through it as well.
  A reader that cannot get the flash within a second ends with an error: an update or a return answers busy and changes no
  selection. After its read a task lets a waiting task run first, so a long file read cannot hold up a commit.
- The record of `app0` shares its page with `kitestage`. Only the start of the firmware reads `kitestage`, before any other task
  reads flash, so nothing can collide there.

The `race` cases force that order of steps in a real update and a real return, hold the lock for too long, fail a read under
the lock, try a second activation, and read both areas for 20 s without forcing anything. The forced cases fail without the lock.

### What a changed ciphertext does

Someone without the key cannot choose the new plaintext, but every changed 16-byte block becomes noise. Results in QEMU:

| Changed | Result |
| --- | --- |
| Bootloader | Refused only by a one-byte checksum. The ROM prints "SHA-256 comparison failed: Attempting to boot anyway" and starts a changed bootloader when that checksum still fits, about one change in 256. In the test, such a unit started the app |
| Partition table | Refused by its own checks |
| `otadata` | Not refused. The unit starts `app0`, also when it ran a newer `app1` |
| App | Refused by the checksum or the SHA-256 of the image; the other slot starts when it has an app |
| Update record | Not checked at a start. The return to that slot is refused |
| Unused space behind the bootloader, the table and the app | Not noticed |
| `spiffs` | Not refused. A damaged filesystem is formatted, and the unit starts without its identity |
| Older ciphertext of the same unit, written back | Accepted |
| Ciphertext of another address or another key | Refused at a start |

The SHA-256 of an image uses no secret, so it finds damage. It is no signature.

### Recovery

| Situation | With the flash key | Without the flash key |
| --- | --- | --- |
| No app starts | A new encrypted image over the ROM download mode; the filesystem stays readable (QEMU: image rewritten in the file) | None. Neither a plaintext image nor one with another key starts |
| `app1` damaged or crashing | Not needed: the unit returns to `app0` | The same |
| Unit works | Signed updates over the network | The same: an update needs the update signature, not the flash key |

QEMU rewrites the image file. It does not show that the ROM secure download mode accepts a write over USB.

### Open points

- QEMU can lose the timer interrupt, and the firmware then waits for ever. This also happens with `-icount 3` and
  ordered flash reads: 3 of 208 cases in four full runs and a few later runs, during the start or in the middle of an
  update. In the one start that was inspected with the QEMU monitor, the firmware sat in the idle task
  with interrupts on, and its tick counter stood still. "the cut was not reached", "the update did not complete" or
  "no start from app1" with a log that just stops mean such a hang. It fails its case and never counts as a pass.
  Repeat the case with `--only`.
- No update has run on a chip with flash encryption.
- The flash read lock has run in QEMU and in the host test only, never on a chip. What a chip does on a read of an unmapped
  page is not known: QEMU returned other data, a chip may also report a cache error and restart.
- The lock covers `esp_partition_read()`. Code that calls `esp_partition_mmap()` itself is not covered; in this firmware only the
  ESP-IDF update functions do that, for `otadata` and the image, which share no page with a file.

## Limits

QEMU is not silicon. It does not cover USB-Serial-JTAG (so not the USB-CDC console transport), power loss during a
burn, or real Wi-Fi. The first burn on a real chip needs its own plan, a dry run with these scripts and the owner's
go-ahead.
