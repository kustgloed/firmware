<!--
SPDX-License-Identifier: EUPL-1.2
Copyright (c) 2026 Chura IT Consultancy (Kustgloed)
-->

# Third-party notices

The kite usermod declares no direct PlatformIO libraries. It uses code
vendored by the upstream firmware and libraries provided by the selected
board frameworks. See the pinned [PlatformIO configuration](../platformio.ini)
and the existing notices under [vendored dependencies](../wled00/src/dependencies/).

The component list is in [NOTICE.md](../NOTICE.md#third-party-components).

The HTTPS builds also embed ISRG Root X1 and ISRG Root YR, public trust anchors from
[Let's Encrypt](https://letsencrypt.org/certificates/).

## Open checks before device binaries are distributed

- **Timezone (CC BY-SA 3.0)** — verify the provenance of the vendored
  revision and compatibility of its terms for binary distribution.
- **NeoPixelBus (LGPL-3.0-or-later)** — confirm the exact version linked in each
  shipped build and satisfy the applicable notice, source, and relinking
  requirements.

These checks apply to device binary distribution. The source can be made
public with its component notices.
