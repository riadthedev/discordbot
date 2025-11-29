import { ChatInputCommandInteraction, SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { getDatabase } from '../services/database';
import { createStripeService } from '../services/stripe';
import { createErrorEmbed } from '../utils/formatters';

export const data = new SlashCommandBuilder()
  .setName('products')
  .setDescription('List your Stripe products')
  .addIntegerOption((option) =>
    option.setName('limit').setDescription('Number of products to show (max 20)').setMinValue(1).setMaxValue(20)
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
    const products = await stripeService.listProducts(limit);

    if (products.length === 0) {
      await interaction.editReply({
        embeds: [createErrorEmbed('No products found in your Stripe account.')],
      });
      return;
    }

    const embed = new EmbedBuilder()
      .setColor(0x5865F2)
      .setTitle('📦 Your Stripe Products')
      .setDescription(`Showing ${products.length} product${products.length === 1 ? '' : 's'}`)
      .setTimestamp();

    products.forEach((product, index) => {
      embed.addFields({
        name: `${index + 1}. ${product.name}`,
        value: `${product.description || 'No description'}\nID: \`${product.id}\``,
        inline: false,
      });
    });

    await interaction.editReply({ embeds: [embed] });
  } catch (error) {
    console.error('Error fetching products:', error);
    await interaction.editReply({
      embeds: [createErrorEmbed('Failed to fetch products from Stripe.')],
    });
  }
}
