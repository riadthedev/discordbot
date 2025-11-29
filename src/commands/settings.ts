import { ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js';
import { getDatabase } from '../services/database';
import { createInfoEmbed, createErrorEmbed } from '../utils/formatters';
import { maskStripeKey } from '../utils/validators';

export const data = new SlashCommandBuilder()
  .setName('settings')
  .setDescription('View or modify your bot settings');

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
  const db = getDatabase();
  const userId = interaction.user.id;

  const user = await db.getUser(userId);

  if (!user || user.setup_state !== 'complete') {
    await interaction.reply({
      embeds: [createErrorEmbed('Please complete `/setup` first!')],
      ephemeral: true,
    });
    return;
  }

  const settingsText = `**Business Name:** ${user.business_name}\n` +
    `**Business Description:** ${user.business_description}\n` +
    `**Default Country:** ${user.default_country}\n` +
    `**Product Creation:** ${user.ask_before_creating_products ? 'Ask before creating' : 'Auto-create'}\n` +
    `**Stripe API Key:** ${maskStripeKey(user.stripe_api_key || '')}\n\n` +
    `To modify settings, use \`/setup reset\` to start over.`;

  await interaction.reply({
    embeds: [createInfoEmbed('⚙️ Your Settings', settingsText)],
    ephemeral: true,
  });
}
