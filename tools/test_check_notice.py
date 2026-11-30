# SPDX-License-Identifier: EUPL-1.2
# Copyright (c) 2026 Chura IT Consultancy (Kustgloed)
import contextlib
import importlib.util
import io
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("check_notice", Path(__file__).with_name("check-notice.py"))
cn = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cn)

INI = """
[common]
lib_deps =
  owner/Alpha @ 1.0.0
  Beta = git+https://example.org/x/Beta#abc1234
  https://example.org/x/Gamma.git#def5678
[env:kite_c3]
lib_deps = ${common.lib_deps}
lib_ignore = Gamma
[env:kite_s3]
extends = env:kite_c3
lib_ignore =
[env:esp32dev]
lib_deps = owner/Alpha @ 1.0.0
"""
HEAD = "<!-- components:start -->\n| Component | Version | Licence | Source | Builds |\n| --- | --- | --- | --- | --- |\n"
ROWS = [
    "| Alpha | 1.0.0 | MIT | https://example.org/a | kite_c3, kite_s3, esp32dev |",
    "| Beta | abc1234 | LGPL-3.0 | https://example.org/b | kite_c3, kite_s3 |",
    "| Gamma | def5678 | UNVERIFIED | https://example.org/g | kite_s3 |",
]


def vendored(name, path):
    return "| %s | 1.0 | MIT | https://example.org/v (%s) | all |" % (name, path)


class CheckNoticeTests(unittest.TestCase):
    def tree(self, rows, ini=INI, folders=()):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        root = Path(temporary.name)
        (root / "platformio.ini").write_text(ini)
        (root / "platformio_override.sample.ini").write_text("")
        (root / "NOTICE.md").write_text(HEAD + "\n".join(rows) + "\n<!-- components:end -->\n")
        for folder in folders:
            (root / folder).mkdir(parents=True)
        return root

    def check(self, root):
        with contextlib.redirect_stdout(io.StringIO()):
            return cn.check(root)

    def test_matching_table_passes_and_lists_unverified(self):
        errors, unverified = self.check(self.tree(ROWS))
        self.assertEqual(errors, [])
        self.assertEqual(unverified, ["Gamma def5678"])

    def test_missing_component_fails(self):
        errors, _ = self.check(self.tree(ROWS[:2]))
        self.assertIn("missing: Gamma def5678 (kite_s3)", errors)

    def test_wrong_version_fails(self):
        errors, _ = self.check(self.tree([ROWS[0].replace("1.0.0", "1.0.1")] + ROWS[1:]))
        self.assertTrue(any(e.startswith("missing: Alpha 1.0.0") for e in errors))
        self.assertIn("extra: Alpha 1.0.1", errors)

    def test_wrong_builds_fail(self):
        errors, _ = self.check(self.tree(ROWS[:2] + [ROWS[2].replace("| kite_s3 |", "| kite_c3 |")]))
        self.assertIn("builds differ: Gamma def5678: expected kite_s3", errors)

    def test_unknown_build_fails(self):
        row = "| Core | 1 | MIT | https://example.org/c (platform) | kite |"
        errors, _ = self.check(self.tree(ROWS + [row]))
        self.assertIn("unknown build: Core 1: kite", errors)

    def test_vendored_folder_needs_a_row(self):
        errors, _ = self.check(self.tree(ROWS, folders=["wled00/src/dependencies/toki"]))
        self.assertIn("missing vendored: wled00/src/dependencies/toki", errors)

    def test_folder_name_prefix_does_not_count_as_a_row(self):
        base = "wled00/src/dependencies/"
        root = self.tree(ROWS + [vendored("Timezone", base + "timezone")], folders=[base + "time", base + "timezone"])
        errors, _ = self.check(root)
        self.assertEqual(errors, ["missing vendored: wled00/src/dependencies/time"])

    def test_lib_folders_need_a_row_except_upstream_modules(self):
        errors, _ = self.check(self.tree(ROWS, folders=["lib/Vendor", "lib/wled_espnow"]))
        self.assertEqual(errors, ["missing vendored: lib/Vendor"])

    def test_nanopb_folder_needs_a_row(self):
        path = "usermods/kite_wind/nanopb"
        errors, _ = self.check(self.tree(ROWS, folders=[path]))
        self.assertEqual(errors, ["missing vendored: " + path])
        errors, _ = self.check(self.tree(ROWS + [vendored("nanopb", path)], folders=[path]))
        self.assertEqual(errors, [])

    def test_row_for_removed_path_fails(self):
        errors, _ = self.check(self.tree(ROWS + [vendored("Gone", "wled00/src/dependencies/gone")]))
        self.assertEqual(errors, ["extra: Gone 1.0"])

    def test_row_without_pin_path_or_platform_marker_fails(self):
        errors, _ = self.check(self.tree(ROWS + ["| Stale | 2.0 | MIT | https://example.org/s | kite_c3 |"]))
        self.assertEqual(errors, ["extra: Stale 2.0"])

    def test_platform_row_is_accepted(self):
        row = "| Core | 3.0 | MIT | https://example.org/c (platform) | kite_c3 |"
        errors, _ = self.check(self.tree(ROWS + [row]))
        self.assertEqual(errors, [])

    def test_duplicate_row_fails(self):
        errors, _ = self.check(self.tree(ROWS + ROWS[:1]))
        self.assertEqual(errors, ["duplicate: Alpha 1.0.0"])

    def test_dependency_without_version_is_not_dropped(self):
        ini = INI.replace("  owner/Alpha @ 1.0.0\n", "  owner/Alpha @ 1.0.0\n  owner/Delta\n  Wire\n")
        errors, _ = self.check(self.tree(ROWS, ini=ini))
        self.assertEqual(errors, ["missing: Delta UNPINNED (kite_c3, kite_s3)"])

    def test_version_range_with_spaces_is_not_dropped(self):
        self.assertEqual(cn.pin("owner/Delta @ >=1.0 <2"), ("Delta", ">=1.0 <2"))

    def test_missing_environment_is_refused(self):
        with self.assertRaises(ValueError):
            self.check(self.tree(ROWS, ini=INI.replace("[env:esp32dev]", "[env:other]")))

    def test_local_override_is_ignored(self):
        root = self.tree(ROWS)
        (root / "platformio_override.ini").write_text("[env:kite_c3]\nlib_deps = owner/Local @ 9\n")
        errors, _ = self.check(root)
        self.assertEqual(errors, [])

    def test_this_reference_uses_the_requested_section(self):
        ini = INI.replace("[env:esp32dev]\nlib_deps = owner/Alpha @ 1.0.0\n",
                          "[base]\nlib_deps = ${this.extra}\n[env:esp32dev]\nextends = base\n"
                          "extra = owner/Alpha @ 1.0.0\n")
        errors, _ = self.check(self.tree(ROWS, ini=ini))
        self.assertEqual(errors, [])

    def test_this_env_names_the_environment(self):
        config = cn.configparser.ConfigParser(interpolation=None)
        config.read_string("[env:kite_c3]\nvalue = ${this.__env__}\n")
        self.assertEqual(cn.resolve(config, "env:kite_c3", "value"), "kite_c3")

    def test_unresolved_reference_is_refused(self):
        for reference in ("${common.typo}", "${nowhere.lib_deps}", "${this.typo}", "${sysenv.HOME}"):
            with self.subTest(reference=reference):
                ini = INI.replace("lib_deps = ${common.lib_deps}", "lib_deps = %s" % reference)
                with self.assertRaisesRegex(ValueError, "unresolved reference"):
                    self.check(self.tree(ROWS, ini=ini))

    def resolved(self, text):
        config = cn.configparser.ConfigParser(interpolation=None)
        config.read_string(text)
        return cn.resolve(config, "env:x", "key")

    def test_last_parent_wins(self):
        self.assertEqual(self.resolved("[a]\nkey = a\n[b]\nkey = b\n[env:x]\nextends = a, b\n"), "b")

    def test_common_env_section_is_the_weakest_fallback(self):
        for parents in ("base, env:parent", "env:parent, base"):
            with self.subTest(parents=parents):
                text = "[env]\nkey = common\n[base]\nkey = base\n[env:parent]\n[env:x]\nextends = %s\n" % parents
                self.assertEqual(self.resolved(text), "base")
        self.assertEqual(self.resolved("[env]\nkey = common\n[env:x]\n"), "common")

    def test_other_usermod_is_refused(self):
        for value in ("kite_wind audioreactive", "kite_wind\n  audioreactive"):
            with self.subTest(value=value):
                ini = INI.replace("[env:esp32dev]\n", "[env:esp32dev]\ncustom_usermods = %s\n" % value)
                errors, _ = self.check(self.tree(ROWS, ini=ini))
                self.assertEqual(errors, ["unchecked usermod: audioreactive (esp32dev)"])

    def test_own_usermod_without_dependencies_passes(self):
        ini = INI.replace("[env:esp32dev]\n", "[env:esp32dev]\ncustom_usermods = kite_wind\n")
        root = self.tree(ROWS, ini=ini, folders=["usermods/kite_wind"])
        (root / "usermods/kite_wind/library.json").write_text('{"name": "kite_wind", "dependencies": {}}')
        errors, _ = self.check(root)
        self.assertEqual(errors, [])

    def test_usermod_dependencies_are_refused(self):
        root = self.tree(ROWS, folders=["usermods/kite_wind"])
        (root / "usermods/kite_wind/library.json").write_text('{"dependencies": {"owner/Delta": "1"}}')
        errors, _ = self.check(root)
        self.assertEqual(errors, ["unchecked dependencies: usermods/kite_wind/library.json"])

    def test_own_prefix_is_exempt_only_in_lib(self):
        path = "wled00/src/dependencies/wled_vendor"
        errors, _ = self.check(self.tree(ROWS, folders=[path]))
        self.assertEqual(errors, ["missing vendored: " + path])

    def test_path_marker_must_be_vendored_or_web_data(self):
        folders = ["tools", "wled00/data/web", "wled00/src/dependencies/toki/sub", "lib/wled_espnow"]
        base = ROWS + [vendored("Toki", "wled00/src/dependencies/toki"), vendored("Web", "wled00/data/web")]
        for path in ("tools", "wled00/data/../../tools", "wled00/src/dependencies/toki/sub", "lib/wled_espnow"):
            with self.subTest(path=path):
                errors, _ = self.check(self.tree(base + [vendored("Odd", path)], folders=folders))
                self.assertEqual(errors, ["extra: Odd 1.0"])


if __name__ == "__main__":
    unittest.main()
