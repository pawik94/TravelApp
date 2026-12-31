import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet,
  Alert, ScrollView, Share, Modal, TextInput, Switch,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { COLORS } from '../theme';
import {
  getExpenses, deleteExpense, getTravelers, getCategories,
  getExpensesForSettlement, exportTripCSV,
  getPayments, insertPayment, updatePayment, deletePayment, getPairs, getPaymentMethods, getTripShares,
} from '../database/db';
import { formatPLN, formatAmount, formatDate, todayStr, toDateStr, parseDate, toNum } from '../utils/currency';
import { calculateSettlement } from '../utils/settlement';
import Header from '../components/Header';
import ModalPicker from '../components/ModalPicker';

const TABS = ['Wydatki', 'Podsumowanie', 'Rozliczenie'];
const NO_CATEGORY = -1;

export default function TripScreen({ navigation, route }) {
  const { tripId, tripName } = route.params;
  const [tab, setTab] = useState(0);
  const [allExpenses, setAllExpenses] = useState([]);
  const [travelers, setTravelers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [pairs, setPairs] = useState([]);
  const [settlement, setSettlement] = useState(null);
  const [payments, setPayments] = useState([]);
  const [methods, setMethods] = useState([]);
  const [sharesByExp, setSharesByExp] = useState({});
  const [busy, setBusy] = useState(false);

  // Filtry (puste = bez ograniczeń)
  const [showFilters, setShowFilters] = useState(false);
  const [fCats, setFCats] = useState([]);
  const [fPeople, setFPeople] = useState([]);
  const [fMethods, setFMethods] = useState([]);

  // Modal płatności (nowa / edycja)
  const [showPayModal, setShowPayModal] = useState(false);
  const [editPayId, setEditPayId] = useState(null);
  const [payFrom, setPayFrom] = useState(null);
  const [payTo, setPayTo] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(todayStr());
  const [payNote, setPayNote] = useState('');
  const [payForPair, setPayForPair] = useState(false);
  const [payPairId, setPayPairId] = useState(null);
  const [showPayDate, setShowPayDate] = useState(false);

  const loadAll = useCallback(async () => {
    const [tvl, cats, pymnts, prs, exps, settleExps, mths, shr] = await Promise.all([
      getTravelers(tripId), getCategories(tripId), getPayments(tripId), getPairs(tripId),
      getExpenses(tripId), getExpensesForSettlement(tripId), getPaymentMethods(tripId), getTripShares(tripId),
    ]);
    const sb = {};
    shr.forEach((x) => { (sb[x.expense_id] = sb[x.expense_id] || []).push(x.traveler_id); });
    setMethods(mths); setSharesByExp(sb);
    setTravelers(tvl); setCategories(cats); setPayments(pymnts); setPairs(prs); setAllExpenses(exps);
    setSettlement(tvl.length > 0 ? calculateSettlement(tvl, settleExps, pymnts, prs) : null);
  }, [tripId]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const expenses = allExpenses.filter((e) =>
    (fCats.length === 0 || fCats.includes(e.category_id == null ? NO_CATEGORY : e.category_id)) &&
    (fPeople.length === 0 || fPeople.includes(e.paid_by)) &&
    (fMethods.length === 0 || fMethods.includes(e.method)));
  const filterCount = fCats.length + fPeople.length + fMethods.length;
  const clearFilters = () => { setFCats([]); setFPeople([]); setFMethods([]); };
  const toggleIn = (arr, setArr, v) => setArr(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  const methodNames = methods.map((m) => m.name);
  const methodList = [...methodNames, ...allExpenses.map((e) => e.method).filter((m) => m && !methodNames.includes(m))]
    .filter((m, i, a) => a.indexOf(m) === i);
  const hasNoCategory = allExpenses.some((e) => e.category_id == null);

  // Dla wydatku "tylko dla wybranych": para (jeśli obie osoby), albo imię; wspólne zostają "wspólny"
  const whoLabel = (e) => {
    const ids = new Set(sharesByExp[e.id] || []);
    const used = new Set();
    const parts = [];
    pairs.forEach((p) => {
      if (ids.has(p.traveler1_id) && ids.has(p.traveler2_id)) { parts.push(p.name); used.add(p.traveler1_id); used.add(p.traveler2_id); }
    });
    travelers.forEach((t) => { if (ids.has(t.id) && !used.has(t.id)) parts.push(t.name); });
    return parts.join(', ') || 'wybrani';
  };

  const handleExport = async () => {
    const csv = await exportTripCSV(tripId);
    await Share.share({ message: csv, title: `Wydatki - ${tripName}` });
  };

  const handleDeleteExpense = (exp) => {
    Alert.alert('Usuń wydatek', 'Usunąć ten wydatek?', [
      { text: 'Anuluj', style: 'cancel' },
      { text: 'Usuń', style: 'destructive', onPress: async () => { await deleteExpense(exp.id); loadAll(); } },
    ]);
  };

  // ── płatności ──
  const openPayModal = (p) => {
    if (p) {
      setEditPayId(p.id); setPayFrom(p.from_traveler); setPayTo(p.to_traveler);
      setPayAmount(String(p.amount)); setPayDate(p.date); setPayNote(p.note || '');
      setPayForPair(!!p.on_behalf_pair); setPayPairId(p.on_behalf_pair || (pairs[0] ? pairs[0].id : null));
    } else {
      setEditPayId(null); setPayFrom(travelers[0] ? travelers[0].id : null); setPayTo(travelers[1] ? travelers[1].id : null);
      setPayAmount(''); setPayDate(todayStr()); setPayNote('');
      setPayForPair(false); setPayPairId(pairs[0] ? pairs[0].id : null);
    }
    setShowPayModal(true);
  };

  const handleSavePayment = async () => {
    if (!payFrom || !payTo) { Alert.alert('Błąd', 'Wybierz, kto płaci i komu'); return; }
    if (payFrom === payTo) { Alert.alert('Błąd', 'Nie można przelać samemu sobie'); return; }
    const amt = toNum(payAmount);
    if (isNaN(amt) || amt <= 0) { Alert.alert('Błąd', 'Wpisz kwotę'); return; }
    if (payForPair && !payPairId) { Alert.alert('Błąd', 'Wybierz parę'); return; }
    const data = { trip_id: tripId, from_traveler: payFrom, to_traveler: payTo, amount: amt, date: payDate, note: payNote.trim(), on_behalf_pair: payForPair ? payPairId : null };
    if (editPayId) await updatePayment({ ...data, id: editPayId });
    else await insertPayment(data);
    setShowPayModal(false);
    loadAll();
  };

  const handleDeletePayment = () => {
    Alert.alert('Usuń płatność', 'Usunąć tę płatność z historii?', [
      { text: 'Anuluj', style: 'cancel' },
      { text: 'Usuń', style: 'destructive', onPress: async () => { await deletePayment(editPayId); setShowPayModal(false); loadAll(); } },
    ]);
  };

  // "Zrealizowane": zapisuje podpowiedziany przelew jako zwrot z dzisiejszą datą
  const realize = async (tx) => {
    if (busy) return;
    setBusy(true);
    try {
      await insertPayment({ trip_id: tripId, from_traveler: tx.fromId, to_traveler: tx.toId, amount: tx.amount, date: todayStr(), note: 'Zwrot' });
      await loadAll();
    } finally { setBusy(false); }
  };

  const RightButtons = () => (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <TouchableOpacity onPress={() => navigation.navigate('AddTrip', { tripId })} hitSlop={8}><Text style={{ fontSize: 18 }}>⚙️</Text></TouchableOpacity>
      <TouchableOpacity onPress={() => navigation.navigate('Categories', { tripId })} hitSlop={8}><Text style={{ fontSize: 18 }}>🏷️</Text></TouchableOpacity>
      <TouchableOpacity onPress={handleExport} hitSlop={8}><Text style={{ fontSize: 18 }}>📤</Text></TouchableOpacity>
    </View>
  );

  const renderExpenseItem = ({ item }) => (
    <TouchableOpacity style={styles.expCard}
      onPress={() => navigation.navigate('AddExpense', { tripId, expenseId: item.id })}
      onLongPress={() => handleDeleteExpense(item)} activeOpacity={0.75}>
      <View style={styles.expLeft}>
        <View style={[styles.catDot, { backgroundColor: item.category_color || COLORS.border }]} />
        <View style={styles.expInfo}>
          <Text style={styles.expComment} numberOfLines={1}>{item.comment || item.category_name || '—'}</Text>
          <Text style={styles.expMeta}>{item.payer_name}  ·  {item.method}  ·  {formatDate(item.date)}</Text>
          {item.category_name ? <Text style={[styles.expCatTag, { color: item.category_color || COLORS.textSecondary }]}>{item.category_name}</Text> : null}
        </View>
      </View>
      <View style={styles.expRight}>
        <Text style={styles.expAmountPLN}>{formatPLN(item.amount_pln)}</Text>
        {item.currency !== 'PLN' ? <Text style={styles.expAmountOrig}>{formatAmount(item.amount, item.currency)}</Text> : null}
        <View style={[styles.sharedBadge, { backgroundColor: item.is_shared ? COLORS.surfaceVariant : '#3a2a1a' }]}>
          <Text style={[styles.sharedText, { color: item.is_shared ? COLORS.textSecondary : COLORS.warning }]}>{item.is_shared ? 'wspólny' : whoLabel(item)}</Text>
        </View>
      </View>
    </TouchableOpacity>
  );

  // ── TAB: Wydatki ──
  const renderWydatki = () => (
    <View style={{ flex: 1 }}>
      <View style={styles.filterRow}>
        <TouchableOpacity style={[styles.filterBtn, filterCount > 0 && styles.filterBtnActive]} onPress={() => setShowFilters(true)} activeOpacity={0.8}>
          <Text style={[styles.filterBtnText, filterCount > 0 && styles.filterBtnTextActive]}>⚙︎ Filtry{filterCount > 0 ? ` (${filterCount})` : ''}</Text>
        </TouchableOpacity>
        {filterCount > 0 ? (
          <TouchableOpacity onPress={clearFilters} hitSlop={8}><Text style={styles.clearText}>Wyczyść</Text></TouchableOpacity>
        ) : null}
        <View style={{ flex: 1 }} />
        <Text style={styles.totalLabel}>{expenses.length} wydatków  ·  </Text>
        <Text style={styles.totalAmount}>{formatPLN(expenses.reduce((s, e) => s + e.amount_pln, 0))}</Text>
      </View>
      <FlatList data={expenses} keyExtractor={(item) => String(item.id)} renderItem={renderExpenseItem}
        contentContainerStyle={styles.expList}
        ListEmptyComponent={<Text style={styles.emptyText}>{filterCount > 0 ? 'Brak wydatków dla wybranych filtrów' : 'Brak wydatków'}</Text>} />
    </View>
  );

  // ── TAB: Podsumowanie (zawsze wszystkie wydatki, niezależnie od filtrów) ──
  const renderSummary = () => {
    const catMap = {};
    allExpenses.forEach((e) => {
      const key = e.category_name || 'Bez kategorii';
      if (!catMap[key]) catMap[key] = { name: key, color: e.category_color || COLORS.textSecondary, total: 0 };
      catMap[key].total += e.amount_pln;
    });
    const balances = settlement ? settlement.balances : [];
    return (
      <ScrollView contentContainerStyle={styles.summaryContent}>
        <Text style={styles.summaryHeader}>Suma całkowita</Text>
        <Text style={styles.grandTotal}>{formatPLN(allExpenses.reduce((s, e) => s + e.amount_pln, 0))}</Text>

        <Text style={styles.summaryHeader}>Koszty według osoby</Text>
        {balances.map((b) => {
          const adj = b.sent - b.received;
          return (
            <View key={b.id} style={styles.costRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.summaryName}>{b.weight > 1 ? '👥' : '👤'} {b.name}</Text>
                <Text style={styles.costSub}>
                  zapłacił {formatPLN(b.paid)}{Math.abs(adj) >= 0.5 ? `  ·  przelewy ${adj > 0 ? '+' : '−'}${formatPLN(Math.abs(adj))}` : ''}
                </Text>
              </View>
              <Text style={styles.summaryValue}>{formatPLN(b.effective)}</Text>
            </View>
          );
        })}

        <Text style={styles.summaryHeader}>Według kategorii</Text>
        {Object.values(catMap).sort((a, b) => b.total - a.total).map((c, i) => (
          <View key={i} style={styles.summaryRow}>
            <View style={[styles.catDotSm, { backgroundColor: c.color }]} />
            <Text style={styles.summaryName}>{c.name}</Text>
            <Text style={styles.summaryValue}>{formatPLN(c.total)}</Text>
          </View>
        ))}
      </ScrollView>
    );
  };

  // ── TAB: Rozliczenie ──
  const renderRozliczenie = () => {
    if (!settlement) return <Text style={styles.emptyText}>Brak danych</Text>;
    const { balances, transactions } = settlement;
    return (
      <ScrollView contentContainerStyle={styles.summaryContent}>
        <Text style={styles.summaryHeader}>Bilans</Text>
        {balances.map((b) => {
          const color = b.settled ? COLORS.textSecondary : b.net > 0 ? COLORS.success : COLORS.error;
          return (
            <View key={b.id} style={styles.balanceRow}>
              <Text style={styles.balanceName}>{b.weight > 1 ? '👥' : '👤'} {b.name}{b.weight > 1 ? '  (2 os.)' : ''}</Text>
              <View style={{ marginTop: 4 }}>
                <Text style={styles.balanceSub}>Zapłacił: {formatPLN(b.paid)}  ·  Powinien: {formatPLN(b.shouldPay)}</Text>
                {(b.sent > 0.5 || b.received > 0.5) ? <Text style={styles.balanceSub}>Przelewy: wysłał {formatPLN(b.sent)}  ·  otrzymał {formatPLN(b.received)}</Text> : null}
                <Text style={[styles.balanceNet, { color }]}>
                  {b.settled ? '✓ rozliczony' : b.net > 0 ? `▲ należy mu się ${formatPLN(Math.abs(b.net))}` : `▼ powinien oddać ${formatPLN(Math.abs(b.net))}`}
                </Text>
              </View>
            </View>
          );
        })}

        <Text style={styles.summaryHeader}>Co należy zrobić</Text>
        {transactions.length === 0
          ? <View style={styles.settledBox}><Text style={styles.settledText}>✅ Wszyscy są rozliczeni!</Text></View>
          : transactions.map((tx, i) => (
            <View key={i} style={styles.txCard}>
              <View style={styles.txRow}>
                <Text style={styles.txFrom}>{tx.from}</Text>
                <View style={{ alignItems: 'center', marginHorizontal: 8 }}>
                  <Text style={styles.txAmount}>{formatPLN(tx.amount)}</Text>
                  <Text style={styles.txArrow}>→</Text>
                </View>
                <Text style={styles.txTo}>{tx.to}</Text>
              </View>
              <TouchableOpacity style={[styles.doneBtn, busy && { opacity: 0.5 }]} onPress={() => realize(tx)} disabled={busy} activeOpacity={0.8}>
                <Text style={styles.doneBtnText}>✓ Zrealizowane</Text>
              </TouchableOpacity>
            </View>
          ))}

        <TouchableOpacity style={styles.addPayBtn} onPress={() => openPayModal(null)}>
          <Text style={styles.addPayBtnText}>+ Zarejestruj płatność</Text>
        </TouchableOpacity>

        {payments.length > 0 && (
          <>
            <Text style={styles.summaryHeader}>Historia płatności</Text>
            {payments.map((p) => (
              <TouchableOpacity key={p.id} style={styles.payRow} onPress={() => openPayModal(p)} activeOpacity={0.75}>
                <View style={styles.payLeft}>
                  <Text style={styles.payNames}>{p.from_name} → {p.to_name}{p.pair_name ? `  (za parę: ${p.pair_name})` : ''}</Text>
                  <Text style={styles.payDate}>{formatDate(p.date)}{p.note ? `  ·  ${p.note}` : ''}</Text>
                </View>
                <Text style={styles.payAmount}>{formatPLN(p.amount)}</Text>
                <Text style={styles.payEdit}>✏️</Text>
              </TouchableOpacity>
            ))}
          </>
        )}
      </ScrollView>
    );
  };

  const travelerOptions = travelers.map((t) => ({ label: t.name, value: t.id }));
  const pairOptions = pairs.map((p) => ({ label: p.name, value: p.id }));

  const Chip = ({ label, on, onPress, color }) => (
    <TouchableOpacity style={[styles.fChip, on && styles.fChipActive, on && color ? { borderColor: color } : null]} onPress={onPress} activeOpacity={0.8}>
      {color ? <View style={[styles.fDot, { backgroundColor: color }]} /> : null}
      <Text style={[styles.fChipText, on && styles.fChipTextActive]}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <Header title={tripName} showBack onBack={() => navigation.goBack()} right={<RightButtons />} />
      <View style={styles.tabBar}>
        {TABS.map((t, i) => (
          <TouchableOpacity key={i} style={[styles.tabBtn, tab === i && styles.tabBtnActive]} onPress={() => setTab(i)}>
            <Text style={[styles.tabText, tab === i && styles.tabTextActive]}>{t}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {tab === 0 && renderWydatki()}
      {tab === 1 && renderSummary()}
      {tab === 2 && renderRozliczenie()}

      {tab === 0 && (
        <TouchableOpacity style={styles.fab} onPress={() => navigation.navigate('AddExpense', { tripId })} activeOpacity={0.85}>
          <Text style={styles.fabIcon}>+</Text>
        </TouchableOpacity>
      )}

      {/* ── Filtry ── */}
      <Modal visible={showFilters} transparent animationType="slide" statusBarTranslucent onRequestClose={() => setShowFilters(false)}>
        <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={() => setShowFilters(false)}>
          <View style={[styles.modalSheet, { maxHeight: '80%' }]} onStartShouldSetResponder={() => true}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Filtry</Text>
            <ScrollView>
              <Text style={styles.modalLabel}>Kategoria</Text>
              <View style={styles.fWrap}>
                {categories.map((c) => <Chip key={c.id} label={c.name} color={c.color} on={fCats.includes(c.id)} onPress={() => toggleIn(fCats, setFCats, c.id)} />)}
                {hasNoCategory ? <Chip label="Bez kategorii" on={fCats.includes(NO_CATEGORY)} onPress={() => toggleIn(fCats, setFCats, NO_CATEGORY)} /> : null}
              </View>
              <Text style={styles.modalLabel}>Kto zapłacił</Text>
              <View style={styles.fWrap}>
                {travelers.map((t) => <Chip key={t.id} label={t.name} on={fPeople.includes(t.id)} onPress={() => toggleIn(fPeople, setFPeople, t.id)} />)}
              </View>
              <Text style={styles.modalLabel}>Metoda płatności</Text>
              <View style={styles.fWrap}>
                {methodList.map((m) => <Chip key={m} label={m} on={fMethods.includes(m)} onPress={() => toggleIn(fMethods, setFMethods, m)} />)}
              </View>
            </ScrollView>
            <View style={styles.fFooter}>
              <TouchableOpacity style={styles.fClear} onPress={clearFilters}><Text style={styles.fClearText}>Wyczyść</Text></TouchableOpacity>
              <TouchableOpacity style={styles.fShow} onPress={() => setShowFilters(false)}><Text style={styles.fShowText}>Pokaż ({expenses.length})</Text></TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* ── Płatność (nowa / edycja) ── */}
      <Modal visible={showPayModal} transparent animationType="slide" statusBarTranslucent onRequestClose={() => setShowPayModal(false)}>
        <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={() => setShowPayModal(false)}>
          <View style={[styles.modalSheet, { maxHeight: '90%' }]} onStartShouldSetResponder={() => true}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>{editPayId ? 'Edytuj płatność' : 'Zarejestruj płatność'}</Text>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.modalLabel}>Kto płaci</Text>
              <ModalPicker value={payFrom} options={travelerOptions} onChange={setPayFrom} placeholder="Wybierz..." title="Kto płaci" />

              <Text style={styles.modalLabel}>Komu</Text>
              <ModalPicker value={payTo} options={travelerOptions} onChange={setPayTo} placeholder="Wybierz..." title="Komu" />

              <Text style={styles.modalLabel}>Kwota (PLN)</Text>
              <TextInput style={styles.modalInput} placeholder="0.00" placeholderTextColor={COLORS.textSecondary} value={payAmount} onChangeText={setPayAmount} keyboardType="decimal-pad" />

              <Text style={styles.modalLabel}>Data</Text>
              <TouchableOpacity style={styles.modalInput} onPress={() => setShowPayDate(true)}>
                <Text style={{ color: COLORS.text, fontSize: 15 }}>{formatDate(payDate)}</Text>
              </TouchableOpacity>
              {showPayDate && <DateTimePicker value={parseDate(payDate)} mode="date" display="default" onChange={(_, d) => { setShowPayDate(false); if (d) setPayDate(toDateStr(d)); }} />}

              {pairs.length > 0 && (
                <View style={styles.pairPayRow}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={styles.pairPayLabel}>Płatność za parę</Text>
                  </View>
                  <Switch value={payForPair} onValueChange={setPayForPair} trackColor={{ false: COLORS.border, true: COLORS.primary }} thumbColor={COLORS.white} />
                </View>
              )}
              {payForPair && pairs.length > 0 && (
                <>
                  <Text style={styles.modalLabel}>Która para</Text>
                  <ModalPicker value={payPairId} options={pairOptions} onChange={setPayPairId} placeholder="Wybierz parę..." title="Para" />
                </>
              )}

              <Text style={styles.modalLabel}>Notatka (opcjonalnie)</Text>
              <TextInput style={styles.modalInput} placeholder="np. zwrot za hotel" placeholderTextColor={COLORS.textSecondary} value={payNote} onChangeText={setPayNote} />
            </ScrollView>

            <TouchableOpacity style={styles.modalSaveBtn} onPress={handleSavePayment}>
              <Text style={styles.modalSaveBtnText}>{editPayId ? 'Zapisz zmiany' : 'Zapisz płatność'}</Text>
            </TouchableOpacity>
            {editPayId ? (
              <TouchableOpacity style={styles.modalDeleteBtn} onPress={handleDeletePayment}>
                <Text style={styles.modalDeleteText}>Usuń płatność</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  tabBar: { flexDirection: 'row', backgroundColor: COLORS.surface, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  tabBtn: { flex: 1, paddingVertical: 14, alignItems: 'center' },
  tabBtnActive: { borderBottomWidth: 2, borderBottomColor: COLORS.primary },
  tabText: { color: COLORS.textSecondary, fontSize: 14, fontWeight: '600' },
  tabTextActive: { color: COLORS.primary },
  filterRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, backgroundColor: COLORS.surface, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  filterBtn: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, backgroundColor: COLORS.surfaceVariant, borderWidth: 1, borderColor: COLORS.border },
  filterBtnActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  filterBtnText: { color: COLORS.textSecondary, fontSize: 14, fontWeight: '600' },
  filterBtnTextActive: { color: COLORS.white },
  clearText: { color: COLORS.primary, fontSize: 13, fontWeight: '600', marginLeft: 12 },
  totalLabel: { color: COLORS.textSecondary, fontSize: 13 },
  totalAmount: { color: COLORS.primary, fontSize: 15, fontWeight: '700' },
  expList: { padding: 12, paddingBottom: 90 },
  expCard: { backgroundColor: COLORS.surface, borderRadius: 12, padding: 14, marginBottom: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', borderWidth: 1, borderColor: COLORS.border },
  expLeft: { flex: 1, flexDirection: 'row', alignItems: 'flex-start' },
  catDot: { width: 10, height: 10, borderRadius: 5, marginTop: 5, marginRight: 10 },
  expInfo: { flex: 1 },
  expComment: { color: COLORS.text, fontSize: 15, fontWeight: '600', marginBottom: 3 },
  expMeta: { color: COLORS.textSecondary, fontSize: 12 },
  expCatTag: { fontSize: 11, marginTop: 3 },
  expRight: { alignItems: 'flex-end', marginLeft: 8 },
  expAmountPLN: { color: COLORS.text, fontSize: 15, fontWeight: '700' },
  expAmountOrig: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  sharedBadge: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, marginTop: 4, maxWidth: 150 },
  sharedText: { fontSize: 10, fontWeight: '600', textAlign: 'right' },
  emptyText: { textAlign: 'center', color: COLORS.textSecondary, marginTop: 40, fontSize: 15 },
  summaryContent: { padding: 16, paddingBottom: 40 },
  summaryHeader: { fontSize: 11, fontWeight: '700', color: COLORS.textSecondary, textTransform: 'uppercase', letterSpacing: 0.8, marginTop: 20, marginBottom: 10 },
  grandTotal: { fontSize: 36, fontWeight: '800', color: COLORS.primary, marginBottom: 8 },
  summaryRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  costRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  costSub: { color: COLORS.textSecondary, fontSize: 12, marginTop: 3 },
  catDotSm: { width: 10, height: 10, borderRadius: 5, marginRight: 10 },
  summaryName: { flex: 1, color: COLORS.text, fontSize: 15 },
  summaryValue: { color: COLORS.text, fontSize: 15, fontWeight: '700' },
  balanceRow: { backgroundColor: COLORS.surface, borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: COLORS.border },
  balanceName: { color: COLORS.text, fontSize: 15, fontWeight: '600' },
  balanceSub: { color: COLORS.textSecondary, fontSize: 12, marginBottom: 2 },
  balanceNet: { fontSize: 13, fontWeight: '700', marginTop: 4 },
  settledBox: { backgroundColor: COLORS.surfaceVariant, borderRadius: 12, padding: 20, alignItems: 'center' },
  settledText: { color: COLORS.success, fontSize: 16, fontWeight: '700' },
  txCard: { backgroundColor: COLORS.surface, borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: COLORS.border },
  txRow: { flexDirection: 'row', alignItems: 'center' },
  txFrom: { flex: 1, color: COLORS.error, fontSize: 15, fontWeight: '600' },
  txAmount: { color: COLORS.text, fontSize: 15, fontWeight: '700' },
  txArrow: { color: COLORS.textSecondary, fontSize: 18 },
  txTo: { flex: 1, color: COLORS.success, fontSize: 15, fontWeight: '600', textAlign: 'right' },
  doneBtn: { marginTop: 12, backgroundColor: '#12352f', borderWidth: 1, borderColor: COLORS.secondary, borderRadius: 10, paddingVertical: 10, alignItems: 'center' },
  doneBtnText: { color: COLORS.secondary, fontWeight: '700', fontSize: 14 },
  addPayBtn: { backgroundColor: COLORS.surfaceVariant, borderRadius: 12, borderWidth: 1, borderColor: COLORS.primary, padding: 14, alignItems: 'center', marginTop: 16 },
  addPayBtnText: { color: COLORS.primary, fontWeight: '700', fontSize: 15 },
  payRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.surface, borderRadius: 12, padding: 14, marginBottom: 8, borderWidth: 1, borderColor: COLORS.border },
  payLeft: { flex: 1 },
  payNames: { color: COLORS.text, fontSize: 14, fontWeight: '600' },
  payDate: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  payAmount: { color: COLORS.secondary, fontSize: 15, fontWeight: '700' },
  payEdit: { fontSize: 14, marginLeft: 10 },
  fab: { position: 'absolute', right: 20, bottom: 28, width: 58, height: 58, borderRadius: 29, backgroundColor: COLORS.primary, alignItems: 'center', justifyContent: 'center', elevation: 8 },
  fabIcon: { color: COLORS.white, fontSize: 32, lineHeight: 36 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: COLORS.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, paddingBottom: 30 },
  modalHandle: { width: 38, height: 4, backgroundColor: COLORS.border, borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  modalTitle: { color: COLORS.text, fontSize: 18, fontWeight: '700', textAlign: 'center', marginBottom: 8 },
  modalLabel: { fontSize: 12, fontWeight: '700', color: COLORS.textSecondary, textTransform: 'uppercase', letterSpacing: 0.7, marginTop: 14, marginBottom: 6 },
  modalInput: { backgroundColor: COLORS.surfaceVariant, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, color: COLORS.text, fontSize: 15, paddingHorizontal: 14, paddingVertical: 13 },
  modalSaveBtn: { backgroundColor: COLORS.primary, borderRadius: 12, padding: 15, alignItems: 'center', marginTop: 16 },
  modalSaveBtnText: { color: COLORS.white, fontWeight: '700', fontSize: 16 },
  modalDeleteBtn: { borderRadius: 12, padding: 13, alignItems: 'center', marginTop: 8, borderWidth: 1, borderColor: COLORS.error },
  modalDeleteText: { color: COLORS.error, fontWeight: '700', fontSize: 15 },
  pairPayRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.surfaceVariant, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, padding: 14, marginTop: 14 },
  pairPayLabel: { color: COLORS.text, fontSize: 15, fontWeight: '500' },
  fWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  fChip: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border },
  fChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  fChipText: { color: COLORS.textSecondary, fontSize: 14, fontWeight: '500' },
  fChipTextActive: { color: COLORS.white, fontWeight: '700' },
  fDot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  fFooter: { flexDirection: 'row', gap: 10, marginTop: 16 },
  fClear: { flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: 'center', backgroundColor: COLORS.surfaceVariant, borderWidth: 1, borderColor: COLORS.border },
  fClearText: { color: COLORS.text, fontWeight: '600', fontSize: 15 },
  fShow: { flex: 2, paddingVertical: 14, borderRadius: 12, alignItems: 'center', backgroundColor: COLORS.primary },
  fShowText: { color: COLORS.white, fontWeight: '700', fontSize: 15 },
});
