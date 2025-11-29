-- Users and their settings
CREATE TABLE IF NOT EXISTS users (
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
CREATE TABLE IF NOT EXISTS invoices (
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
CREATE TABLE IF NOT EXISTS cached_customers (
  discord_user_id VARCHAR(255) REFERENCES users(discord_user_id),
  stripe_customer_id VARCHAR(255),
  customer_name VARCHAR(255),
  email VARCHAR(255),
  cached_at TIMESTAMP DEFAULT NOW(),
  PRIMARY KEY (discord_user_id, stripe_customer_id)
);

-- Invoice state tracking (for multi-step invoice creation)
CREATE TABLE IF NOT EXISTS invoice_states (
  discord_user_id VARCHAR(255) PRIMARY KEY REFERENCES users(discord_user_id),
  state VARCHAR(50), -- 'awaiting_customer_email', 'awaiting_product_decision', etc.
  context JSONB DEFAULT '{}', -- Stores invoice creation context
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_users_setup_state ON users(setup_state);
CREATE INDEX IF NOT EXISTS idx_invoices_user ON invoices(discord_user_id);
CREATE INDEX IF NOT EXISTS idx_cached_customers_user ON cached_customers(discord_user_id);
