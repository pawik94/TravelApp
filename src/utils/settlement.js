const r2 = (x) => Math.round(x * 100) / 100;

// Jednostka rozliczeniowa = para (obie osoby razem) albo pojedynczy uczestnik
// (uczestnik z wagą 2 to np. znajoma para dodana jako jedno pole).
export const buildUnits = (travelers, pairs = []) => {
  const pairOf = new Map();
  pairs.forEach((p) => { pairOf.set(p.traveler1_id, p); pairOf.set(p.traveler2_id, p); });
  const units = [];
  const seen = new Set();
  travelers.forEach((t) => {
    const p = pairOf.get(t.id);
    if (p) {
      const key = 'p' + p.id;
      if (seen.has(key)) return;
      seen.add(key);
      const members = travelers.filter((x) => x.id === p.traveler1_id || x.id === p.traveler2_id);
      units.push({
        key, name: p.name, isPair: true,
        memberIds: members.map((m) => m.id),
        memberNames: members.map((m) => m.name),
        repId: members[0] ? members[0].id : p.traveler1_id,
        size: members.reduce((s, m) => s + (Number(m.weight) || 1), 0),
      });
    } else {
      const w = Number(t.weight) || 1;
      units.push({
        key: 't' + t.id, name: t.name, isPair: false,
        memberIds: [t.id], memberNames: [t.name], repId: t.id, size: w,
      });
    }
  });
  return units;
};

export const calculateSettlement = (travelers, expenses, payments = [], pairs = []) => {
  const units = buildUnits(travelers, pairs);
  const unitOf = {};
  units.forEach((u) => u.memberIds.forEach((id) => { unitOf[id] = u.key; }));
  const weightOf = {};
  travelers.forEach((t) => { weightOf[t.id] = Number(t.weight) || 1; });
  const totalWeight = travelers.reduce((s, t) => s + weightOf[t.id], 0);

  const paid = {};
  const shouldPay = {};
  travelers.forEach((t) => { paid[t.id] = 0; shouldPay[t.id] = 0; });

  expenses.forEach((exp) => {
    const amount = parseFloat(exp.amount_pln) || 0;
    if (paid[exp.paid_by] !== undefined) paid[exp.paid_by] += amount;

    const shares = exp.is_shared ? [] : (exp.shares || []).filter((s) => weightOf[s.traveler_id] !== undefined);

    if (shares.length === 0) {
      // wydatek wspólny: równo na osoby (uczestnik z wagą 2 = 2 osoby)
      travelers.forEach((t) => { shouldPay[t.id] += (amount * weightOf[t.id]) / totalWeight; });
      return;
    }

    const hasCustom = shares.some((s) => s.custom_amount != null);
    if (hasCustom) {
      const sumCustom = shares.reduce((s, x) => s + (parseFloat(x.custom_amount) || 0), 0);
      if (sumCustom > 0) {
        const factor = amount / sumCustom; // zabezpieczenie, gdyby suma kwot nie zgadzała się z kwotą wydatku
        shares.forEach((s) => { shouldPay[s.traveler_id] += (parseFloat(s.custom_amount) || 0) * factor; });
        return;
      }
    }
    const w = shares.reduce((s, x) => s + weightOf[x.traveler_id], 0);
    shares.forEach((s) => { shouldPay[s.traveler_id] += (amount * weightOf[s.traveler_id]) / w; });
  });

  const byKey = {};
  units.forEach((u) => {
    byKey[u.key] = { id: u.key, name: u.name, isPair: u.isPair, members: u.memberNames, size: u.size, paid: 0, shouldPay: 0, sent: 0, received: 0 };
  });
  travelers.forEach((t) => {
    const u = byKey[unitOf[t.id]];
    if (!u) return;
    u.paid += paid[t.id];
    u.shouldPay += shouldPay[t.id];
  });
  payments.forEach((p) => {
    const amount = parseFloat(p.amount) || 0;
    const from = byKey[unitOf[p.from_traveler]];
    const to = byKey[unitOf[p.to_traveler]];
    if (from) from.sent += amount;
    if (to) to.received += amount;
  });

  const balances = units.map((u) => {
    const b = byKey[u.key];
    const net = b.paid - b.shouldPay + b.sent - b.received;
    const effective = b.paid + b.sent - b.received; // koszt po uwzględnieniu przelewów
    return { ...b, paid: r2(b.paid), shouldPay: r2(b.shouldPay), sent: r2(b.sent), received: r2(b.received), net: r2(net), effective: r2(effective) };
  });

  const work = balances.map((b) => ({ ...b }));
  const creditors = work.filter((n) => n.net > 0.005).sort((a, b) => b.net - a.net);
  const debtors = work.filter((n) => n.net < -0.005).sort((a, b) => a.net - b.net);
  const transactions = [];
  while (creditors.length && debtors.length) {
    const c = creditors[0];
    const d = debtors[0];
    const amount = Math.min(c.net, -d.net);
    transactions.push({ from: d.name, fromKey: d.id, to: c.name, toKey: c.id, amount: r2(amount) });
    c.net -= amount;
    d.net += amount;
    if (c.net < 0.005) creditors.shift();
    if (-d.net < 0.005) debtors.shift();
  }

  return { balances, transactions, units };
};
