/**
 * src/commands/testnotify.js
 * /testnotify – preview notification cards with sample data.
 * Admin only.
 *
 * By default the cards are sent back as an ephemeral preview, so you can check
 * the design without posting in the announcement channel. Add to_channel:true
 * to post them in the real channel instead.
 */

import { SlashCommandBuilder } from 'discord.js';
import { isAdmin } from '../utils/admin.js';
import { queries } from '../db/index.js';
import {
  buildLevelEmbed,
  buildBossEmbed,
  buildAchievementEmbed,
  buildClueEmbed,
  buildNameChangeEmbed,
  buildLevel99Embed,
  buildTotalLevelEmbed,
  buildBossKCMilestoneEmbed,
} from '../utils/embeds.js';

const PLAYER = 'je vriend';

/** Build sample cards for one category (or every category). */
export function buildSamples(type, amount = 3) {
  switch (type) {
    case 'boss':
      return [buildBossEmbed(PLAYER, [{
        boss: 'brutus', oldKills: 175, newKills: 175 + amount,
      }])];

    case 'clue': {
      const hardGain  = Math.max(1, Math.ceil(amount * 2 / 3));
      const eliteGain = Math.max(1, amount - hardGain);
      return [buildClueEmbed(PLAYER, [
        { tier: 'clue_scrolls_all', oldScore: 780, newScore: 780 + hardGain + eliteGain },
        { tier: 'clue_scrolls_hard', oldScore: 173, newScore: 173 + hardGain },
        { tier: 'clue_scrolls_elite', oldScore: 84, newScore: 84 + eliteGain },
      ])];
    }

    case 'level':
      return [buildLevelEmbed(PLAYER, {
        skill: 'attack', oldLevel: 98, newLevel: 99,
        oldXp: 13_000_000, newXp: 13_034_431,
      })];

    case 'achievement':
      return [buildAchievementEmbed(PLAYER, { name: 'Brutus Novice', metric: 'brutus' })];

    case 'milestone':
      return [
        buildLevel99Embed(PLAYER, 'attack'),
        buildTotalLevelEmbed(PLAYER, 2000),
        buildBossKCMilestoneEmbed(PLAYER, 'brutus', 100),
      ];

    case 'namechange':
      return [buildNameChangeEmbed('Testspeler', 'Testspeler2')];

    case 'all':
    default:
      return Object.keys(SAMPLE_TYPES)
        .filter(key => key !== 'all')
        .flatMap(key => buildSamples(key, amount));
  }
}

const SAMPLE_TYPES = {
  all: 'All samples',
  boss: 'Boss KC',
  clue: 'Clue scrolls',
  level: 'Level up',
  achievement: 'Achievement',
  milestone: 'Milestones',
  namechange: 'Name change',
};

export default {
  data: new SlashCommandBuilder()
    .setName('testnotify')
    .setDescription('Preview notification cards with sample data.')
    .addStringOption(opt =>
      opt.setName('type')
        .setDescription('Which notification to preview (default: all).')
        .setRequired(false)
        .addChoices(...Object.entries(SAMPLE_TYPES).map(([value, name]) => ({ name, value }))),
    )
    .addIntegerOption(opt =>
      opt.setName('amount')
        .setDescription('Sample KC/clue gain (default: 3).')
        .setMinValue(1)
        .setMaxValue(100000)
        .setRequired(false),
    )
    .addBooleanOption(opt =>
      opt.setName('to_channel')
        .setDescription('Post in the tracking channel instead of a private preview.')
        .setRequired(false),
    ),

  async execute(interaction) {
    if (!isAdmin(interaction)) {
      return interaction.reply({ content: 'Admin only.', ephemeral: true });
    }

    const type      = interaction.options.getString('type') ?? 'all';
    const amount    = interaction.options.getInteger('amount') ?? 3;
    const toChannel = interaction.options.getBoolean('to_channel') ?? false;
    const embeds    = buildSamples(type, amount);

    if (!toChannel) {
      return interaction.reply({ embeds, ephemeral: true });
    }

    const row = queries.getGuild.get(interaction.guildId);
    if (!row?.channel_id) {
      return interaction.reply({
        content: 'No notification channel is configured. Set one with `/setchannel` or `/settings` first.',
        ephemeral: true,
      });
    }

    try {
      const channel = await interaction.client.channels.fetch(row.channel_id);
      await channel.send({ embeds });
      return interaction.reply({
        content: `✅ Sent ${embeds.length} test card(s) to <#${row.channel_id}>.`,
        ephemeral: true,
      });
    } catch (err) {
      return interaction.reply({
        content: `Could not post to <#${row.channel_id}>: ${err.message}`,
        ephemeral: true,
      });
    }
  },
};
