import { Pool, PoolClient } from 'pg';
import { User, Invoice, CachedCustomer, InvoiceState, SetupState } from '../types';

export class Database {
  private pool: Pool;

  constructor(connectionString: string) {
    this.pool = new Pool({
      connectionString,
    });
  }

  async getClient(): Promise<PoolClient> {
    return this.pool.connect();
  }

  // User operations
  async getUser(discordUserId: string): Promise<User | null> {
    const result = await this.pool.query(
      'SELECT * FROM users WHERE discord_user_id = $1',
      [discordUserId]
    );
    return result.rows[0] || null;
  }

  async createUser(discordUserId: string): Promise<User> {
    const result = await this.pool.query(
      `INSERT INTO users (discord_user_id, setup_state, setup_data)
       VALUES ($1, 'business_name', '{}')
       RETURNING *`,
      [discordUserId]
    );
    return result.rows[0];
  }

  async updateUser(
    discordUserId: string,
    updates: Partial<Omit<User, 'discord_user_id' | 'created_at'>>
  ): Promise<User> {
    const fields: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    Object.entries(updates).forEach(([key, value]) => {
      fields.push(`${key} = $${paramIndex}`);
      values.push(value === undefined ? null : value);
      paramIndex++;
    });

    // Always update last_activity
    fields.push(`last_activity = NOW()`);

    values.push(discordUserId);

    const query = `
      UPDATE users
      SET ${fields.join(', ')}
      WHERE discord_user_id = $${paramIndex}
      RETURNING *
    `;

    const result = await this.pool.query(query, values);
    return result.rows[0];
  }

  async resetUserSetup(discordUserId: string): Promise<User> {
    return this.updateUser(discordUserId, {
      setup_state: 'business_name',
      setup_data: {},
      business_name: null,
      business_description: null,
      default_country: 'US',
      ask_before_creating_products: true,
      stripe_api_key: null,
    });
  }

  // Invoice operations
  async saveInvoice(invoice: Omit<Invoice, 'id' | 'created_at'>): Promise<Invoice> {
    const result = await this.pool.query(
      `INSERT INTO invoices
       (discord_user_id, stripe_invoice_id, stripe_customer_id, customer_name, amount, description)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        invoice.discord_user_id,
        invoice.stripe_invoice_id,
        invoice.stripe_customer_id,
        invoice.customer_name,
        invoice.amount,
        invoice.description,
      ]
    );
    return result.rows[0];
  }

  async getInvoices(
    discordUserId: string,
    options: { limit?: number; offset?: number } = {}
  ): Promise<Invoice[]> {
    const { limit = 10, offset = 0 } = options;
    const result = await this.pool.query(
      `SELECT * FROM invoices
       WHERE discord_user_id = $1
       ORDER BY created_at DESC
       LIMIT $2 OFFSET $3`,
      [discordUserId, limit, offset]
    );
    return result.rows;
  }

  // Cached customers operations
  async cacheCustomer(customer: Omit<CachedCustomer, 'cached_at'>): Promise<void> {
    await this.pool.query(
      `INSERT INTO cached_customers
       (discord_user_id, stripe_customer_id, customer_name, email)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (discord_user_id, stripe_customer_id)
       DO UPDATE SET customer_name = $3, email = $4, cached_at = NOW()`,
      [
        customer.discord_user_id,
        customer.stripe_customer_id,
        customer.customer_name,
        customer.email,
      ]
    );
  }

  async findSimilarCustomer(
    discordUserId: string,
    customerName: string
  ): Promise<CachedCustomer | null> {
    const result = await this.pool.query(
      `SELECT * FROM cached_customers
       WHERE discord_user_id = $1
       AND LOWER(customer_name) = LOWER($2)`,
      [discordUserId, customerName]
    );
    return result.rows[0] || null;
  }

  async getCachedCustomers(discordUserId: string): Promise<CachedCustomer[]> {
    const result = await this.pool.query(
      `SELECT * FROM cached_customers
       WHERE discord_user_id = $1
       ORDER BY cached_at DESC`,
      [discordUserId]
    );
    return result.rows;
  }

  // Invoice state operations
  async setInvoiceState(
    discordUserId: string,
    state: string,
    context: Record<string, any>
  ): Promise<void> {
    await this.pool.query(
      `INSERT INTO invoice_states (discord_user_id, state, context, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (discord_user_id)
       DO UPDATE SET state = $2, context = $3, updated_at = NOW()`,
      [discordUserId, state, JSON.stringify(context)]
    );
  }

  async getInvoiceState(discordUserId: string): Promise<InvoiceState | null> {
    const result = await this.pool.query(
      'SELECT * FROM invoice_states WHERE discord_user_id = $1',
      [discordUserId]
    );
    return result.rows[0] || null;
  }

  async clearInvoiceState(discordUserId: string): Promise<void> {
    await this.pool.query(
      'DELETE FROM invoice_states WHERE discord_user_id = $1',
      [discordUserId]
    );
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

// Singleton instance
let dbInstance: Database | null = null;

export function getDatabase(): Database {
  if (!dbInstance) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL environment variable is not set');
    }
    dbInstance = new Database(connectionString);
  }
  return dbInstance;
}
