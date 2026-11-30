import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dataDir = mkdtempSync(join(tmpdir(), 'runetracker-design-'));
process.env.DATA_DIR = dataDir;

const [{ buildLevelEmbed, buildBossEmbed, buildClueEmbed, buildTotalLevelEmbed }, { notifyClues }, { queries }] = await Promise.all([
  import('../src/utils/embeds.js?test=design'),
  import('../src/services/notifier.js?test=design'),
  import('../src/db/index.js'),
]);

after(() => rmSync(dataDir, { recursive: true, force: true }));

const clueChanges = [
  { tier: 'clue_scrolls_all', oldScore: 780, newScore: 792 },
  { tier: 'clue_scrolls_hard', oldScore: 173, newScore: 181 },
  { tier: 'clue_scrolls_elite', oldScore: 84, newScore: 88 },
];

test('clue tiers are grouped into one card with progress and per-tier stats', () => {
  const json = buildClueEmbed('rosse', clueChanges).toJSON();
  assert.match(json.title, /CLUE SCROLL BURST/);
  assert.match(json.description, /12 clues/);
  assert.match(json.description, /Hard/);
  assert.match(json.description, /Elite/);

  const fields = Object.fromEntries(json.fields.map(f => [f.name, f.value]));
  assert.doesNotMatch(fields['Next clue milestone'], /[█░]/);
  assert.match(fields['Next clue milestone'], /792 \/ 1,000/);
  assert.match(fields['Next clue milestone'], /79%/);
  assert.equal(fields.Hard, '+8');
  assert.equal(fields.Elite, '+4');
});

test('a single boss gets a full progress card', () => {
  const json = buildBossEmbed('rosse', [{ boss: 'skotizo', oldKills: 0, newKills: 100 }]).toJSON();
  assert.match(json.title, /Skotizo · 100 KC/);
  const fields = Object.fromEntries(json.fields.map(f => [f.name, f.value]));
  assert.match(fields['Next KC milestone'], /40%/);
  assert.match(fields['Next KC milestone'], /100 \/ 250/);
  assert.equal(fields['📈 Gain'], '+100 KC');
});

test('level and milestone cards show a progress bar', () => {
  const level = buildLevelEmbed('rosse', {
    skill: 'attack', oldLevel: 98, newLevel: 99, oldXp: 13_000_000, newXp: 13_034_431,
  }).toJSON();
  assert.match(level.title, /Attack · Level 99/);
  const levelFields = Object.fromEntries(level.fields.map(f => [f.name, f.value]));
  assert.match(levelFields['To level 99'], /100%/);

  const milestone = buildTotalLevelEmbed('rosse', 2000).toJSON();
  const milestoneFields = Object.fromEntries(milestone.fields.map(f => [f.name, f.value]));
  assert.match(milestoneFields['Next total level'], /88%/);
  assert.match(milestoneFields['Next total level'], /2,000 \/ 2,277/);
});

test('notifyClues sends one grouped message rather than one per tier', async () => {
  queries.upsertGuild.run({ guild_id: 'guild-design', channel_id: 'channel-design' });
  const sent = [];
  const client = {
    channels: {
      fetch: async () => ({ send: async (payload) => { sent.push(payload); } }),
    },
  };

  await notifyClues(client, 'guild-design', 'rosse', clueChanges);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].embeds.length, 1);
  assert.match(sent[0].embeds[0].toJSON().title, /CLUE SCROLL BURST/);
});
