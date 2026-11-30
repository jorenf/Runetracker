import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dataDir = mkdtempSync(join(tmpdir(), 'runetracker-testnotify-'));
process.env.DATA_DIR = dataDir;

const [{ default: testnotify, buildSamples }, { queries }] = await Promise.all([
  import('../src/commands/testnotify.js?test=trigger'),
  import('../src/db/index.js'),
]);

after(() => rmSync(dataDir, { recursive: true, force: true }));

const guildId = 'guild-notify';

function makeInteraction({ admin = true, options = {}, sent = [] } = {}) {
  const state = { payload: null };
  return {
    sent,
    get payload() { return state.payload; },
    interaction: {
      guildId,
      user: { id: 'admin-notify' },
      memberPermissions: { has: () => admin },
      options: {
        getString:  (key) => options[key] ?? null,
        getInteger: (key) => options[key] ?? null,
        getBoolean: (key) => options[key] ?? null,
      },
      client: {
        channels: {
          fetch: async () => ({ send: async (payload) => { sent.push(payload); } }),
        },
      },
      reply: async (payload) => { state.payload = payload; },
    },
  };
}

test('the boss preview matches the sample KC and uses a real Brutus image', () => {
  const embeds = buildSamples('boss', 3);
  const json = embeds[0].toJSON();
  assert.match(json.title, /Brutus · 178 KC/);
  assert.match(json.description, /3 more kills/);
  assert.match(json.thumbnail.url, /Brutus\.png/);
});

test('/testnotify previews cards privately by default', async () => {
  const ctx = makeInteraction({ options: { type: 'boss', amount: 3 } });
  await testnotify.execute(ctx.interaction);
  assert.equal(ctx.payload.ephemeral, true);
  assert.equal(ctx.payload.embeds.length, 1);
  assert.equal(ctx.sent.length, 0);
});

test('the "all" preview stays within Discord\'s 10-embed limit', () => {
  assert.equal(buildSamples('all').length, 8);
});

test('to_channel posts the preview in the configured channel', async () => {
  queries.upsertGuild.run({ guild_id: guildId, channel_id: 'channel-notify' });
  const ctx = makeInteraction({ options: { type: 'clue', to_channel: true } });
  await testnotify.execute(ctx.interaction);
  assert.equal(ctx.sent.length, 1);
  assert.equal(ctx.sent[0].embeds.length, 1);
  assert.match(ctx.payload.content, /Sent 1 test card/);
});

test('non-admins cannot use the trigger', async () => {
  const ctx = makeInteraction({ admin: false });
  await testnotify.execute(ctx.interaction);
  assert.match(ctx.payload.content, /Admin only/);
  assert.equal(ctx.sent.length, 0);
});
