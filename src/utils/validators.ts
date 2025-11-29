export const VALID_COUNTRIES = [
  'US', 'CA', 'UK', 'AU', 'DE', 'FR', 'ES', 'IT', 'NL', 'SE', 'NO', 'DK', 'FI',
  'BE', 'CH', 'AT', 'IE', 'NZ', 'SG', 'HK', 'JP', 'IN', 'BR', 'MX'
];

const COUNTRY_TO_CURRENCY: Record<string, string> = {
  US: 'USD',
  CA: 'CAD',
  UK: 'GBP',
  AU: 'AUD',
  DE: 'EUR',
  FR: 'EUR',
  ES: 'EUR',
  IT: 'EUR',
  NL: 'EUR',
  SE: 'SEK',
  NO: 'NOK',
  DK: 'DKK',
  FI: 'EUR',
  BE: 'EUR',
  CH: 'CHF',
  AT: 'EUR',
  IE: 'EUR',
  NZ: 'NZD',
  SG: 'SGD',
  HK: 'HKD',
  JP: 'JPY',
  IN: 'INR',
  BR: 'BRL',
  MX: 'MXN',
};

export function isValidCountryCode(code: string): boolean {
  return VALID_COUNTRIES.includes(code.toUpperCase());
}

export function getCurrencyForCountry(countryCode: string): string {
  return COUNTRY_TO_CURRENCY[countryCode.toUpperCase()] || 'USD';
}

export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

export function isValidStripeKey(key: string): boolean {
  return key.startsWith('sk_test_') || key.startsWith('sk_live_');
}

export function maskStripeKey(key: string): string {
  if (key.length < 12) return '***';
  return key.substring(0, 7) + '***' + key.substring(key.length - 4);
}

export function formatCurrency(amountInCents: number, currency: string = 'USD'): string {
  const amount = amountInCents / 100;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency.toUpperCase(),
  }).format(amount);
}

export function getDaysSinceDate(date: Date): number {
  return (Date.now() - new Date(date).getTime()) / (1000 * 60 * 60 * 24);
}
