import { ChatInputCommandInteraction, SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { getDatabase } from '../services/database';
import { createErrorEmbed } from '../utils/formatters';
import { formatCurrency } from '../utils/validators';

export const data = new SlashCommandBuilder()
  .setName('history')
  .setDescription('View your recent invoices')
  .addIntegerOption((option) =>
    option.setName('limit').setDescription('Number of invoices to show (max 20)').setMinValue(1).setMaxValue(20)
  );

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
  const db = getDatabase();
  const userId = interaction.user.id;
  const limit = interaction.options.getInteger('limit') || 10;

  const user = await db.getUser(userId);

  if (!user || user.setup_state !== 'complete') {
    await interaction.reply({
      embeds: [createErrorEmbed('Please complete `/setup` first!')],
      ephemeral: true,
    });
    return;
  }

  await interaction.deferReply({ ephemeral: true });

  try {
    const invoices = await db.getInvoices(userId, { limit });

    if (invoices.length === 0) {
      await interaction.editReply({
        embeds: [createErrorEmbed('No invoices found. Create your first invoice with `/invoice`!')],
      });
      return;
    }

    const embed = new EmbedBuilder()
      .setColor(0x5865F2)
      .setTitle('📜 Invoice History')
      .setDescription(`Showing ${invoices.length} recent invoice${invoices.length === 1 ? '' : 's'}`)
      .setTimestamp();

    invoices.forEach((invoice, index) => {
      const date = new Date(invoice.created_at).toLocaleDateString();
      embed.addFields({
        name: `${index + 1}. ${invoice.customer_name} - ${formatCurrency(invoice.amount)}`,
        value:
          `**Description:** ${invoice.description}\n` +
          `**Date:** ${date}\n` +
          `**Stripe ID:** \`${invoice.stripe_invoice_id}\`\n` +
          `[View in Stripe](https://dashboard.stripe.com/invoices/${invoice.stripe_invoice_id})`,
        inline: false,
      });
    });

    await interaction.editReply({ embeds: [embed] });
  } catch (error) {
    console.error('Error fetching invoice history:', error);
    await interaction.editReply({
      embeds: [createErrorEmbed('Failed to fetch invoice history.')],
    });
  }
}
