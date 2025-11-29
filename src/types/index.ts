export type SetupState =
  | null
  | 'business_name'
  | 'business_description'
  | 'country'
  | 'product_setting'
  | 'stripe_key'
  | 'complete';

export interface User {
  discord_user_id: string;
  setup_state: SetupState;
  setup_data: Record<string, any>;
  business_name: string | null;
  business_description: string | null;
  default_country: string;
  ask_before_creating_products: boolean;
  stripe_api_key: string | null;
  created_at: Date;
  last_activity: Date;
}

export interface Invoice {
  id: number;
  discord_user_id: string;
  stripe_invoice_id: string;
  stripe_customer_id: string;
  customer_name: string;
  amount: number;
  description: string;
  created_at: Date;
}

export interface CachedCustomer {
  discord_user_id: string;
  stripe_customer_id: string;
  customer_name: string;
  email: string;
  cached_at: Date;
}

export interface InvoiceState {
  discord_user_id: string;
  state: 'awaiting_customer_email' | 'awaiting_product_decision' | 'awaiting_new_product_name' | null;
  context: Record<string, any>;
  updated_at: Date;
}

export interface ParsedInvoice {
  client_name: string | null;
  amount: number | null;
  description: string | null;
  currency: string;
}

export interface ProductSimilarity {
  similar_product_id: string | null;
  similarity_score: number;
  reasoning: string;
}
