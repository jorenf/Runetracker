import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySpamFilter,
  hasInitializedSnapshotBaseline,
  hasRegularNotifications,
} from '../src/services/tracker.js';

const changes = {
  levels: [],
  bosses: [],
  achievements: [],
  clues: [],
};

test('filtered or disabled changes do not count as a regular notification', () => {
  assert.equal(hasRegularNotifications(
    { track_levels: 1, track_bosses: 0, track_achievements: 1, track_clues: 1 },
    { ...changes, bosses: [{ boss: 'zulrah' }] },
  ), false);
  assert.equal(hasRegularNotifications(
    { track_levels: 1, track_bosses: 1, track_achievements: 0, track_clues: 1 },
    { ...changes, achievements: [{ name: 'achievement' }] },
  ), false);
});

test('an enabled, filtered change counts as a regular notification', () => {
  assert.equal(hasRegularNotifications(
    { track_levels: 1, track_bosses: 0, track_achievements: 0, track_clues: 0 },
    { ...changes, levels: [{ skill: 'attack', newLevel: 50 }] },
  ), true);
});

test('boss KC threshold filters on the gain per check, not the running total', () => {
  const opts = { min_level_notify: 30, min_boss_kc_notify: 100, min_clue_notify: 5 };
  const input = {
    ...changes,
    bosses: [
      { boss: 'skotizo', oldKills: 50, newKills: 55 }, // 5 gained → ignored
      { boss: 'zulrah',  oldKills: 900, newKills: 1000 }, // 100 gained → posted
    ],
  };

  const filtered = applySpamFilter(opts, input);
  assert.deepEqual(filtered.bosses, [input.bosses[1]]);
});

test('clue tiers pass or fail together based on the total gain', () => {
  const opts = { min_level_notify: 30, min_boss_kc_notify: 5, min_clue_notify: 5 };
  const input = {
    ...changes,
    clues: [
      { tier: 'clue_scrolls_all', oldScore: 780, newScore: 792 }, // 12 gained in total
      { tier: 'clue_scrolls_hard', oldScore: 173, newScore: 181 }, // 8 of them Hard
      { tier: 'clue_scrolls_elite', oldScore: 84, newScore: 88 }, // 4 of them Elite
    ],
  };

  const filtered = applySpamFilter(opts, input);
  assert.deepEqual(filtered.clues, input.clues);
});

test('a small clue burst is filtered out completely', () => {
  const filtered = applySpamFilter(
    { min_level_notify: 30, min_boss_kc_notify: 5, min_clue_notify: 5 },
    {
      ...changes,
      clues: [
        { tier: 'clue_scrolls_all', oldScore: 780, newScore: 783 }, // only 3 gained
        { tier: 'clue_scrolls_hard', oldScore: 173, newScore: 175 },
      ],
    },
  );
  assert.deepEqual(filtered.clues, []);
});

test('a threshold of zero disables filtering for that category', () => {
  const filtered = applySpamFilter(
    { min_level_notify: 0, min_boss_kc_notify: 0, min_clue_notify: 0 },
    {
      levels: [{ skill: 'attack', oldLevel: 1, newLevel: 2 }],
      bosses: [{ boss: 'skotizo', oldKills: 0, newKills: 1 }],
      clues: [{ tier: 'clue_scrolls_all', oldScore: 0, newScore: 1 }],
    },
  );
  assert.equal(filtered.levels.length, 1);
  assert.equal(filtered.bosses.length, 1);
  assert.equal(filtered.clues.length, 1);
});

test('achievements are always kept and malformed thresholds are treated as off', () => {
  const achievement = { name: 'Achievement' };
  const filtered = applySpamFilter(
    { min_level_notify: 'oops', min_boss_kc_notify: null, min_clue_notify: -5 },
    { ...changes, achievements: [achievement], levels: [{ skill: 'attack', newLevel: 2 }] },
  );
  assert.deepEqual(filtered.achievements, [achievement]);
  assert.equal(filtered.levels.length, 1);
});

test('legacy snapshots require one silent hiscores baseline synchronization', () => {
  assert.equal(hasInitializedSnapshotBaseline({ skills: {}, bosses: {} }), false);
  assert.equal(hasInitializedSnapshotBaseline({
    skills: {},
    bosses: {},
    hiscore_baseline_initialized: true,
  }), false);
  assert.equal(hasInitializedSnapshotBaseline({
    skills: {},
    bosses: {},
    hiscore_baseline_initialized: true,
    hiscore_schema_version: 2,
  }), true);
});
