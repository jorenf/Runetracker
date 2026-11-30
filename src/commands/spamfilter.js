/**
 * src/commands/spamfilter.js
 * /spamfilter – configure spam prevention thresholds.
 * Admin only.
 *
 * With no options, opens the interactive filtering panel. The panel offers
 * presets, category toggles, and a modal with the exact values:
 *
 *   min_level   – ignore level-ups below this level (default: 30)
 *   min_boss_kc – ignore boss KC gains below this amount per check (default: 5)
 *   min_clue    – ignore clue gains below this amount per check (default: 5)
 *   cooldown    – minimum hours between notifications per player (default: 0 = off)
 */

import { SlashCommandBuilder } from 'discord.js';
import { queries, getEffectiveOptions } from '../db/index.js';
import { isAdmin } from '../utils/admin.js';
import { buildFilterMessage } from './settings.js';

export default {
  data: new SlashCommandBuilder()
    .setName('spamfilter')
    .setDescription('Configure spam prevention thresholds for notifications.')
    .addIntegerOption(opt =>
      opt.setName('min_level')
        .setDescription('Only notify level-ups at or above this level. 0 = all levels. (default: 30)')
        .setMinValue(0)
        .setMaxValue(126)
        .setRequired(false),
    )
    .addIntegerOption(opt =>
      opt.setName('min_boss_kc')
        .setDescription('Only notify when this many boss KC are gained per check. 0 = all. (default: 5)')
        .setMinValue(0)
        .setRequired(false),
    )
    .addIntegerOption(opt =>
      opt.setName('min_clue')
        .setDescription('Only notify when this many clues are gained per check. 0 = all. (default: 5)')
        .setMinValue(0)
        .setRequired(false),
    )
    .addNumberOption(opt =>
      opt.setName('cooldown')
        .setDescription('Min hours between notifications per player. 0 = no cooldown. (default: 0)')
        .setMinValue(0)
        .setMaxValue(168)
        .setRequired(false),
    ),

  async execute(interaction) {
    if (!isAdmin(interaction)) {
      return interaction.reply({ content: 'Admin only.', ephemeral: true });
    }

    const minLevel  = interaction.options.getInteger('min_level');
    const minBossKC = interaction.options.getInteger('min_boss_kc');
    const minClue   = interaction.options.getInteger('min_clue');
    const cooldown  = interaction.options.getNumber('cooldown');

    const anyProvided = minLevel !== null || minBossKC !== null || minClue !== null || cooldown !== null;

    // ── No options → interactive dashboard ───────────────────────────────────
    if (!anyProvided) {
      return interaction.reply({ ...buildFilterMessage(interaction), ephemeral: true });
    }

    // ── Update settings ──────────────────────────────────────────────────────
    queries.setSpamFilter.run(interaction.guildId, {
      ...(minLevel  !== null && { min_level_notify:   minLevel  }),
      ...(minBossKC !== null && { min_boss_kc_notify: minBossKC }),
      ...(minClue   !== null && { min_clue_notify:    minClue   }),
      ...(cooldown  !== null && { cooldown_hours:     cooldown  }),
    });

    const opts = getEffectiveOptions(interaction.guildId);
    const lines = [];
    if (minLevel  !== null) lines.push(`Min level: **${opts.min_level_notify}**`);
    if (minBossKC !== null) lines.push(`Min boss KC gained per check: **${opts.min_boss_kc_notify}**`);
    if (minClue   !== null) lines.push(`Min clues gained per check: **${opts.min_clue_notify}**`);
    if (cooldown  !== null) lines.push(`Cooldown: **${opts.cooldown_hours > 0 ? `${opts.cooldown_hours}h` : 'off'}**`);

    return interaction.reply({
      content: `✅ Spam filter updated:\n${lines.join('\n')}\n\n*Level 99s, milestones and name changes always fire regardless.*`,
      ephemeral: true,
    });
  },
};
