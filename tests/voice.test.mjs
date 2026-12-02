// Talking with the crew out loud: voices, who a sentence is for, the quick model, and the speech services behind it. Nothing here
// touches the network: every model and speech server is a fetch stub.
import test from 'node:test';
import assert from 'node:assert/strict';
import { home, makeVorld } from './helpers/vorld.mjs';
import { startServer, call, newVorld } from './helpers/server.mjs';

const { pickVoices, genderOf, cleanGender, cleanLanguage, speechOf } = await import('../engine/server/voices.mjs');
const { nameCalled, whoAnswers, transcribe, synthesize, voiceConfig, kokoroVoice } = await import('../engine/server/voice.mjs');
const { mediate, ackFor } = await import('../engine/server/mediator.mjs');
const { askJson, firstJson, agentOf, thinking } = await import('../engine/server/think.mjs');
const { fakeClaude } = await import('./helpers/agent.mjs');
const { saveServices } = await import('../engine/server/services.mjs');
const { ensureAllHands, deleteParty } = await import('../engine/server/parties.mjs');
const { allPacks } = await import('../engine/server/vorld.mjs');

const packs = allPacks();
const services = (o) => saveServices(home, packs, o);
const reset = () => services({ listen: { provider: 'none' }, speak: { provider: 'system' } });
// the quick model is the first agent installed here: a fake one that, unless a test says otherwise, answers nothing usable
const agent = await fakeClaude({ after: (f) => process.on('exit', f) }, 'no json here');
/** Swap the global fetch for one test; `reply(url, init)` answers. */
async function withFetch(reply, fn) {
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => reply(String(url), init);
  try { return await fn(); } finally { globalThis.fetch = real; }
}

const ctx = makeVorld({ name: 'Voice Co', crew: [{ name: 'Maya', job: 'CMO', avatar: 'agent_2' }, { name: 'Liam', job: 'CTO', avatar: 'agent_1' }, { name: 'Priya', job: 'CFO' }] });
const members = ctx.crew.filter((c) => c.role === 'agent').map((c) => c.id);

test('every member has a gender from their avatar and a Gradium voice of their own, never written into the vorld', () => {
  const s = speechOf(ctx);
  assert.equal(s.maya.gender, 'female'); assert.equal(s.liam.gender, 'male');
  assert.equal(genderOf(ctx, ctx.member(ctx.companionId)), 'female');
  assert.equal(new Set(Object.values(s).map((x) => x.gradium.id)).size, ctx.crew.length, 'nobody sounds like anybody else');
  assert.deepEqual(speechOf(ctx), s, 'the same vorld always sounds the same');
  assert.ok(ctx.doc.crew.every((m) => !m.voice), 'nothing was saved');
  const v = pickVoices([{ id: 'a', gender: 'female' }, { id: 'b', gender: 'male' }], { language: 'de', seed: 'x' });
  assert.deepEqual([...v.values()].map((x) => [x.gender, x.language]), [['female', 'de'], ['male', 'de']]);
  assert.equal(cleanGender('Female'), 'female'); assert.equal(cleanGender('x'), null); assert.equal(cleanLanguage('FR-ca'), 'fr'); assert.equal(cleanLanguage('ja'), 'en');
  assert.match(kokoroVoice('auto', 'liam', 'male'), /^[ab]m_/); assert.match(kokoroVoice('', 'maya', 'female'), /^[ab]f_/); assert.equal(kokoroVoice('alloy', 'x', 'male'), 'alloy');
});

test('moves, in the words of either mode, only when asked, for the ones named (else everyone)', async () => {
  reset();
  assert.deepEqual((await mediate(ctx, 'Everyone, come to me please', members)).action, { type: 'summon', who: members });
  assert.deepEqual((await mediate(ctx, "Let's have a team meeting in the meeting room", members)).action, { type: 'gather', who: members });
  assert.deepEqual((await mediate(ctx, 'Meet me at the Party Hall', members)).action.type, 'gather');
  assert.deepEqual((await mediate(ctx, 'Maya and Liam, take a break on the sofa', members)).action, { type: 'lounge', who: ['maya', 'liam'] });
  assert.equal((await mediate(ctx, 'go to the plaza for a bit', members)).action.type, 'lounge');
  assert.deepEqual((await mediate(ctx, 'ok, back to your desks everyone', members)).action, { type: 'dismiss', who: members });
  assert.equal((await mediate(ctx, 'back to your houses', members)).action.type, 'dismiss');
  assert.equal((await mediate(ctx, 'How is the launch going?', members)).action, null);
  assert.equal(ackFor('gather', { areas: { meeting: 'Meeting Room' } }), 'Heading to the Meeting Room!');
  assert.equal(ackFor('gather', { areas: { meeting: 'Party Hall' } }), 'Heading to the Party Hall!');
  assert.equal(ackFor('summon', { one: true }), 'On my way!');
});

test('a name means that person, the whole crew means a few; talks go on and end on goodbye; standing next to someone counts', async () => {
  reset();
  assert.deepEqual(await mediate(ctx, 'Liam, how is the build?', members), { mode: 'person', who: ['liam'], end: false, action: null, via: 'rule' });
  assert.equal((await mediate(ctx, 'Maya and Priya what do you both think?', members)).mode, 'team');
  assert.deepEqual((await mediate(ctx, 'yes go on', members, { target: 'maya' })).who, ['maya']);
  assert.equal((await mediate(ctx, 'Thanks, bye!', members, { target: 'maya' })).end, true);
  assert.deepEqual((await mediate(ctx, 'How is it going?', members, { near: 'liam' })).who, ['liam']);
  assert.equal((await mediate(ctx, 'How is it going?', members, { near: null, target: 'maya' })).via, 'far');
  // no quick model: the safe choice, stay with the person, else the crew
  const a = await mediate(ctx, 'what should we do about pricing next quarter', members, { target: 'liam' });
  assert.deepEqual([a.mode, a.who, a.via], ['person', ['liam'], 'fallback']);
  assert.equal((await mediate(ctx, 'what should we do about pricing next quarter', members)).via, 'fallback');
  assert.equal(nameCalled(ctx, 'how is the build going', members), null);
  assert.deepEqual(await whoAnswers(ctx, 'Hey Priya what do we owe?', members), ['priya']);
  assert.deepEqual(await whoAnswers(ctx, 'crew, status please', members), members);
});

test('the quick model is the first agent installed, on its fastest model: JSON back, and a safe fallback when it fails', async () => {
  agent.reply('Sure! ```json\n{"mode":"team","who":["priya"]}\n```');
  const r = await mediate(ctx, 'What is our runway looking like?', members);
  assert.deepEqual([r.mode, r.who, r.via], ['team', ['priya'], 'model']);
  const seen = agent.seen();
  assert.equal(seen.args[seen.args.indexOf('--model') + 1], 'haiku', 'routing uses the fastest model of the agent');
  assert.match(seen.system, /"type":"object"/, 'the schema is spelled out in the instructions');
  assert.equal(seen.args[seen.args.indexOf('--tools') + 1], '', 'no tools: it only answers');
  assert.deepEqual(await whoAnswers(ctx, 'What is our runway looking like?', members), ['priya']);
  agent.reply('{"who":["maya"]}');
  assert.deepEqual(await askJson({ system: 's', prompt: 'p', schema: {} }, { packs }), { who: ['maya'] });
  assert.equal(agent.seen().args[agent.seen().args.indexOf('--model') + 1], 'sonnet', 'drafting uses the middle model');
  agent.reply('no json here');
  assert.equal((await mediate(ctx, 'something else entirely', members)).via, 'fallback', 'a failing model never throws');
  assert.equal(agentOf(packs, []), null, 'with no agent found there is no quick model');
  assert.equal(agentOf(packs, ['my-own-thing']), null, 'an agent that cannot answer one question is not picked');
  assert.equal(agentOf(packs, ['opencode', 'codex']).id, 'codex', 'Claude Code, Codex, Antigravity, then OpenCode');
  assert.equal(thinking(packs), true);
  assert.throws(() => firstJson('no json here'), /JSON/);
  reset();
});

test('speech on an OpenAI-compatible server: a WAV in and words out, a sentence in and audio out, the key never in the page', async () => {
  services({ listen: { provider: 'openai_speech', base_url: 'http://localhost:8000/v1', stt_model: 'whisper-small', key_input: 'sk-1' }, speak: { provider: 'openai_speech', base_url: 'http://localhost:8000/v1', tts_model: 'kokoro', voice: 'auto' } });
  const cfg = voiceConfig(home, packs);
  assert.deepEqual([cfg.listen.provider, cfg.listen.ready, cfg.speak.provider, cfg.speak.ready, cfg.speak.voice], ['openai_speech', true, 'openai_speech', true, 'auto']);
  assert.ok(!JSON.stringify(cfg).includes('sk-1'));
  let sent;
  await withFetch(async (url, init) => {
    if (url.endsWith('/audio/transcriptions')) { sent = { url, auth: init.headers.authorization, model: init.body.get('model'), lang: init.body.get('language'), file: init.body.get('file') }; return new Response(JSON.stringify({ text: ' hello crew ' })); }
    sent = { url, body: JSON.parse(init.body) };
    return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'audio/mpeg' } });
  }, async () => {
    const wav = Buffer.alloc(100);
    assert.equal(await transcribe(home, packs, wav, { language: 'de' }), 'hello crew');
    assert.deepEqual([sent.url, sent.auth, sent.model, sent.lang, sent.file.type], ['http://localhost:8000/v1/audio/transcriptions', 'Bearer sk-1', 'whisper-small', 'de', 'audio/wav']);
    const a = await synthesize(home, packs, 'Hello there.', { who: 'liam', gender: 'male' });
    assert.deepEqual([a.mime, [...a.bytes]], ['audio/mpeg', [1, 2, 3]]);
    assert.deepEqual([sent.body.model, sent.body.input], ['kokoro', 'Hello there.']); assert.match(sent.body.voice, /^[ab]m_/);
  });
  await assert.rejects(() => transcribe(home, packs, Buffer.alloc(2)), /nothing was recorded/);
  await withFetch(() => new Response(JSON.stringify({ error: { message: 'model not found' } }), { status: 404 }), async () => {
    await assert.rejects(() => synthesize(home, packs, 'x'), /model not found/);
  });
  reset();
  await assert.rejects(() => transcribe(home, packs, Buffer.alloc(100)), /do not go through this server/);
});

test('the all-hands room: one per vorld, every agent in it, and it cannot be deleted', () => {
  const room = ensureAllHands(ctx);
  assert.deepEqual(room.party.members, members); assert.ok(room.party.all_hands);
  assert.equal(ensureAllHands(ctx).thread.id, room.thread.id);
  assert.throws(() => deleteParty(ctx, room.party.id), /stays/);
});

test('a vorld with no crew yet can still be talked to out loud: the companion is the all-hands room', async (t) => {
  await startServer(t);
  const solo = await newVorld({ name: 'Solo Voice', crew: [] });
  const room = (await call('GET', `${solo.root}/allhands`)).data;
  assert.equal(room.members.length, 1, 'just the companion');
  const said = await call('POST', `${solo.root}/voice/say`, { text: 'hello there, anyone?' });
  assert.equal(said.status, 200);
  assert.equal(said.data.mode, 'team');
  assert.ok(room.members.includes(said.data.who?.[0] ?? room.members[0]));
});

test('the API: voice config, a voice chat with one member, a move with words of the mode, and the crew', async (t) => {
  await startServer(t);
  reset();
  assert.deepEqual((await call('GET', '/api/voice/config')).data.listen, { provider: 'none', label: 'Off', ready: false });
  assert.equal((await call('GET', '/api/voice/token')).status, 503, 'no Gradium key: no token');
  const w = await newVorld({ name: 'Talk Office', mode: 'office', crew: [{ name: 'Mira', job: 'Writer' }, { name: 'Theo', job: 'Editor' }] });
  const person = (await call('POST', `${w.root}/voice/say`, { text: 'Mira, what are you writing?' })).data;
  assert.deepEqual([person.mode, person.who, person.newChat], ['person', ['mira'], true]);
  const threads = (await call('GET', `${w.root}/threads?role=mira`)).data;
  assert.ok(threads.some((x) => x.id === person.thread && /^Voice chat/.test(x.title)), 'a voice chat of the day');
  const again = (await call('POST', `${w.root}/voice/say`, { text: 'ok and then?' })).data;
  assert.deepEqual([again.mode, again.thread, again.newChat], ['person', person.thread, false], 'a follow-up stays in the same chat');
  const move = (await call('POST', `${w.root}/voice/say`, { text: "let's meet in the meeting room" })).data;
  assert.deepEqual([move.mode, move.action.type, move.ack], ['action', 'gather', 'Heading to the Meeting Room!']);
  const team = (await call('POST', `${w.root}/voice/say`, { text: 'everyone, a quick status please' })).data;
  assert.equal(team.mode, 'team'); assert.ok(team.party && team.thread);
  assert.equal((await call('POST', `${w.root}/voice/say`, { text: '' })).status, 400);
  const view = (await call('GET', `${w.root}/vorld`)).data;
  assert.ok(view.parties.some((p) => p.all_hands), 'the all-hands room is in the vorld now');
  assert.ok(view.crew.every((m) => m.gender && m.speech?.id), 'every member has a gender and a voice');
  assert.equal((await call('POST', `${w.root}/voice/end`, {})).status, 200);
});

test('streamed text is spoken sentence by sentence, and stops where the metadata starts', async () => {
  const { sentencesOf, spokenText } = await import('../engine/client/src/speechText.ts');
  let r = sentencesOf('Hello boss. We shipped v2.1 today and');
  assert.deepEqual([r.done, r.rest], [['Hello boss.'], 'We shipped v2.1 today and']);
  r = sentencesOf('Next we plan the launch.\n```ov\n{"mood":"happy"}\n```', false);
  assert.deepEqual([r.done, r.closed], [['Next we plan the launch.'], true]);
  r = sentencesOf('First, the plan.\n\nThen the details, in a second paragraph.', true);
  assert.deepEqual([r.done, r.closed], [['First, the plan.', 'Then the details, in a second paragraph.'], false], 'every paragraph is spoken, not only the first');
  assert.deepEqual(spokenText('See **this** `code` at https://x.io 🎉 and @Liam, ok.'), ['See this code at and Liam, ok.']);
});
