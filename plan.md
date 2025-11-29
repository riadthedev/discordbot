I'm building a Discord bot that creates Stripe invoices using natural language, with intelligent state management for setup and invoice creation flows.

**Tech Stack:**
- Node.js + TypeScript
- discord.js (Discord bot framework)
- @anthropic-ai/sdk (Claude API for natural language parsing)
- stripe (Stripe SDK for invoice/customer/product management)
- PostgreSQL (database - use pg or Prisma ORM)
- Deploy on Railway (includes free PostgreSQL)

---

## DATABASE SCHEMA
```sql
-- Users and their settings
CREATE TABLE users (
  discord_user_id VARCHAR(255) PRIMARY KEY,
  setup_state VARCHAR(50), -- null, 'business_name', 'business_description', 'country', 'product_setting', 'stripe_key', 'complete'
  setup_data JSONB DEFAULT '{}', -- Stores partial setup answers
  business_name VARCHAR(255),
  business_description TEXT,
  default_country VARCHAR(10) DEFAULT 'US',
  ask_before_creating_products BOOLEAN DEFAULT true,
  stripe_api_key VARCHAR(255),
  created_at TIMESTAMP DEFAULT NOW(),
  last_activity TIMESTAMP DEFAULT NOW()
);

-- Invoice history (for reference and learning)
CREATE TABLE invoices (
  id SERIAL PRIMARY KEY,
  discord_user_id VARCHAR(255) REFERENCES users(discord_user_id),
  stripe_invoice_id VARCHAR(255),
  stripe_customer_id VARCHAR(255),
  customer_name VARCHAR(255),
  amount INTEGER, -- Amount in cents
  description TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);

-- Cached Stripe customers (for faster lookups and fuzzy matching)
CREATE TABLE cached_customers (
  discord_user_id VARCHAR(255) REFERENCES users(discord_user_id),
  stripe_customer_id VARCHAR(255),
  customer_name VARCHAR(255),
  email VARCHAR(255),
  cached_at TIMESTAMP DEFAULT NOW(),
  PRIMARY KEY (discord_user_id, stripe_customer_id)
);

-- Create indexes for performance
CREATE INDEX idx_users_setup_state ON users(setup_state);
CREATE INDEX idx_invoices_user ON invoices(discord_user_id);
CREATE INDEX idx_cached_customers_user ON cached_customers(discord_user_id);
```

---

## STATE MANAGEMENT STRATEGY

**Key Principle:** The bot remembers where users left off, even if they disappear for days/weeks.

**Setup Flow States:**
1. `null` - User hasn't started setup
2. `'business_name'` - Waiting for business name
3. `'business_description'` - Waiting for business description
4. `'country'` - Waiting for default country
5. `'product_setting'` - Waiting for product creation preference
6. `'stripe_key'` - Waiting for Stripe API key
7. `'complete'` - Setup finished, ready to use

**State Management Rules:**
- When user sends ANY message, check their `setup_state`
- If `setup_state` is NOT `'complete'` or `null`, continue setup flow
- If user hasn't interacted in 7+ days, offer to restart or continue
- Store partial answers in `setup_data` JSONB field
- Update `last_activity` on every interaction

---

## COMMANDS

### `/setup` - Initial Setup Wizard
Starts or resumes the setup process.

**Flow:**
1. Check if user exists and has incomplete setup
   - If incomplete and < 7 days: Resume automatically
   - If incomplete and 7+ days: Ask "Continue or restart?"
   - If new user: Start fresh

2. **Step 1: Business Name**
Bot: Welcome! Let's set up your invoice bot. What's your business name?
User: John's Shopify Agency
→ Save to setup_data, move to 'business_description' state

3. **Step 2: Business Description**
Bot: Great! What does your business do? (This helps me understand your services)
User: We build and optimize Shopify stores for clothing brands
→ Save to setup_data, move to 'country' state

4. **Step 3: Default Country**
Bot: What country should invoices default to? (e.g., US, CA, UK, AU)
User: US
→ Save to setup_data, move to 'product_setting' state

5. **Step 4: Product Creation Behavior**
Bot: When I find similar products in Stripe, should I:
1️⃣ Ask you each time (recommended)
2️⃣ Always create new products automatically
    Reply with 1 or 2
User: 1
→ Save to setup_data, move to 'stripe_key' state

6. **Step 5: Stripe API Key**
Bot: Finally, I need your Stripe API key.
Get it from: https://dashboard.stripe.com/apikeys
(Use your secret key starting with sk_test_ or sk_live_)
User: sk_test_xxxxx
→ Validate key with Stripe API
→ If valid: Move all data from setup_data to main columns, set state to 'complete'
→ If invalid: "Invalid API key. Please try again."

7. **Completion**
Bot: ✅ Setup complete! Your invoice bot is ready.
    Try: /invoice Invoice [client] for $[amount] for [description]
    
    Settings:
    • Business: John's Shopify Agency
    • Default country: US
    • Product creation: Ask before creating
    
    Use /settings to change these anytime.

### `/setup reset` - Restart Setup
Clears all setup progress and starts fresh.

### `/settings` - View/Edit Settings
Shows current settings with buttons to edit:
- Default country
- Product creation behavior
- Business info
- Stripe API key (masked)

---

### `/invoice [details]` - Create Invoice with Natural Language

**Prerequisite Check:**
```javascript
if (!user || user.setup_state !== 'complete') {
  return interaction.reply("Please complete /setup first!");
}
```

**User Input Examples:**
- `/invoice Invoice PHTMNE for $2,500 for Halloween theme sections`
- `/invoice Bill Chosen111 $1500 mobile UX work`
- `/invoice Create invoice NewClient $3000 for store setup`

**Step 1: Parse with Claude API**

Send to Claude with business context:
```javascript
const prompt = `
You are an invoice parser for ${user.business_name}.
Business description: ${user.business_description}

Parse this invoice request: "${userInput}"

Extract and return ONLY valid JSON (no markdown, no explanation):
{
  "client_name": "exact client name",
  "amount": number (in dollars, no symbols),
  "description": "service description",
  "currency": "USD" (or detect from context)
}

If anything is unclear or missing, set that field to null.
`;

const response = await anthropic.messages.create({
  model: "claude-sonnet-4-20250514",
  max_tokens: 1000,
  messages: [{ role: "user", content: prompt }]
});

const parsed = JSON.parse(response.content[0].text);
```

**Step 2: Customer Check in Stripe**
```javascript
// First check cached customers for fuzzy match
const cachedMatch = await findSimilarCustomer(parsed.client_name, user.discord_user_id);

if (cachedMatch) {
  // Use cached customer
  stripeCustomerId = cachedMatch.stripe_customer_id;
} else {
  // Search Stripe API
  const stripeCustomers = await stripe.customers.list({
    limit: 100
  });
  
  const exactMatch = stripeCustomers.data.find(c => 
    c.name?.toLowerCase() === parsed.client_name.toLowerCase()
  );
  
  if (exactMatch) {
    stripeCustomerId = exactMatch.id;
    // Cache for next time
    await cacheCustomer(user.discord_user_id, exactMatch);
  } else {
    // Customer doesn't exist - ask for email
    await interaction.reply(
      `❓ I don't have "${parsed.client_name}" in Stripe.\n\n` +
      `Reply with their email to create a new customer, or "cancel" to abort.`
    );
    
    // Set user state to 'awaiting_customer_email' with context
    await setInvoiceState(user.discord_user_id, {
      state: 'awaiting_customer_email',
      context: parsed
    });
    return; // Wait for user response
  }
}
```

**Step 3: Product/Service Check in Stripe**
```javascript
// Search for similar products
const products = await stripe.products.list({ limit: 100 });

// Use Claude to find similar products
const similarityPrompt = `
Compare this service description: "${parsed.description}"

With these existing products:
${products.data.map(p => `- ${p.name}: ${p.description}`).join('\n')}

Return JSON:
{
  "similar_product_id": "prod_xxx" (if found) or null,
  "similarity_score": 0-100,
  "reasoning": "brief explanation"
}
`;

const similarity = await callClaude(similarityPrompt);

if (similarity.similar_product_id && similarity.similarity_score > 70) {
  // Found similar product
  if (user.ask_before_creating_products) {
    // Ask user
    const product = products.data.find(p => p.id === similarity.similar_product_id);
    await interaction.reply(
      `📦 Found similar product: "${product.name}"\n` +
      `Similarity: ${similarity.similarity_score}%\n` +
      `Reasoning: ${similarity.reasoning}\n\n` +
      `Use this product or create a new one?\n` +
      `Reply: "use existing" or "create new: [new product name]"`
    );
    
    // Set state to wait for product decision
    await setInvoiceState(user.discord_user_id, {
      state: 'awaiting_product_decision',
      context: { ...parsed, stripeCustomerId, existingProduct: product }
    });
    return;
  } else {
    // Auto-create new product (user setting)
    stripeProductId = await createStripeProduct(parsed.description);
  }
} else {
  // No similar product found - create new one
  stripeProductId = await createStripeProduct(parsed.description);
}
```

**Step 4: Invoice Confirmation**
```javascript
// Show summary with Discord buttons
const confirmEmbed = {
  title: '📄 Invoice Draft',
  fields: [
    { name: 'Customer', value: customerName },
    { name: 'Amount', value: `$${parsed.amount}` },
    { name: 'Product', value: productName + (isNewProduct ? ' (new)' : ' (existing)') },
    { name: 'Country', value: user.default_country },
    { name: 'Description', value: parsed.description }
  ],
  color: 0x5865F2
};

const row = new ActionRowBuilder()
  .addComponents(
    new ButtonBuilder()
      .setCustomId('confirm_invoice')
      .setLabel('✅ Create Invoice')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId('cancel_invoice')
      .setLabel('❌ Cancel')
      .setStyle(ButtonStyle.Danger)
  );

await interaction.reply({
  embeds: [confirmEmbed],
  components: [row]
});

// Or allow natural language changes:
// "Reply 'yes' to create, or make changes like:"
// "change country to CA"
// "change amount to $3000"
```

**Step 5: Create Stripe Invoice**
```javascript
// User confirmed
const invoice = await stripe.invoices.create({
  customer: stripeCustomerId,
  collection_method: 'send_invoice',
  days_until_due: 30,
  auto_advance: true,
  metadata: {
    created_by: 'discord_bot',
    discord_user_id: user.discord_user_id
  }
});

// Add line item
await stripe.invoiceItems.create({
  customer: stripeCustomerId,
  invoice: invoice.id,
  amount: parsed.amount * 100, // Convert to cents
  currency: parsed.currency.toLowerCase(),
  description: parsed.description,
  product: stripeProductId
});

// Finalize and send
await stripe.invoices.finalizeInvoice(invoice.id);
await stripe.invoices.sendInvoice(invoice.id);

// Save to database
await saveInvoice({
  discord_user_id: user.discord_user_id,
  stripe_invoice_id: invoice.id,
  stripe_customer_id: stripeCustomerId,
  customer_name: customerName,
  amount: parsed.amount * 100,
  description: parsed.description
});

// Send success message
await interaction.editReply({
  content: `✅ Invoice created and sent!\n\n` +
           `View: ${invoice.hosted_invoice_url}\n` +
           `Status: ${invoice.status}\n` +
           `Total: $${parsed.amount}`,
  embeds: [],
  components: []
});
```

---

## MESSAGE HANDLER (Main Logic)
```javascript
client.on('messageCreate', async (message) => {
  if (message.author.bot) return;
  
  const user = await getUser(message.author.id);
  
  // NEW USER - Prompt setup
  if (!user) {
    await message.reply(
      "👋 Welcome! I help you create Stripe invoices with simple commands.\n\n" +
      "Let's get started: `/setup`"
    );
    return;
  }
  
  // IN SETUP FLOW - Continue setup
  if (user.setup_state && user.setup_state !== 'complete') {
    // Check if setup was abandoned
    const daysSinceActivity = (Date.now() - new Date(user.last_activity)) / (1000 * 60 * 60 * 24);
    
    if (daysSinceActivity > 7) {
      // Offer to restart or continue
      const row = new ActionRowBuilder()
        .addComponents(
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
        components: [row]
      });
      return;
    }
    
    // Continue setup from where they left off
    await handleSetupFlow(message, user);
    return;
  }
  
  // IN INVOICE FLOW - Handle invoice creation states
  const invoiceState = await getInvoiceState(user.discord_user_id);
  if (invoiceState) {
    await handleInvoiceFlow(message, user, invoiceState);
    return;
  }
  
  // NORMAL STATE - User can use slash commands
  // (Slash commands handled separately by interaction handler)
});

async function handleSetupFlow(message, user) {
  const response = message.content.trim();
  
  switch (user.setup_state) {
    case 'business_name':
      await updateUser(user.discord_user_id, {
        setup_data: { business_name: response },
        setup_state: 'business_description',
        last_activity: new Date()
      });
      await message.reply("Great! What does your business do? (This helps me understand your services)");
      break;
      
    case 'business_description':
      await updateUser(user.discord_user_id, {
        setup_data: { ...user.setup_data, business_description: response },
        setup_state: 'country',
        last_activity: new Date()
      });
      await message.reply("What country should invoices default to? (e.g., US, CA, UK, AU)");
      break;
      
    case 'country':
      // Validate country code
      const validCountries = ['US', 'CA', 'UK', 'AU', 'DE', 'FR', 'ES', 'IT', 'NL', 'SE'];
      const country = response.toUpperCase();
      
      if (!validCountries.includes(country)) {
        await message.reply(`"${response}" isn't a valid country code. Please use: ${validCountries.join(', ')}`);
        return;
      }
      
      await updateUser(user.discord_user_id, {
        setup_data: { ...user.setup_data, country },
        setup_state: 'product_setting',
        last_activity: new Date()
      });
      
      await message.reply(
        "When I find similar products in Stripe, should I:\n" +
        "1️⃣ Ask you each time (recommended)\n" +
        "2️⃣ Always create new products automatically\n\n" +
        "Reply with 1 or 2"
      );
      break;
      
    case 'product_setting':
      const choice = response.trim();
      if (choice !== '1' && choice !== '2') {
        await message.reply("Please reply with 1 or 2");
        return;
      }
      
      await updateUser(user.discord_user_id, {
        setup_data: { 
          ...user.setup_data, 
          ask_before_creating_products: choice === '1' 
        },
        setup_state: 'stripe_key',
        last_activity: new Date()
      });
      
      await message.reply(
        "Finally, I need your Stripe API key.\n\n" +
        "Get it from: https://dashboard.stripe.com/apikeys\n" +
        "(Use your secret key starting with `sk_test_` or `sk_live_`)\n\n" +
        "⚠️ Keep this secure! Delete your message after sending."
      );
      break;
      
    case 'stripe_key':
      const apiKey = response.trim();
      
      // Validate Stripe key
      try {
        const stripeClient = new Stripe(apiKey);
        await stripeClient.customers.list({ limit: 1 }); // Test API key
        
        // Valid! Complete setup
        const data = user.setup_data;
        await updateUser(user.discord_user_id, {
          business_name: data.business_name,
          business_description: data.business_description,
          default_country: data.country,
          ask_before_creating_products: data.ask_before_creating_products,
          stripe_api_key: apiKey, // TODO: Encrypt this
          setup_state: 'complete',
          setup_data: {},
          last_activity: new Date()
        });
        
        // Delete user's message with API key for security
        await message.delete().catch(() => {});
        
        await message.channel.send(
          "✅ Setup complete! Your invoice bot is ready.\n\n" +
          "**Settings:**\n" +
          `• Business: ${data.business_name}\n` +
          `• Default country: ${data.country}\n` +
          `• Product creation: ${data.ask_before_creating_products ? 'Ask before creating' : 'Auto-create'}\n\n` +
          "**Try it:**\n" +
          "`/invoice Invoice [client] for $[amount] for [description]`\n\n" +
          "Use `/settings` to change these anytime."
        );
        
      } catch (error) {
        await message.reply(
          "❌ Invalid Stripe API key. Please check and try again.\n\n" +
          "Make sure you're using a secret key (starts with `sk_test_` or `sk_live_`)"
        );
      }
      break;
  }
}

async function handleInvoiceFlow(message, user, invoiceState) {
  const response = message.content.trim().toLowerCase();
  
  switch (invoiceState.state) {
    case 'awaiting_customer_email':
      if (response === 'cancel') {
        await clearInvoiceState(user.discord_user_id);
        await message.reply("❌ Invoice creation cancelled.");
        return;
      }
      
      // Validate email
      if (!response.includes('@')) {
        await message.reply("Please provide a valid email address or 'cancel'");
        return;
      }
      
      // Create customer in Stripe
      const customer = await stripe.customers.create({
        name: invoiceState.context.client_name,
        email: response,
        metadata: { created_by: 'discord_bot' }
      });
      
      // Cache customer
      await cacheCustomer(user.discord_user_id, customer);
      
      await message.reply(`✅ Created customer "${customer.name}". Continuing with invoice...`);
      
      // Continue to product check
      // ... (continue the flow)
      break;
      
    case 'awaiting_product_decision':
      if (response.startsWith('create new')) {
        const productName = response.replace('create new:', '').trim() || invoiceState.context.description;
        // Create new product
        // ... continue flow
      } else if (response === 'use existing') {
        // Use existing product
        // ... continue flow
      } else {
        await message.reply("Please reply with 'use existing' or 'create new: [name]'");
      }
      break;
  }
}
```

---

## ADDITIONAL COMMANDS

### `/customers` - List Stripe Customers
```javascript
const customers = await stripe.customers.list({ limit: 20 });
// Display as embed with pagination
```

### `/products` - List Stripe Products
```javascript
const products = await stripe.products.list({ limit: 20 });
// Display as embed
```

### `/history` - Show Recent Invoices
```javascript
const invoices = await db.getInvoices(user.discord_user_id, { limit: 10 });
// Display with links to Stripe
```

---

## ERROR HANDLING

**Stripe API Errors:**
```javascript
try {
  await stripe.invoices.create({...});
} catch (error) {
  if (error.type === 'StripeInvalidRequestError') {
    await interaction.reply("❌ Invalid request to Stripe. Please check your inputs.");
  } else if (error.type === 'StripeAuthenticationError') {
    await interaction.reply("❌ Stripe authentication failed. Please update your API key in `/settings`");
  } else {
    await interaction.reply("❌ An error occurred. Please try again.");
    console.error(error);
  }
}
```

**Claude API Errors:**
```javascript
try {
  const response = await anthropic.messages.create({...});
} catch (error) {
  await interaction.reply("❌ Failed to parse your request. Please try rephrasing.");
  console.error(error);
}
```

---

## ENVIRONMENT VARIABLES (.env)
Discord
DISCORD_TOKEN=your_discord_bot_token
DISCORD_CLIENT_ID=your_application_id
Anthropic
ANTHROPIC_API_KEY=your_anthropic_api_key
PostgreSQL (provided by Railway)
DATABASE_URL=postgresql://user:pass@host:port/db
Optional: For development
NODE_ENV=development

---

## PROJECT STRUCTURE
discord-invoice-bot/
├── src/
│   ├── commands/
│   │   ├── setup.ts
│   │   ├── invoice.ts
│   │   ├── settings.ts
│   │   └── customers.ts
│   ├── handlers/
│   │   ├── setupFlow.ts
│   │   ├── invoiceFlow.ts
│   │   └── messageHandler.ts
│   ├── services/
│   │   ├── stripe.ts
│   │   ├── claude.ts
│   │   └── database.ts
│   ├── utils/
│   │   ├── validators.ts
│   │   └── formatters.ts
│   ├── types/
│   │   └── index.ts
│   └── index.ts
├── prisma/
│   └── schema.prisma (or use raw SQL)
├── package.json
├── tsconfig.json
├── .env.example
└── README.md

---

## DEPLOYMENT (Railway)

1. Create Railway project
2. Add PostgreSQL plugin
3. Connect GitHub repo
4. Set environment variables
5. Deploy

Railway will automatically:
- Install dependencies
- Build TypeScript
- Run migrations
- Start the bot

---

## PACKAGE.JSON
```json
{
  "name": "discord-invoice-bot",
  "version": "1.0.0",
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "build": "tsc",
    "start": "node dist/index.js",
    "db:migrate": "node -r dotenv/config scripts/migrate.js"
  },
  "dependencies": {
    "discord.js": "^14.14.1",
    "@anthropic-ai/sdk": "^0.30.0",
    "stripe": "^14.0.0",
    "pg": "^8.11.3",
    "dotenv": "^16.3.1"
  },
  "devDependencies": {
    "@types/node": "^20.10.0",
    "@types/pg": "^8.10.9",
    "typescript": "^5.3.3",
    "tsx": "^4.7.0"
  }
}
```

---

## IMPLEMENTATION PRIORITY

**Phase 1 (MVP):**
1. ✅ Database setup with state management
2. ✅ `/setup` command with full flow
3. ✅ Setup state persistence and resume
4. ✅ `/invoice` command with Claude parsing
5. ✅ Customer check and creation
6. ✅ Basic product handling
7. ✅ Invoice creation and confirmation

**Phase 2:**
1. Product similarity detection with Claude
2. Better error handling
3. `/settings` command for editing
4. `/customers` and `/products` commands
5. Invoice history tracking

**Phase 3:**
1. Slack bot (same logic, different framework)
2. Voice input support
3. Recurring invoice templates
4. Analytics and reporting

---

## KEY IMPLEMENTATION NOTES

1. **Always update `last_activity`** on every user interaction
2. **Encrypt Stripe API keys** in database (use a library like `crypto`)
3. **Delete messages containing API keys** immediately for security
4. **Use JSONB for flexible data** (setup_data, invoice_state)
5. **Cache Stripe customers** to reduce API calls and enable fuzzy matching
6. **Use Claude for smart parsing** - it understands context better than regex
7. **Validate ALL user inputs** before sending to Stripe
8. **Use Discord buttons** for yes/no confirmations (better UX than text)
9. **Handle rate limits** from both Stripe and Claude APIs
10. **Log everything** for debugging state transitions

---

Build this step by step:
1. Start with database schema and connection
2. Implement `/setup` command with state management
3. Add message handler with state checking
4. Implement `/invoice` basic flow
5. Add Claude integration for parsing
6. Add Stripe integration for invoice creation
7. Test all edge cases (abandoned setup, invalid inputs, API errors)
