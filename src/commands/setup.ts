import {
  ChatInputCommandInteraction,
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} from 'discord.js';
import { getDatabase } from '../services/database';
import { createInfoEmbed, createSuccessEmbed } from '../utils/formatters';
import { getDaysSinceDate } from '../utils/validators';

export const data = new SlashCommandBuilder()
  .setName('setup')
  .setDescription('Set up your invoice bot or reset your settings')
  .addStringOption((option) =>
    option
      .setName('action')
      .setDescription('Action to perform')
      .addChoices({ name: 'Start/Resume Setup', value: 'start' }, { name: 'Reset Setup', value: 'reset' })
      .setRequired(false)
  );

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
  const db = getDatabase();
  const action = interaction.options.getString('action') || 'start';
  const userId = interaction.user.id;

  if (action === 'reset') {
    const user = await db.getUser(userId);

    if (!user) {
      await interaction.reply({
        embeds: [createInfoEmbed('No Setup Found', 'You haven\'t started setup yet. Use `/setup` to begin.')],
        ephemeral: true,
      });
      return;
    }

    await db.resetUserSetup(userId);
    await interaction.reply({
      embeds: [
        createSuccessEmbed(
          '🔄 Setup Reset',
          'Your setup has been reset. Please check your DMs or reply here to continue with the first question.'
        ),
      ],
      ephemeral: true,
    });

    // Start setup again
    await interaction.followUp({
      content: "Let's start fresh! What's your business name?",
      ephemeral: false,
    });
    return;
  }

  // Start or resume setup
  let user = await db.getUser(userId);

  if (!user) {
    // New user - create and start setup
    user = await db.createUser(userId);
    await interaction.reply({
      embeds: [
        createInfoEmbed(
          '👋 Welcome to Invoice Bot!',
          "Let's set up your invoice bot. I'll ask you a few questions to get started.\n\n" +
            "You can complete this at your own pace - I'll remember where you left off!"
        ),
      ],
    });

    await interaction.followUp("First question: What's your business name?");
    return;
  }

  // Existing user
  if (user.setup_state === 'complete') {
    // Already completed
    await interaction.reply({
      embeds: [
        createInfoEmbed(
          '✅ Setup Already Complete',
          `Your bot is ready to use!\n\n` +
            `**Current Settings:**\n` +
            `• Business: ${user.business_name}\n` +
            `• Country: ${user.default_country}\n` +
            `• Product creation: ${user.ask_before_creating_products ? 'Ask before creating' : 'Auto-create'}\n\n` +
            `Use \`/settings\` to modify or \`/setup reset\` to start over.`
        ),
      ],
      ephemeral: true,
    });
    return;
  }

  // Incomplete setup - check if abandoned
  const daysSinceActivity = getDaysSinceDate(user.last_activity);

  if (daysSinceActivity > 7) {
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId('continue_setup')
        .setLabel('Continue Setup')
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId('restart_setup')
        .setLabel('Start Over')
        .setStyle(ButtonStyle.Secondary)
    );

    await interaction.reply({
      content: `You started setup ${Math.floor(daysSinceActivity)} days ago but didn't finish.\n\nWhat would you like to do?`,
      components: [row],
      ephemeral: false,
    });
    return;
  }

  // Resume setup
  const stateMessages = {
    business_name: "What's your business name?",
    business_description: 'What does your business do?',
    country: `What country should invoices default to? (e.g., US, CA, UK)`,
    product_setting: 'Should I ask before creating new products? Reply with **1** (ask) or **2** (auto-create)',
    stripe_key: 'Please provide your Stripe API key (starts with `sk_test_` or `sk_live_`)',
  };

  const currentQuestion =
    stateMessages[user.setup_state as keyof typeof stateMessages] || "Let's continue your setup.";

  await interaction.reply({
    embeds: [
      createInfoEmbed(
        '📝 Resuming Setup',
        `You're currently on: **${user.setup_state?.replace('_', ' ')}**\n\nPlease answer the question below to continue.`
      ),
    ],
  });

  await interaction.followUp(currentQuestion);
}
