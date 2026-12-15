const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const createGameplay = require('../src/gameplay/gameplay.cjs');
const { CollisionMaps } = require('../src/map/collision.cjs');
const { Writer } = require('../src/network/codec.cjs');
const { World } = require('../src/world/world.cjs');
const { loadScenes } = require('../src/world/scene-layers.cjs');
const definitions = require('../data/tasks.json');
const data = path.resolve(__dirname, '../../resolved-data');
const { scenes } = loadScenes(path.join(data, 'scene'));
const collision = new CollisionMaps(scenes, path.join(data, 'map'));

function setup(t, level) {
  const packets = [];
  const role = { id: 1, name: 'Quest Test', level, party: 1, head: 10, copper: 20000 };
  const ws = { role, ready: true };
  const world = new World({ enter() {}, leave() {} });
  const game = createGameplay({ scenes, collision, clients: new Set([ws]), world, save() {},
    send(_, id, write) {
      const writer = new Writer();
      write(writer);
      packets.push({ id, body: writer.bytes() });
    },
  });
  game.init(role);
  t.after(() => {
    game.questSpawns.logout(ws);
    game.effects.close();
    game.jump.close();
  });

  function enter(scene, x, y) {
    if (ws.entity) world.remove(ws.entity);
    Object.assign(role, { scene, x, y });
    ws.entity = { id: role.id, scene, x, y, peer: ws };
    world.add(ws.entity);
    game.dummy(ws);
    game.questSpawns.reconcile(ws);
  }

  function request(id, write) {
    const writer = new Writer();
    write(writer);
    assert.equal(game.handle(ws, id, writer.bytes()), true);
  }

  return { enter, request, packets, role, ws, world, game };
}

const held = (role, id) => role.inventory.slots
  .filter(item => item.slot >= 100 && item.id === id)
  .reduce((total, item) => total + item.count, 0);
const taskById = id => definitions.find(task => task.id === id);

function taskRequest(player, opcode, task, npc) {
  const { sceneId, x, y, id } = npc;
  player.enter(sceneId, x, y);
  player.request(opcode, w => w.i32(id).i32(task.id));
}

function complete(player, task, nextId) {
  player.packets.length = 0;
  taskRequest(player, 304, task, task.endNpc);
  assert.ok(player.role.tasks.completed[task.id], 'hand-in recorded');
  assert.equal(player.role.tasks.active[task.id], undefined);
  if (nextId === undefined) {
    assert.equal(definitions.some(d => d.premise === task.id), false, 'this is the final quest in the chain');
    return;
  }
  assert.ok(player.packets.some(p => p.id === 322 && p.body.readInt32BE(0) === nextId && p.body[4] === 0),
    'the server marks the next quest available at hand-in');
  const next = taskById(nextId);
  taskRequest(player, 302, next, next.acceptNpc);
  assert.ok(player.role.tasks.active[nextId], 'the next quest is accepted');
}

for (const [id, item, monster, instanceOnly, next] of [
  [16227, 20213, 1700, false, 16228],
  [17843, 20025, 1800, true, 17844],
]) {
  test(`main quest ${id}: accept, kill the correct monster, hand in and accept ${next}`, t => {
    const task = taskById(id);
    const objective = task.objectives.find(o => o.id === item);
    const player = setup(t, task.level);
    const { game, role, world, ws } = player;
    role.tasks.completed[task.premise] = 1;
    taskRequest(player, 302, task, task.acceptNpc);
    assert.ok(role.tasks.active[id], 'accepted');
    assert.equal(held(role, item), 0);
    taskRequest(player, 304, task, task.endNpc);
    assert.equal(role.tasks.completed[id], undefined, 'cannot hand in before getting the item');

    player.enter(objective.sceneId, objective.x, objective.y);
    const mob = [...world.instances.get(role.scene).entities.values()].find(e => e.actor?.cfgId === monster);
    assert.ok(mob, 'real field or quest spawn');
    assert.equal(mob.private, instanceOnly ? ws.entity : undefined);
    // Exercise the standard attack and kill handlers without needing an endgame equipment loadout.
    mob.actor.hp = 1;
    const grid = collision.maps.get(role.scene);
    const adjacent = [[mob.x + 1, mob.y], [mob.x - 1, mob.y], [mob.x, mob.y + 1], [mob.x, mob.y - 1]]
      .find(([x, y]) => !grid.solid(x, y));
    assert.ok(adjacent, 'there is a walkable tile next to the monster');
    [role.x, role.y] = adjacent;
    world.move(ws.entity, ...adjacent);
    player.request(6, w => w.u32(mob.id));
    assert.equal(mob.actor.hp, 0);
    assert.equal(held(role, item), 1, 'the normal kill gives the quest item');
    if (instanceOnly) {
      assert.equal(role.tasks.active[id].counts[0], 1, 'the same boss kill counts toward the kill objective');
      game.questSpawns.reconcile(ws);
      assert.equal(game.questSpawns.mobs(ws).size, 0, 'the private monster is cleaned up once both objectives are met');
    }

    complete(player, task, next);
    assert.equal(held(role, item), 0, 'the objective item was consumed');
    for (const reward of task.rewards) assert.equal(held(role, reward.id), reward.count);
  });
}

test('quests 601 and 602: buy the exact quantities from Thạch Ba Đào and exchange them at the event NPC', t => {
  const player = setup(t, 20);
  const { role, packets, request } = player;
  const merchant = scenes.get(20002).npcs.find(npc => npc.id === 1639);
  const first = taskById(601), second = taskById(602);
  taskRequest(player, 302, first, first.acceptNpc);
  assert.ok(role.tasks.active[601], 'accepted 601');
  assert.equal(role.tasks.active[602], undefined);
  taskRequest(player, 303, first, first.endNpc);

  function buy(id, count, unitPrice) {
    player.enter(20002, merchant.x, merchant.y);
    packets.length = 0;
    request(300, w => w.i32(merchant.id));
    assert.equal(packets.find(p => p.id === 320).body.readInt32BE(8), 4, 'the merchant menu opens');
    request(266, w => w.i32(merchant.id));
    const list = packets.find(p => p.id === 246).body;
    const prices = new Map();
    for (let offset = 7; offset < list.length; offset += 8) {
      prices.set(list.readInt32BE(offset), list.readInt32BE(offset + 4));
    }
    assert.equal(prices.get(id), unitPrice, 'the shop advertises the local price');
    const before = role.copper;
    request(267, w => w.i32(merchant.id).i32(id).i32(count));
    assert.equal(held(role, id), count);
    assert.equal(role.copper, before - count * unitPrice);
  }

  buy(3004, 1, 1000);
  complete(player, first, 602);
  assert.equal(held(role, 3004), 3, 'one Chùy Lam was consumed and three were rewarded');
  taskRequest(player, 303, second, second.endNpc);

  buy(3005, 2, 3000);
  taskRequest(player, 304, second, second.endNpc);
  assert.equal(role.tasks.completed[602], undefined, 'two Chùy lục are insufficient');
  assert.equal(held(role, 3005), 2, 'an unsuccessful hand-in consumes nothing');
  player.enter(20002, merchant.x, merchant.y);
  request(266, w => w.i32(merchant.id));
  request(267, w => w.i32(merchant.id).i32(3005).i32(1));
  assert.equal(held(role, 3005), 3);

  complete(player, second);
  assert.equal(held(role, 3005), 0);
  assert.equal(held(role, 3006), 3, 'three Chùy tím were rewarded');
});
