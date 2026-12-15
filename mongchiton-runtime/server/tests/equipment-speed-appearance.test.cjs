const assert = require('node:assert/strict');
const { test } = require('node:test');
const { Writer } = require('../src/network/codec.cjs');
const timing = require('../src/combat/timing.cjs');
const createGameplay = require('../src/gameplay/gameplay.cjs');
const { World } = require('../src/world/world.cjs');

function setup(t, itemIds) {
  const role = {
    id: 100001, name: 'Gear Test', level: 50, party: 1, head: 10, sex: 0,
    scene: 20001, x: 90, y: 94,
    inventory: {
      pages: 1, originalCatalogVersion: 2,
      slots: itemIds.map((id, i) => ({ id, slot: 100 + i, count: 1 })),
    },
  };
  const ws = { role, ready: true };
  const observer = { ready: true };
  const world = new World({ enter() {}, leave() {} });
  for (const [id, peer] of [[role.id, ws], [role.id + 1, observer]]) {
    peer.entity = { id, peer, scene: role.scene, x: role.x, y: role.y };
    world.add(peer.entity);
  }
  const packets = [];
  const game = createGameplay({
    clients: new Set([ws]), world, save() {},
    send(peer, id, write) {
      const writer = new Writer();
      write(writer);
      packets.push({ peer, id, body: writer.bytes() });
    },
  });
  game.init(role);
  t.after(() => { game.effects.close(); game.jump.close(); });

  function request(id, write) {
    packets.length = 0;
    assert.equal(game.handle(ws, id, write(new Writer()).bytes()), true);
  }
  const equip = slot => request(261, w => w.i16(slot).u8(1).i16(0));
  const unequip = (slot, target = 0) => request(261, w => w.i16(slot).u8(2).i16(target));
  const packet = (id, peer = ws) => packets.findLast(p => p.id === id && p.peer === peer)?.body;
  return { role, ws, game, request, packet, equip, unequip, observer };
}

test('worn items set attack and movement speed through equip, same-slot swap, and unequip', t => {
  // Phụng Đối Bội (+100 attack speed), Giang Đối Bội, Chí Tôn Hài (+20 movement), Bì Ngoa.
  const { role, ws, game, request, packet, equip, unequip } = setup(t, [60700, 60100, 106999, 106111]);
  const expectSpeed = (attack, movement, changedMovement) => {
    assert.equal(timing.attackSpeed(role), attack);
    assert.equal(game.movementSpeed(ws), movement);
    assert.equal(packet(380).readUInt16BE(50), attack);
    assert.equal(packet(380).readUInt16BE(52), movement);
    assert.equal(packet(614)?.readUInt16BE(0), changedMovement ? movement : undefined);
  };
  const attack = () => {
    // Clear the preceding attack's timer so the next cast samples its current equipment.
    role.combat.castUntil = 0;
    delete role.combat.cooldowns[50000];
    request(6, w => w.u32(500001));
    return packet(213).readUInt32BE(5);
  };
  game.dummy(ws);
  game.sheet(ws);
  expectSpeed(100, 150, false);
  const baseCooldown = attack();

  equip(100);
  expectSpeed(200, 150, false);
  assert.ok(attack() < baseCooldown, 'the actual attack cooldown is shorter');
  equip(101);
  expectSpeed(100, 150, false);
  assert.equal(attack(), baseCooldown);
  equip(101);
  unequip(15);
  expectSpeed(100, 150, false);

  equip(102);
  expectSpeed(100, 170, true);
  // Scene entry also reports the right live movement speed for gear already worn.
  game.mounts.login(ws);
  assert.equal(packet(361).readUInt16BE(4), 170);
  equip(103);
  expectSpeed(100, 150, true);
  equip(103);
  expectSpeed(100, 170, true);
  unequip(6);
  expectSpeed(100, 150, true);
});

test('model-based weapon wear, swap and removal send the complete appearance to the wearer and nearby players', t => {
  // Mộc Côn and Tán Linh Côn have catalog models but no explicit look. The starter sword has neither.
  const { role, ws, observer, packet, equip, unequip } = setup(t, [101111, 101211, 900101, 115101]);
  function expectLook(...expected) {
    for (const peer of [ws, observer]) {
      const body = packet(116, peer);
      assert.ok(body, 'the wearer and nearby player both receive S116');
      assert.equal(body.readUInt32BE(0), role.id);
      const looks = [];
      for (let i = 0; i < body[4]; i++) {
        const offset = 5 + i * 5;
        looks.push([body[offset], body.readInt32BE(offset + 1)]);
      }
      assert.deepEqual(looks.filter(([kind]) => kind === 1 || kind === 11), expected);
    }
  }

  equip(100);
  expectLook([1, 216]);
  equip(101);
  expectLook([1, 215]);
  equip(102);
  expectLook();
  equip(102);
  expectLook([1, 215]);
  equip(103);
  expectLook([11, 10063], [1, 10063]);
  unequip(17);
  expectLook([1, 215]);
  unequip(1);
  expectLook();
});
