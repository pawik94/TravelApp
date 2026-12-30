// Wiersze podziału kwotami: para z obiema zaznaczonymi osobami = jeden wiersz (kwota dzieli się po połowie),
// pozostałe zaznaczone osoby = po jednym wierszu.
export const buildSplitRows = (travelers, pairs, selectedIds) => {
  const sel = new Set(selectedIds);
  const used = new Set();
  const rows = [];
  pairs.forEach((p) => {
    if (sel.has(p.traveler1_id) && sel.has(p.traveler2_id)) {
      rows.push({ key: 'p' + p.id, name: p.name, isPair: true, memberIds: [p.traveler1_id, p.traveler2_id] });
      used.add(p.traveler1_id);
      used.add(p.traveler2_id);
    }
  });
  travelers.forEach((t) => {
    if (sel.has(t.id) && !used.has(t.id)) {
      rows.push({ key: 't' + t.id, name: t.name, isPair: false, memberIds: [t.id], size: Number(t.weight) || 1 });
    }
  });
  return rows;
};
