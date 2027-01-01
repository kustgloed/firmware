<!--
SPDX-License-Identifier: EUPL-1.2
Copyright (c) 2026 Chura IT Consultancy (Kustgloed)
-->

# Kite wind

This usermod polls `GET /device/render` on the wind map server and plays the effect from the response. The server selects colors, animations, brightness and the lamp of each spot. The controller does not evaluate weather.

## Build

Enable `kite_wind` in `custom_usermods`. The supported controller build is `kite_c3` (ESP32-C3). The release check also builds `kite_s3` and `esp32dev`. Run `npm ci`, `npm run build`, `npm test`, and `pio run -e kite_c3`.

If PlatformIO needs a different Python version, install it in a virtual environment and run `python -m platformio run -e kite_c3`.

Building alone does not change stored device settings. The data pin and color order come from the stored WLED configuration. The LED count is fixed, and the strip type and current values are replaced when they are unsafe; see [current limit](#current-limit).

The `kite_c3` environment targets ESP32-C3 with 4 MB flash. It uses `tools/partitions-kite-c3.csv`: two OTA slots of 0x1E1000 (1,970,176) bytes, a 124 KiB filesystem and the 16 KiB staging partition `kitestage` for the [reset wipe](#reset-wipe). The partition table cannot change over OTA, so an existing C3 controller needs one USB reflash with a full erase. The reflash wipes presets and `cfg.json`. The environment switches off MQTT, Alexa, Hue sync, infrared, GIF and DMX input. Judge the image size by the real `firmware.bin`, not by the PlatformIO "Flash used" figure. In the normal build the unsigned image must be at most 1,970,176 bytes (the slot size). In a hardened build the padded `firmware.bin` is always a multiple of 64 KiB, so measure headroom from the image size before padding: it must be at most 1,966,080 bytes (signed size 1,970,176 bytes). The command is in the [firmware README](../../README.md#esp32-c3-build).

## Configure

Usermod settings (`um.KiteWind`) contain:

- `enabled`: enable API polling and LED control.
- `host` and `port`: server IPv4 address or DNS name and port. Port 443 selects HTTPS.
- `api-key`: the device key. It is write-only. An empty value clears it, and omitting it keeps the saved key.
- `key-set`: reports whether a key is present; changing this value has no effect.

The server assigns lamps 1 to 51 to spots, so the controller needs no spot list. Pixel 0 is the status lamp. The physical LED count is 52, and segment zero must start at 0. Spot lamps outside segment zero stay unused.

The key persists only in WLED's protected `wsec.json`. Public settings, backups and info responses omit it. Provision the key through the server and keep it in private local files. The server project's `scripts/configure-wled.py` sends the settings to `/json/cfg` without printing the key. For a PIN-protected controller, supply `WLED_SETTINGS_PIN` through the environment.

## Polling

Each poll is one request: `GET /device/render?contract=2&model=nl-51-v1[&digest=<64 hex>]`. The digest names the active definition. A controller without a definition sends none. The request uses HTTP/1.0, `Connection: close`, a Bearer key and `X-Firmware-Version`.

| Platform | Transport | Cadence | Hold after the last success |
| --- | --- | --- | --- |
| ESP32-C3 (`kite_c3`) and ESP32-S3 with PSRAM | HTTPS on port 443 from a worker task; the S3 and `kite_c3_dev` builds also allow plain HTTP for LAN hosts | Every 10 min after a success; retries after 30 s, 1 min, 2 min, then every 5 min; HTTP 401 retries after 10 min | 30 min |
| Classic ESP32 | Plain HTTP for LAN hosts | Every 10 s, with an 8 s request deadline | 60 s |

- HTTPS builds pin ISRG Root X1 and ISRG Root YR (`trust_anchors.h`, `isrg_root_x1.h`, `isrg_root_yr.h`) and refuse plain HTTP to a public host (code 3). Classic ESP32 refuses port 443.
- The `kite_c3` build uses HTTPS only and refuses any other port (code 3). LAN HTTP needs the `kite_c3_dev` developer build and `configure-wled.py --allow-lan-http`. Never sign or hand over a developer build.
- Where allowed, plain HTTP works only for private IPv4 addresses, `localhost` and `.local` names. The Kustgloed server refuses plain HTTP on this route, so it needs port 443.
- One TLS session serves each poll. A heap guard fails the poll (code 1) when free internal heap is below 40960 bytes or the largest free block is below 20480 bytes (`MIN_FREE_HEAP_BYTES`, `MIN_LARGEST_BLOCK_BYTES` in `http_exchange.h`).
- Each exchange has a 20-second acceptance deadline. Connect, handshake and stalled reads or writes are limited to 8 seconds.
- Every request carries `X-Firmware-Version` (`<VERSION>+<short commit>.<environment>`, at most 64 characters of `[0-9A-Za-z._+-]`). The ESP32-C3 build gets it from `tools/kite_version.py` and the `VERSION` file; other builds send `0.0.0+unknown`.
- A change of usermod settings or of segment zero discards pending replies, turns the spot lamps off and polls again.

## Response

The response is Protocol Buffers (`contracts/device/render.proto` in the Kustgloed project). The generated code and the nanopb 0.4.9.1 decoder live in `nanopb/`.

- The response head is limited to 768 bytes and needs `Content-Length`. Chunked transfer is rejected. The body is limited to 4096 bytes.
- ESP32-C3 and ESP32-S3 decode the body from the connection. Classic ESP32 collects the reply in a bounded buffer first.
- Limits are 26 tracks, 256 segments and 51 lamps on pixels 1 to 51. Segment durations are 1 to 60000 ms, and values are 0 to 100 percent.
- The whole response is checked before activation. A malformed, over-limit or invalid response keeps the previous state and counts as rejected (code 6).
- A response without a definition is valid only when its digest equals the active one.
- The player writes updates to inactive buffers. A complete update takes effect at once, and the shared animation clock keeps running.

## Brightness and fallback

- Spot lamps use the server brightness, which is 0 while the map is off for the night, and otherwise one lamp level set on the server for all maps. WLED brightness is held at full while the usermod drives the strip, so it does not change the lamps. The [current limit](#current-limit) still applies.
- A channel value is the lamp color scaled by the brightness and the track percentage.
- After the hold lapses without a success, and after a restart, the spot lamps are off.
- A failed poll shows its error code at once. The lamps keep the last complete result until the hold lapses.
- Disabling the usermod releases the LEDs. A realtime override suspends the usermod output, including the status lamp.

## System lamp

Physical pixel 0 (the first lamp) shows solid green while the last complete response is fresh and reports usable weather. While the server turns the map off for the night (brightness 0), the status lamp is dark unless a fault blinks. Faults blink red in counted groups: 200 ms on, 200 ms off per blink, then a two-second pause. The status lamp uses a fixed 33% level, independent of the server brightness. It stays available even if segment zero excludes pixel 0.

| Blinks | Meaning |
| --- | --- |
| 1 | Server unreachable, timeout, low heap, or waiting for the first complete response |
| 2 | Wi-Fi/network disconnected |
| 3 | Missing server or key settings, refused server address, unsuitable segment zero, or no worker or buffer |
| 4 | API rejects credentials (HTTP 401/403) |
| 5 | Other non-200 HTTP response (not 400, 401, 403, 404, or 5xx) |
| 6 | Rejected response: bad head, length, protobuf data or values |
| 7 | The last complete response is older than the hold |
| 8 | The server reports that no spot has fresh weather data |
| 9 | HTTP 404: the server or edge refuses the route |
| 10 | HTTP 400: the server rejects the request, for example an unsupported contract or model |
| 11 | HTTP 5xx: server-side failure (for example database unavailable) |
| 12 | TLS verification failed, certificate dates invalid, or system clock unusable for HTTPS |

HTTPS (ESP32-S3 and ESP32-C3, port 443) waits for WLED's own NTP time. Enable NTP in WLED's time settings; without it code 12 persists and no HTTPS poll starts. The `kite_c3` build enables it by default. A certificate date failure or an unusable clock starts a new time sync, at most once every 5 minutes.

The pinned mbedTLS skips certificate dates, so `cert_dates.h` checks them after every handshake, before the first request byte. It checks the leaf and each served intermediate up to the first one that a pinned root issued and skips unrelated extras. A root counts only until its end date (X1 2035-06-04, YR 2045-09-02). Validity is inclusive at both ends. A failure gives code 12 with the normal backoff and counts one `Kite TLS error`. The clock floor is 2026-01-01 or the build's `KITE_BUILD_EPOCH`, if later. `tools/kite_version.py` takes that epoch from `SOURCE_DATE_EPOCH`, else from the commit time; the release check passes both the commit and its time automatically. The build refuses a source date more than one day ahead of real time; a unit flashed from a build dated ahead shows code 12 until real time catches up (at most a day), then recovers by itself.

Setup and network faults take priority. Otherwise the latest error remains until a successful poll. Code 7 applies when no more specific error exists. Debug logs report changes to the numeric status code without connection settings or credentials.

## Current limit

`wled00/kite_current.h` limits the calculated current of every frame, just before it goes to the LEDs. It adds all channel values of the 52 LEDs. Above 1999, about 7.8 fully lit channels, it multiplies every channel by one factor and rounds down. Server tracks, the lamp test, the status lamp, presets, the JSON API and realtime protocols all pass this point. No setting, server answer or build flag changes it. Only the loop task draws: a request in the web task asks for a frame, and the loop shows it in its next round. So no other task can change the LED data between the limit and the transfer.

Host tests run this path with the real firmware sources and a fake LED driver. The limit is not complete protection, and it has not been checked on a controller or measured yet.

- **Color and brightness:** colors stay the same apart from rounding, and all lamps, the status lamp included, get dimmer together. When lamps flash or fade while the limit acts, the other lamps change brightness a little as well. At 55% it acts from 14 single-color lamps on. In a frame with equal lamps no lit channel is rounded to 0. How readable a dimmed map is has not been checked.
- **Numbers:** 500 mA for the whole 5 V input, 200 mA for the controller, 25 mA for a fully lit channel and 2 mA for a dark LED. All four are cautious assumptions for the bench. They are not measured and approve no power source. 500 mA is a planning value, not the rating of any USB port or charger.
- **Stored settings:** every local output drives 52 LEDs from pixel 0 as type 22 or 30, and only the first local output is driven. Less than 100 mA per LED becomes 100. A total of 0 or above 500 mA becomes 500. This applies to the configuration file, the settings page, the JSON API and the [reset wipe](#reset-wipe). Stricter values stay.
- **Flash and light:** the ESP32-C3 refills the LED transmitter from an interrupt every 120 microseconds. A flash read, write or erase holds that interrupt back. The transmitter then repeats the light of six LEDs along the chain, and the real light can exceed the limit many times over until the next frame. So a `kite_c3` build lets a flash step wait until the running transfer has ended (`wled00/kite_led_flash.h`), and no transfer starts during a flash step. This covers files, settings, updates, NVS and the writes of ESP-IDF itself. Reads of encrypted partitions and searches for the largest free memory block hold the interrupt back as well, so they wait too. If a transfer does not end within 250 ms, the flash step is refused with an error: settings are then not saved, files cannot be read, the reset button does nothing and an update stops. The controller then restarts by itself, usually within half a minute, because the LED driver first waits for its own time limit. Saved data stays; a setting that could not be saved is lost, although the page reported success. It does this at most three times in a row, and never beside an update. After that only switching the power off and on, or ten minutes without the fault, allows it again. During an update the lamps go on as before, with the same short stops while flash is erased.
- **Not covered:** a short circuit, a failed LED, garbled data on the LED line, and other firmware. While the firmware hangs, restarts or is stopped, the LEDs keep their last frame. That frame is within the limit if it arrived whole. A frame that is cut off, for example by a restart, can mix with the one before it, up to twice the light. Data that is garbled on the line or by any other late interrupt has no such bound: up to all LEDs at full light, until the next frame. The current inside one dimming cycle of the LEDs is higher than its average. Suitable hardware protection stays necessary.
- **Only a logic analyser on the data line can prove** that the signal equals the buffer: that no other interrupt or critical section delays the refill by more than 120 microseconds, that a transfer has ended on the line when the driver reports it, and what the line does at power-on and restart.

## Lamp test

`POST /kite-lamptest?on=1` starts a local test on every pixel except the status lamp. The lamps show orange, red, yellow, green and blue for two seconds each, at most at 50% level, for 20 seconds. The [current limit](#current-limit) dims them further. `on=0` ends the test.

The test needs the PIN session, like the update page, and is refused (403) without one and during the Wi-Fi setup. The home page then asks for the PIN from the sticker, opens the session and starts the test. This route is the only way to start it: the JSON state (network, USB serial, UDP and presets) drops `kiteLampTest`.

## Diagnostics

`/json/state` exposes a read-only `kiteDisplay` object without settings or credentials.

| Field | Meaning |
| --- | --- |
| `digest` | Active definition digest as 64 hex characters, or `null` |
| `brightness` | Brightness of the shown response, 0 to 255; 0 without one |
| `weather` | `none` (no held response), `ok`, `unavailable` or `simulated` |
| `lastSuccessS` | Seconds since the last successful poll, or `null` |
| `lamps` | Number of lit spot lamps in the held response |
| `rejected` | Rejected responses since boot |

The info panel (`/json/info`, section `u`) reports `Kite wind` (state text and lamp count), `Kite LED capacity` (segment zero without pixel 0), `Kite system blink code`, `Wind data age` (after a success), `Kite lamp test` (seconds left) and `Kite successful polls`. C3 and S3 builds also report `Kite TLS errors`, `Kite worker stack free` (bytes) and `Kite min internal heap` (bytes).

## Reset wipe

A button hold of at least 10 seconds, or the USB factory finish, stores a journal record and restarts the controller. The next boot completes the wipe before the radio starts:

1. Build new files from the identity (device key, PIN, passwords, setup name) and the factory settings below, and write them to `kitestage`. A header with a SHA-256 digest is written last.
2. Erase the NVS partition and the whole filesystem partition, and check with raw reads that both are blank.
3. Format the filesystem, write the files, and compare them with the copy.
4. Erase `kitestage` and continue in setup mode.

Only these settings are kept, each as a checked number or server address. No file is copied:

| Setting | Accepted |
| --- | --- |
| LED output: data pin | 0, 1, 3-7 or 10, one output |
| LED output: strip type, color order | the installer's strip types (written back as 22 or 30), 0-5 |
| LED output: mA per LED, limit per output, total limit | 1-255, 1-65000, 1-65000; an unsafe value is replaced, see [current limit](#current-limit) |
| LED count | 52, from pixel 0 |
| Server host and port | an address with a dot that this build may poll (port 443 in release builds) |
| Startup preset slot | 1-250, else 1 |
| Startup preset brightness | 1-255 from the preset named `KiteWind installer`, else 141 |

The startup preset is written new, and the usermod is switched on. Everything else returns to the build defaults: location, time zone, time server, names, networks, addresses, DNS, remotes, buttons, timers, other presets and unknown settings. The default time server is `ntp.time.nl` and button 0 is GPIO9; the `kite_c3` build fails with other defaults. The `.local` name comes from the setup name again.

- After a power cut the next boot starts again from the copy. An incomplete copy is never used.
- All settings come from `cfg.json`. When that file is unreadable, or a required setting is missing or not accepted, all of them come from its backup `bkp.cfg.json`, after the same checks. The two files are never mixed, and the backup is never copied. The startup preset uses the slot of the chosen file.
- The backup is normally one save older than `cfg.json`, so it can hold an earlier data pin, strip type or color order. The checks accept only the ranges above; they cannot tell which value fits the connected strip.
- The server check accepts any address that this build may poll, not one fixed name. Only a factory unit, unlocked with its PIN, accepts another server; after the handoff no interface changes it.
- The request is refused, and nothing changes, when the partition is missing, the copy does not fit, the identity is incomplete, or neither file passes the checks. Run the installer before the factory finish.
- Only `kite_c3` has the partition. Other builds, and a controller that still has the old table after an OTA update, refuse the button reset, the factory finish and signed updates. The new table needs a USB reflash with a full erase.
- After three failed attempts, crashes included, the controller stops: the firmware starts no radio and no web server and answers no USB command. The USB port of the chip still appears on a computer, boot messages can appear, and the ROM download mode still works. A power cycle allows three more attempts. If it never completes, the controller needs a USB reinstall.
- Other files, such as LED maps and custom palettes, are not kept.
- The identity stays on the controller by design. During the wipe `kitestage` holds the only copy. The normal partition table does not encrypt it. The table for units with flash encryption (`tools/secure-boot/`) does, and the wipe works on both.
- Wi-Fi credentials stay out of NVS: the driver keeps them in memory only.

### When a reset is refused

- **What the user sees:** nothing special. The map does not restart, a map in use at home shows no setup network, and the lamps and the status lamp go on as before. No blink code reports a refused reset. The USB factory finish answers with the general error, and the unit stays in factory state.
- **What happened to the data:** nothing was erased. Any saved home network, its password and all settings are still on the controller. Do not treat such a unit as erased, for example before it goes to another person.
- **What to do:** hold the button again for at least 10 seconds and release it with the power on. If the map still does not restart, the manufacturer must reinstall it over USB with a full erase.

The host test simulates power cuts and flash faults, on plain and on encrypted flash. An emulator ran the wipe on encrypted flash, also with power cuts. The wipe has not been checked on a controller yet.

## Signed updates

The update page installs only firmware signed with one of the two public keys in the running firmware. The file starts with a 256-byte record: board, partition layout, image length, version, minimum source version, the image's own FLOOR, SHA-256, key ID and an ECDSA P-256 signature. A build without keys, another board and a controller with another partition table accept firmware over USB only.

1. Check the access: local client, factory or home state, PIN session and update password. One upload runs at a time; others get status 503. A second file in the same request is refused.
2. Check the record: exact format, trusted key, signature, board, layout and versions. The other slot is still untouched.
3. Erase the old record, then write the image. Its first 16 bytes stay in memory, so an incomplete image cannot start.
4. After the complete request, check the length and hash, store the record in the last sector of the slot, and read the record and the whole image back.
5. Select the slot and restart. Any earlier error keeps the running firmware.

| Version in the file | Network | USB |
| --- | --- | --- |
| Newer or the same | yes, if the running version meets its minimum source version | yes |
| Older, not below FLOOR | only with "Install an older version (recovery)" | yes |
| Below FLOOR, or with its own FLOOR below the running one | no | yes |

FLOOR and the minimum source version are constants in `wled00/kite_update_keys.h`. The rule about the image's own FLOOR closes a two-step downgrade: an accepted older image could otherwise accept a version below the present FLOOR. The price: the first release with a higher FLOOR cannot go back to its predecessor over the network.

### Recovery

- **New firmware that fails to start:** it is confirmed at the end of `setup()`. Until then every restart, also a power cut, lets the bootloader return to the previous slot. Repeat the update after a power cut.
- **Repeated crashes later:** the fifth crash in a row selects the other slot, at once after an update and otherwise after the settings recovery steps. **Manual return:** the update page sends `POST /kite-return` with the PIN session and the update password, in factory and home state only. Both first check the stored record, the versions and the whole image of the other slot.
- **No valid other slot:** the running firmware stays, nothing is erased, and signed uploads and USB still work.
- **A pending reset wipe:** new firmware that cannot complete the wipe never confirms itself. After a power cycle the previous firmware continues from the same staged copy. If it cannot read that copy, the controller stays closed and needs USB.

### Limits

- The bootloader does not check the signature, the record or FLOOR. Its return to the previous slot after a failed first start can go below FLOOR. That version then applies its own rules; install the update again.
- This is no anti-rollback protection: no eFuse counts versions, and USB accepts any image.
- Flash encryption does not change this. It hides the slots but does not prove that they are unchanged. Erased boot data selects the first slot again, whatever its version.
- With flash encryption, a check that cannot read the flash within a second, because another task holds it, ends with status 503. The selected slot stays; send the request again. Without flash encryption nothing waits.
- An image installed over USB has no record until the installer writes one. The manual return to such a slot is refused.
- To revoke a key, publish a release that is signed with the other key and no longer lists it. Controllers without that release still trust it. After the loss of both keys only USB remains.

The host test covers the record, the versions, every split of the stream, power cuts at every flash operation and real signatures from throwaway keys. It runs on plain and on encrypted slots. An emulator ran an update, both returns after a crash and the manual return on encrypted slots. None of them has been checked on a controller yet.

## Map data

`/kite-data.htm` shows what the map holds and sends, and saves it as JSON. The list comes from `GET /kite-data`, which follows the update page's PIN rule and shows keys and passwords only as set or not set.

## Native validation

Run from the firmware root. The decoder tests link the vendored C files, built without `-Werror`:

```sh
tools/run-host-tests.sh
```

The script passes an optional first argument to the proto test: a directory of server-written samples (`contracts/device/samples` in the Kustgloed project). For example, `tools/run-host-tests.sh ../contracts/device/samples`.

The certificate test checks dates, the chain walk, the clock floor, the session gate and the anchor constants. It fails when ISRG Root X1 or ISRG Root YR ends within 18 months of `SOURCE_DATE_EPOCH` or the current time. The script also runs its clock floor variant.
