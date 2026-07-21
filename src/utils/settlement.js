export const calculateSettlement = (travelers, expenses, payments = []) => {
  const paid      = {};
  const shouldPay = {};
  travelers.forEach(t => { paid[t.id] = 0; shouldPay[t.id] = 0; });

  expenses.forEach(expense => {
    const amount = parseFloat(expense.amount_pln);
    if (paid[expense.paid_by] !== undefined) paid[expense.paid_by] += amount;

    if (expense.is_shared) {
      const share = amount / travelers.length;
      travelers.forEach(t => { if (shouldPay[t.id] !== undefined) shouldPay[t.id] += share; });
    } else {
      const shares = expense.shares || [];
      const hasCustom = shares.some(s => s.custom_amount != null);
      if (hasCustom) {
        shares.forEach(s => {
          const amt = s.custom_amount != null ? parseFloat(s.custom_amount) : 0;
          if (shouldPay[s.traveler_id] !== undefined) shouldPay[s.traveler_id] += amt;
        });
      } else {
        const ids = shares.map(s => s.traveler_id).filter(id => shouldPay[id] !== undefined);
        if (ids.length) {
          const share = amount / ids.length;
          ids.forEach(id => { shouldPay[id] += share; });
        }
      }
    }
  });

  const nets = travelers.map(t => ({
    id: t.id, name: t.name,
    paid: paid[t.id], shouldPay: shouldPay[t.id],
    net: paid[t.id] - shouldPay[t.id],
  }));

  // Apply registered payments
  payments.forEach(p => {
    const amount = parseFloat(p.amount);
    const from   = nets.find(n => n.id === p.from_traveler);
    const to     = nets.find(n => n.id === p.to_traveler);

    if (p.on_behalf_pair && p.traveler1_id && p.traveler2_id) {
      // Smart pair payment:
      // 1. First cover each member's individual debt
      // 2. Any surplus splits 50/50
      const m1 = nets.find(n => n.id === p.traveler1_id);
      const m2 = nets.find(n => n.id === p.traveler2_id);
      if (m1 && m2) {
        const debt1 = Math.max(0, -m1.net); // how much m1 owes (positive = owes)
        const debt2 = Math.max(0, -m2.net); // how much m2 owes
        const totalDebt = debt1 + debt2;

        if (amount <= totalDebt) {
          // Not enough to cover both — pay proportionally to their debt
          if (totalDebt > 0) {
            m1.net += amount * (debt1 / totalDebt);
            m2.net += amount * (debt2 / totalDebt);
          }
        } else {
          // Cover both debts fully, split surplus 50/50
          m1.net = 0;
          m2.net = 0;
          const surplus = amount - totalDebt;
          m1.net += surplus / 2;
          m2.net += surplus / 2;
        }
      }
    } else {
      if (from) from.net += amount;
    }
    if (to) to.net -= amount;
  });

  // Threshold: ignore differences below 2 PLN to avoid rounding noise
  const THRESHOLD = 1.99;

  // Minimise transactions
  const creditors = nets.filter(n => n.net >  THRESHOLD).map(n => ({ ...n })).sort((a,b) => b.net-a.net);
  const debtors   = nets.filter(n => n.net < -THRESHOLD).map(n => ({ ...n })).sort((a,b) => a.net-b.net);
  const transactions = [];

  while (creditors.length && debtors.length) {
    const creditor = creditors[0];
    const debtor   = debtors[0];
    const amount   = Math.min(creditor.net, -debtor.net);
    transactions.push({
      from: debtor.name, fromId: debtor.id,
      to: creditor.name, toId: creditor.id,
      amount: Math.round(amount),
    });
    creditor.net -= amount;
    debtor.net   += amount;
    if (creditor.net <= THRESHOLD)  creditors.shift();
    if (-debtor.net  <= THRESHOLD)  debtors.shift();
  }

  return { balances: nets, transactions };
};
