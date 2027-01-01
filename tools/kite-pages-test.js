// SPDX-License-Identifier: EUPL-1.2
// Copyright (c) 2026 Chura IT Consultancy (Kustgloed)
'use strict';

const assert = require('node:assert');
const { describe, it } = require('node:test');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const dataDir = path.join(__dirname, '..', 'wled00', 'data');
const read = (file) => fs.readFileSync(path.join(dataDir, file), 'utf8');

// Runs common.js in a sandbox with a fake document, storage and window.
function loadCommon({ stored, storageThrows, readyState = 'complete' } = {}) {
  const listeners = [];
  const store = new Map(stored ? [['kite-lang', stored]] : []);
  const opened = [];
  const makeButton = () => ({ setAttribute(k, v) { this[k] = v; } });
  const buttons = [makeButton(), makeButton()];
  const ctx = {
    document: { readyState, querySelectorAll: () => buttons, addEventListener: (ev, fn) => listeners.push([ev, fn]) },
    window: { open: (...args) => opened.push(args) },
    localStorage: {
      getItem: (k) => { if (storageThrows) throw new Error('blocked'); return store.has(k) ? store.get(k) : null; },
      setItem: (k, v) => { if (storageThrows) throw new Error('blocked'); store.set(k, v); },
    },
  };
  vm.createContext(ctx);
  vm.runInContext(read('common.js'), ctx);
  return { ctx, buttons, opened, store, listeners };
}

describe('common.js language helpers', () => {
  it('defaults to Dutch', () => {
    const { ctx } = loadCommon();
    assert.strictEqual(ctx.kiteLang(), 'nl');
    assert.strictEqual(ctx.kiteSite(), 'https://kustgloed.nl/');
    assert.strictEqual(ctx.kiteSite('status-lamp/'), 'https://kustgloed.nl/status-lamp/');
  });

  it('uses the stored English choice', () => {
    const { ctx } = loadCommon({ stored: 'en' });
    assert.strictEqual(ctx.kiteLang(), 'en');
    assert.strictEqual(ctx.kiteSite('firmware-update/'), 'https://kustgloed.nl/en/firmware-update/');
  });

  it('ignores an unknown stored value', () => {
    assert.strictEqual(loadCommon({ stored: 'de' }).ctx.kiteLang(), 'nl');
  });

  it('falls back to Dutch when storage is blocked', () => {
    const { ctx } = loadCommon({ storageThrows: true });
    assert.strictEqual(ctx.kiteLang(), 'nl');
    ctx.kiteSetLang('en'); // must not throw
  });

  it('stores the chosen language', () => {
    const { ctx, store } = loadCommon();
    ctx.kiteSetLang('en');
    assert.strictEqual(store.get('kite-lang'), 'en');
  });

  it('no longer carries the upstream documentation helpers', () => {
    const { ctx } = loadCommon();
    assert.strictEqual(typeof ctx.H, 'undefined');
    assert.strictEqual(typeof ctx.GH, 'undefined');
  });
});

describe('common.js home icon', () => {
  it('fills every help button with an icon and a Dutch label', () => {
    const { buttons, opened } = loadCommon();
    for (const b of buttons) {
      assert.match(b.innerHTML, /<svg/);
      assert.strictEqual(b.title, 'Kustgloed-website');
      assert.strictEqual(b['aria-label'], 'Kustgloed-website');
    }
    buttons[0].onclick();
    assert.deepStrictEqual(opened[0], ['https://kustgloed.nl/', '_blank', 'noopener,noreferrer']);
  });

  it('uses the English label and site', () => {
    const { buttons, opened } = loadCommon({ stored: 'en' });
    assert.strictEqual(buttons[0].title, 'Kustgloed website');
    buttons[0].onclick();
    assert.strictEqual(opened[0][0], 'https://kustgloed.nl/en/');
  });

  it('waits for DOMContentLoaded while the page is still loading', () => {
    const { buttons, listeners } = loadCommon({ readyState: 'loading' });
    assert.strictEqual(buttons[0].innerHTML, undefined);
    assert.strictEqual(listeners[0][0], 'DOMContentLoaded');
    listeners[0][1]();
    assert.match(buttons[0].innerHTML, /<svg/);
  });
});

const helpPages = fs.readdirSync(dataDir).filter((f) => f.endsWith('.htm') && read(f).includes('class="helpB"'));

describe('help buttons', () => {
  it('finds the eight pages that have one', () => {
    assert.strictEqual(helpPages.length, 8, helpPages.join(', '));
  });

  for (const page of helpPages) {
    it(`${page} uses the shared home icon`, () => {
      const html = read(page);
      assert.ok(html.includes('<div class="helpB"><button type="button"></button></div>'), 'icon markup');
      assert.doesNotMatch(html, /\bHW?\(/, 'no upstream documentation call');
      assert.match(html, /(l\.src\s*=\s*|src=)["']common\.js["']/, 'loads common.js');
    });
  }
});

// Evaluates the page's translation table and compares the NL and EN keys.
function assertSameKeys(html) {
  const T = vm.runInNewContext('(' + html.match(/const T = (\{[\s\S]*?\n\t+\});/)[1] + ')');
  assert.deepStrictEqual(Object.keys(T.en).sort(), Object.keys(T.nl).sort());
}

describe('welcome page', () => {
  const html = read('welcome.htm');

  it('is self-contained Kustgloed copy in both languages', () => {
    assert.match(html, /<script src="common\.js">/);
    assert.match(html, /Welkom bij Kustgloed/);
    assert.match(html, /Welcome to Kustgloed/);
    assert.doesNotMatch(html, /wled\.me|data:image|WLED/i);
  });

  it('links the hub tiles, the lamp manual and the test button', () => {
    assert.doesNotMatch(html, /\.\/settings/);
    assert.match(html, /data-t="wifiT"/);
    assert.match(html, /href="\.\/update"/);
    assert.match(html, /data-site="status-lamp\/"/);
    assert.match(html, /kiteLinks\(\)/);
    assert.match(html, /kiteI18n\(T/);
    assert.match(html, /\/kite-lamptest\?on=/);
    assert.match(html, /testSync\(\+j\.test/, 'a reloaded page shows a running test');
    assert.doesNotMatch(html, /\/json\/state/, 'general endpoints are refused at home');
    assert.match(html, /\/kite-status/);
    assert.doesNotMatch(html, /\/json\/info/, 'general endpoints are refused at home');
  });

  it('goes to the Wi-Fi page in setup instead of the home page', () => {
    assert.match(html, /if \(setup\) \{ location\.href = '\/settings\/wifi'/);
    assert.match(html, /setup \|\| !\(location\.hash/);
    assert.match(html, /introSetup/);
  });

  it('shows the welcome screen only until the start button was used', () => {
    assert.match(html, /kite-welcomed/);
    assert.match(html, /id="start"/);
  });

  // Runs the page script with a fake document. fetch answers from the list of [path, status].
  function runPage(answers) {
    const els = {}, calls = [];
    const el = (id) => els[id] || (els[id] = { id, value: '', textContent: '', classes: new Set(/^(welcome|home|sFix|pinF)$/.test(id) ? ['hide'] : []), focus() {},
      get classList() { const c = this.classes; return { contains: (n) => c.has(n), remove: (n) => c.delete(n), add: (n) => c.add(n),
        toggle: (n, on) => { if (on === undefined ? !c.has(n) : on) c.add(n); else c.delete(n); } }; } });
    const ctx = { document: { getElementById: el, hidden: false }, location: { hash: '#home' }, localStorage: { getItem: () => null, setItem() {} },
      window: {}, setInterval() {}, setTimeout() {}, clearTimeout() {}, URLSearchParams, kiteLang: () => 'en', kiteLinks() {},
      kiteI18n: (T, paint) => { ctx.T = T; const r = () => paint('en'); return r; },
      fetch: (url, o) => { calls.push([url, o && o.method, o && o.body && String(o.body)]);
        if (url === '/kite-status') return Promise.resolve({ ok: true, json: () => ({ code: 0 }) });
        const [want, status] = answers.shift();
        assert.strictEqual(url.split('?')[0], want);
        return Promise.resolve({ ok: status === 200, status }); } };
    vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], ctx);
    return { el, calls: () => calls.filter((c) => c[0] !== '/kite-status'), T: ctx.T };
  }
  const settle = () => new Promise((r) => setTimeout(r, 5));
  const event = { preventDefault() {} };

  it('asks for the PIN when the lamp test is refused, then starts it', async () => {
    const page = runPage([['/kite-lamptest', 403], ['/settings', 401], ['/settings', 200], ['/kite-lamptest', 200]]);
    await settle();
    assert.ok(page.el('pinF').classes.has('hide'), 'hidden at first');
    page.el('test').onclick();
    await settle();
    assert.ok(!page.el('pinF').classes.has('hide'), 'shown after the refusal');
    assert.strictEqual(page.el('testM').textContent, '');
    page.el('pin').value = 'WRONGPIN';
    page.el('pinF').onsubmit(event);
    await settle();
    assert.strictEqual(page.el('pinM').textContent, 'The PIN code is wrong or is blocked for a while');
    assert.strictEqual(page.el('pin').value, '', 'the field is cleared');
    page.el('pin').value = 'GOODPIN1';
    page.el('pinF').onsubmit(event);
    await settle();
    assert.ok(page.el('pinF').classes.has('hide'));
    assert.match(page.el('testM').textContent, /Test running/);
    assert.deepStrictEqual(page.calls(), [['/kite-lamptest?on=1', 'POST', undefined], ['/settings', 'POST', 'PIN=WRONGPIN'],
      ['/settings', 'POST', 'PIN=GOODPIN1'], ['/kite-lamptest?on=1', 'POST', undefined]]);
  });

  it('starts at once in an open session, and reports another failure as an error', async () => {
    let page = runPage([['/kite-lamptest', 200]]);
    await settle();
    page.el('test').onclick();
    await settle();
    assert.match(page.el('testM').textContent, /Test running/);
    assert.ok(page.el('pinF').classes.has('hide'));
    page = runPage([['/kite-lamptest', 500]]);
    await settle();
    page.el('test').onclick();
    await settle();
    assert.strictEqual(page.el('testM').textContent, 'Could not start the test');
    assert.ok(page.el('pinF').classes.has('hide'));
  });

  it('has the same keys in both languages', () => {
    assertSameKeys(html);
  });

  it('keeps the language buttons above the animated page content', () => {
    assert.match(html, /\.lang \{[^}]*z-index: 1;/);
  });

  it('shows the brand notice below both screens', () => {
    assert.match(html, /<footer>© 2026 Kustgloed™<\/footer>\s*<script>/);
  });
});

describe('update page', () => {
  const html = read('update.htm');

  it('keeps the upload form fields and the lamp manual link', () => {
    assert.match(html, /name="OP"/);
    assert.match(html, /name="update"/);
    assert.doesNotMatch(html, /skipValidation/);
    assert.match(html, /data-site="status-lamp\/"/);
    assert.match(html, /data-site="firmware-update\/"/);
  });

  it('has the same keys in both languages', () => {
    assertSameKeys(html);
  });

  it('sends the password and the recovery choice before the file', () => {
    const form = html.slice(html.indexOf('id="upd"'), html.indexOf('</form>', html.indexOf('id="upd"')));
    const at = ['name="OP"', 'name="recovery" value="1"', 'name="update"'].map((n) => form.indexOf(n));
    assert.ok(at[0] > 0 && at[0] < at[1] && at[1] < at[2]);
  });

  it('returns to the previous version with a password POST, never a link', () => {
    assert.match(html, /<form[^>]*id="ret"[^>]*method="POST"[^>]*action="\.\/kite-return"/);
    assert.match(html.slice(html.indexOf('id="ret"')), /type="password" name="OP"/);
    assert.doesNotMatch(html, /\?revert/);
  });

  it('explains an older file, a busy controller and a wrong password', () => {
    for (const code of ['403', '409', '503']) assert.match(html, new RegExp(code + ": '\\w+'"));
  });

  it('shows progress, waits for the reboot and has a rollback hint', () => {
    assert.match(html, /upload\.onprogress/);
    assert.match(html, /waitBack/);
    assert.match(html, /rbT/);
  });
});

describe('signed update routes', () => {
  const source = (name) => fs.readFileSync(path.join(__dirname, '..', 'wled00', name), 'utf8');
  const server = source('wled_server.cpp');

  it('has no unsigned path: no skip option, no unchecked swap', () => {
    for (const name of ['wled_server.cpp', 'ota_update.cpp', 'kite_update.cpp', 'util.cpp']) {
      assert.doesNotMatch(source(name), /skipValidation|rollBack\(|canRollBack|hasArg\(F\("revert"\)\)/, name);
    }
    assert.match(source('util.cpp'), /case BOOTLOOP_ACTION_OTA:[^]{0,200}kiteSwapToOtherSlot\(\);/);
  });

  it('returns only by POST with the upload rule, before the slot is touched', () => {
    const start = server.indexOf('F("/kite-return")');
    const block = server.slice(start, server.indexOf('#else', start));
    assert.match(block, /^F\("\/kite-return"\), HTTP_POST/);
    assert.strictEqual(server.split('/kite-return').length, 2);
    const at = ['inLocalSubnet', 'checkOtaPassword', 'KiteAccess::Endpoint::UpdateUpload, otaOk', 'kiteSwapToOtherSlot()'].map((n) => block.indexOf(n));
    for (let i = 0; i < at.length; i++) assert.ok(at[i] > 0 && (i === 0 || at[i - 1] < at[i]));
  });

  it('confirms new firmware at the end of setup only', () => {
    assert.match(source('kite_update.cpp'), /extern "C" bool verifyRollbackLater\(\) \{ return true; \}/);
    const wled = source('wled.cpp');
    assert.strictEqual(wled.split('markOTAvalid();').length, 2);
    assert.match(wled, /markOTAvalid\(\);\n\}\n\nvoid WLED::beginStrip/);
  });

  it('commits no update key by accident', () => {
    const keys = source('kite_update_keys.h');
    const table = keys.slice(keys.indexOf('#else'), keys.indexOf('#endif', keys.indexOf('#else')));
    const count = Number(/KITE_UPDATE_KEY_COUNT (\d+)/.exec(table)[1]);
    assert.ok(count === 0 || count === 2);
    assert.strictEqual((table.match(/0x[0-9A-F]{2}/g) || []).length, count * 64);
    assert.doesNotMatch(keys, /PRIVATE KEY|#define KITE_UPDATE_TEST_KEYS/);
  });
});

describe('site links', () => {
  it('add the firmware version and board to each site link', async () => {
    const { ctx } = loadCommon();
    const links = [{ href: '', getAttribute: () => 'status-lamp/' }];
    ctx.document.querySelectorAll = () => links;
    ctx.fetch = () => Promise.resolve({ ok: true, json: () => ({ version: '1.2.3+abc', board: 'esp32c3' }) });
    ctx.kiteLinks();
    assert.strictEqual(links[0].href, 'https://kustgloed.nl/status-lamp/');
    await new Promise((r) => setTimeout(r, 0));
    assert.strictEqual(links[0].href, 'https://kustgloed.nl/status-lamp/?fw=1.2.3&hw=esp32c3');
  });
});

describe('status endpoint', () => {
  it('is a public read-only endpoint with the fields the home page shows', () => {
    const cpp = fs.readFileSync(path.join(__dirname, '..', 'wled00', 'wled_server.cpp'), 'utf8');
    const block = cpp.slice(cpp.indexOf('F("/kite-status")'), cpp.indexOf('AsyncCallbackJsonWebHandler* handler'));
    assert.match(block, /KiteAccess::Endpoint::Public/);
    for (const key of ['version', 'board', 'signal', 'code', 'age', 'test', 'setup']) assert.match(block, new RegExp('\\\\"' + key + '\\\\"'));
    assert.match(block, /Kite system blink code/);
    assert.match(block, /Wind data age/);
    assert.match(block, /Kite lamp test/);
  });
});

describe('lamp test endpoint', () => {
  const firmware = (name) => fs.readFileSync(path.join(__dirname, '..', 'wled00', name), 'utf8');

  it('is a POST that needs the PIN session before it hands kiteLampTest to the usermods', () => {
    const cpp = firmware('wled_server.cpp');
    const block = cpp.slice(cpp.indexOf('F("/kite-lamptest")'), cpp.indexOf('AsyncCallbackJsonWebHandler* handler'));
    assert.match(block, /HTTP_POST/);
    assert.doesNotMatch(block, /KiteAccess::Endpoint::Public/);
    const at = ['if (!gate(request, KiteAccess::Endpoint::UpdatePage)) return;', '"kiteLampTest"', 'UsermodManager::readFromJsonState'].map((n) => block.indexOf(n));
    assert.ok(at[0] > 0 && at[0] < at[1] && at[1] < at[2], at.join());
  });

  it('is the only way in: the JSON state drops the key before the usermods see it', () => {
    const json = firmware('json.cpp');
    const drop = json.indexOf('root.remove(F("kiteLampTest"))');
    assert.ok(drop > 0 && drop < json.indexOf('UsermodManager::readFromJsonState(root)'));
    const callers = fs.readdirSync(path.join(__dirname, '..', 'wled00')).filter((f) => /\.(cpp|h)$/.test(f) && !/^(html|js)_/.test(f) &&
      /UsermodManager::readFromJsonState\(\w+\);/.test(firmware(f)));
    assert.deepStrictEqual(callers.sort(), ['json.cpp', 'wled_server.cpp']);
  });
});

describe('local lamp test', () => {
  it('the usermod reads kiteLampTest from the JSON state', () => {
    const cpp = fs.readFileSync(path.join(__dirname, '..', 'usermods', 'kite_wind', 'kite_wind.cpp'), 'utf8');
    assert.match(cpp, /readFromJsonState\(JsonObject& root\) override/);
    assert.match(cpp, /root\["kiteLampTest"\]/);
    assert.match(cpp, /pixel != KiteWindStatus::STATUS_PIXEL/, 'lights every pixel, mapped or not');
    assert.match(cpp, /"Kite lamp test"/);
    assert.match(cpp, /RGBW32\(255, 100, 0, 0\), RGBW32\(255, 0, 0, 0\), RGBW32\(255, 200, 0, 0\),\s+RGBW32\(0, 255, 0, 0\), RGBW32\(0, 0, 255, 0\)/, 'orange, red, yellow, green, blue');
    assert.match(cpp, /lampTestShown = false;\s+clearLeds = true;/, 'lamps go off after the test');
  });
});

describe('setup pages', () => {
  const wifi = read('settings_wifi.htm');

  it('Wi-Fi page keeps to the station form fields and the controller script hooks', () => {
    assert.match(wifi, /function resetWiFi/);
    assert.match(wifi, /function addWiFi\(ssid/);
    assert.match(wifi, /name="D0"/);
    assert.match(wifi, /class="sip"/);
    assert.match(wifi, /name="Sf"/);
    assert.doesNotMatch(wifi, /name="ET|name="EA|name="EI/);
    assert.match(wifi, /N\(\);\s*\n\t\t\}/, 'scans on load');
  });

  it('Wi-Fi and PIN pages are translated and escape network values', () => {
    assertSameKeys(wifi);
    assert.match(wifi, /esc\(ssid\)/);
    const pin = read('settings_pin.htm');
    assert.match(pin, /name="PIN"/);
    assert.match(pin, /kiteI18n/);
  });

  it('message page shows both languages and a countdown for the Wi-Fi result', () => {
    const msg = read('msg.htm');
    assert.match(msg, /kiteI18n/);
    assert.match(msg, /getElementById\("cd"\)/);
    const cpp = fs.readFileSync(path.join(__dirname, '..', 'wled00', 'wled_server.cpp'), 'utf8');
    assert.match(cpp, /RESULT_WINDOW_MS \/ 1000/);
    assert.match(cpp, /body, 255\)/);
  });

  it('keeps the setup AP up for two minutes while a phone is connected', () => {
    const h = fs.readFileSync(path.join(__dirname, '..', 'wled00', 'kite_access.h'), 'utf8');
    assert.match(h, /RESULT_WINDOW_MS = 120000;/);
  });
});

describe('network reset', () => {
  // AI: below section was generated by an AI
  it('deletes the reset config copy and reports a failed removal', () => {
    const cpp = fs.readFileSync(path.join(__dirname, '..', 'wled00', 'cfg.cpp'), 'utf8');
    assert.match(cpp, /s_cfg_rst\[\] PROGMEM = "\/rst\.cfg\.json";/);
    const clear = cpp.match(/bool clearStations\(bool journal\) \{[\s\S]*?\n {2}\}/)[0];
    // after the early return, which a journal never takes, and before the rewrite
    assert.match(clear, /clearNeedsWrite[\s\S]*removed = KiteAccess::removeIfPresent\(WLED_FS, s_cfg_rst\);[\s\S]*return serializeConfigToFS\(\) && backupConfig\(\) && removed;/);
  });
  // AI: end
});

describe('server root route', () => {
  it('serves the welcome page instead of redirecting', () => {
    const cpp = fs.readFileSync(path.join(__dirname, '..', 'wled00', 'wled_server.cpp'), 'utf8');
    const block = cpp.slice(cpp.indexOf('#ifdef KITE_WIND_SETTINGS_HOME'), cpp.indexOf('#else', cpp.indexOf('#ifdef KITE_WIND_SETTINGS_HOME')));
    assert.match(block, /PAGE_welcome/);
    assert.doesNotMatch(block, /302/);
  });
});

describe('installed version', () => {
  it('update page strips the build suffix', () => {
    assert.match(read('update.htm'), /kiteVersion\(\)/);
    assert.match(read('common.js'), /\(j\.version \|\| ""\)\.split\("\+"\)\[0\]/);
  });

  it('security page reads /kite-version instead of the upstream version', () => {
    const html = read('settings_sec.htm');
    assert.match(html, /\/kite-version/);
    assert.match(html, /split\('\+'\)\[0\]/);
    assert.doesNotMatch(html, /<span class="sip"[^>]*>WLED ##VERSION##/);
  });
});

describe('C3 build flags', () => {
  it('kite_c3 serves the welcome page at the root path', () => {
    const ini = fs.readFileSync(path.join(__dirname, '..', 'platformio_override.sample.ini'), 'utf8');
    const start = ini.indexOf('[env:kite_c3]');
    const end = ini.indexOf('\n[', start + 1);
    assert.match(ini.slice(start, end < 0 ? undefined : end), /-D KITE_WIND_SETTINGS_HOME/);
  });
});

// AI: below section was generated by an AI
describe('network traffic', () => {
  const readRoot = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
  it('sends no usage report', () => {
    for (const file of fs.readdirSync(dataDir, { recursive: true })) {
      if (/\.(js|htm)$/.test(file)) {
        assert.doesNotMatch(read(file), /usage\.wled\.me|reportUpgradeEvent|checkVersionUpgrade|version-info/, file);
      }
    }
  });
  it('announces only the web service in Kustgloed builds', () => {
    const cpp = readRoot('wled00', 'wled.cpp');
    assert.match(cpp, /#ifndef KITE_MDNS_HTTP_ONLY[^\n]*\n\s*MDNS\.addService\("wled"[^\n]*\n\s*MDNS\.addServiceTxt\("wled"[^\n]*\n\s*#endif/);
    assert.strictEqual(cpp.match(/addService(Txt)?\("wled"/g).length, 2);
    const ini = readRoot('platformio_override.sample.ini');
    const section = (name) => ini.slice(ini.indexOf(`[env:${name}]`)).split(/\n\[/)[0];
    assert.match(section('kite_c3'), /^\s*-D KITE_MDNS_HTTP_ONLY\b/m);
    assert.match(section('kite_c3_dev'), /^build_flags\s*=\s*\$\{env:kite_c3\.build_flags\}/m);
  });
});
// AI: end

// AI: below section was generated by an AI
describe('data endpoint', () => {
  const cpp = fs.readFileSync(path.join(__dirname, '..', 'wled00', 'wled_server.cpp'), 'utf8');
  const start = cpp.indexOf('server.on(F("/kite-data")');
  const block = cpp.slice(start, cpp.indexOf('// AI: end', start));
  const fields = ['version', 'board', 'mac', 'localName', 'wifiName', 'ip', 'signal', 'serverHost', 'serverPort',
    'timeSync', 'timeServer', 'statusCode', 'dataAgeSeconds', 'display', 'successfulPolls', 'deviceKeySet', 'pinSet',
    'updatePasswordSet', 'setupPasswordSet'];

  it('uses the update page access rule', () => {
    assert.ok(start > 0);
    assert.match(block, /gate\(request, KiteAccess::Endpoint::UpdatePage\)/);
  });

  it('writes exactly the listed fields', () => {
    const written = [...block.matchAll(/out\["([A-Za-z]+)"\]\s*=/g)].map((m) => m[1]);
    assert.deepStrictEqual([...new Set(written)].sort(), [...fields].sort());
  });

  it('reads no secret value', () => {
    assert.doesNotMatch(block, /clientPass|api-key|apiKey|wsec/);
    for (const secret of ['settingsPIN', 'otaPass', 'apPass']) {
      for (const use of block.matchAll(new RegExp(secret + '(.{0,3})', 'g'))) assert.strictEqual(use[1], '[0]', secret);
    }
  });

  it('refuses to send a list cut short by a full JSON buffer', () => {
    assert.match(block, /source\.overflowed\(\) \|\| doc\.overflowed\(\)/);
    assert.ok(block.indexOf('overflowed()') < block.indexOf('serializeJson'));
  });
});
// AI: end

// AI: below section was generated by an AI
describe('data page', () => {
  const html = () => read('kite_data.htm');

  it('has both languages, a download and the PIN hint', () => {
    assert.match(html(), /kiteI18n\(T/);
    assert.match(html(), /nl:/);
    assert.match(html(), /en:/);
    assert.match(html(), /\/kite-data/);
    assert.match(html(), /download="kustgloed-map-data\.json"/);
    assert.match(html(), /href="\.\/update"/);
  });

  it('names every field of the data list in both languages', () => {
    assertSameKeys(html());
    const T = vm.runInNewContext('(' + html().match(/const T = (\{[\s\S]*?\n\t+\});/)[1] + ')');
    const cpp = fs.readFileSync(path.join(__dirname, '..', 'wled00', 'wled_server.cpp'), 'utf8');
    const fields = [...new Set([...cpp.matchAll(/out\["([A-Za-z]+)"\]\s*=/g)].map((m) => m[1]))].sort();
    for (const lang of ['nl', 'en']) assert.deepStrictEqual(Object.keys(T[lang].f).sort(), fields, lang);
  });

  it('writes values as text only', () => {
    assert.doesNotMatch(html(), /innerHTML|insertAdjacentHTML|document\.write|data-h=/);
  });

  it('is served as a public page that no file can replace', () => {
    const cpp = fs.readFileSync(path.join(__dirname, '..', 'wled00', 'wled_server.cpp'), 'utf8');
    const start = cpp.indexOf('server.on(F("/kite-data.htm")');
    assert.ok(start > 0);
    const block = cpp.slice(start, cpp.indexOf('// AI: end', start));
    assert.match(block, /KiteAccess::Endpoint::Public/);
    assert.match(block, /handleStaticContent\(request, "",.*PAGE_kite_data, PAGE_kite_data_length\)/);
    assert.match(fs.readFileSync(path.join(__dirname, 'cdata.js'), 'utf8'), /file: "kite_data\.htm",\s+name: "PAGE_kite_data"/);
  });

  it('is linked from the home page', () => {
    assert.match(read('welcome.htm'), /href="\.\/kite-data\.htm"/);
  });
});
// AI: end
