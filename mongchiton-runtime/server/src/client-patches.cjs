// Serve-time patches for the mirrored client. The files under client/ are never edited: the static
// handler in app.cjs passes each text response through apply() after the domain rewrite.
//
// Every patch is an exact-string replacement keyed by the file's path under the CDN root, and its
// `find` must occur exactly once in that file. If any patch of a file does not (another client
// build, a re-mirrored chunk), the whole file is served unpatched and a warning is logged once,
// rather than serving a half-patched chunk. CLIENT_PATCHES=0 turns the layer off.
//
// A patch sees the text actually served: by default the readable client (client-readable/, plain
// string literals, prettier-formatted), or the obfuscated mirror with CLIENT_READABLE=0, where strings
// sit in an encoded table and a patch has to replace the decoder call at the use site (`d(0x424)`).
// Give such a patch `variant: 'readable'` or `'original'`; a patch without one applies to both. The
// key is always the mirror path. docs/CLIENT-CHUNKS.md.
//
// The five patches that rewrote the quest-gate copy (Ám khí, Cung tên, the Ám khí inspect text, the
// Đan điền tab tooltip and its guide step) were removed when those systems went back to the original
// Trưởng Lão quests (508, 509, 510), so the client shows its own text again (docs/FEATURE-UNLOCKS.md).
//
// Full kungfu names (user decision, 2026-12-11): the Mộng Chí Tôn client abbreviates Độc Cô Cửu Kiếm
// and Giáng Long Thập Bát Chưởng as "Độc Cô 9 Kiếm" / "GL 18 Chưởng" on the Công pháp tab buttons, the
// GL18 panel title and the two lực chiến lines; its own tips and notices use the full names. The tab
// buttons are 80 px wide with nowrap, which is why the client shortened them, so kungfu.css lets a
// button wrap to two lines (one-line buttons keep their 20 px height). Readable form only for the JS:
// with CLIENT_READABLE=0 the encoded strings are left as they are.
const crypto = require('crypto');

const BUILD = 'v/7c1bebf98598/src/';
const DUGU = 'Độc Cô Cửu Kiếm', GL18 = 'Giáng Long Thập Bát Chưởng';
// Each entry: { id, file: BUILD + '<chunk>.js', find: "<exact text>", replace: "<text>", variant? }.
const PATCHES = Object.freeze([
  { id: 'kf-tab-dugu', file: BUILD + 'main.js', variant: 'readable',
    find: 'label: "Độc Cô 9 Kiếm",', replace: `label: "${DUGU}",` },
  { id: 'kf-tab-gl18', file: BUILD + 'main.js', variant: 'readable',
    find: 'label: "GL 18 Chưởng",', replace: `label: "${GL18}",` },
  { id: 'gl18-title', file: BUILD + 'chunk-TT4VHDC7.js', variant: 'readable',
    find: 'title: "GL 18 Chưởng",', replace: `title: "${GL18}",` },
  { id: 'power-gl18', file: BUILD + 'chunk-E7IVD3HZ.js', variant: 'readable',
    find: '"GL 18 Chưởng cộng:  "', replace: `"${GL18} cộng: "` },
  { id: 'power-dugu', file: BUILD + 'chunk-E7IVD3HZ.js', variant: 'readable',
    find: '"Độc Cô 9 Kiếm cộng: "', replace: `"${DUGU} cộng: "` },
  // Slot 64 is reserved for outfits in the local catalog. Both client variants must treat the
  // slot as worn and draw it in the character window so items can be removed normally.
  { id: 'outfit-body-slot', file: BUILD + 'chunk-LTSCT4IL.js', variant: 'readable',
    find: 'return (am >= a6 && am <= a7) || am === a8 || am === a9 || am === aa;',
    replace: 'return (am >= a6 && am <= a7) || am === a8 || am === a9 || am === aa || am === 64;' },
  { id: 'outfit-body-slot', file: BUILD + 'chunk-LTSCT4IL.js', variant: 'original',
    find: 'return am>=a6&&am<=a7||am===a8||am===a9||am===aa;',
    replace: 'return am>=a6&&am<=a7||am===a8||am===a9||am===aa||am===64;' },
  { id: 'outfit-character-slot', file: BUILD + 'chunk-TP7LR553.js', variant: 'readable',
    find: '    14: [47, 205],',
    replace: '    14: [47, 205],\n    64: [121, 164],' },
  { id: 'outfit-character-slot', file: BUILD + 'chunk-TP7LR553.js', variant: 'original',
    find: '0xe:[0x2f,0xcd]},m=[0x79,0xcd]',
    replace: '0xe:[0x2f,0xcd],64:[121,164]},m=[0x79,0xcd]' },
  { id: 'outfit-menu-equip', file: BUILD + 'chunk-YONW573M.js', variant: 'readable',
    find: 'ac = B.includes(a8) ? ["MOVE", "MOVE_TO_CHAT"] : ["USE2", "MOVE", "MOVE_TO_CHAT"];',
    replace: 'ac = B.includes(a8) && a8 !== 7500001 && a8 !== 7500003 ? ["MOVE", "MOVE_TO_CHAT"] : ["USE2", "MOVE", "MOVE_TO_CHAT"];' },
  { id: 'outfit-menu-equip', file: BUILD + 'chunk-YONW573M.js', variant: 'original',
    find: 'ac=B[i(0xc3)](a8)?[i(0x11a),i(0xb4)]:[i(0xb5),i(0x11a),i(0xb4)];',
    replace: 'ac=B[i(0xc3)](a8)&&a8!==7500001&&a8!==7500003?[i(0x11a),i(0xb4)]:[i(0xb5),i(0x11a),i(0xb4)];' },
  { id: 'kf-tab-wrap', file: 'v/7c1bebf98598/css/kungfu.css',
    find: '.kf-menu-btn{position:relative;isolation:isolate;width:80px;height:20px;padding:0;border:0;background:none;color:var(--c-blue50);text-align:center;line-height:19px;white-space:nowrap;cursor:pointer}',
    replace: '.kf-menu-btn{position:relative;isolation:isolate;width:80px;min-height:20px;height:auto;padding:3px 2px;border:0;background:none;color:var(--c-blue50);text-align:center;line-height:14px;white-space:normal;cursor:pointer}' },
]);

function count(text, find) {
  let n = 0;
  for (let i = text.indexOf(find); i >= 0; i = text.indexOf(find, i + find.length)) n++;
  return n;
}

function createPatcher({ enabled = process.env.CLIENT_PATCHES !== '0', patches = PATCHES, warn = console.warn } = {}) {
  const byFile = new Map();
  for (const p of patches) {
    if (!p.find || p.find === p.replace) throw Error('client patch ' + p.id + ': empty or no-op');
    if (p.variant && p.variant !== 'readable' && p.variant !== 'original') throw Error('client patch ' + p.id + ': unknown variant ' + p.variant);
    if (!byFile.has(p.file)) byFile.set(p.file, []);
    byFile.get(p.file).push(p);
  }
  const warned = new Set();
  // file -> {key, text, etag}: the last result, so a 1.9 MB main.js is patched once per content.
  const cache = new Map();

  // Returns { text, applied: [ids], etag } where etag is set only when the file was patched.
  // `variant` ('readable' | 'original') selects the patches written for that form of the file.
  function apply(file, text, variant) {
    const all = enabled ? byFile.get(file) : undefined;
    const list = all && variant ? all.filter((p) => !p.variant || p.variant === variant) : all;
    if (!list || !list.length) return { text, applied: [], etag: null };
    const key = crypto.createHash('sha1').update(text).digest('hex');
    const hit = cache.get(file);
    if (hit && hit.key === key) return hit.result;
    const bad = list.filter((p) => count(text, p.find) !== 1);
    let result;
    if (bad.length) {
      if (!warned.has(file + key)) {
        warned.add(file + key);
        warn(
          `[client-patches] ${file}: ${bad.map((p) => `${p.id} (khớp ${count(text, p.find)} lần, cần đúng 1)`).join(', ')}` +
            ' — phục vụ file gốc không vá. Bản client khác build 7c1bebf98598? Cập nhật server/src/client-patches.cjs.',
        );
      }
      result = { text, applied: [], etag: null };
    } else {
      let out = text;
      for (const p of list) out = out.replace(p.find, () => p.replace);
      const etag = '"vlcm-' + crypto.createHash('sha1').update(out).digest('hex').slice(0, 20) + '"';
      result = { text: out, applied: list.map((p) => p.id), etag };
    }
    cache.set(file, { key, result });
    return result;
  }
  return { apply, enabled, files: [...byFile.keys()] };
}

module.exports = { createPatcher, PATCHES, count };
