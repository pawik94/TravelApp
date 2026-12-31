import { allocateExpense } from './settlement';

// Statystyki liczą tylko koszty "naszej" pary (Jakub i Beata), bez wydatków innych uczestników.
const OUR_NAMES = ['jakub', 'beata'];
export const isOurName = (name) => OUR_NAMES.includes(String(name || '').trim().toLowerCase());

// Koszt wydatku przypadający na nas:
//  - wydatek dzielony: nasz udział (niezależnie, kto zapłacił),
//  - wydatek niewliczany do podziału: cała kwota, jeśli zapłaciliśmy my.
// Podróż, w której nie ma nikogo o tych imionach, liczy się w całości (np. dawne wyjazdy solo).
export const computeOurStats = ({ trips, travelers, expenses, shares }) => {
  const tvlByTrip = {};
  travelers.forEach((t) => { (tvlByTrip[t.trip_id] = tvlByTrip[t.trip_id] || []).push(t); });
  const sharesByExp = {};
  shares.forEach((s) => { (sharesByExp[s.expense_id] = sharesByExp[s.expense_id] || []).push(s); });
  const tripInfo = {};
  trips.forEach((t) => {
    const start = (t.start_date || '').slice(0, 4);
    tripInfo[t.id] = { year: start || (t.created_at || '').slice(0, 4) || '—' };
  });

  const perTrip = {};
  const cells = {}; // rok|kategoria -> { year, cat, color, total }
  expenses.forEach((e) => {
    const tvl = tvlByTrip[e.trip_id] || [];
    const ours = tvl.filter((t) => isOurName(t.name));
    const amount = parseFloat(e.amount_pln) || 0;
    let cost;
    if (ours.length === 0) {
      cost = amount;
    } else if (e.include_in_split === 0) {
      cost = ours.some((t) => t.id === e.paid_by) ? amount : 0;
    } else {
      const alloc = allocateExpense({ ...e, shares: sharesByExp[e.id] || [] }, tvl);
      cost = ours.reduce((s, t) => s + alloc[t.id], 0);
    }
    perTrip[e.trip_id] = (perTrip[e.trip_id] || 0) + cost;
    const year = (tripInfo[e.trip_id] || { year: '—' }).year;
    const key = year + '|' + e.cat;
    if (!cells[key]) cells[key] = { year, cat: e.cat, color: e.color || '#757575', total: 0 };
    cells[key].total += cost;
  });
  return { perTrip, rows: Object.values(cells).filter((c) => c.total > 0.005) };
};
