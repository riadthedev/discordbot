# Quick Start Guide

Get your Discord Invoice Bot up and running in 5 minutes!

## Step 1: Install Dependencies

```bash
npm install
```

## Step 2: Set Up Discord Bot

1. Go to https://discord.com/developers/applications
2. Click "New Application" and give it a name
3. Go to the "Bot" section
4. Click "Reset Token" and copy your bot token
5. Enable "Message Content Intent" under Privileged Gateway Intents
6. Go to OAuth2 → URL Generator
7. Select scopes: `bot` and `applications.commands`
8. Select permissions: `Send Messages`, `Read Messages/View Channels`, `Use Slash Commands`
9. Copy the generated URL and open it to invite the bot to your server

## Step 3: Get API Keys

### Anthropic (Claude AI)
1. Go to https://console.anthropic.com/
2. Sign up or log in
3. Go to API Keys
4. Create a new key and copy it

### Stripe (Test Mode)
1. Go to https://dashboard.stripe.com/
2. Sign up or log in
3. Make sure you're in "Test Mode" (toggle in top right)
4. You'll add your Stripe key through the bot's `/setup` command later

### PostgreSQL Database

**Option A: Local PostgreSQL**
```bash
# Install PostgreSQL, then create a database
createdb discord_invoice_bot

# Your DATABASE_URL will be:
# postgresql://localhost:5432/discord_invoice_bot
```

**Option B: Railway (Recommended for Production)**
1. Go to https://railway.app/
2. Sign up and create a new project
3. Add PostgreSQL plugin
4. Copy the DATABASE_URL from the PostgreSQL plugin

## Step 4: Configure Environment

```bash
cp .env.example .env
```

Edit `.env`:
```env
DISCORD_TOKEN=your_bot_token_here
DISCORD_CLIENT_ID=your_client_id_here
ANTHROPIC_API_KEY=your_anthropic_key_here
DATABASE_URL=postgresql://user:pass@host:port/dbname
```

Get your Client ID from Discord Developer Portal → General Information → Application ID

## Step 5: Set Up Database

```bash
npm run db:migrate
```

You should see: `✅ Database schema created successfully`

## Step 6: Register Commands

```bash
npm run register-commands
```

You should see all 6 commands registered:
- /setup
- /invoice
- /settings
- /customers
- /products
- /history

## Step 7: Start the Bot

```bash
# Development mode (with hot reload)
npm run dev

# OR production mode
npm run build
npm start
```

You should see:
```
✅ Logged in as YourBot#1234
📊 Serving X guild(s)
```

## Step 8: Test the Bot

1. Go to your Discord server
2. Type `/setup` to start the setup wizard
3. Answer the questions:
   - Business name: `Your Business Name`
   - Business description: `What you do`
   - Country: `US` (or your country code)
   - Product setting: `1` (ask before creating)
   - Stripe API key: Get from https://dashboard.stripe.com/apikeys (use test key starting with `sk_test_`)

4. Create your first invoice:
   ```
   /invoice Invoice TestCustomer for $100 for test service
   ```

## Troubleshooting

### Bot doesn't respond
- Check that the bot is online in your server
- Verify "Message Content Intent" is enabled
- Check console for errors

### Database connection error
- Verify DATABASE_URL is correct
- Make sure PostgreSQL is running
- Check firewall/network settings

### Stripe API errors
- Make sure you're using a secret key (starts with `sk_test_` or `sk_live_`)
- Verify the key is valid at https://dashboard.stripe.com/apikeys

### Commands not showing up
- Run `npm run register-commands` again
- Wait a few minutes for Discord to update
- Try kicking and re-inviting the bot

## Next Steps

- Read the full [README.md](README.md) for detailed documentation
- Check out the [plan.md](plan.md) for architecture details
- Deploy to Railway for production use
- Add encryption for Stripe API keys (see README security section)

## Common Commands

```bash
# Development
npm run dev

# Build
npm run build

# Start production
npm start

# Database migration
npm run db:migrate

# Register slash commands
npm run register-commands
```

## Support

If you run into issues:
1. Check the console logs for errors
2. Verify all environment variables are set correctly
3. Make sure all dependencies are installed
4. Check that PostgreSQL is running and accessible

Enjoy your invoice bot! 🚀
