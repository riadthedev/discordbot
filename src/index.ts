import { config } from 'dotenv';
config();

import {
  Client,
  GatewayIntentBits,
  Collection,
  Events,
  Interaction,
  ButtonInteraction,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ModalSubmitInteraction,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} from 'discord.js';
import { getDatabase } from './services/database';
import { createStripeService } from './services/stripe';
import { handleMessage } from './handlers/messageHandler';
import { createSuccessEmbed, createErrorEmbed, createInvoiceDraftEmbed } from './utils/formatters';
import { getCurrencyForCountry } from './utils/validators';

// Import commands
import * as setupCommand from './commands/setup';
import * as invoiceCommand from './commands/invoice';
import * as settingsCommand from './commands/settings';
import * as customersCommand from './commands/customers';
import * as productsCommand from './commands/products';
import * as historyCommand from './commands/history';

// Extend Client type to include commands
interface ExtendedClient extends Client {
  commands: Collection<string, any>;
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.DirectMessages,
  ],
}) as ExtendedClient;

// Setup commands collection
client.commands = new Collection();
client.commands.set(setupCommand.data.name, setupCommand);
client.commands.set(invoiceCommand.data.name, invoiceCommand);
client.commands.set(settingsCommand.data.name, settingsCommand);
client.commands.set(customersCommand.data.name, customersCommand);
client.commands.set(productsCommand.data.name, productsCommand);
client.commands.set(historyCommand.data.name, historyCommand);

// Bot ready event
client.once(Events.ClientReady, (readyClient) => {
  console.log(`✅ Logged in as ${readyClient.user.tag}`);
  console.log(`📊 Serving ${readyClient.guilds.cache.size} guild(s)`);
});

// Handle slash commands
client.on(Events.InteractionCreate, async (interaction: Interaction) => {
  // Handle slash commands
  if (interaction.isChatInputCommand()) {
    const command = client.commands.get(interaction.commandName);

    if (!command) {
      console.error(`No command matching ${interaction.commandName} was found.`);
      return;
    }

    try {
      await command.execute(interaction);
    } catch (error) {
      console.error(`Error executing ${interaction.commandName}:`, error);
      const errorMessage = {
        embeds: [createErrorEmbed('There was an error executing this command!')],
        ephemeral: true,
      };

      if (interaction.replied || interaction.deferred) {
        await interaction.followUp(errorMessage);
      } else {
        await interaction.reply(errorMessage);
      }
    }
  }

  // Handle button interactions
  if (interaction.isButton()) {
    await handleButtonInteraction(interaction);
  }

  // Handle modal submissions
  if (interaction.isModalSubmit()) {
    await handleModalSubmit(interaction);
  }
});

// Handle button interactions
async function handleButtonInteraction(interaction: ButtonInteraction): Promise<void> {
  const db = getDatabase();
  const userId = interaction.user.id;

  try {
    // Setup flow buttons
    if (interaction.customId === 'continue_setup') {
      await interaction.update({
        content: 'Continuing setup...',
        components: [],
      });
      // The message handler will pick up the next response
      await interaction.followUp("Let's continue where you left off. Please answer the question above.");
    } else if (interaction.customId === 'restart_setup') {
      await db.resetUserSetup(userId);
      await interaction.update({
        content: 'Setup restarted!',
        components: [],
      });
      await interaction.followUp("Let's start fresh! What's your business name?");
    }

    // Invoice flow buttons
    else if (interaction.customId.startsWith('confirm_invoice:')) {
      const [, customerId, productId, amount, currency] = interaction.customId.split(':');
      const user = await db.getUser(userId);

      if (!user || !user.stripe_api_key) {
        await interaction.reply({
          embeds: [createErrorEmbed('User data not found. Please run `/setup` again.')],
          ephemeral: true,
        });
        return;
      }

      await interaction.update({
        content: 'Creating invoice... 🔄',
        components: [],
      });

      // Create the invoice
      const stripeService = createStripeService(user.stripe_api_key);

      // Get customer and product details for the invoice
      const customers = await stripeService.listCustomers();
      const customer = customers.find(c => c.id === customerId);

      if (!customer) {
        await interaction.editReply({
          embeds: [createErrorEmbed('Customer not found.')],
          components: [],
        });
        return;
      }

      const invoice = await stripeService.createInvoice({
        customerId,
        amount: parseInt(amount) * 100, // Convert to cents
        currency,
        description: interaction.message.embeds[0].data.fields?.find(f => f.name === 'Description')?.value || 'Service',
        productId,
        discordUserId: userId,
      });

      // Save to database
      await db.saveInvoice({
        discord_user_id: userId,
        stripe_invoice_id: invoice.id,
        stripe_customer_id: customerId,
        customer_name: customer.name || 'Unknown',
        amount: parseInt(amount) * 100,
        description: invoice.description || 'Service',
      });

      await interaction.editReply({
        content: '',
        embeds: [
          createSuccessEmbed(
            '✅ Invoice Created!',
            `Invoice has been created and sent successfully!\n\n` +
              `**Customer:** ${customer.name}\n` +
              `**Amount:** $${amount}\n` +
              `**Status:** ${invoice.status}\n\n` +
              `[View Invoice](${invoice.hosted_invoice_url})`
          ),
        ],
        components: [],
      });
    } else if (interaction.customId === 'cancel_invoice') {
      await db.clearInvoiceState(userId);
      await interaction.update({
        content: '❌ Invoice creation cancelled.',
        embeds: [],
        components: [],
      });
    }

    // Product decision buttons
    else if (interaction.customId.startsWith('use_product:')) {
      const productId = interaction.customId.split(':')[1];
      const invoiceState = await db.getInvoiceState(userId);
      const user = await db.getUser(userId);

      if (!invoiceState || !user || !user.stripe_api_key) {
        await interaction.reply({
          embeds: [createErrorEmbed('Session expired. Please run the invoice command again.')],
          ephemeral: true,
        });
        return;
      }

      const stripeService = createStripeService(user.stripe_api_key);
      const products = await stripeService.listProducts();
      const product = products.find(p => p.id === productId);

      if (!product) {
        await interaction.reply({
          embeds: [createErrorEmbed('Product not found.')],
          ephemeral: true,
        });
        return;
      }

      const parsed = invoiceState.context;
      const customerId = invoiceState.context.stripe_customer_id;
      const currency = getCurrencyForCountry(user.default_country || 'US');

      // Show invoice confirmation
      const confirmEmbed = createInvoiceDraftEmbed({
        customerName: parsed.client_name,
        amount: parsed.amount,
        productName: product.name,
        isNewProduct: false,
        country: user.default_country || 'US',
        description: parsed.description,
        currency,
      });

      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`confirm_invoice:${customerId}:${product.id}:${parsed.amount}:${currency}`)
          .setLabel('✅ Create Invoice')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId('cancel_invoice').setLabel('❌ Cancel').setStyle(ButtonStyle.Danger)
      );

      await interaction.update({
        content: '✅ Using existing product.',
        embeds: [confirmEmbed],
        components: [row],
      });

      await db.clearInvoiceState(userId);
    }

    else if (interaction.customId === 'create_new_product') {
      const invoiceState = await db.getInvoiceState(userId);

      if (!invoiceState) {
        await interaction.reply({
          embeds: [createErrorEmbed('Session expired. Please run the invoice command again.')],
          ephemeral: true,
        });
        return;
      }

      // Show modal for product name input
      const modal = new ModalBuilder()
        .setCustomId('new_product_modal')
        .setTitle('Create New Product');

      const productNameInput = new TextInputBuilder()
        .setCustomId('product_name')
        .setLabel('Product Name')
        .setStyle(TextInputStyle.Short)
        .setPlaceholder(invoiceState.context.description || 'Enter product name...')
        .setValue(invoiceState.context.description || '')
        .setRequired(true)
        .setMaxLength(100);

      const row = new ActionRowBuilder<TextInputBuilder>().addComponents(productNameInput);
      modal.addComponents(row);

      await interaction.showModal(modal);
    }

  } catch (error) {
    console.error('Error handling button interaction:', error);
    if (interaction.replied || interaction.deferred) {
      await interaction.editReply({
        embeds: [createErrorEmbed('An error occurred while processing your request.')],
      });
    } else {
      await interaction.reply({
        embeds: [createErrorEmbed('An error occurred while processing your request.')],
        ephemeral: true,
      });
    }
  }
}

// Handle modal submissions
async function handleModalSubmit(interaction: ModalSubmitInteraction): Promise<void> {
  const db = getDatabase();
  const userId = interaction.user.id;

  try {
    if (interaction.customId === 'new_product_modal') {
      const productName = interaction.fields.getTextInputValue('product_name');
      const invoiceState = await db.getInvoiceState(userId);
      const user = await db.getUser(userId);

      if (!invoiceState || !user || !user.stripe_api_key) {
        await interaction.reply({
          embeds: [createErrorEmbed('Session expired. Please run the invoice command again.')],
          ephemeral: true,
        });
        return;
      }

      await interaction.deferReply();

      // Create the product
      const stripeService = createStripeService(user.stripe_api_key);
      const product = await stripeService.createProduct(
        productName,
        invoiceState.context.description
      );

      const customerId = invoiceState.context.stripe_customer_id;
      const parsed = invoiceState.context;
      const currency = getCurrencyForCountry(user.default_country || 'US');

      // Show invoice confirmation with new product
      const confirmEmbed = createInvoiceDraftEmbed({
        customerName: parsed.client_name,
        amount: parsed.amount,
        productName: product.name,
        isNewProduct: true,
        country: user.default_country || 'US',
        description: parsed.description,
        currency,
      });

      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`confirm_invoice:${customerId}:${product.id}:${parsed.amount}:${currency}`)
          .setLabel('✅ Create Invoice')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId('cancel_invoice').setLabel('❌ Cancel').setStyle(ButtonStyle.Danger)
      );

      await interaction.editReply({
        content: `✅ Created new product: **"${product.name}"**`,
        embeds: [confirmEmbed],
        components: [row],
      });

      // Clear the invoice state
      await db.clearInvoiceState(userId);
    }
  } catch (error) {
    console.error('Error handling modal submission:', error);
    if (interaction.deferred) {
      await interaction.editReply({
        embeds: [createErrorEmbed('An error occurred while processing your submission.')],
      });
    } else {
      await interaction.reply({
        embeds: [createErrorEmbed('An error occurred while processing your submission.')],
        ephemeral: true,
      });
    }
  }
}

// Handle regular messages
client.on(Events.MessageCreate, async (message) => {
  await handleMessage(message);
});

// Error handling
client.on(Events.Error, (error) => {
  console.error('Discord client error:', error);
});

process.on('unhandledRejection', (error) => {
  console.error('Unhandled promise rejection:', error);
});

// Login
const token = process.env.DISCORD_TOKEN;
if (!token) {
  console.error('❌ DISCORD_TOKEN is not set in environment variables');
  process.exit(1);
}

client.login(token);
