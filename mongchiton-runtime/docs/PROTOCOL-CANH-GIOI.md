# Cảnh giới protocol

Read out of the original client, build `7c1bebf98598`.

**Two different things are called "cảnh giới" in this client. Only the second one is a protocol.**

1. **Võ học cảnh giới** — the seven-tier badge drawn from the *sum of a character's skill levels*
   (thresholds `100, 250, 450, 700, 1000, 1400, 1900` in `chunk-YK442HTZ.js`, art
   `ui.jingjie.j1..j7`, shown both in the skill window and as look entry `kind = 52`). This is
   purely derived and is **already implemented** in `server/src/gameplay/appearance.cjs`
   (`realm()` + look kind 52). It has no packets of its own.
2. **Cảnh giới (Jingjie)** — the ten-realm Tàng Kinh Các progression, the third tab of the
   character window's "Mạch / Rèn luyện / Cảnh Giới / Đan điền" group. That is what the rest of
   this document describes, and it is implemented in `server/src/gameplay/jingjie.cjs` — with
   sampled balance numbers; see "What was implemented, and with which numbers" below before
   trusting any figure in `server/data/jingjie.json`.

Opcodes and readers for the whole tab group are in `chunk-R36NKMCD.js`: `p` (client → server),
`f` (server → client), `x` (system enum), `M` (status), `A` (Cảnh giới actions), `U` (config
reader), `v` (state reader). The page class is `H` in `chunk-NZQHGTL2.js` (exported as `c`),
the shared learn drawer is `E` in the same chunk, the request writers are inline in `main.js`,
and `m-canh-gioi-HDVHUCMW.js` only re-skins the page. Decode with
`node server/scripts/decode-chunk.cjs <chunk.js>`; see `docs/CLIENT-CHUNKS.md`.

All integers are big-endian (`network/codec.cjs`). Every request starts with `u8 op`.

## Shared envelope — C 740, S 750 / 751 / 758

| id | dir | body | meaning |
|---|---|---|---|
| 740 | C | `u8 system` · `u32 version` | open a tab; `version` is the cached config version (0 cold) |
| 750 | S | `u8 system` · `u32 version` · *config* | per-system config, only when the version differs |
| 751 | S | `i32 now` · `i32 max` · `u8 dollLeft` · `u16 soulCount` · `u8 dollPerDay` | chân khí (owned by `meridian.cjs`) |
| 758 | S | `u8 system` · `u8 act` · `u8 status` · `i32 a` · `i32 b` | result of any action in the block |

`system` (`x`): 1 Meridian, 2 Dantian, **3 Jingjie**, 4 Biguan, 5 Lianti, 6 Zhenqi.
`status` (`M`): 0 Fail, 1 OK, 2 Refused.

## Cảnh giới — C 743, S 755

| op | body after op | meaning |
|---|---|---|
| 1 | `i32 level` | `Upgrade` — lĩnh ngộ the next realm; the client sends `state.level + 1` |
| 2 | `i32 ?` | `Weilie` — declared in `A` but never sent by this build; Vị Liệt Tiên Ban is server-driven |

The writer is `u8 op` · `i32 value`, so **C 743 is a fixed 5-byte body**.

- **S755 state** (reader `v`): `u8 open` · `u8 level` · `u8 floor` · `i32 zhufu` · `u8 weilie`
  — a fixed **8 bytes**.
  - `open` gates the action button entirely.
  - `level` = realms already lĩnh ngộ (0..`top`).
  - `floor` = the highest Tàng Kinh Các floor cleared. The panel enables realm `n` only when
    `floor >= n` and `n === level + 1` (`actState()`: `floor >= n && (floor >= level + 1 ||
    level + 1 - floor === 1)`, then "Bắt đầu lĩnh ngộ" when `level + 1 === n`), with the
    refusal text "Thông qua Tàng Kinh Các thứ N" / "Lĩnh ngộ cảnh giới trước".
  - `zhufu` = the blessing carried across attempts; the close-confirm dialog quotes it back.
  - `weilie` shows the "Liệt Tiên Ban đã kích hoạt" banner.

- **S750 config, `system = 3`** (reader `U`):
  - `u8 top` — number of realms; then `top` rows of
    `u8 id` · `str name` · `str desc` · `str descTupo` · `i32 atk` · `i32 def` · `i32 hp` ·
    `i32 mp` · `i32 sp` · `u8 attPhai` · `u8 attGiangHo` · `u8 attOther` · `i32 itemId` ·
    `i32 itemCount` · `u16 prob` · `i32 zhufuMax`
  - `i32 itemStone`
  - `items`: `u8 n` + n × `i32 id` · `str name` · `i32 icon`

## What the panel does with each field

- `prob` is per ten-thousand: the drawer prints `prob / 100 + '%'`.
- `zhufu` / `zhufuMax` is the chúc phúc bar; the panel tip is "Nâng cấp thất bại sẽ tăng điểm
  chúc phúc, điểm chúc phúc càng cao thì tỷ lệ nâng cấp thành công lần sau càng cao". The sibling
  Luyện thể copy spells the rule out as "Trị chúc phúc đạt 900 điểm sẽ lên cảnh giới", i.e. a
  full bar is a guaranteed breakthrough, and "Trị chúc phúc được giữ qua ngày".
- The drawer reads `levels[state.level]` — the *next* realm — for `itemId`, `itemCount`,
  `zhufuMax` and `prob`, and prints "Cần: <item> <itemCount> Quyển".
- `atk` / `def` / `hp` / `mp` / `sp` are printed as the realm's flat gains;
  `attPhai` / `attGiangHo` / `attOther` as "+N Tầng" of môn phái / giang hồ / khác võ học.
- `desc` is the "Cách nâng cấp" line of the per-realm tooltip; `descTupo` is read but unused by
  this build.
- Art is `res/ui/jingjie/<level>.png` plus `ui.char.jingjie.btn.{a,b,c}` for
  done / available / locked, so `level` and `floor` also index art.
- On `Result` with `act = 1`: status Fail re-arms the auto loop, status OK closes the drawer.

## Captured constants

These are the only Cảnh giới numbers in the client; everything else arrives in S750.

- **Ten realms.** The help text: "Tàng Kinh Các có 10 tầng, mỗi tầng do top 10 người chơi (ảnh)
  của server trấn thủ … Nâng cấp cảnh giới tầng trước, mới có thể nâng tầng tiếp theo, không thể
  nâng vượt cảnh giới". The page's button-coordinate arrays `W` and `P` hold exactly 10 entries
  and `viewLevel()` falls back to `top = 10`. Entry requirement: the level-60 daily dungeon
  Tàng Kinh Các.
- **The ten floors are real scenes**, 20231–20240 in `resolved-data/volamcm/scenes.json`, named
  "Tàng Kinh Các 1".."Tàng Kinh Các 10" (`pathName` `cangjingge`, then `cangjinggeshangceng` from
  floor 8), all `isFuben: true, fubenType: 1`. So `floor` N corresponds to scene 20230 + N.
- **Upgrade material**: "Nâng cấp cần thu thập đủ 《Tàng Kinh Bí Quyển》", which
  `chunk-NZQHGTL2` also hard-codes as the fallback name "Tàng Kinh Quyển". The **item id is
  1318**, from the item → panel map `Tct` in `main.js`: `0x526` → `meridian:open` with
  `tab: 'jingjie'` (decode with `decode-chunk.cjs main.js 20000`; the default 1200-string window is
  far too small for `main.js`). That is `config.itemId` / `config.itemStone`. No icon for 1318
  exists in the mirror.
- **Vị Liệt Tiên Ban** (the `weilie` flag), from `chunk-3LTENEVM.js` `V.weilieGain` and the
  tooltip key: character attributes **+8888 tấn công, +5888 phòng thủ, +288888 sinh lực,
  +288 bạo kích, +588 né tránh**, plus the special "10% chance to trigger 3 s of invincibility;
  defence +20%, hp +50%".

- In the runtime, realm N requires character level 60 and a clear of Tàng Kinh Các floor N.
  The local dungeon in `server/data/instances.json` is available from level 50. Each time a floor
  is cleared, players on that floor receive enough Tàng Kinh Bí Quyển for one attempt at the
  matching realm. A full bag sends the books to Phi Cáp Truyền Thư. A teammate joining a run in
  progress must already have cleared the preceding floors.

## What was implemented, and with which numbers

`server/src/gameplay/jingjie.cjs` + `server/data/jingjie.json` + `server/tests/jingjie.test.cjs`.

**There is still no Cảnh giới balance table in the client**, and nothing in this work changed that:

- `server/scripts/client-data.cjs` decrypts every `data/*.json` the bundles reference. The names
  recovered from the decoded string tables of every file under `src/` are the 27 already in
  `resolved-data/client-data/_index.json`; there is no `jingjie.json`. Decrypting all 236
  `.vres` files in the mirror confirms it: 27 are those tables, the remaining 209 are scene JSON
  and VMAP terrain. The nearest thing is `kungfu.json`, which carries Dịch Cân Kinh, Độc Cô Cửu
  Kiếm and Giáng Long 18 Chưởng — not Cảnh giới.
- The realm names are not in the client either. Grepping `境界` across the decoded string table of
  every chunk returns only UI labels (`境界名称：`, `境界状态：`, `境界-位列仙班已激活`, …), and
  `res/ui/jingjie/` holds only numbered silhouettes with no baked-in text.

So, with the repo owner's explicit authorisation ("phần tỉ lệ chi phí cứ cho sample để có cảm giác
nâng cấp là được"), the realm rows are a **local balance sample**, kept strictly out of
`resolved-data/client-data/`:

| field | provenance |
|---|---|
| `top` = 10, `levels[].id` | captured |
| `levels[9].name` "Vị Liệt Tiên Ban" | captured (`境界-位列仙班已激活`) |
| `weilie` (+8888 atk, +5888 def, +288888 hp, +288 crit, +588 dodge, and the 10% / 3 s invincibility + def 20% + hp 50% special) | captured verbatim |
| `itemStone` / `levels[].itemId` = 1318, name `Tàng Kinh Bí Quyển` | captured |
| `minLevel` = 60 | captured |
| `levels[0..8].name` | **sampled** |
| `levels[].desc` / `descTupo` | **sampled** (written for this server) |
| `levels[].atk/def/hp/mp/sp` | **sampled** |
| `levels[].attPhai/attGiangHo/attOther` | **sampled** |
| `levels[].itemCount`, `prob`, `zhufuMax`, `zhufuPerFail` | **sampled** |
| item 1318's icon (5611) | **sampled** — borrowed from 2042 Bí Kíp Giáng Long |

Notes on the samples, all restated in `jingjie.json`'s `"source"` / `"_sampled"` fields:

- The nine invented names follow the standard ten-step wuxia realm ladder that *ends* in
  位列仙班 — which is exactly the captured top realm, so the ladder is a well-motivated guess, but
  it is still a guess.
- Attributes rise ~1.5× per realm (atk 80 → 3080, def = 0.6·atk, hp = 20·atk, mp = 5·atk,
  sp = 0.5·atk). The ten realms together give about +9085 atk, +5451 def, +181700 hp, +45425 mp,
  +4505 sp, deliberately the same order of magnitude as the captured Vị Liệt Tiên Ban capstone so
  the ladder and its reward stay in proportion.
- `itemCount` rises 10 → 400 and `prob` falls 8000 → 800 per ten-thousand, shaped like
  `weapon.json`'s `upRate`. `zhufuMax` rises 300 → 900; 900 is the only blessing number the client
  states anywhere, but that line belongs to the sibling Luyện thể panel's single global
  `luckyGoal`, so the top realm was merely lined up with it rather than derived from it.
- Blessing: each failure banks `zhufuPerFail` = 30, the effective rate is
  `prob + zhufu/zhufuMax × (10000 − prob)`, and a full bar is a guaranteed breakthrough. It is
  never reset by a day roll ("Trị chúc phúc được giữ qua ngày").
- `attPhai`/`attGiangHo`/`attOther` total +3 / +3 / +3 across the ten realms, matching the one
  tầng figure the client does state ("tất cả cấp võ công sẽ được +3", Kinh mạch). They are
  returned by `tiers(r)`, **not** folded into `add(r)`: they are skill levels, and the skill
  runtime owns those.
- The weilie special (a 10% proc and two percentage multipliers) cannot be expressed in the
  additive stat vector, so `special(r)` exposes it instead of it being silently dropped. No combat
  integration is claimed.
- `appearance.cjs`'s `realm()` / look kind 52 was not touched: that is the skill-level badge of
  item 1 at the top of this document, a different system that happens to share the word and the
  art folder.

## Integration checklist

**Factory** — `require("./jingjie.cjs")({ send, save, onChange, random?, now? })`:

- `send`, `save` as everywhere else; `onChange(ws)` should do what `meridian.cjs`'s does
  (`sheet`, `self` and `inventory.snapshot`). The dungeon calls `clearFloor` once per floor clear,
  using `giveFloorReward` to deliver books to the bag or by mail.
- Register in `gameplay.cjs`: `jingjie.init(r)` inside `init`, `jingjie.handle(ws, id, b)` in the
  handler chain (it returns `false` for any `system` other than 3, so its position relative to
  `meridian.handle` and `dantian.handle` does not matter), `jingjie.login(ws)` on login, and
  `jingjie.add(r)` folded into `stats()` next to `meridianAdd`. `jingjie.tiers(r)` belongs to the
  skill runtime, `jingjie.special(r)` to combat; neither belongs in `stats()`.
- `server/src/gameplay/inventory.cjs` already splices `meridian.json`'s `items` into its item
  definitions, including `jingjie.json`'s item 1318 (Tàng Kinh Bí Quyển).

**Packet ids and body sizes for `validate()`** — `module.exports.packets.sizes`:

| id | dir | size | note |
|---|---|---|---|
| 740 | C | 5 | shared with `meridian.cjs` and `dantian.cjs`; the same 5 everywhere |
| 743 | C | 5 | `u8 op` · `i32 value`; the client always sends `state.level + 1` |
| 750 | S | — | config, `system = 3` |
| 755 | S | 8 | state |
| 758 | S | 11 | result, `system = 3` |

**Role fields** (all under `role.jingjie`):

| field | range | meaning |
|---|---|---|
| `level` | 0..10 | realms lĩnh ngộ |
| `floor` | 0..10 | Highest cleared Tàng Kinh Các floor. New characters start at 0. |
| `floorTracked` | boolean | Marks the save migration. A legacy floor-10 bypass is reduced to the highest realm already learned on the first load. |
| `zhufu` | 0..`levels[level].zhufuMax` | banked chúc phúc |
| `weilie` | boolean | Vị Liệt Tiên Ban banner and bonus. Set automatically on reaching realm 10; `init()` also forces it on when `level >= top`, so it cannot be cleared out from under a maxed character. |

`open` is not a role field: it is always 1 (see the entry-requirement note above). `init()` clamps
`level`, `floor` and `zhufu`, so a hand-edited value cannot desync the panel.
