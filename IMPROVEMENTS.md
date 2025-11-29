# Bot Improvements Implemented

## 1. ✅ Buttons Instead of Text Input

**Before:**
```
📦 Found similar product: "webdesign"
Similarity: 95%

Reply with:
• "use existing" to use this product
• "create new: [name]" to create a new product
```
User had to type: `use existing`

**After:**
```
📦 Found similar product: "webdesign"
Similarity: 95%

Choose an option:
[✅ Use Existing Product] [➕ Create New Product]
```
User just clicks a button!

## 2. 🔧 Fixed Currency Issues

- Bot now uses your default country to determine currency
- US → USD, CA → CAD, UK → GBP, etc.
- Added `currency` parameter to invoice creation
- Prevents mixing USD/CAD on same invoice

## 3. 📚 Stripe Best Practices Applied

Based on official Stripe documentation:

- **Products** = what you sell (services/goods)
- **Prices** = how much to charge (can have multiple per product)
- **Invoice Items** = lines added to invoices (max 250 per invoice)
- **Line Items** = rendered items on the invoice

## Future Enhancements

### Price Matching (Planned)
When finding similar products, also check if existing prices match:
- If product "Web Design" has a price of $250, use that
- If price doesn't match, create new price_data for that amount
- Helps reuse existing Stripe prices when possible

### Implementation:
```typescript
// Fetch prices for the product
const prices = await stripe.prices.list({ product: productId });
const matchingPrice = prices.find(p =>
  p.unit_amount === amount * 100 &&
  p.currency === currency
);

if (matchingPrice) {
  // Use existing price
  use price: matchingPrice.id
} else {
  // Create new price_data
  price_data: { ... }
}
```

## Sources

- [Stripe Invoice Line Items Documentation](https://docs.stripe.com/api/invoice-line-item)
- [Products and Prices Documentation](https://docs.stripe.com/products-prices/how-products-and-prices-work)
- [Multi-currency Customers](https://docs.stripe.com/invoicing/multi-currency-customers)
- [Invoice Items API Reference](https://docs.stripe.com/api/invoiceitems)
