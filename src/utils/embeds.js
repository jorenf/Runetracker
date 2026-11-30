/**
 * src/utils/embeds.js
 * Rich, card-style Discord embeds with OSRS Wiki thumbnails.
 *
 * Every notification uses the same visual template:
 *   coloured title + one-line summary + progress bar + stat fields + footer.
 * Discord does not support custom graphics inside embeds, so progress bars are
 * drawn with block characters (█ / ░) and "pills" are inline embed fields.
 */

import { EmbedBuilder } from 'discord.js';
import {
  getSkillIcon, getBossIcon, getClueIcon, getXpBarIcon,
} from './wikicons.js';

// ---------------------------------------------------------------------------
// Colours and milestones
// ---------------------------------------------------------------------------
export const COLORS = {
  skill:       0xffb347,
  milestone:   0xf1c40f, // gold  – 99s, total level, KC milestones
  boss:        0xc0392b,
  achievement: 0xe67e22,
  clue:        0x27ae60,
  nameChange:  0x3498db,
  weekly:      0x9b59b6, // purple – weekly leaderboard
  info:        0x95a5a6,
};

export const BOSS_KC_MILESTONES = [100, 250, 500, 1000, 2000, 5000, 10000];
export const TOTAL_LEVEL_MILESTONES = [500, 750, 1000, 1250, 1500, 1750, 2000, 2277];
export const CLUE_MILESTONES = [100, 250, 500, 1000, 2500, 5000, 10000];

const MAX_LEVEL_XP = 13_034_431; // XP required for level 99

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** @param {number} n */
export function formatNumber(n) {
  if (n == null || n < 0) return '—';
  return Number(n).toLocaleString('en-GB');
}

/** Format large XP values as "1.2m", "450k", "12,345". */
export function formatXp(xp) {
  if (xp >= 1_000_000) return `${(xp / 1_000_000).toFixed(1)}m`;
  if (xp >= 1_000)     return `${(xp / 1_000).toFixed(1)}k`;
  return formatNumber(xp);
}

export function formatMetricName(key) {
  return key.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

const CLUE_TIER = {
  clue_scrolls_all:      'All',
  clue_scrolls_beginner: 'Beginner',
  clue_scrolls_easy:     'Easy',
  clue_scrolls_medium:   'Medium',
  clue_scrolls_hard:     'Hard',
  clue_scrolls_elite:    'Elite',
  clue_scrolls_master:   'Master',
};

function nextMilestone(current, milestones) {
  return milestones.find(m => current < m) ?? null;
}

/** Text progress bar, e.g. "████░░░░░░ 40%". */
function progressBar(current, target) {
  const pct = target > 0
    ? Math.max(0, Math.min(100, Math.round((current / target) * 100)))
    : 0;
  const filled = Math.round(pct / 10);
  return `${'█'.repeat(filled)}${'░'.repeat(10 - filled)} ${pct}%`;
}

/**
 * Build one consistent notification card.
 *
 * @param {object} cfg
 * @param {number} cfg.color          accent colour / Discord embed colour
 * @param {string} cfg.title          bold title line
 * @param {string} cfg.description    one-line summary (markdown allowed)
 * @param {{name:string,current:number,target:number}} [cfg.progress]
 * @param {Array<{name:string,value:string}>} [cfg.stats]
 * @param {string} cfg.footer
 * @param {string} [cfg.thumbnail]
 */
function card({ color, title, description, progress, stats = [], footer, thumbnail }) {
  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle(title)
    .setDescription(description);

  if (thumbnail) embed.setThumbnail(thumbnail);

  if (progress) {
    embed.addFields({
      name:  progress.name,
      value: `${progressBar(progress.current, progress.target)}  ·  **${formatNumber(progress.current)} / ${formatNumber(progress.target)}**`,
    });
  }

  for (const stat of stats) {
    embed.addFields({ name: stat.name, value: stat.value, inline: true });
  }

  embed.setFooter({ text: footer });
  return embed;
}

function progressOrComplete(name, current, milestones) {
  const target = nextMilestone(current, milestones);
  return target
    ? { name, current, target }
    : { name: 'Completed', current, target: current };
}

// ---------------------------------------------------------------------------
// Regular notifications
// ---------------------------------------------------------------------------

/**
 * Level-up card – one per skill change.
 *
 * @param {string} displayName
 * @param {{skill, oldLevel, newLevel, oldXp, newXp}} change
 */
export function buildLevelEmbed(displayName, change) {
  const gained = change.newLevel - change.oldLevel;
  const plural = gained === 1 ? 'level' : 'levels';
  const skill  = formatMetricName(change.skill);
  const xp     = change.newXp ?? 0;

  return card({
    color: COLORS.skill,
    title: `📈 ${skill} · Level ${change.newLevel}`,
    description: `**${displayName}** gained **${gained}** ${plural} in ${skill} and is now level **${change.newLevel}**.`,
    progress: { name: 'To level 99', current: xp, target: MAX_LEVEL_XP },
    stats: [
      { name: 'Gain', value: `+${gained}` },
      { name: 'Total XP', value: formatXp(xp) },
      { name: 'Category', value: 'Level up' },
    ],
    footer: `${displayName} · OSRS hiscores`,
    thumbnail: getSkillIcon(change.skill),
  });
}

/**
 * Boss kill card – one boss gets a full card; multiple bosses share one card.
 *
 * @param {string} displayName
 * @param {Array<{boss, oldKills, newKills}>} changes
 */
export function buildBossEmbed(displayName, changes) {
  if (changes.length === 1) {
    const c = changes[0];
    const boss   = formatMetricName(c.boss);
    const gained = c.newKills - c.oldKills;

    return card({
      color: COLORS.boss,
      title: `👹 ${boss} · ${formatNumber(c.newKills)} KC`,
      description: `**${displayName}** reached **${formatNumber(c.newKills)} kills** at ${boss}.`,
      progress: progressOrComplete('Next KC milestone', c.newKills, BOSS_KC_MILESTONES),
      stats: [
        { name: 'Gain this check', value: `+${formatNumber(gained)} KC` },
        { name: 'Total', value: `${formatNumber(c.newKills)} KC` },
        { name: 'Category', value: 'Boss kill' },
      ],
      footer: `${displayName} · OSRS hiscores`,
      thumbnail: getBossIcon(c.boss),
    });
  }

  const lines = changes.map(c => {
    const gained = c.newKills - c.oldKills;
    const times  = gained === 1 ? 'again' : `**${gained}** more times`;
    return `**${formatMetricName(c.boss)}** ${times} → **${formatNumber(c.newKills)} KC**`;
  });

  return card({
    color: COLORS.boss,
    title: `💀 BOSS KILLS · ${changes.length} bosses`,
    description: `**${displayName}** has completed…\n${lines.join('\n')}`,
    stats: changes.slice(0, 8).map(c => ({
      name:  formatMetricName(c.boss),
      value: `+${formatNumber(c.newKills - c.oldKills)} → ${formatNumber(c.newKills)} KC`,
    })),
    footer: `${displayName} · OSRS hiscores`,
    thumbnail: getBossIcon(changes[0].boss),
  });
}

/**
 * Achievement card.
 *
 * @param {string} displayName
 * @param {{name, metric, measure, threshold}} achievement
 */
export function buildAchievementEmbed(displayName, achievement) {
  return card({
    color: COLORS.achievement,
    title: `🏅 ACHIEVEMENT · ${achievement.name}`,
    description: `**${displayName}** unlocked **${achievement.name}**.`,
    stats: [
      { name: 'Category', value: 'Achievement' },
      { name: 'Metric', value: achievement.metric ? formatMetricName(achievement.metric) : 'WOM' },
    ],
    footer: `${displayName} · Wise Old Man`,
  });
}

/**
 * Clue card – ALL changed tiers are grouped into a single card.
 *
 * `clue_scrolls_all` is the aggregate of the individual tiers, so it is used
 * for the headline numbers while the specific tiers become stat fields.
 *
 * @param {string} displayName
 * @param {Array<{tier, oldScore, newScore}>} changes
 */
export function buildClueEmbed(displayName, changes) {
  const aggregate = changes.find(c => c.tier === 'clue_scrolls_all');
  const tiers = changes.filter(c => c.tier !== 'clue_scrolls_all');
  const gained = aggregate
    ? aggregate.newScore - aggregate.oldScore
    : tiers.reduce((sum, c) => sum + (c.newScore - c.oldScore), 0);
  const total = aggregate
    ? aggregate.newScore
    : tiers.reduce((sum, c) => sum + c.newScore, 0);

  const breakdown = tiers.length
    ? ` (${tiers.map(c => `**${formatNumber(c.newScore - c.oldScore)}** ${CLUE_TIER[c.tier] ?? formatMetricName(c.tier)}`).join(', ')})`
    : '';

  return card({
    color: COLORS.clue,
    title: gained === 1 ? '🗺️ CLUE COMPLETED' : '🗺️ CLUE SCROLL BURST',
    description: `**${displayName}** completed **${formatNumber(gained)} clues**${breakdown}.`,
    progress: progressOrComplete('Next clue milestone', total, CLUE_MILESTONES),
    stats: [
      ...tiers.slice(0, 6).map(c => ({
        name:  CLUE_TIER[c.tier] ?? formatMetricName(c.tier),
        value: `+${formatNumber(c.newScore - c.oldScore)}`,
      })),
      { name: 'Total clues', value: formatNumber(total) },
    ],
    footer: `${displayName} · Clue scrolls`,
    thumbnail: getClueIcon(aggregate?.tier ?? tiers[0]?.tier ?? 'clue_scrolls_all'),
  });
}

/**
 * Username change card.
 */
export function buildNameChangeEmbed(oldName, newName) {
  return card({
    color: COLORS.nameChange,
    title: '✏️ NAME CHANGE',
    description: `**${oldName}** is now known as **${newName}**. Tracking continues under the same account.`,
    stats: [{ name: 'Type', value: 'Identity update' }],
    footer: 'Wise Old Man · Player ID',
  });
}

// ---------------------------------------------------------------------------
// Milestone cards (always posted, even when the spam filter is strict)
// ---------------------------------------------------------------------------

/** Level 99 milestone. */
export function buildLevel99Embed(displayName, skill) {
  const name = formatMetricName(skill);
  return card({
    color: COLORS.milestone,
    title: `🎉 LEVEL 99 · ${name}`,
    description: `**${displayName}** reached level **99** in ${name}. Maximum level! 🏆`,
    progress: { name: 'Skill level', current: 99, target: 99 },
    stats: [
      { name: '✨ Milestone', value: 'Level 99' },
      { name: 'Filter', value: 'Always posted' },
    ],
    footer: `${displayName} · OSRS hiscores`,
    thumbnail: getSkillIcon(skill),
  });
}

/** Total level milestone (500 / 750 / … / 2277). */
export function buildTotalLevelEmbed(displayName, totalLevel) {
  const isMax = totalLevel >= 2277;
  return card({
    color: COLORS.milestone,
    title: isMax ? '👑 MAX TOTAL LEVEL' : `⭐ ${formatNumber(totalLevel)} TOTAL LEVEL`,
    description: isMax
      ? `**${displayName}** reached the maximum total level of **2277**. Maxed! 🏆`
      : `**${displayName}** reached a total level of **${formatNumber(totalLevel)}**. 🎯`,
    progress: progressOrComplete('Next total level', totalLevel, TOTAL_LEVEL_MILESTONES),
    stats: [
      { name: '✨ Milestone', value: 'Total level' },
      { name: 'Filter', value: 'Always posted' },
    ],
    footer: `${displayName} · OSRS hiscores`,
    thumbnail: getSkillIcon('overall'),
  });
}

/** Boss KC milestone (100 / 250 / …). */
export function buildBossKCMilestoneEmbed(displayName, boss, kc) {
  const name = formatMetricName(boss);
  return card({
    color: COLORS.milestone,
    title: `💀 ${formatNumber(kc)} KC · ${name}`,
    description: `**${displayName}** reached **${formatNumber(kc)} kills** at ${name}. 🏆`,
    progress: progressOrComplete('Next KC milestone', kc, BOSS_KC_MILESTONES),
    stats: [
      { name: '✨ Milestone', value: `${formatNumber(kc)} KC` },
      { name: 'Filter', value: 'Always posted' },
    ],
    footer: `${displayName} · OSRS hiscores`,
    thumbnail: getBossIcon(boss),
  });
}

// ---------------------------------------------------------------------------
// Weekly leaderboard (unchanged layout)
// ---------------------------------------------------------------------------

/** Header embed for the weekly leaderboard post. */
export function buildWeeklyHeaderEmbed() {
  return new EmbedBuilder()
    .setColor(COLORS.weekly)
    .setTitle('📊 Biggest XP earners over the last week:')
    .setTimestamp();
}

/** One embed per player in the weekly leaderboard. */
export function buildWeeklyPlayerEmbed(player, rank) {
  return new EmbedBuilder()
    .setColor(COLORS.weekly)
    .setDescription(`**${player.username}** with **${formatXp(player.xp)}** XP`)
    .setThumbnail(getXpBarIcon(rank));
}
