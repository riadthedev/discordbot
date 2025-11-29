import Stripe from 'stripe';

export class StripeService {
  private stripe: Stripe;

  constructor(apiKey: string) {
    this.stripe = new Stripe(apiKey, {
      apiVersion: '2024-11-20.acacia',
    });
  }

  // Customer operations
  async listCustomers(limit: number = 100): Promise<Stripe.Customer[]> {
    const response = await this.stripe.customers.list({ limit });
    return response.data;
  }

  async createCustomer(name: string, email: string): Promise<Stripe.Customer> {
    return await this.stripe.customers.create({
      name,
      email,
      metadata: { created_by: 'discord_bot' },
    });
  }

  async findCustomerByName(name: string): Promise<Stripe.Customer | null> {
    const customers = await this.listCustomers();
    return customers.find((c) => c.name?.toLowerCase() === name.toLowerCase()) || null;
  }

  // Product operations
  async listProducts(limit: number = 100): Promise<Stripe.Product[]> {
    const response = await this.stripe.products.list({ limit, active: true });
    return response.data;
  }

  async createProduct(name: string, description: string): Promise<Stripe.Product> {
    return await this.stripe.products.create({
      name,
      description,
      metadata: { created_by: 'discord_bot' },
    });
  }

  // Invoice operations
  async createInvoice(params: {
    customerId: string;
    amount: number;
    currency: string;
    description: string;
    productId: string;
    discordUserId: string;
  }): Promise<Stripe.Invoice> {
    // Create invoice with currency specified
    // This ensures only invoice items with matching currency are included
    const invoice = await this.stripe.invoices.create({
      customer: params.customerId,
      currency: params.currency.toLowerCase(),
      collection_method: 'send_invoice',
      days_until_due: 30,
      auto_advance: true,
      metadata: {
        created_by: 'discord_bot',
        discord_user_id: params.discordUserId,
      },
    });

    // Add line item
    // If we have a product, check for existing price or create new one
    if (params.productId) {
      // Check if a price already exists for this product + amount
      const prices = await this.stripe.prices.list({
        product: params.productId,
        limit: 100,
        active: true,
      });

      const matchingPrice = prices.data.find(p => 
        p.unit_amount === params.amount && 
        p.currency.toLowerCase() === params.currency.toLowerCase()
      );

      if (matchingPrice) {
        // Use existing Price ID
        await this.stripe.invoiceItems.create({
          customer: params.customerId,
          invoice: invoice.id,
          currency: params.currency.toLowerCase(),
          description: params.description,
          price: matchingPrice.id,
        });
      } else {
        // Create new price via price_data
        await this.stripe.invoiceItems.create({
          customer: params.customerId,
          invoice: invoice.id,
          currency: params.currency.toLowerCase(),
          description: params.description,
          price_data: {
            currency: params.currency.toLowerCase(),
            product: params.productId,
            unit_amount: params.amount,
          },
        });
      }
    } else {
      await this.stripe.invoiceItems.create({
        customer: params.customerId,
        invoice: invoice.id,
        amount: params.amount,
        currency: params.currency.toLowerCase(),
        description: params.description,
      });
    }

    // Finalize invoice
    const finalizedInvoice = await this.stripe.invoices.finalizeInvoice(invoice.id);

    // Send invoice
    await this.stripe.invoices.sendInvoice(invoice.id);

    return finalizedInvoice;
  }

  async listInvoices(customerId?: string, limit: number = 10): Promise<Stripe.Invoice[]> {
    const response = await this.stripe.invoices.list({
      ...(customerId && { customer: customerId }),
      limit,
    });
    return response.data;
  }

  // Validate API key
  async validateApiKey(): Promise<boolean> {
    try {
      await this.stripe.customers.list({ limit: 1 });
      return true;
    } catch (error) {
      return false;
    }
  }
}

// Create a stripe service instance for a specific user
export function createStripeService(apiKey: string): StripeService {
  return new StripeService(apiKey);
}
