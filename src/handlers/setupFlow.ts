import { Message, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { getDatabase } from '../services/database';
import { createStripeService } from '../services/stripe';
import { User } from '../types';
import { isValidCountryCode, isValidStripeKey, VALID_COUNTRIES } from '../utils/validators';
import { createErrorEmbed, createSuccessEmbed } from '../utils/formatters';

export async function handleSetupFlow(message: Message, user: User): Promise<void> {
  const db = getDatabase();
  const response = message.content.trim();

  switch (user.setup_state) {
    case 'business_name':
      await db.updateUser(user.discord_user_id, {
        setup_data: { business_name: response },
        setup_state: 'business_description',
      });
      await message.reply("Great! What does your business do? (This helps me understand your services)");
      break;

    case 'business_description':
      await db.updateUser(user.discord_user_id, {
        setup_data: { ...user.setup_data, business_description: response },
        setup_state: 'country',
      });
      await message.reply(
        `What country should invoices default to?\n\n**Valid countries:**\n${VALID_COUNTRIES.join(', ')}`
      );
      break;

    case 'country':
      const country = response.toUpperCase();

      if (!isValidCountryCode(country)) {
        await message.reply({
          embeds: [
            createErrorEmbed(
              `"${response}" isn't a valid country code.\n\nPlease use one of: ${VALID_COUNTRIES.join(', ')}`
            ),
          ],
        });
        return;
      }

      await db.updateUser(user.discord_user_id, {
        setup_data: { ...user.setup_data, country },
        setup_state: 'product_setting',
      });

      await message.reply(
        "When I find similar products in Stripe, should I:\n" +
          "1️⃣ Ask you each time (recommended)\n" +
          "2️⃣ Always create new products automatically\n\n" +
          "Reply with **1** or **2**"
      );
      break;

    case 'product_setting':
      const choice = response.trim();
      if (choice !== '1' && choice !== '2') {
        await message.reply({
          embeds: [createErrorEmbed('Please reply with **1** or **2**')],
        });
        return;
      }

      await db.updateUser(user.discord_user_id, {
        setup_data: {
          ...user.setup_data,
          ask_before_creating_products: choice === '1',
        },
        setup_state: 'stripe_key',
      });

      await message.reply(
        "Finally, I need your Stripe API key.\n\n" +
          "**Get it from:** https://dashboard.stripe.com/apikeys\n" +
          "(Use your secret key starting with `sk_test_` or `sk_live_`)\n\n" +
          "⚠️ **Security:** Your message will be deleted after I receive it."
      );
      break;

    case 'stripe_key':
      const apiKey = response.trim();

      if (!isValidStripeKey(apiKey)) {
        await message.reply({
          embeds: [
            createErrorEmbed(
              'Invalid Stripe API key format.\n\nMake sure it starts with `sk_test_` or `sk_live_`'
            ),
          ],
        });
        return;
      }

      // Validate Stripe key
      try {
        const stripeService = createStripeService(apiKey);
        const isValid = await stripeService.validateApiKey();

        if (!isValid) {
          await message.reply({
            embeds: [
              createErrorEmbed(
                'Invalid Stripe API key. The key format is correct but authentication failed.\n\nPlease check and try again.'
              ),
            ],
          });
          return;
        }

        // Valid! Complete setup
        const data = user.setup_data;
        await db.updateUser(user.discord_user_id, {
          business_name: data.business_name,
          business_description: data.business_description,
          default_country: data.country,
          ask_before_creating_products: data.ask_before_creating_products,
          stripe_api_key: apiKey, // TODO: Encrypt this in production
          setup_state: 'complete',
          setup_data: {},
        });

        // Delete user's message with API key for security
        try {
          await message.delete();
        } catch (error) {
          console.error('Failed to delete message with API key:', error);
        }

        await message.channel.send({
          embeds: [
            createSuccessEmbed(
              '✅ Setup Complete!',
              `Your invoice bot is ready.\n\n` +
                `**Settings:**\n` +
                `• Business: ${data.business_name}\n` +
                `• Default country: ${data.country}\n` +
                `• Product creation: ${data.ask_before_creating_products ? 'Ask before creating' : 'Auto-create'}\n\n` +
                `**Try it:**\n` +
                `\`/invoice Invoice [client] for $[amount] for [description]\`\n\n` +
                `Use \`/settings\` to change these anytime.`
            ),
          ],
        });
      } catch (error) {
        console.error('Error validating Stripe key:', error);
        await message.reply({
          embeds: [
            createErrorEmbed(
              'Failed to validate Stripe API key. Please check your key and try again.'
            ),
          ],
        });
      }
      break;
  }
}

export async function checkAbandonedSetup(message: Message, user: User): Promise<boolean> {
  const daysSinceActivity = (Date.now() - new Date(user.last_activity).getTime()) / (1000 * 60 * 60 * 24);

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

    await message.reply({
      content: "You started setup a week ago but didn't finish. What would you like to do?",
      components: [row],
    });
    return true;
  }

  return false;
}
