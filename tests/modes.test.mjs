// Village and office: one engine, two ways to show a vorld. The mode is picked when a vorld is founded and changes only
// the map, the art and the words; a vorld without a mode (every vorld made before modes) stays a village.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { home, makeVorld } from './helpers/vorld.mjs';
import { startServer, call, newVorld } from './helpers/server.mjs';

const { listVorlds, vorldCtx, modeOf, modesFor } = await import('../engine/server/vorld.mjs');
const { atlasFor, sheetImage } = await import('../engine/server/art.mjs');
const { prepareCommands, commandHelp } = await import('../engine/server/agents/commands.mjs');
const { allPacks } = await import('../engine/server/vorld.mjs');

test('a vorld is a village unless it was founded as an office, and a bad mode falls back to a village', () => {
  const village = makeVorld({ name: 'Old Town' });
  assert.equal(village.mode, 'village');
  assert.equal(village.doc.mode, undefined, 'a village writes no mode: older OpenVorlds read it as before');
  assert.equal(village.scenery().kind === 'office', false);
  assert.equal(makeVorld({ name: 'Odd', mode: 'castle' }).mode, 'village');
  assert.equal(modeOf({}), 'village');
  assert.equal(modeOf({ mode: 'office' }), 'office');
});

test('an office: its own plan, theme, secretary and words, and the same crew', () => {
  const ctx = makeVorld({ name: 'Desk Co', mode: 'office', crew: [{ name: 'Mira', job: 'Writer' }, { name: 'Theo', job: 'Editor' }] });
  assert.equal(ctx.mode, 'office');
  assert.equal(ctx.doc.mode, 'office');
  assert.equal(ctx.doc.theme, 'office');
  const plan = ctx.scenery();
  assert.equal(plan.kind, 'office');
  assert.equal(plan.desks.length, 2, 'a desk for each agent, none for the secretary');
  const companion = ctx.crew.find((c) => c.role === 'companion');
  assert.equal(companion.look.form, 'person', 'the companion is a secretary at the reception');
  assert.equal(companion.job, 'Secretary');
  assert.equal(ctx.theme.areas.meeting, 'Meeting Room');
  assert.equal(ctx.theme.buildings.party_hall, 'Meeting Room');
  assert.match(ctx.crew.find((c) => c.name === 'Mira').home, /desk/);
  // the companion cannot be made a creature in an office
  assert.equal(makeVorld({ name: 'Bee Office', mode: 'office', companion: { name: 'Buzz', form: 'creature', species: 'bee' } }).crew[0].look.form, 'person');
});

test('every mode names the same four areas, each in its own words', () => {
  const modes = modesFor(allPacks());
  assert.deepEqual(modes.map((m) => m.id), ['village', 'office']);
  const keys = (m) => Object.keys(m.theme.areas).sort();
  assert.deepEqual(keys(modes[0]), ['entrance', 'home', 'lounge', 'meeting']);
  assert.deepEqual(keys(modes[1]), keys(modes[0]));
  assert.notEqual(modes[0].theme.areas.meeting, modes[1].theme.areas.meeting);
  for (const m of modes) assert.ok(m.label && m.description && m.theme.companion?.name, m.id);
});

test('the office draws its people from the office sheets, and a village from the default ones', () => {
  const v = atlasFor(makeVorld({ name: 'Sheets Village' })), o = atlasFor(makeVorld({ name: 'Sheets Office', mode: 'office' }));
  const images = (a) => a.sheets.map((s) => s.image);
  assert.ok(images(v).some((i) => /^characters/.test(i)) && !images(v).some((i) => i.startsWith('office_')));
  assert.ok(images(o).every((i) => i.startsWith('office_') || i === 'ui'), images(o).join());
  assert.ok(!images(o).some((i) => /^office_(world|buildings)/.test(i)), 'no village ground or houses in an office');
  assert.ok(images(o).includes('ui'), 'the shared icons stay');
  assert.ok(o.sheets.some((s) => s.frames.c_cat_sleep), 'the office cat');
  assert.ok(o.sheets.some((s) => s.frames.c_founder_portrait), 'portraits for the panels');
  assert.notEqual(v.revision, o.revision);
  // every office image is served, the big character sheet in pages
  const packs = allPacks();
  for (const name of images(o)) assert.ok(sheetImage(packs, name)?.length > 100, name);
  assert.equal(sheetImage(packs, 'office_nope'), null);
  assert.equal(sheetImage(packs, '__proto__'), null);
});

test('crew commands use the mode: the lobby and desks in an office, the plaza and homes in a village', () => {
  const office = makeVorld({ name: 'Cmd Office', mode: 'office', crew: [{ name: 'Mira' }] });
  const village = makeVorld({ name: 'Cmd Village', crew: [{ name: 'Quinn' }] });
  const o = prepareCommands(office, 'mira', [{ do: 'walk_to', to: 'plaza' }, { do: 'interact', with: 'coffee_bar' }, { do: 'go_home' }]).commands;
  assert.deepEqual(o.map((c) => c.label), ['walks to the lobby', 'brews a coffee at the coffee bar', 'goes back to their desk']);
  const v = prepareCommands(village, 'quinn', [{ do: 'walk_to', to: 'plaza' }, { do: 'interact', with: 'coffee_bar' }]);
  assert.deepEqual(v.commands.map((c) => c.label), ['walks to the plaza'], 'no coffee bar in a village');
  assert.match(commandHelp(office, office.companionId), /Meeting Room/);
  assert.match(commandHelp(village, village.companionId), /Party Hall/);
});

test('the API: the mode is chosen when founding, listed with its badge, and the office art is only for offices', async (t) => {
  await startServer(t);
  const boot = (await call('GET', '/api/boot')).data;
  assert.deepEqual(boot.modes.map((m) => m.id), ['village', 'office']);
  const office = await newVorld({ name: 'Badge Office', mode: 'office' }), village = await newVorld({ name: 'Badge Village' });
  const list = (await call('GET', '/api/boot')).data.vorlds;
  assert.equal(list.find((w) => w.id === office.id).mode, 'office');
  assert.equal(list.find((w) => w.id === village.id).mode, 'village');
  const view = (await call('GET', `${office.root}/vorld`)).data;
  assert.equal(view.mode, 'office');
  assert.equal(view.theme.areas.meeting, 'Meeting Room');
  assert.ok(view.theme.hint && view.office.cells.length >= 1);
  assert.equal((await call('GET', `${office.root}/office/office`)).status, 200);
  assert.equal((await call('GET', `${village.root}/office/office`)).status, 404, 'a village has no office art');
  assert.equal((await call('GET', `${office.root}/office/__proto__`)).status, 404);
  assert.equal((await call('GET', `${office.root}/logo`)).status, 404, 'no logo yet');
  // an existing vorld file without a mode is untouched and stays a village
  const file = path.join(home, 'vorlds', village.id, 'vorld.yaml');
  assert.equal(YAML.parse(fs.readFileSync(file, 'utf8')).mode, undefined);
  assert.equal(vorldCtx(village.id, { fresh: true }).mode, 'village');
  assert.ok(listVorlds().length >= 2);
});
