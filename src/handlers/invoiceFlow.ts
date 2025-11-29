import { Message, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { getDatabase } from '../services/database';
import { createStripeService } from '../services/stripe';
import { User, InvoiceState } from '../types';
import { isValidEmail, getCurrencyForCountry } from '../utils/validators';
import { createErrorEmbed, createInvoiceDraftEmbed } from '../utils/formatters';

export async function handleInvoiceFlow(
  message: Message,
  user: User,
  invoiceState: InvoiceState
): Promise<void> {
  const db = getDatabase();
  const response = message.content.trim().toLowerCase();

  switch (invoiceState.state) {
    case 'awaiting_new_product_name':
      const productName = response === 'default' ? invoiceState.context.description : message.content.trim();

      try {
        if (!user.stripe_api_key) {
          throw new Error('Stripe API key not found');
        }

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

        await message.reply({
          content: `✅ Created new product: "${product.name}".`,
          embeds: [confirmEmbed],
          components: [row],
        });

        // Clear the state since we're showing confirmation
        await db.clearInvoiceState(user.discord_user_id);
      } catch (error) {
        console.error('Error creating product:', error);
        await message.reply({
          embeds: [createErrorEmbed('Failed to create product in Stripe. Please try again.')],
        });
      }
      break;

    case 'awaiting_customer_email':
      if (response === 'cancel') {
        await db.clearInvoiceState(user.discord_user_id);
        await message.reply('❌ Invoice creation cancelled.');
        return;
      }

      if (!isValidEmail(response)) {
        await message.reply({
          embeds: [createErrorEmbed('Please provide a valid email address or type "cancel" to abort.')],
        });
        return;
      }

      try {
        if (!user.stripe_api_key) {
          throw new Error('Stripe API key not found');
        }

        const stripeService = createStripeService(user.stripe_api_key);

        // Create customer in Stripe
        const customer = await stripeService.createCustomer(
          invoiceState.context.client_name,
          response
        );

        // Cache customer
        await db.cacheCustomer({
          discord_user_id: user.discord_user_id,
          stripe_customer_id: customer.id,
          customer_name: customer.name || invoiceState.context.client_name,
          email: response,
        });

        await message.reply(`✅ Created customer "${customer.name}". Continuing with invoice...`);

        // Update state with customer ID and continue
        const updatedContext = {
          ...invoiceState.context,
          stripe_customer_id: customer.id,
        };

        // Clear state and trigger product check (this would be handled by the invoice command logic)
        await db.clearInvoiceState(user.discord_user_id);

        // In a full implementation, we would continue the flow here
        // For now, we'll let the user know to re-run the invoice command
        await message.channel.send('Please run your invoice command again to continue.');
      } catch (error) {
        console.error('Error creating customer:', error);
        await message.reply({
          embeds: [createErrorEmbed('Failed to create customer in Stripe. Please try again.')],
        });
      }
      break;

    case 'awaiting_product_decision':
      if (response.startsWith('create new')) {
        const productName =
          response.replace('create new:', '').trim() || invoiceState.context.description;

        try {
          if (!user.stripe_api_key) {
            throw new Error('Stripe API key not found');
          }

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

          await message.reply({
            content: `✅ Created new product: "${product.name}".`,
            embeds: [confirmEmbed],
            components: [row],
          });

          // Clear the state since we're showing confirmation
          await db.clearInvoiceState(user.discord_user_id);
        } catch (error) {
          console.error('Error creating product:', error);
          await message.reply({
            embeds: [createErrorEmbed('Failed to create product in Stripe. Please try again.')],
          });
        }
      } else if (response === 'use existing') {
        // Use existing product from context
        try {
          const product = invoiceState.context.existing_product;
          const customerId = invoiceState.context.stripe_customer_id;
          const parsed = invoiceState.context;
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

          await message.reply({
            content: '✅ Using existing product.',
            embeds: [confirmEmbed],
            components: [row],
          });

          // Clear the state since we're showing confirmation
          await db.clearInvoiceState(user.discord_user_id);
        } catch (error) {
          console.error('Error creating invoice confirmation:', error);
          await message.reply({
            embeds: [createErrorEmbed('Failed to create invoice confirmation. Please try again.')],
          });
        }
      } else {
        await message.reply({
          embeds: [
            createErrorEmbed(
              'Please reply with:\n• **"use existing"** to use the suggested product\n• **"create new: [name]"** to create a new product'
            ),
          ],
        });
      }
      break;
  }
}
