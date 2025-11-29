import Anthropic from '@anthropic-ai/sdk';
import { ParsedInvoice, ProductSimilarity } from '../types';

export class ClaudeService {
  private client: Anthropic;

  constructor(apiKey: string) {
    this.client = new Anthropic({ apiKey });
  }

  async parseInvoiceRequest(
    userInput: string,
    businessName: string,
    businessDescription: string
  ): Promise<ParsedInvoice> {
    const prompt = `You are an invoice parser for ${businessName}.
Business description: ${businessDescription}

Parse this invoice request: "${userInput}"

Extract and return ONLY valid JSON (no markdown, no explanation):
{
  "client_name": "exact client name",
  "amount": number (in dollars, no symbols),
  "description": "service description",
  "currency": "USD" (or detect from context)
}

If anything is unclear or missing, set that field to null.`;

    try {
      const response = await this.client.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1000,
        messages: [{ role: 'user', content: prompt }],
      });

      const content = response.content[0];
      if (content.type !== 'text') {
        throw new Error('Unexpected response type from Claude');
      }

      // Extract JSON from response (handle markdown code blocks if present)
      let jsonText = content.text.trim();
      if (jsonText.startsWith('```')) {
        jsonText = jsonText.replace(/```json?\n?/g, '').replace(/```$/g, '').trim();
      }

      const parsed = JSON.parse(jsonText);
      return {
        client_name: parsed.client_name || null,
        amount: parsed.amount || null,
        description: parsed.description || null,
        currency: parsed.currency || 'USD',
      };
    } catch (error) {
      console.error('Error parsing invoice with Claude:', error);
      throw new Error('Failed to parse invoice request');
    }
  }

  async findSimilarProduct(
    description: string,
    existingProducts: Array<{ id: string; name: string; description?: string | null }>
  ): Promise<ProductSimilarity> {
    if (existingProducts.length === 0) {
      return {
        similar_product_id: null,
        similarity_score: 0,
        reasoning: 'No existing products to compare',
      };
    }

    const productList = existingProducts
      .map((p) => `- ID: ${p.id}, Name: ${p.name}, Description: ${p.description || 'N/A'}`)
      .join('\n');

    const prompt = `Compare this service description: "${description}"

With these existing products:
${productList}

Return ONLY valid JSON (no markdown, no explanation):
{
  "similar_product_id": "prod_xxx" (if found) or null,
  "similarity_score": 0-100,
  "reasoning": "brief explanation"
}

A product is similar if it describes the same type of service or deliverable.`;

    try {
      const response = await this.client.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1000,
        messages: [{ role: 'user', content: prompt }],
      });

      const content = response.content[0];
      if (content.type !== 'text') {
        throw new Error('Unexpected response type from Claude');
      }

      // Extract JSON from response
      let jsonText = content.text.trim();
      if (jsonText.startsWith('```')) {
        jsonText = jsonText.replace(/```json?\n?/g, '').replace(/```$/g, '').trim();
      }

      const parsed = JSON.parse(jsonText);
      return {
        similar_product_id: parsed.similar_product_id || null,
        similarity_score: parsed.similarity_score || 0,
        reasoning: parsed.reasoning || 'No reasoning provided',
      };
    } catch (error) {
      console.error('Error finding similar product with Claude:', error);
      return {
        similar_product_id: null,
        similarity_score: 0,
        reasoning: 'Error analyzing products',
      };
    }
  }
}

let claudeInstance: ClaudeService | null = null;

export function getClaudeService(): ClaudeService {
  if (!claudeInstance) {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      throw new Error('ANTHROPIC_API_KEY environment variable is not set');
    }
    claudeInstance = new ClaudeService(apiKey);
  }
  return claudeInstance;
}
