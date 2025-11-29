import { Message } from 'discord.js';
import { getDatabase } from '../services/database';
import { handleSetupFlow, checkAbandonedSetup } from './setupFlow';
import { handleInvoiceFlow } from './invoiceFlow';

export async function handleMessage(message: Message): Promise<void> {
  // Ignore bot messages
  if (message.author.bot) return;

  const db = getDatabase();
  const user = await db.getUser(message.author.id);

  // NEW USER - Prompt setup
  if (!user) {
    await message.reply(
      "👋 Welcome! I help you create Stripe invoices with simple commands.\n\n" +
        "Let's get started: Use `/setup` to begin."
    );
    return;
  }

  // IN SETUP FLOW - Continue setup
  if (user.setup_state && user.setup_state !== 'complete') {
    // Check if setup was abandoned
    const wasAbandoned = await checkAbandonedSetup(message, user);
    if (wasAbandoned) {
      return;
    }

    // Continue setup from where they left off
    await handleSetupFlow(message, user);
    return;
  }

  // IN INVOICE FLOW - Handle invoice creation states
  const invoiceState = await db.getInvoiceState(user.discord_user_id);
  if (invoiceState && invoiceState.state) {
    await handleInvoiceFlow(message, user, invoiceState);
    return;
  }

  // NORMAL STATE - User can use slash commands
  // Let them know about available commands if they send a regular message
  if (message.content && !message.content.startsWith('/')) {
    // Optional: Don't spam users with command info on every message
    // You could add logic here to only show this occasionally
  }
}
