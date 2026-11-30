import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dataDir = mkdtempSync(join(tmpdir(), 'runetracker-filter-'));
process.env.DATA_DIR = dataDir;

const [{ default: spamfilter }, { buildFilterMessage, handleSettingsInteraction, SPAM_PRESETS }, db] = await Promise.all([
  import('../src/commands/spamfilter.js?test=panel'),
  import('../src/commands/settings.js?test=filter-panel'),
  import('../src/db/index.js'),
]);

after(() => rmSync(dataDir, { recursive: true, force: true }));

const guildId = 'guild-filter';

function adminInteraction(extra = {}) {
  return {
    guildId,
    guild: { name: 'Filter test' },
    user: { id: 'admin-filter' },
    memberPermissions: { has: () => true },
    update: async () => {},
    reply: async () => {},
    ...extra,
  };
}

test('the interactive panel exposes presets, category toggles and an edit button', () => {
  const payload = buildFilterMessage(adminInteraction());
  assert.equal(payload.components.length, 3);
  const preset = payload.components[0].toJSON().components[0];
  assert.equal(preset.custom_id, 'filter:preset');
  assert.equal(preset.options.length, 3);
  assert.equal(payload.components[2].toJSON().components[0].custom_id, 'filter:edit');
  assert.match(payload.embeds[0].toJSON().fields[0].value, /Clue scrolls: \*\*5\+\*\* gained/);
});

test('/spamfilter with no options opens the interactive panel', async () => {
  let payload;
  await spamfilter.execute(adminInteraction({
    options: { getInteger: () => null, getNumber: () => null },
    reply: async (value) => { payload = value; },
  }));
  assert.equal(payload.ephemeral, true);
  assert.equal(payload.components[0].toJSON().components[0].custom_id, 'filter:preset');
});

test('preset buttons update every threshold at once', async () => {
  await handleSettingsInteraction(adminInteraction({
    customId: 'filter:preset',
    values: ['strict'],
    isModalSubmit: () => false,
    isMessageComponent: () => true,
  }));

  assert.deepEqual(db.getEffectiveOptions(guildId), {
    guild_id: guildId,
    track_levels: 1,
    track_bosses: 1,
    track_achievements: 1,
    track_clues: 1,
    ...SPAM_PRESETS.strict.values,
  });
});

test('the threshold modal saves the new clue threshold', async () => {
  let modal;
  await handleSettingsInteraction(adminInteraction({
    customId: 'filter:edit',
    isModalSubmit: () => false,
    isMessageComponent: () => true,
    showModal: async (value) => { modal = value; },
  }));
  assert.equal(modal.toJSON().custom_id, 'settings:spam:submit');
  assert.equal(modal.toJSON().components.length, 4);

  await handleSettingsInteraction(adminInteraction({
    customId: 'settings:spam:submit',
    isModalSubmit: () => true,
    isFromMessage: () => true,
    fields: {
      getTextInputValue: (field) => ({
        min_level: '',
        min_boss_kc: '',
        min_clue: '100',
        cooldown: '',
      })[field],
    },
  }));

  assert.equal(db.getEffectiveOptions(guildId).min_clue_notify, 100);
  assert.equal(db.getEffectiveOptions(guildId).min_boss_kc_notify, SPAM_PRESETS.strict.values.min_boss_kc_notify);
});
