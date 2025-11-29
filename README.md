# Discord Invoice Bot

A powerful Discord bot that creates Stripe invoices using natural language, powered by Claude AI for intelligent parsing and state management.

## Features

- **Natural Language Invoice Creation**: Simply describe the invoice in plain English
- **Intelligent State Management**: Bot remembers where you left off, even after days
- **Smart Customer & Product Matching**: Automatically finds existing customers and products
- **Claude AI Integration**: Parses natural language requests and finds similar products
- **Persistent Setup Flow**: Complete setup at your own pace
- **Secure**: Stripe API keys are stored securely (encrypt in production!)

## Tech Stack

- Node.js + TypeScript
- discord.js (Discord bot framework)
- @anthropic-ai/sdk (Claude API for natural language parsing)
- stripe (Stripe SDK for invoice/customer/product management)
- PostgreSQL (database with pg driver)
- Railway (recommended deployment platform with free PostgreSQL)

## Prerequisites

1. **Discord Bot**:
   - Create a Discord application at https://discord.com/developers/applications
   - Get your bot token and client ID
   - Enable "Message Content Intent" in Bot settings
   - Invite bot to your server with proper permissions

2. **Anthropic API Key**:
   - Get your API key from https://console.anthropic.com/

3. **PostgreSQL Database**:
   - Local: Install PostgreSQL or use Docker
   - Production: Use Railway, Heroku, or any PostgreSQL provider

4. **Stripe Account** (for testing):
   - Sign up at https://stripe.com
   - Use test mode API keys (starts with `sk_test_`)

## Installation

1. **Clone and install dependencies**:
   ```bash
   npm install
   ```

2. **Set up environment variables**:
   ```bash
   cp .env.example .env
   ```

   Edit `.env` with your credentials:
   ```env
   DISCORD_TOKEN=your_discord_bot_token
   DISCORD_CLIENT_ID=your_application_id
   ANTHROPIC_API_KEY=your_anthropic_api_key
   DATABASE_URL=postgresql://user:pass@host:port/db
   NODE_ENV=development
   ```

3. **Set up the database**:
   ```bash
   npm run db:migrate
   ```

4. **Register slash commands**:
   ```bash
   npm run register-commands
   ```

5. **Start the bot**:
   ```bash
   # Development (with hot reload)
   npm run dev

   # Production
   npm run build
   npm start
   ```

## Usage

### Initial Setup

1. Use `/setup` in Discord to start the setup wizard
2. Answer the following questions:
   - Business name
   - Business description
   - Default country for invoices
   - Product creation preference (ask or auto-create)
   - Stripe API key

The bot saves your progress, so you can complete setup at your own pace!

### Creating Invoices

Use natural language to create invoices:

```
/invoice Invoice John for $500 for website design
/invoice Bill ACME Corp $2,500 for consulting services
/invoice Create invoice for Jane Doe $1,200 for logo design
```

The bot will:
1. Parse your request using Claude AI
2. Check if the customer exists in Stripe (or ask for their email)
3. Find similar products or create a new one
4. Show you a confirmation with all details
5. Create and send the invoice when you confirm

### Other Commands

- `/settings` - View your current settings
- `/customers` - List your Stripe customers
- `/products` - List your Stripe products
- `/history` - View recent invoices created through the bot
- `/setup reset` - Restart the setup process

## Project Structure

```
discord-invoice-bot/
├── src/
│   ├── commands/          # Slash command handlers
│   │   ├── setup.ts
│   │   ├── invoice.ts
│   │   ├── settings.ts
│   │   ├── customers.ts
│   │   ├── products.ts
│   │   └── history.ts
│   ├── handlers/          # Flow handlers
│   │   ├── setupFlow.ts
│   │   ├── invoiceFlow.ts
│   │   └── messageHandler.ts
│   ├── services/          # External services
│   │   ├── database.ts
│   │   ├── claude.ts
│   │   └── stripe.ts
│   ├── utils/            # Utilities
│   │   ├── validators.ts
│   │   └── formatters.ts
│   ├── types/            # TypeScript types
│   │   └── index.ts
│   └── index.ts          # Main entry point
├── scripts/
│   ├── schema.sql
│   ├── migrate.js
│   └── register-commands.ts
├── package.json
├── tsconfig.json
└── .env.example
```

## Database Schema

The bot uses PostgreSQL with the following tables:

- **users**: User settings and setup state
- **invoices**: Invoice history
- **cached_customers**: Cached Stripe customers for fast lookup
- **invoice_states**: Temporary state for multi-step invoice creation

See `scripts/schema.sql` for the full schema.

## State Management

The bot uses sophisticated state management to handle multi-step flows:

### Setup Flow States
- `null` → `business_name` → `business_description` → `country` → `product_setting` → `stripe_key` → `complete`

### Invoice Flow States
- `awaiting_customer_email`: Waiting for email to create new customer
- `awaiting_product_decision`: Waiting for user to choose between similar product or new

All states are persisted in the database, so users can continue where they left off even after days.

## Deployment (Railway)

1. Create a new project on Railway
2. Add a PostgreSQL plugin
3. Connect your GitHub repository
4. Set environment variables in Railway dashboard
5. Deploy!

Railway will automatically:
- Install dependencies
- Build TypeScript
- Run migrations (add to build command)
- Start the bot

**Build Command**: `npm run build && npm run db:migrate`
**Start Command**: `npm start`

## Security Considerations

**IMPORTANT for Production:**

1. **Encrypt Stripe API keys** in the database:
   ```typescript
   import crypto from 'crypto';

   const algorithm = 'aes-256-cbc';
   const key = crypto.randomBytes(32);
   const iv = crypto.randomBytes(16);

   function encrypt(text: string): string {
     const cipher = crypto.createCipheriv(algorithm, key, iv);
     let encrypted = cipher.update(text);
     encrypted = Buffer.concat([encrypted, cipher.final()]);
     return encrypted.toString('hex');
   }
   ```

2. **Delete messages containing API keys** (already implemented)
3. **Use environment variables** for sensitive data
4. **Enable SSL** for database connections
5. **Use HTTPS** for all webhook endpoints
6. **Rate limit** API calls to prevent abuse

## Error Handling

The bot handles:
- Stripe API errors (invalid requests, authentication failures)
- Claude API errors (parsing failures)
- Database connection errors
- Invalid user inputs
- Rate limiting from external APIs

All errors are logged to console and user-friendly messages are displayed.

## Development

```bash
# Watch mode with hot reload
npm run dev

# Type checking
npx tsc --noEmit

# Build
npm run build

# Run migrations
npm run db:migrate

# Register commands
npm run register-commands
```

## Roadmap

**Phase 2:**
- Better error handling and retry logic
- Edit settings without full reset
- Analytics dashboard

**Phase 3:**
- Slack bot version
- Voice input support
- Recurring invoice templates
- Multi-currency support
- Invoice editing and cancellation

## Contributing

Contributions are welcome! Please:
1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## License

MIT License - see LICENSE file for details

## Support

For issues or questions:
1. Check the GitHub Issues
2. Create a new issue with details
3. Include logs and error messages

## Acknowledgments

- Built with [discord.js](https://discord.js.org/)
- Powered by [Anthropic Claude](https://anthropic.com/)
- Payments via [Stripe](https://stripe.com/)
