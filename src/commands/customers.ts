import { ChatInputCommandInteraction, SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { getDatabase } from '../services/database';
import { createStripeService } from '../services/stripe';
import { createErrorEmbed } from '../utils/formatters';

export const data = new SlashCommandBuilder()
  .setName('customers')
  .setDescription('List your Stripe customers')
  .addIntegerOption((option) =>
    option.setName('limit').setDescription('Number of customers to show (max 20)').setMinValue(1).setMaxValue(20)
  );

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
  const db = getDatabase();
  const userId = interaction.user.id;
  const limit = interaction.options.getInteger('limit') || 10;

  const user = await db.getUser(userId);

  if (!user || user.setup_state !== 'complete' || !user.stripe_api_key) {
    await interaction.reply({
      embeds: [createErrorEmbed('Please complete `/setup` first!')],
      ephemeral: true,
    });
    return;
  }

  await interaction.deferReply({ ephemeral: true });

  try {
    const stripeService = createStripeService(user.stripe_api_key);
    const customers = await stripeService.listCustomers(limit);

    if (customers.length === 0) {
      await interaction.editReply({
        embeds: [createErrorEmbed('No customers found in your Stripe account.')],
      });
      return;
    }

    const embed = new EmbedBuilder()
      .setColor(0x5865F2)
      .setTitle('📋 Your Stripe Customers')
      .setDescription(`Showing ${customers.length} customer${customers.length === 1 ? '' : 's'}`)
      .setTimestamp();

    customers.forEach((customer, index) => {
      embed.addFields({
        name: `${index + 1}. ${customer.name || 'Unnamed'}`,
        value: `Email: ${customer.email || 'N/A'}\nID: \`${customer.id}\``,
        inline: false,
      });
    });

    await interaction.editReply({ embeds: [embed] });
  } catch (error) {
    console.error('Error fetching customers:', error);
    await interaction.editReply({
      embeds: [createErrorEmbed('Failed to fetch customers from Stripe.')],
    });
  }
}
