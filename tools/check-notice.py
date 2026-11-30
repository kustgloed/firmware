#!/usr/bin/env python3
# SPDX-License-Identifier: EUPL-1.2
# Copyright (c) 2026 Chura IT Consultancy (Kustgloed)
"""Compare the NOTICE.md component table with PlatformIO pins and vendored folders."""
import configparser
import json
import re
import sys
from pathlib import Path

BUILDS = ("kite_c3", "kite_s3", "esp32dev")
START, END = "<!-- components:start -->", "<!-- components:end -->"
# Every folder here needs a row, except the upstream's own modules in lib/.
VENDORED = ("wled00/src/dependencies", "lib")
OWN_PREFIX = "wled_"
USERMOD = "kite_wind"
NANOPB = "usermods/kite_wind/nanopb"
# Rows for web UI files may name any path below this folder.
WEB = "wled00/data/"
FRAMEWORK_LIBS = {"SPI", "Wire"}
# A Source cell may end with "(repository path)" or "(platform)".
MARKER = re.compile(r"\s\(([^()]+)\)$")
# Versions of (platform) rows and of vendored copies are not compared with any source.
PLATFORM = "platform"


def read_ini(root):
    config = configparser.ConfigParser(interpolation=None, strict=False, inline_comment_prefixes=("#", ";"))
    # The local, ignored platformio_override.ini is not part of a release and is not read.
    config.read([root / "platformio.ini", root / "platformio_override.sample.ini"], encoding="utf-8")
    return config


def lookup(config, section, key):
    """The raw value in PlatformIO order: own section, parents (the last one first), then [env]."""
    queue, seen = (["env"] if section.startswith("env:") else []) + [section], set()
    while queue:
        name = queue.pop()
        if name in seen or not config.has_section(name):
            continue
        seen.add(name)
        if config.has_option(name, key):
            return config.get(name, key)
        queue += entries(config.get(name, "extends", fallback=""))
    return None


def resolve(config, section, key, depth=0):
    if depth > 20:
        raise ValueError("recursive reference in %s.%s" % (section, key))
    value = lookup(config, section, key)
    if value is None:
        return None

    def expand(match):
        target = section if match[1] == "this" else match[1]
        if match[1] == "this" and match[2] == "__env__" and section.startswith("env:"):
            return section.removeprefix("env:")
        # ${sysenv.*} is refused too: the table must not depend on the machine.
        found = resolve(config, target, match[2], depth + 1)
        if found is None:
            raise ValueError("unresolved reference %s in %s.%s" % (match[0], section, key))
        return found
    return re.sub(r"\$\{([^}.]+)\.([^}]+)\}", expand, value)


def pin(line):
    """(name, version) for one lib_deps line; None for a library of the framework itself."""
    alias = None
    if " = " in line:
        alias, line = (part.strip() for part in line.split(" = ", 1))
    if "://" in line:
        url, _, rev = line.partition("#")
        name = url.rstrip("/").rsplit("/", 1)[1].removesuffix(".git")
        return alias or name, rev or "UNPINNED"
    if line in FRAMEWORK_LIBS:
        return None
    spec, _, version = line.partition("@")
    name = spec.strip().rsplit("/", 1)[-1]
    return alias or name, version.strip() or "UNPINNED"


def entries(value):
    """The entries of a PlatformIO multi-value option."""
    return [item.strip() for item in re.split(r"\n|, ", value or "") if item.strip()]


def lib_pins(root):
    config, pins = read_ini(root), {}
    for build in BUILDS:
        section = "env:" + build
        if not config.has_section(section):
            raise ValueError("no environment %s" % section)
        ignored = set(entries(resolve(config, section, "lib_ignore")))
        for line in entries(resolve(config, section, "lib_deps")):
            found = pin(line)
            if found and found[0] not in ignored:
                pins.setdefault(found, set()).add(build)
    return pins


def usermod_errors(root):
    """Usermods can add libraries that lib_deps does not show, so only a dependency-free kite_wind passes."""
    config, others = read_ini(root), {}
    for build in BUILDS:
        for name in (resolve(config, "env:" + build, "custom_usermods") or "").replace(",", " ").split():
            if name != USERMOD:
                others.setdefault(name, []).append(build)
    errors = ["unchecked usermod: %s (%s)" % (name, ", ".join(builds)) for name, builds in sorted(others.items())]
    manifest = root / "usermods" / USERMOD / "library.json"
    if manifest.is_file() and json.loads(manifest.read_text(encoding="utf-8")).get("dependencies"):
        errors.append("unchecked dependencies: %s" % manifest.relative_to(root).as_posix())
    return errors


def parse_notice(text):
    if START not in text or END not in text:
        raise ValueError("NOTICE.md has no component table markers")
    rows = []
    for line in text.split(START, 1)[1].split(END, 1)[0].strip().splitlines()[2:]:
        cells = [c.strip().strip("`") for c in line.strip().strip("|").split("|")]
        if len(cells) != 5 or not all(cells):
            raise ValueError("bad component row: %s" % line)
        name, version, licence, url, builds = cells
        rows.append({"name": name, "version": version, "licence": licence, "url": url,
                     "builds": {b.strip() for b in builds.split(",")}})
    return rows


def vendored_folders(root):
    folders = []
    for base in VENDORED:
        if (root / base).is_dir():
            folders += sorted(p for p in (root / base).iterdir()
                              if p.is_dir() and not (base == "lib" and p.name.startswith(OWN_PREFIX)))
    if (root / NANOPB).is_dir():
        folders.append(root / NANOPB)
    return [folder.relative_to(root).as_posix() for folder in folders]


def check(root):
    root = Path(root)
    rows = parse_notice((root / "NOTICE.md").read_text(encoding="utf-8"))
    errors, table, marked = [], {}, set()
    pins = lib_pins(root)
    errors += usermod_errors(root)
    folders = vendored_folders(root)
    for row in rows:
        key = (row["name"], row["version"])
        label = "%s %s" % key
        if key in table:
            errors.append("duplicate: %s" % label)
        table[key] = row
        unknown = row["builds"] - set(BUILDS) - {"all"}
        if unknown:
            errors.append("unknown build: %s: %s" % (label, ", ".join(sorted(unknown))))
        marker = MARKER.search(row["url"])
        path = marker[1] if marker else None
        web = path and path.startswith(WEB) and ".." not in path.split("/") and (root / path).exists()
        if web or path in folders:
            marked.add(path)
        elif path != PLATFORM and key not in pins:
            errors.append("extra: %s" % label)
    for (name, version), builds in sorted(pins.items()):
        row = table.get((name, version))
        if row is None:
            errors.append("missing: %s %s (%s)" % (name, version, ", ".join(sorted(builds))))
        elif row["builds"] != builds:
            errors.append("builds differ: %s %s: expected %s" % (name, version, ", ".join(sorted(builds))))
        if version.startswith(("^", "~", ">")) or version == "UNPINNED":
            print("note: floating version %s %s" % (name, version))
    errors += ["missing vendored: %s" % path for path in folders if path not in marked]
    unverified = ["%s %s" % (r["name"], r["version"]) for r in rows if "UNVERIFIED" in (r["licence"] + r["version"])]
    return errors, unverified


def main():
    try:
        errors, unverified = check(Path(__file__).resolve().parent.parent)
    except (OSError, ValueError, configparser.Error) as error:
        print("check-notice: %s" % error, file=sys.stderr)
        return 1
    for item in unverified:
        print("UNVERIFIED: %s" % item)
    for item in errors:
        print("check-notice: %s" % item, file=sys.stderr)
    print("check-notice: %s" % ("FAIL" if errors else "OK"))
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
