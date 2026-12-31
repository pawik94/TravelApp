const r2 = (x) => Math.round(x * 100) / 100;

// Różnica do tej kwoty (w zł) jest traktowana jako "rozliczone".
export const SETTLE_TOLERANCE = 10;

// Udział każdej osoby w kosztach wydatku: { [id uczestnika]: kwota w PLN }
export const allocateExpense = (exp, travelers) => {
  const w = {};
  const out = {};
  travelers.forEach((t) => { w[t.id] = Number(t.weight) || 1; out[t.id] = 0; });
  const totalWeight = travelers.reduce((s, t) => s + w[t.id], 0);
  const amount = parseFloat(exp.amount_pln) || 0;
  const shares = exp.is_shared ? [] : (exp.shares || []).filter((s) => w[s.traveler_id] !== undefined);

  if (shares.length === 0) {
    // wydatek wspólny: równo na osoby (uczestnik z wagą 2 = 2 osoby)
    travelers.forEach((t) => { out[t.id] += (amount * w[t.id]) / totalWeight; });
    return out;
  }
  if (shares.some((s) => s.custom_amount != null)) {
    const sumCustom = shares.reduce((s, x) => s + (parseFloat(x.custom_amount) || 0), 0);
    if (sumCustom > 0) {
      const factor = amount / sumCustom; // zabezpieczenie, gdyby suma kwot nie zgadzała się z kwotą wydatku
      shares.forEach((s) => { out[s.traveler_id] += (parseFloat(s.custom_amount) || 0) * factor; });
      return out;
    }
  }
  const sw = shares.reduce((s, x) => s + w[x.traveler_id], 0);
  shares.forEach((s) => { out[s.traveler_id] += (amount * w[s.traveler_id]) / sw; });
  return out;
};

// Rozliczenie jest ZAWSZE na poziomie pojedynczych osób — także w parze (np. Jakub i Beata rozliczają się ze sobą).
// Uczestnik z wagą 2 (np. znajoma para wpisana jako jedno pole) to jedna pozycja liczona jako 2 osoby.
// Pary służą tylko do wygodnego dzielenia rachunków i do płatności "za parę".
export const calculateSettlement = (travelers, expenses, payments = [], pairs = []) => {
  const byId = {};
  travelers.forEach((t) => {
    byId[t.id] = { id: t.id, name: t.name, weight: Number(t.weight) || 1, paid: 0, shouldPay: 0, sent: 0, received: 0 };
  });

  expenses.forEach((exp) => {
    const amount = parseFloat(exp.amount_pln) || 0;
    if (byId[exp.paid_by]) byId[exp.paid_by].paid += amount;
    const alloc = allocateExpense(exp, travelers);
    travelers.forEach((t) => { byId[t.id].shouldPay += alloc[t.id]; });
  });

  payments.forEach((p) => {
    const amount = parseFloat(p.amount) || 0;
    const from = byId[p.from_traveler];
    const to = byId[p.to_traveler];
    if (to) to.received += amount;
    const pair = p.on_behalf_pair ? pairs.find((x) => x.id === p.on_behalf_pair) : null;
    if (pair && byId[pair.traveler1_id] && byId[pair.traveler2_id]) {
      // płatność "za parę": rozlicza po połowie obie osoby z pary
      byId[pair.traveler1_id].sent += amount / 2;
      byId[pair.traveler2_id].sent += amount / 2;
    } else if (from) {
      from.sent += amount;
    }
  });

  const balances = travelers.map((t) => {
    const b = byId[t.id];
    const net = b.paid - b.shouldPay + b.sent - b.received;
    const effective = b.paid + b.sent - b.received; // koszt po uwzględnieniu przelewów
    return {
      id: b.id, name: b.name, weight: b.weight,
      paid: r2(b.paid), shouldPay: r2(b.shouldPay), sent: r2(b.sent), received: r2(b.received),
      net: r2(net), effective: r2(effective),
      settled: Math.abs(net) <= SETTLE_TOLERANCE,
    };
  });

  // Podpowiedź "kto komu odda": pomijamy salda w granicach tolerancji, kwoty w pełnych zł
  const work = balances.map((b) => ({ ...b }));
  const creditors = work.filter((n) => n.net > SETTLE_TOLERANCE).sort((a, b) => b.net - a.net);
  const debtors = work.filter((n) => n.net < -SETTLE_TOLERANCE).sort((a, b) => a.net - b.net);
  const transactions = [];
  while (creditors.length && debtors.length) {
    const c = creditors[0];
    const d = debtors[0];
    const amount = Math.min(c.net, -d.net);
    transactions.push({ from: d.name, fromId: d.id, to: c.name, toId: c.id, amount: Math.round(amount) });
    c.net -= amount;
    d.net += amount;
    if (c.net <= SETTLE_TOLERANCE) creditors.shift();
    if (-d.net <= SETTLE_TOLERANCE) debtors.shift();
  }

  return { balances, transactions };
};
