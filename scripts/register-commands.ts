import { config } from 'dotenv';
config();

import { REST, Routes } from 'discord.js';
import * as setupCommand from '../src/commands/setup';
import * as invoiceCommand from '../src/commands/invoice';
import * as settingsCommand from '../src/commands/settings';
import * as customersCommand from '../src/commands/customers';
import * as productsCommand from '../src/commands/products';
import * as historyCommand from '../src/commands/history';

const commands = [
  setupCommand.data.toJSON(),
  invoiceCommand.data.toJSON(),
  settingsCommand.data.toJSON(),
  customersCommand.data.toJSON(),
  productsCommand.data.toJSON(),
  historyCommand.data.toJSON(),
];

const token = process.env.DISCORD_TOKEN;
const clientId = process.env.DISCORD_CLIENT_ID;

if (!token || !clientId) {
  console.error('❌ DISCORD_TOKEN and DISCORD_CLIENT_ID must be set in .env file');
  process.exit(1);
}

const rest = new REST({ version: '10' }).setToken(token);

(async () => {
  try {
    console.log(`🔄 Started refreshing ${commands.length} application (/) commands.`);

    const data = await rest.put(Routes.applicationCommands(clientId), {
      body: commands,
    }) as any[];

    console.log(`✅ Successfully reloaded ${data.length} application (/) commands.`);
    console.log('\nRegistered commands:');
    data.forEach((cmd) => {
      console.log(`  • /${cmd.name} - ${cmd.description}`);
    });
  } catch (error) {
    console.error('❌ Error registering commands:', error);
  }
})();
