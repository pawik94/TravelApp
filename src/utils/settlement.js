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

  // Apply registered payments to nets
  payments.forEach(p => {
    const amount = parseFloat(p.amount);
    const from   = nets.find(n => n.id === p.from_traveler);
    const to     = nets.find(n => n.id === p.to_traveler);
    if (from) from.net += amount;
    if (to)   to.net   -= amount;
  });

  // Threshold: ignore differences below 2 PLN to avoid rounding noise
  const THRESHOLD = 1.99;

  const creditors = nets.filter(n => n.net >  THRESHOLD).map(n => ({ ...n })).sort((a,b) => b.net - a.net);
  const debtors   = nets.filter(n => n.net < -THRESHOLD).map(n => ({ ...n })).sort((a,b) => a.net - b.net);
  const transactions = [];

  while (creditors.length && debtors.length) {
    const creditor = creditors[0];
    const debtor   = debtors[0];
    const amount   = Math.min(creditor.net, -debtor.net);
    transactions.push({
      from: debtor.name, fromId: debtor.id,
      to:   creditor.name, toId: creditor.id,
      amount: Math.round(amount),
    });
    creditor.net -= amount;
    debtor.net   += amount;
    if (creditor.net <= THRESHOLD)  creditors.shift();
    if (-debtor.net  <= THRESHOLD)  debtors.shift();
  }

  return { balances: nets, transactions };
};

// ── Pair grouping helpers for display ─────────────────────────────────────────

// Groups balances and transactions for display, respecting pair structure.
// Returns { pairRows, soloRows, pairTxGroups, soloTxs }
export const groupForDisplay = (balances, transactions, pairs) => {
  const usedIds = new Set();

  // Build pair rows in Bilans
  const pairRows = [];
  pairs.forEach(pair => {
    const m1 = balances.find(b => b.id === pair.traveler1_id);
    const m2 = balances.find(b => b.id === pair.traveler2_id);
    if (!m1 || !m2) return;
    usedIds.add(m1.id);
    usedIds.add(m2.id);
    pairRows.push({ pair, m1, m2, combinedNet: m1.net + m2.net });
  });

  // Solo rows — travelers not in any pair
  const soloRows = balances.filter(b => !usedIds.has(b.id));

  // Group transactions: if both members of a pair owe the same creditor, merge
  const txUsed = new Set();
  const pairTxGroups = [];

  pairs.forEach(pair => {
    // Find transactions where fromId is one of the pair members
    const t1txs = transactions.filter((t,i) => t.fromId === pair.traveler1_id && !txUsed.has(i));
    const t2txs = transactions.filter((t,i) => t.fromId === pair.traveler2_id && !txUsed.has(i));

    // For each creditor that both members owe to
    const creditorIds = new Set([...t1txs.map(t=>t.toId), ...t2txs.map(t=>t.toId)]);
    creditorIds.forEach(creditorId => {
      const tx1 = transactions.findIndex(t => t.fromId === pair.traveler1_id && t.toId === creditorId && !txUsed.has(transactions.indexOf(t)));
      const tx2 = transactions.findIndex(t => t.fromId === pair.traveler2_id && t.toId === creditorId && !txUsed.has(transactions.indexOf(t)));
      if (tx1 >= 0 && tx2 >= 0) {
        txUsed.add(tx1); txUsed.add(tx2);
        pairTxGroups.push({
          pair,
          fromId1: pair.traveler1_id, fromName1: transactions[tx1].from,
          fromId2: pair.traveler2_id, fromName2: transactions[tx2].from,
          toId: creditorId, toName: transactions[tx1].to,
          amount1: transactions[tx1].amount,
          amount2: transactions[tx2].amount,
          totalAmount: transactions[tx1].amount + transactions[tx2].amount,
        });
      }
    });
  });

  // Solo transactions — not part of a pair group
  const soloTxs = transactions.filter((_,i) => !txUsed.has(i));

  return { pairRows, soloRows, pairTxGroups, soloTxs };
};
