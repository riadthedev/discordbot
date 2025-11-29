import { EmbedBuilder, ColorResolvable } from 'discord.js';

export function createErrorEmbed(message: string): EmbedBuilder {
  return new EmbedBuilder()
    .setColor(0xED4245) // Red
    .setTitle('❌ Error')
    .setDescription(message)
    .setTimestamp();
}

export function createSuccessEmbed(title: string, description: string): EmbedBuilder {
  return new EmbedBuilder()
    .setColor(0x57F287) // Green
    .setTitle(title)
    .setDescription(description)
    .setTimestamp();
}

export function createInfoEmbed(title: string, description: string): EmbedBuilder {
  return new EmbedBuilder()
    .setColor(0x5865F2) // Blurple
    .setTitle(title)
    .setDescription(description)
    .setTimestamp();
}

export function createInvoiceDraftEmbed(data: {
  customerName: string;
  amount: number;
  productName: string;
  isNewProduct: boolean;
  country: string;
  description: string;
  currency: string;
}): EmbedBuilder {
  const formattedAmount = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: data.currency,
  }).format(data.amount);

  return new EmbedBuilder()
    .setColor(0x5865F2)
    .setTitle('📄 Invoice Draft')
    .addFields(
      { name: 'Customer', value: data.customerName, inline: true },
      { name: 'Amount', value: formattedAmount, inline: true },
      { name: 'Country', value: data.country, inline: true },
      {
        name: 'Product',
        value: `${data.productName}${data.isNewProduct ? ' (new)' : ' (existing)'}`,
        inline: false,
      },
      { name: 'Description', value: data.description, inline: false }
    )
    .setTimestamp();
}
