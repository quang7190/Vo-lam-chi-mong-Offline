# Solo play

This server is often run by one person. This page lists every activity that normally needs other
players, what needs them, and what the server does when nobody else is there. Each fallback is a
**local rule**, not original behaviour. All of them live in `server/data/solo-rules.json`, and
`SOLO_RULES=/path/to/file.json` replaces that file. The multi-player path is unchanged: a fallback
applies only when the other person is offline or there are not enough humans.

Code: `server/src/gameplay/solo.cjs` (consent and stand-ins), plus small hooks in `arena.cjs`,
`wedding.cjs`, `mentor.cjs`, `social.cjs`, `death.cjs`, `pvp.cjs` and `gameplay.cjs`.
Tests: `server/tests/solo.test.cjs` (in-process) and `server/tests/solo-network.test.cjs`
(spawning, port 41810: a dungeon entry and a full Liên Đấu match over the wire).

## Building blocks

### Offline consent (`offlineConsent`)

Several actions need the other character to press "Đồng ý": a friend request, a marriage
proposal, a divorce letter, a bái sư request. If that character is **offline**, the server may
answer for them. The setting decides who can be answered for:

| value | an offline character answers for itself when it is... |
|---|---|
| `same-account` | another character on your own account |
| `alone` (default) | the above, or anyone's, but only while you are the only human online |
| `always` | anyone's, at any time |
| `off` | never (stand-ins still answer: there is nobody else to ask) |

An online character is never answered for: it gets the normal request panel. **A public server
should use `same-account`.**

### Stand-ins (`standIns`)

A fresh single-player save holds no other character to marry or learn from. On login, if the
database has no character other than the player's, the server creates two ordinary saved
characters once, on the reserved account `#solo-stand-in`, which can't log in:
- a partner of the opposite sex, at the player's level, added to the friend list;
- a master at level 60.

They never become arena bots. Delete them from the save (or set `enabled:false`) to turn this off.

## Per system

| System | Requirement found (where) | Solo design | Local rule |
|---|---|---|---|
| **Liên Đấu 3vs3** (Đấu trường) | Server: the queue only makes an offer with `perSide*2` = 6 humans (`arena.cjs` makeOffer), then everyone confirms on S920. Client: nothing extra. The arena panel only sends C900 and draws S920/S927/S928 | After `botWaitMs` in the queue, empty seats are filled with **bots** so the sides are even (1 human gives 1 vs 1). A bot copies a saved character of close level (highest DV Luận Kiếm first; never the player, someone online or a stand-in), or mirrors the player. It is drawn as a player entity (S103 kind 1) named "<name> (Bóng)". It walks (S105) and attacks (S214) on its own and takes damage through the normal cast path. A lone human skips S920. Kills, deaths, score, DV, the per-minute pay, the result panel, ranking and the C909 package all work as in a human match | `arena.*`: wait, match length (5 min), HP/damage scale, attack and step timing, level range, `reviveSecs` |
| Liên Đấu, fallen players | Server: nothing stood a fallen player up. The death prompt's "Về thành" (and its 30 s countdown) sent them to town in mid-match | Inside a live match, a fallen player stands up in place after `reviveSecs`. Any revive choice is free and in place (`death.cjs` `stay`). Anyone still down at the whistle is revived under the result panel | `arena.reviveSecs` (applies to human matches too) |
| Liên Đấu, PK mode | Client: players are attackable only in PK mode 1 (outside a team) or 3 (`pvp.cjs` header) | Inside the arena the mode is set to 1 and locked with S810 `(1,1)`. C800 can't change it, and the login push keeps the lock. Leaving restores the saved mode | none |
| Liên Đấu, entry point | Server: the return point is wherever the player registered | Registering from inside a dungeon copy is refused ("Hãy rời phó bản trước khi báo danh Liên Đấu."), so the player is never sent back to a copy that no longer exists | none |
| **Kết hôn** (wedding) | Server: C885 asks the target over S886 and needs them online; the divorce letter needs their reply; Song Phi needs them online; favour grows only while both are in one scene (`wedding.cjs`). Client: Cầu hôn is in the name menu (target frame, friend list) | With offline consent, the proposal is accepted at once (jade consumed, both married, S888 panel). A divorce letter is agreed to without the fee. Song Phi warps to where the spouse was saved. Favour grows per minute online. A fresh save gets the stand-in partner on the friend list, plus a notice pointing to "Cầu hôn" in its name menu | `offlineConsent`, `standIns.partner`, `wedding.favorPerMinute` |
| **Sư đồ** (mentor) | Server: a bái sư request (op 3) needs the other side online to reply. Cường Thân Dược can only be taken after the master hands it out that day (`mentor.cjs`) | With offline consent the request binds at once. A master who can't be online (stand-in, own character, or while alone) counts as having handed out the day's tonic. A fresh save gets the stand-in master in the candidate list | `offlineConsent`, `standIns.master` |
| **Hảo hữu** (friends) | Server: C392 sends S405 to the target, and C394 accepts. Offline targets were ignored | An offline target that may be answered for is added both ways, with a notice | `offlineConsent` |
| **Phó bản** (dungeons) | Server: a team leader triggers the ask/countdown (S671). Alone, `members.length===1` already starts at once (`instances.cjs`) | No change: one player enters a private copy, clears it and is paid (`instances.json`) | existing `instances.json` |
| **Hoa Sơn Luận Kiếm** | Server: no minimum. Swords, zone EXP, score and the schedule-end crowning work alone (`huashan.cjs`) | No change: a session played alone ends with the win, the sword and Thiên Hạ Đệ Nhất (`huashan.test.cjs`) | none |
| **Bang hội** (guild) | Server: founding needs level 30, 1,000,000 đồng and a Bang Chủ Lệnh, with no member minimum (`guild.cjs`) | No change: a one-member guild works (notice, donations, leader actions) | none |

### Not covered

- **Trận pháp** (team formations): the client allows them only for a team leader ("Chỉ đội
  trưởng mới có quyền mở hoặc thay đổi trận pháp"). The server has no formation system yet.
- **Team EXP bonus**: there is no team EXP sharing to fall back from.
- **Bang chiến / Công Thành**: not implemented. Only the DV Thành Chiến field exists.
- **Hoa Sơn kill income** needs opponents. Bots are only in the arena.
- Open hours still apply. Liên Đấu: 01:00–02:00, 09:00–12:00, 14:00–17:00, 22:30–23:30. Hoa Sơn
  follows its captured schedule. Being alone does not move them.

### Pre-existing issues found on the way (not changed)

- `/api/role/create` (`app.cjs`) does not pass `sex` to `createRole`, so every player-made
  character is sex 0. Because of this the stand-in partner is always the sex-1 one, and two
  player characters can only reach Cầu hôn through the friend-list name menu.
- PvP protects players below level 30 (`pvp.cjs`), but the arena admits players from level 20.
  Two humans of level 20–29 can't hurt each other there. Bots are unaffected, since their damage
  doesn't go through the PvP gate.
- There is no item catalog row for **Bang Chủ Lệnh** (1209), so it can't be granted or dropped
  locally. A guild can only be founded if the item is already in the bag.

## Client patches

None needed. The client has no player-count or online check of its own for these flows. It sends
C900, C651, C392, C880/C885 and C878 regardless, and draws whatever the server answers. The bot is
an ordinary player entity to the client.
