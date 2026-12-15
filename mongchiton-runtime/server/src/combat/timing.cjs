const config = require("../../data/skill-timing.json");
const skills = new Map(config.skills.map((d) => [d.id, d]));
function attackSpeed(r) {
  let speed =
    100 +
    Math.max(
      0,
      Number.isSafeInteger(r.attackSpeedBonus) ? r.attackSpeedBonus : 0,
    );
  speed += require("../gameplay/inventory.cjs").bonuses(r).attackSpeed;
  if(r.mounts)speed+=require("../gameplay/mounts.cjs").bonuses(r)[7];
  // 53019 and the ám khí status 5002 "Ám Khí Ma Mộc" (its 1.3 is a LOCAL value, weapon.cjs).
  const slowed = (id) => (r.combat?.effects?.[id]?.until || 0) > Date.now();
  if (slowed(53019) || slowed(5002)) speed /= 1.3;
  return Math.max(1, Math.min(65535, Math.floor(speed)));
}
function cooldown(r, def) {
  const d = skills.get(def.id);
  if (config.overrides[def.id]) return config.overrides[def.id];
  if (!d) return Math.max(1, def.cdOwn || 800);
  if (config.fixedTypes.includes(d.type) || config.fixedIds.includes(d.id))
    return d.baseMs;
  return Math.max(1, Math.trunc(d.baseMs / (1 + attackSpeed(r) / 1000) / 3));
}
// Shared action pacing scales alongside the client cooldown formula.
function actionDelay(r) {
  return Math.max(40, Math.trunc((800 * 1.1) / (1 + attackSpeed(r) / 1000)));
}
module.exports = { attackSpeed, cooldown, actionDelay };
