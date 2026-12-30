import { TABLE_B_CURRENCIES } from '../theme';

const pad = (n) => String(n).padStart(2, '0');

// Daty trzymamy jako 'RRRR-MM-DD' w czasie lokalnym (bez przesunięć UTC)
export const toDateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayStr = () => toDateStr(new Date());
export const parseDate = (s) => {
  if (!s) return new Date();
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
};

// Liczba z przecinkiem lub kropką jako separatorem dziesiętnym
export const toNum = (v) => {
  const n = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.'));
  return isNaN(n) ? NaN : n;
};

const rateCache = {};
export const fetchExchangeRate = async (currency, date) => {
  if (currency === 'PLN') return 1;
  const cacheKey = `${currency}-${date}`;
  if (rateCache[cacheKey]) return rateCache[cacheKey];
  const table = TABLE_B_CURRENCIES.includes(currency) ? 'b' : 'a';
  for (let offset = 0; offset <= 7; offset++) {
    const d = parseDate(date);
    d.setDate(d.getDate() - offset);
    const dateStr = toDateStr(d);
    try {
      const res = await fetch(`https://api.nbp.pl/api/exchangerates/rates/${table}/${currency.toLowerCase()}/${dateStr}/?format=json`);
      if (!res.ok) continue;
      const data = await res.json();
      const rate = data.rates[0].mid;
      rateCache[cacheKey] = rate;
      return rate;
    } catch (_) {}
  }
  return null;
};

// Kwoty w PLN pokazujemy zaokrąglone do pełnych złotych, z odstępem tysięcy (np. 12 345 zł)
export const formatPLN = (amount) => {
  const n = Math.round(parseFloat(amount || 0));
  const sign = n < 0 ? '−' : '';
  return `${sign}${String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} zł`;
};
export const formatAmount = (amount, currency) => `${parseFloat(amount || 0).toFixed(2)} ${currency}`;
export const formatDate = (dateStr) => {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-');
  return `${d}.${m}.${y}`;
};
