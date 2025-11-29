import {
  ChatInputCommandInteraction,
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} from 'discord.js';
import { getDatabase } from '../services/database';
import { getClaudeService } from '../services/claude';
import { createStripeService } from '../services/stripe';
import { createErrorEmbed, createSuccessEmbed, createInvoiceDraftEmbed } from '../utils/formatters';
import { getCurrencyForCountry } from '../utils/validators';

export const data = new SlashCommandBuilder()
  .setName('invoice')
  .setDescription('Create a Stripe invoice using natural language')
  .addStringOption((option) =>
    option
      .setName('details')
      .setDescription('Invoice details (e.g., "Invoice John for $500 for website design")')
      .setRequired(true)
  );

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
  const db = getDatabase();
  const userId = interaction.user.id;
  const details = interaction.options.getString('details', true);

  // Check if user has completed setup
  const user = await db.getUser(userId);

  if (!user || user.setup_state !== 'complete') {
    await interaction.reply({
      embeds: [createErrorEmbed('Please complete `/setup` first before creating invoices!')],
      ephemeral: true,
    });
    return;
  }

  if (!user.stripe_api_key) {
    await interaction.reply({
      embeds: [createErrorEmbed('Stripe API key not found. Please run `/setup` again.')],
      ephemeral: true,
    });
    return;
  }

  await interaction.deferReply();

  try {
    // Step 1: Parse with Claude
    const claudeService = getClaudeService();
    const parsed = await claudeService.parseInvoiceRequest(
      details,
      user.business_name || 'Your Business',
      user.business_description || ''
    );

    // Validate parsed data
    if (!parsed.client_name || !parsed.amount || !parsed.description) {
      await interaction.editReply({
        embeds: [
          createErrorEmbed(
            `I couldn't understand the invoice request. Please make sure to include:\n` +
              `• Client name\n` +
              `• Amount (in dollars)\n` +
              `• Description of service\n\n` +
              `**Example:** \`/invoice Invoice John for $500 for website design\``
          ),
        ],
      });
      return;
    }

    // Step 2: Check for customer in Stripe
    const stripeService = createStripeService(user.stripe_api_key);

    // First check cached customers
    let stripeCustomerId: string | null = null;
    const cachedMatch = await db.findSimilarCustomer(userId, parsed.client_name);

    if (cachedMatch) {
      stripeCustomerId = cachedMatch.stripe_customer_id;
    } else {
      // Search Stripe API
      const existingCustomer = await stripeService.findCustomerByName(parsed.client_name);

      if (existingCustomer) {
        stripeCustomerId = existingCustomer.id;
        // Cache for next time
        await db.cacheCustomer({
          discord_user_id: userId,
          stripe_customer_id: existingCustomer.id,
          customer_name: existingCustomer.name || parsed.client_name,
          email: existingCustomer.email || '',
        });
      } else {
        // Customer doesn't exist - ask for email
        await interaction.editReply({
          content:
            `❓ I don't have "${parsed.client_name}" in your Stripe customers.\n\n` +
            `Reply with their **email address** to create a new customer, or type **"cancel"** to abort.`,
        });

        // Set user state to 'awaiting_customer_email' with context
        await db.setInvoiceState(userId, 'awaiting_customer_email', parsed);
        return;
      }
    }

    // Step 3: Check for similar products
    const products = await stripeService.listProducts();
    const similarity = await claudeService.findSimilarProduct(
      parsed.description,
      products.map((p) => ({ id: p.id, name: p.name, description: p.description }))
    );

    let stripeProductId: string | null = null;
    let productName = parsed.description.substring(0, 50);
    let isNewProduct = false;

    if (similarity.similar_product_id && similarity.similarity_score > 70) {
      // Found similar product
      const product = products.find((p) => p.id === similarity.similar_product_id);

      if (product && user.ask_before_creating_products) {
        // Ask user with buttons
        const productButtons = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setCustomId(`use_product:${product.id}`)
            .setLabel('✅ Use Existing Product')
            .setStyle(ButtonStyle.Success),
          new ButtonBuilder()
            .setCustomId('create_new_product')
            .setLabel('➕ Create New Product')
            .setStyle(ButtonStyle.Primary)
        );

        await interaction.editReply({
          content:
            `📦 Found similar product: **"${product.name}"**\n` +
            `Similarity: ${similarity.similarity_score}%\n` +
            `Reasoning: ${similarity.reasoning}\n\n` +
            `Choose an option:`,
          components: [productButtons],
        });

        // Set state to wait for product decision
        await db.setInvoiceState(userId, 'awaiting_product_decision', {
          ...parsed,
          stripe_customer_id: stripeCustomerId,
          existing_product: product,
        });
        return;
      } else if (product) {
        // Use existing product (user has auto-create enabled)
        stripeProductId = product.id;
        productName = product.name;
        isNewProduct = false;
      }
    }

    // No similar product or user chose to create new
    if (!stripeProductId) {
      const newProduct = await stripeService.createProduct(productName, parsed.description);
      stripeProductId = newProduct.id;
      productName = newProduct.name;
      isNewProduct = true;
    }

    // Step 4: Show invoice confirmation
    // Use currency based on user's country setting, not Claude's guess
    const currency = getCurrencyForCountry(user.default_country || 'US');

    const confirmEmbed = createInvoiceDraftEmbed({
      customerName: parsed.client_name,
      amount: parsed.amount,
      productName,
      isNewProduct,
      country: user.default_country || 'US',
      description: parsed.description,
      currency,
    });

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`confirm_invoice:${stripeCustomerId}:${stripeProductId}:${parsed.amount}:${currency}`)
        .setLabel('✅ Create Invoice')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('cancel_invoice').setLabel('❌ Cancel').setStyle(ButtonStyle.Danger)
    );

    await interaction.editReply({
      content: '',
      embeds: [confirmEmbed],
      components: [row],
    });
  } catch (error) {
    console.error('Error creating invoice:', error);
    await interaction.editReply({
      embeds: [
        createErrorEmbed(
          `Failed to process invoice request.\n\n` +
            `Error: ${error instanceof Error ? error.message : 'Unknown error'}`
        ),
      ],
    });
  }
}
