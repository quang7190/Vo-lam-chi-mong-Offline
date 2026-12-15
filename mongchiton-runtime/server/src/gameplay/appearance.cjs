// Original client: LOOK_REALM=52, thresholds from chunk-YK442HTZ; EntityLook=116.
const thresholds=[100,250,450,700,1000,1400,1900];
function realm(role){const total=Object.values(role.known||{}).reduce((sum,k)=>sum+(Number.isSafeInteger(k.level)&&k.level>0?k.level:0),0);return thresholds.filter(n=>total>=n).length}
function entries(role){const look=(role.look||[]).filter(e=>e.kind!==52&&e.kind!==7);const level=realm(role);if(level)look.push({kind:52,avatar:level});
// Local full-meridian aura uses the existing looping eid2882 effect asset.
if(role.meridian?.tier===1&&role.meridian?.hoThe&&role.meridian.process?.every((id,i)=>id===(i+1)*100+1)){const i=look.findIndex(e=>e.kind===6);if(i>=0)look.splice(i,1);look.push({kind:6,avatar:2882})}
const mount=require('./mounts.cjs').ridden(role);const mi=look.findIndex(e=>e.kind===2);if(mi>=0)look.splice(mi,1);if(mount)look.push({kind:2,avatar:require('./mounts.cjs').model({...mount,horseId:role.mounts.rideSkin||mount.horseId}).avatar});
// Reuse the shipped ground aura; a full-meridian aura already occupies this slot.
if(role.pveComboUntil>Date.now()&&!look.some(e=>e.kind===6))look.push({kind:6,avatar:2882});
const fighting=role.mounts?.list.find(m=>m.id===role.mounts.fightId);const fi=look.findIndex(e=>e.kind===30);if(fi>=0)look.splice(fi,1);if(fighting)look.push({kind:30,avatar:fighting.horseId});
const skinIndex=look.findIndex(e=>e.kind===56);if(skinIndex>=0)look.splice(skinIndex,1);if(fighting&&role.mounts.fightSkin)look.push({kind:56,avatar:role.mounts.fightSkin});
const langba=require('../movement/jump-appearance.cjs').flags(role);const li=look.findIndex(e=>e.kind===53);if(li>=0)look.splice(li,1);if(langba)look.push({kind:53,avatar:langba});
// Hoa Sơn Luận Kiếm: the client marks a sword carrier by looking for one of the four avatars in
// look kind 1 (chunk-IHQ6HGSG `_` = 1, read by main.js's carrier check `wC`). role.huashan.sword
// holds the sword type, 0 when empty.
const carried=role.huashan?.sword&&require('../../data/huashan.json').swords.find(s=>s.type===role.huashan.sword);
const wi=look.findIndex(e=>e.kind===1);if(wi>=0)look.splice(wi,1);if(carried)look.push({kind:1,avatar:carried.look});
// Worn gear and the binh-khí weapons (cung/ống tiêu) whose model the client tables name
// (server/data/item-assets.json `look`, merged into the catalog by src/data/items.cjs) fill the
// look kind they draw in, unless something above already holds that kind. Gear without a known
// model leaves the look unchanged.
for(const e of [...gearLooks(role),...weaponLooks(role)])if(!look.some(v=>v.kind===e.kind))look.push(e);
if(role.meditating)look.push({kind:7,avatar:1});
return look}
// Original-server equipment-position -> S116 look kind; the avatar is the item's own `model`. Confirmed
// by decoding the inspect packet (S513, rank.store.requestPlayer) of 25 full-gear leaderboard characters
// plus our own look (resolved-data/captured/appearance-look-kinds.json): pos 1 -> kind 1 (17 chars),
// pos 2 -> kind 9 (16), pos 3 -> kind 8 (25/25). Only weapon (1,2), body (3) and the special weapons
// (神器 14, 游龙之刃 17, 轩辕剑 18) carry a model and draw; accessories (helmet/belt/gloves/boots/necklace/
// 玉佩 = 4-13,16) have model 0 and draw nothing. A special weapon owns kind 11 AND takes over the
// hand-weapon layer (kind 1).
const POSITION_LOOK_KIND = { 1: 1, 2: 9, 3: 8, 64: 8 };
const WEAPON_LOOK_SLOTS = [17, 18, 14];
const isWeaponLookSlot = slot => WEAPON_LOOK_SLOTS.includes(slot);
function selectedGearWeapon(role) {
  const worn = role.inventory?.slots || [];
  const defs = gearDefs();
  const weapons = WEAPON_LOOK_SLOTS.map(slot => {
    const item = worn.find(it => it.slot === slot);
    const def = defs.get(item?.id);
    return def?.position === slot ? def : null;
  }).filter(Boolean);
  return weapons.find(def => def.id === role.weaponLookId) || weapons[0];
}
function gearModelKind(def) {
  if (!(def?.model > 0)) return 0;
  return isWeaponLookSlot(def.position) ? 11 : POSITION_LOOK_KIND[def.position] || 0;
}
function hasGearLook(def) {
  return (def?.look?.kind > 0 && def.look.avatar > 0) || gearModelKind(def) > 0;
}
function gearLooks(role){
  const defs=gearDefs();
  const worn=(role.inventory?.slots||[]).filter(it=>it.slot<100).map(it=>defs.get(it.id)).filter(Boolean);
  const out=[];
  const push=(kind,avatar)=>{if(kind>0&&avatar>0&&!out.some(e=>e.kind===kind))out.push({kind,avatar})};
  // Items the client tables give an explicit look (cung/ống tiêu kind-5) keep that look.
  for(const d of worn)if(d.look?.kind>0&&d.look.avatar>0)push(d.look.kind,d.look.avatar);
  // A special weapon (神器/游龙之刃/轩辕剑) first: it owns kind 11 and overrides the hand-weapon kind 1.
  const art=selectedGearWeapon(role);
  if(art?.model>0){push(11,art.model);push(1,art.model)}
  const outfit=worn.find(d=>d.position===64&&d.model>0);
  if(outfit)push(8,outfit.model);
  // Position-driven gear looks drawn from the item's model.
  for(const d of worn){const k=gearModelKind(d);if(k!==11)push(k,d.model)}
  return out}
// A cung (bow) or ống tiêu (flute) lives in role.weapon (gameplay/weapon.cjs), not an equip slot.
// When the player has one active and set visible, the client should wear its avatar: the bow/flute
// item's catalog look (kind 5, see item-assets.json). The bow takes the one kind-5 back slot when
// both are visible. A cung/flute with no catalog look (none populated) draws nothing.
function weaponLooks(role){
  const s=role.weapon;if(!s)return [];
  const maps=weaponLookMaps();const out=[];
  const add=look=>{if(look?.kind>0&&look.avatar>0&&!out.some(e=>e.kind===look.kind))out.push({kind:look.kind,avatar:look.avatar})};
  if(s.bow?.use&&s.bow?.visible&&s.bow?.id)add(maps.bow.get(s.bow.id));
  if(s.xiao?.use&&s.xiao?.visible&&s.xiao?.id)add(maps.xiao.get(s.xiao.id));
  return out}
let defsById=null;const gearDefs=()=>defsById??=new Map(require('./inventory.cjs').itemDefinitions.map(d=>[d.id,d]));
// Binh-khí step id -> the catalog look of the item it grants (weapon.json bow[].itemId / dongxiao[].itemId).
let weaponLookCache=null;
function weaponLookMaps(){return weaponLookCache??=(()=>{const defs=gearDefs(),t=require('../../../resolved-data/client-data/weapon.json');const build=rows=>new Map(rows.map(r=>[r.id,defs.get(r.itemId)?.look]).filter(([,l])=>l?.kind>0&&l.avatar>0));return {bow:build(t.bow),xiao:build(t.dongxiao)}})()}
function write(w,role){const look=entries(role);w.u8(look.length);for(const e of look)w.u8(e.kind).i32(e.avatar);return w}
module.exports={realm,entries,write,gearLooks,weaponLooks,hasGearLook,isWeaponLookSlot,selectedGearWeapon};
