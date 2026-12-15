const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { test } = require('node:test');
const { WebSocket } = require('ws');
const { Writer } = require('../src/network/codec.cjs');
const { createPatcher } = require('../src/client-patches.cjs');

const build = 'v/7c1bebf98598/src';
test('both client variants expose a removable costume slot and the equip action', async () => {
  const patcher = createPatcher({ enabled: true, warn: assert.fail });
  for (const [variant, root] of [
    ['readable', 'client-readable'], ['original', 'client/cdn-mct.tepaylink.vn/h5'],
  ]) {
    for (const [name, patch, check] of [
      ['chunk-LTSCT4IL.js', 'outfit-body-slot', /am\s*===\s*64/],
      ['chunk-TP7LR553.js', 'outfit-character-slot', /64:\s*\[121,\s*164\]/],
      ['chunk-YONW573M.js', 'outfit-menu-equip', /a8\s*!==\s*7500001\s*&&\s*a8\s*!==\s*7500003/],
    ]) {
      const relative = build + '/' + name;
      const original = await fs.readFile(path.join(root, relative), 'utf8');
      const result = patcher.apply(relative, original, variant);
      assert.deepEqual(result.applied, [patch]);
      assert.match(result.text, check);
      require('acorn').parse(result.text, { ecmaVersion: 'latest', sourceType: 'module' });
    }
  }
});

function frame(id, write) {
  const w = new Writer();
  write(w);
  const body = w.bytes();
  const header = Buffer.alloc(6);
  header.writeUInt16BE(body.length + 6);
  header.writeInt32BE(id, 2);
  return Buffer.concat([header, body]);
}
function selectLook(b) {
  return Array.from({ length: b[10] }, (_, i) => [b[11 + i * 5], b.readInt32BE(12 + i * 5)]);
}
async function until(find, label) {
  for (let i = 0; i < 500; i++) {
    const found = find();
    if (found) return found;
    await delay(10);
  }
  assert.fail('Timed out waiting for ' + label);
}

test('costume and special weapons equip, swap, unequip and survive restarting and logging in', { timeout: 30000 }, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mct-special-'));
  const state = path.join(dir, 'state.json');
  const port = 43161;
  const id = 100001;
  const armor = { slot: 3, id: 103111, count: 1 };
  const role = {
    id, account: 'gear', name: 'Gear Test', level: 100, party: 1, sex: 0, head: 10, body: 158, scene: 20001, x: 85, y: 92,
    inventory: {
      pages: 1, originalCatalogVersion: 2,
      slots: [armor, ...[7500001, 119101, 309691, 7500003, 119102, 116301].map((item, i) => ({
        slot: 100 + i, id: item, count: 1,
      }))],
    },
  };
  await fs.writeFile(state, JSON.stringify({ roles: [role], next: id + 1 }));
  let server, ws;
  let packets = [];
  let errors = '';
  const send = (opcode, write) => ws.send(frame(opcode, write));
  const find = (opcode, matches) => packets.find(b => b.readInt32BE(2) === opcode && (!matches || matches(b)));
  const wait = (opcode, matches) => until(() => find(opcode, matches), 'S' + opcode);
  const look = async () => new Map(selectLook(await wait(116)));
  async function connect() {
    packets = [];
    server = spawn(process.execPath, ['server/index.cjs'], {
      env: { ...process.env, OPEN_LOGIN: '1', MYSQL_URL: '', REDIS_URL: '', OFFLINE: '1',
        PORT: String(port), STATE_FILE: state, SAVE_INTERVAL_MS: '60000' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    server.stderr.on('data', chunk => { errors += chunk; });
    await once(server.stdout, 'data');
    const response = await fetch(`http://127.0.0.1:${port}/api/login`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ account: 'gear' }),
    });
    const { token } = await response.json();
    assert.ok(token);
    ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    await once(ws, 'open');
    ws.on('message', b => packets.push(b));
    send(1, w => w.u16(3).str(token).i32(id));
    const scene = await wait(102);
    assert.ok(find(380), 'login sends a valid character sheet');
    send(2, w => w.i32(scene.readInt32BE(6)));
    return look();
  }
  async function close() {
    ws?.terminate();
    ws = null;
    if (server && server.exitCode === null) {
      const stopped = once(server, 'exit');
      server.kill();
      await stopped;
    }
    server = null;
  }
  async function wear(slot, mode, destination = 0) {
    packets.length = 0;
    send(261, w => w.i16(slot).u8(mode).i16(destination));
    await wait(241, b => b[6] === 1);
    const sheet = await wait(380);
    return new Map(selectLook(await wait(116, b => packets.indexOf(b) > packets.indexOf(sheet))));
  }
  async function savedSlots() {
    const saved = JSON.parse(await fs.readFile(state, 'utf8')).roles.find(r => r.id === id);
    return new Map(saved.inventory.slots.map(item => [item.slot, item.id]));
  }

  try {
    await connect();
    assert.equal((await wear(100, 1)).get(8), 777834731);
    assert.equal((await wear(101, 1)).get(1), 7778328);
    assert.equal((await wear(102, 1)).get(1), 10133);
    assert.ok(find(380).readInt32BE(6 + 34) > 38888888, 'attack is encodable with the sword worn');

    packets.length = 0;
    send(271, w => w.i32(119101));
    assert.equal((await wait(254)).readInt32BE(6), 119101);
    assert.equal((await look()).get(1), 7778328);
    await close();

    let slots = await savedSlots();
    assert.deepEqual([slots.get(3), slots.get(64), slots.get(14), slots.get(18)], [103111, 7500001, 119101, 309691]);
    let restored = await connect();
    assert.equal(restored.get(8), 777834731);
    assert.equal(restored.get(1), 7778328);
    assert.equal(find(254).readInt32BE(6), 119101, 'weapon selection persists');

    assert.equal((await wear(103, 1)).get(8), 777834795);
    assert.equal((await wear(104, 1)).get(1), 7778330);
    assert.equal((await wear(105, 1)).get(1), 10135);
    assert.equal((await wear(18, 2, 112)).get(1), 7778330, 'removing the sword restores the other weapon');
    assert.equal((await wear(14, 2, 111)).has(11), false);
    assert.equal((await wear(64, 2, 110)).get(8), 152, 'removing the costume restores the armor');
    await close();

    slots = await savedSlots();
    assert.deepEqual([slots.get(3), slots.get(64), slots.get(14), slots.get(18)], [103111, undefined, undefined, undefined]);
    assert.deepEqual([103, 104, 105, 110, 111, 112].map(slot => slots.get(slot)),
      [7500001, 119101, 309691, 7500003, 119102, 116301]);
    restored = await connect();
    assert.equal(restored.get(8), 152);
    assert.equal(restored.has(11), false);
    assert.equal(errors, '', 'no packet or persistence errors');
  } finally {
    await close();
    await fs.rm(dir, { recursive: true, force: true });
  }
});
