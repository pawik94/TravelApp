import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View, Text, TextInput, ScrollView, TouchableOpacity,
  StyleSheet, Switch, Alert, KeyboardAvoidingView,
  Platform, ActivityIndicator,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { COLORS, CURRENCIES } from '../theme';
import {
  getExpenseById, getExpenseShares, getTravelers, getCategories,
  insertExpense, updateExpense, getTripById, getPairs, getPaymentMethods,
} from '../database/db';
import { fetchExchangeRate, formatDate, todayStr, toDateStr, parseDate, toNum } from '../utils/currency';
import { buildSplitRows } from '../utils/split';
import ModalPicker from '../components/ModalPicker';
import Header from '../components/Header';

export default function AddExpenseScreen({ navigation, route }) {
  const { tripId, expenseId } = route.params;

  const [travelers, setTravelers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [pairs, setPairs] = useState([]);
  const [tripCurrency, setTripCurrency] = useState('EUR');
  const [ready, setReady] = useState(false);

  const [date, setDate] = useState(todayStr());
  const [paidBy, setPaidBy] = useState(null);
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('EUR');
  const [amountPLN, setAmountPLN] = useState('');
  const [rate, setRate] = useState(null);
  const [manualRate, setManualRate] = useState('');
  const [useManual, setUseManual] = useState(false);
  const [comment, setComment] = useState('');
  const [categoryId, setCategoryId] = useState(null);
  const [methods, setMethods] = useState([]);
  const [method, setMethod] = useState('Karta');

  const [isShared, setIsShared] = useState(true);
  const [includeInSplit, setIncludeInSplit] = useState(true);
  const [selTravelers, setSelTravelers] = useState([]); // zaznaczone osoby (para = obie osoby zaznaczone)
  const [splitCustom, setSplitCustom] = useState(false);
  const [customAmounts, setCustomAmounts] = useState({});

  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showRate, setShowRate] = useState(false);
  const [loadingRate, setLoadingRate] = useState(false);
  const [saving, setSaving] = useState(false);

  const fetchTimer = useRef(null);
  const amountRef = useRef('');
  amountRef.current = amount;
  const curRef = useRef(currency);
  curRef.current = currency;
  const dateRef = useRef(date);
  dateRef.current = date;
  const skipFirstFetch = useRef(!!expenseId);

  // wiersze podziału kwotami: para z obiema zaznaczonymi osobami = 1 wiersz, reszta po osobie
  const rows = useMemo(() => buildSplitRows(travelers, pairs, selTravelers), [travelers, pairs, selTravelers]);

  useEffect(() => {
    const init = async () => {
      const [tvl, cats, trip, prs, mths] = await Promise.all([
        getTravelers(tripId), getCategories(tripId), getTripById(tripId), getPairs(tripId), getPaymentMethods(tripId),
      ]);
      setTravelers(tvl); setCategories(cats); setPairs(prs); setMethods(mths);
      const defCur = (trip && trip.default_currency) || 'EUR';
      setTripCurrency(defCur);
      if (expenseId) {
        await loadExpense(tvl, prs);
      } else {
        const jakub = tvl.find((t) => t.name.trim().toLowerCase() === 'jakub');
        setPaidBy(((jakub || tvl[0]) || {}).id ?? null);
        const inne = cats.find((c) => c.name.trim().toLowerCase() === 'inne');
        setCategoryId(inne ? inne.id : null);
        setCurrency(defCur);
        const karta = mths.find((m) => m.name.trim().toLowerCase() === 'karta');
        const first = karta || mths[0];
        if (first) setMethod(first.name);
      }
      setReady(true);
    };
    init();
  }, []);

  const loadExpense = async (tvl, prs) => {
    const exp = await getExpenseById(expenseId);
    const shares = await getExpenseShares(expenseId);
    if (!exp) return;
    setPaidBy(exp.paid_by); setCategoryId(exp.category_id);
    setAmount(String(exp.amount)); setCurrency(exp.currency);
    setAmountPLN(exp.amount_pln.toFixed(2));
    setRate(exp.exchange_rate); setManualRate(String(exp.exchange_rate));
    setDate(exp.date); setMethod(exp.method);
    setIsShared(exp.is_shared === 1); setIncludeInSplit(exp.include_in_split !== 0);
    setComment(exp.comment || '');

    const ids = shares.map((s2) => s2.traveler_id);
    setSelTravelers(ids);
    if (shares.some((s2) => s2.custom_amount != null)) {
      const ca = {};
      buildSplitRows(tvl, prs, ids).forEach((r) => {
        const sum = shares.filter((s2) => r.memberIds.includes(s2.traveler_id)).reduce((acc, s2) => acc + (parseFloat(s2.custom_amount) || 0), 0);
        ca[r.key] = String(Math.round(sum * 100) / 100);
      });
      setCustomAmounts(ca);
      setSplitCustom(true);
    }
  };

  // Automatyczny kurs NBP po zmianie waluty / daty (przy edycji istniejącego wydatku nie nadpisuje zapisanego kursu)
  useEffect(() => {
    if (!ready || useManual) return;
    if (skipFirstFetch.current) { skipFirstFetch.current = false; return; }
    clearTimeout(fetchTimer.current);
    if (currency === 'PLN') { setLoadingRate(false); setRate(1); setManualRate('1'); recalcPLN(amountRef.current, 1); return; }
    setLoadingRate(true);
    fetchTimer.current = setTimeout(() => doFetchRate(), 500);
  }, [ready, currency, date, useManual]);

  const doFetchRate = async () => {
    const reqCur = currency, reqDate = date;
    const r = await fetchExchangeRate(reqCur, reqDate);
    if (reqCur !== curRef.current || reqDate !== dateRef.current) return; // użytkownik zmienił walutę/datę w międzyczasie
    setLoadingRate(false);
    if (r) { setRate(r); setManualRate(r.toFixed(4)); recalcPLN(amountRef.current, r); }
    else { Alert.alert('Kurs niedostępny', 'Nie udało się pobrać kursu z NBP. Wpisz kurs ręcznie.'); setUseManual(true); setShowRate(true); }
  };

  const recalcPLN = (amt, r) => {
    const n = toNum(amt), rn = toNum(r);
    if (!isNaN(n) && !isNaN(rn) && rn > 0) setAmountPLN((n * rn).toFixed(2));
  };
  const onAmountChange = (v) => {
    setAmount(v);
    if (currency === 'PLN') { recalcPLN(v, 1); return; }
    recalcPLN(v, useManual ? manualRate : (rate || 0));
  };
  const onManualRateChange = (v) => { setManualRate(v); recalcPLN(amount, v); };
  const onAmountPLNChange = (v) => {
    setAmountPLN(v);
    const n = toNum(amount), p = toNum(v);
    if (n > 0 && p > 0) { const r = p / n; setRate(r); setManualRate(r.toFixed(4)); }
  };

  const toggleTraveler = (id) => setSelTravelers((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const pairSelected = (p) => selTravelers.includes(p.traveler1_id) && selTravelers.includes(p.traveler2_id);
  const togglePair = (p) => setSelTravelers((prev) => {
    if (prev.includes(p.traveler1_id) && prev.includes(p.traveler2_id)) return prev.filter((x) => x !== p.traveler1_id && x !== p.traveler2_id);
    return [...new Set([...prev, p.traveler1_id, p.traveler2_id])];
  });

  const plnTotal = toNum(amountPLN) || 0;
  const customTotal = rows.reduce((s, u) => s + (toNum(customAmounts[u.key]) || 0), 0);
  const customOk = Math.abs(customTotal - plnTotal) < 0.01;

  const buildShares = () => {
    const shares = [];
    rows.forEach((u) => {
      if (splitCustom) {
        const amt = toNum(customAmounts[u.key]) || 0;
        const per = amt / u.memberIds.length;
        u.memberIds.forEach((id) => shares.push({ traveler_id: id, custom_amount: per }));
      } else {
        u.memberIds.forEach((id) => shares.push({ traveler_id: id, custom_amount: null }));
      }
    });
    return shares;
  };

  const handleSave = async () => {
    if (loadingRate) { Alert.alert('Chwila', 'Trwa pobieranie kursu NBP — spróbuj za moment.'); return; }
    if (!paidBy) { Alert.alert('Błąd', 'Wybierz, kto zapłacił'); return; }
    const amtNum = toNum(amount);
    if (isNaN(amtNum) || amtNum <= 0) { Alert.alert('Błąd', 'Wpisz kwotę'); return; }
    const plnNum = toNum(amountPLN);
    if (isNaN(plnNum) || plnNum <= 0) { Alert.alert('Błąd', 'Kwota w PLN jest nieprawidłowa (sprawdź kurs)'); return; }
    if (!isShared && selTravelers.length === 0) { Alert.alert('Błąd', 'Wybierz, kogo dotyczy wydatek'); return; }
    if (!isShared && splitCustom && !customOk) {
      Alert.alert('Suma kwot się nie zgadza', `Wpisane kwoty dają ${customTotal.toFixed(2)} PLN, a wydatek to ${plnTotal.toFixed(2)} PLN.`);
      return;
    }

    setSaving(true);
    const effectiveRate = currency === 'PLN' ? 1 : (useManual ? toNum(manualRate) : (rate || 1));
    const payload = {
      trip_id: tripId, paid_by: paidBy, category_id: categoryId,
      amount: amtNum, currency, amount_pln: plnNum, exchange_rate: effectiveRate,
      date, method, is_shared: isShared, include_in_split: includeInSplit, comment: comment.trim(),
    };
    const shares = isShared ? [] : buildShares();
    if (expenseId) await updateExpense({ ...payload, id: expenseId }, shares);
    else await insertExpense(payload, shares);
    setSaving(false);
    route.params && route.params.onBack && route.params.onBack();
    navigation.goBack();
  };

  const travelerOptions = travelers.map((t) => ({ label: t.name, value: t.id }));
  const currencyOptions = [tripCurrency, 'PLN', ...CURRENCIES].filter((c, i, a) => a.indexOf(c) === i).map((c) => ({ label: c, value: c }));
  const categoryOptions = [{ label: '— brak —', value: null }, ...categories.map((c) => ({ label: c.name, value: c.id, color: c.color }))];
  // metody z ustawień podróży; metoda starego wydatku, której już nie ma na liście, zostaje wybieralna
  const methodNames = methods.map((m) => m.name);
  const methodOptions = [...methodNames, ...(method && !methodNames.includes(method) ? [method] : [])].map((m) => ({ label: m, value: m }));

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: COLORS.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Header title={expenseId ? 'Edytuj Wydatek' : 'Nowy Wydatek'} showBack onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">

        {/* 1. Data */}
        <Text style={styles.label}>Data</Text>
        <TouchableOpacity style={styles.input} onPress={() => setShowDatePicker(true)}>
          <Text style={{ color: COLORS.text, fontSize: 15 }}>📅  {formatDate(date)}</Text>
        </TouchableOpacity>
        {showDatePicker && (
          <DateTimePicker value={parseDate(date)} mode="date" display="default"
            onChange={(_, d) => { setShowDatePicker(false); if (d) setDate(toDateStr(d)); }} />
        )}

        {/* 2. Kto zapłacił */}
        <Text style={styles.label}>Kto zapłacił</Text>
        <ModalPicker value={paidBy} options={travelerOptions} onChange={setPaidBy} placeholder="Wybierz osobę..." title="Kto zapłacił" />

        {/* 3. Kwota + waluta */}
        <Text style={styles.label}>Kwota</Text>
        <View style={styles.row}>
          <TextInput style={[styles.input, { flex: 1, marginRight: 8 }]} placeholder="0.00"
            placeholderTextColor={COLORS.textSecondary} value={amount} onChangeText={onAmountChange} keyboardType="decimal-pad" />
          <View style={{ width: 110 }}>
            <ModalPicker value={currency} options={currencyOptions} onChange={(c) => { setCurrency(c); setUseManual(false); }} title="Waluta" />
          </View>
        </View>
        {currency !== 'PLN' && (
          <TouchableOpacity style={styles.plnLine} onPress={() => setShowRate((v) => !v)} activeOpacity={0.7}>
            {loadingRate ? <ActivityIndicator color={COLORS.primary} size="small" /> : null}
            <Text style={styles.plnLineText}>
              = {amountPLN || '0.00'} PLN   ·   kurs {rate ? Number(rate).toFixed(4) : '—'}{useManual ? ' (ręczny)' : ''}
            </Text>
            <Text style={styles.plnLineChevron}>{showRate ? '▲' : '▼'}</Text>
          </TouchableOpacity>
        )}
        {currency !== 'PLN' && showRate && (
          <View style={styles.expandBox}>
            <View style={styles.rateRow}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Text style={styles.labelSm}>Kurs</Text>
                {useManual
                  ? <TextInput style={styles.input} value={manualRate} onChangeText={onManualRateChange} keyboardType="decimal-pad" placeholder="np. 4.28" placeholderTextColor={COLORS.textSecondary} />
                  : <View style={styles.rateDisplay}><Text style={styles.rateValue}>{rate ? Number(rate).toFixed(4) : '—'}</Text></View>}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.labelSm}>Kwota PLN</Text>
                <TextInput style={styles.input} value={amountPLN} onChangeText={onAmountPLNChange} keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor={COLORS.textSecondary} />
              </View>
            </View>
            <View style={styles.manualRow}>
              <Text style={styles.labelSm}>Kurs ręczny</Text>
              <Switch value={useManual} onValueChange={(v) => { setUseManual(v); }} trackColor={{ false: COLORS.border, true: COLORS.primary }} thumbColor={COLORS.white} />
            </View>
          </View>
        )}

        {/* 4. Komentarz */}
        <Text style={styles.label}>Komentarz</Text>
        <TextInput style={styles.input} placeholder="Opis wydatku (opcjonalnie)" placeholderTextColor={COLORS.textSecondary}
          value={comment} onChangeText={setComment} returnKeyType="done" />

        {/* 5. Kategoria */}
        <Text style={styles.label}>Kategoria</Text>
        <ModalPicker value={categoryId} options={categoryOptions} onChange={setCategoryId} placeholder="Wybierz kategorię..." title="Kategoria" />

        {/* 6. Metoda płatności */}
        <Text style={styles.label}>Metoda płatności</Text>
        <ModalPicker value={method} options={methodOptions} onChange={setMethod} title="Metoda płatności" />

        {/* 7. Podział */}
        <Text style={styles.label}>Podział wydatku</Text>
        <View style={styles.switchRow}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={styles.switchLabel}>Wspólny (cała grupa)</Text>
          </View>
          <Switch value={isShared} onValueChange={(v) => { setIsShared(v); if (v) { setSelTravelers([]); setSplitCustom(false); } }}
            trackColor={{ false: COLORS.border, true: COLORS.primary }} thumbColor={COLORS.white} />
        </View>

        {!isShared && (
          <View style={styles.sharesBox}>
            <Text style={styles.labelSm}>Osoby:</Text>
            <View style={styles.tilesWrap}>
              {travelers.map((t) => {
                const sel = selTravelers.includes(t.id);
                return (
                  <TouchableOpacity key={t.id} style={[styles.tile, sel && styles.tileActive]} onPress={() => toggleTraveler(t.id)}>
                    <Text style={[styles.tileText, sel && styles.tileTextActive]}>{sel ? '✓ ' : ''}{(t.weight || 1) > 1 ? '👥' : '👤'} {t.name}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {pairs.length > 0 && (
              <>
                <Text style={[styles.labelSm, { marginTop: 12 }]}>Pary (zaznacza obie osoby):</Text>
                <View style={styles.tilesWrap}>
                  {pairs.map((p) => {
                    const sel = pairSelected(p);
                    return (
                      <TouchableOpacity key={p.id} style={[styles.tile, sel && styles.tileActive]} onPress={() => togglePair(p)}>
                        <Text style={[styles.tileText, sel && styles.tileTextActive]}>{sel ? '✓ ' : ''}👫 {p.name}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </>
            )}

            {rows.length > 0 && (
              <>
                <TouchableOpacity style={styles.expandBtn} onPress={() => setSplitCustom((v) => !v)}>
                  <Text style={styles.expandBtnText}>{splitCustom ? '▲ Ukryj podział kwotami' : '▼ Podziel konkretnymi kwotami (np. restauracja)'}</Text>
                </TouchableOpacity>

                {splitCustom && (
                  <View style={{ marginTop: 6 }}>
                    {rows.map((u) => {
                      const amt = toNum(customAmounts[u.key]) || 0;
                      return (
                        <View key={u.key} style={styles.customRow}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.customName}>{u.isPair ? '👫' : ((u.size || 1) > 1 ? '👥' : '👤')} {u.name}</Text>
                            {u.memberIds.length > 1 ? <Text style={styles.customSub}>po {(amt / u.memberIds.length).toFixed(2)} PLN na osobę</Text> : null}
                          </View>
                          <TextInput style={styles.customInput} placeholder="0.00" placeholderTextColor={COLORS.textSecondary}
                            value={customAmounts[u.key] || ''} onChangeText={(v) => setCustomAmounts((prev) => ({ ...prev, [u.key]: v }))} keyboardType="decimal-pad" />
                          <Text style={styles.customCur}>PLN</Text>
                        </View>
                      );
                    })}
                    <View style={styles.customTotalRow}>
                      <Text style={styles.customTotalLabel}>Suma:</Text>
                      <Text style={[styles.customTotalValue, { color: customOk ? COLORS.success : COLORS.warning }]}>
                        {customTotal.toFixed(2)} / {plnTotal.toFixed(2)} PLN{customOk ? '  ✓' : `  (różnica: ${(customTotal - plnTotal).toFixed(2)})`}
                      </Text>
                    </View>
                  </View>
                )}
              </>
            )}
          </View>
        )}

        <View style={[styles.switchRow, { marginTop: 10 }]}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={styles.switchLabel}>Wlicz do rozliczenia</Text>
          </View>
          <Switch value={includeInSplit} onValueChange={setIncludeInSplit} trackColor={{ false: COLORS.border, true: COLORS.secondary }} thumbColor={COLORS.white} />
        </View>

        <TouchableOpacity style={[styles.saveBtn, saving && styles.saveBtnDisabled]} onPress={handleSave} disabled={saving}>
          {saving ? <ActivityIndicator color={COLORS.white} /> : <Text style={styles.saveBtnText}>{expenseId ? 'Zapisz zmiany' : 'Dodaj wydatek'}</Text>}
        </TouchableOpacity>

      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48 },
  label: { fontSize: 12, fontWeight: '700', color: COLORS.textSecondary, textTransform: 'uppercase', letterSpacing: 0.7, marginTop: 16, marginBottom: 8 },
  labelSm: { fontSize: 11, color: COLORS.textSecondary, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 },
  input: { backgroundColor: COLORS.surfaceVariant, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, color: COLORS.text, fontSize: 15, paddingHorizontal: 14, paddingVertical: 13 },
  row: { flexDirection: 'row', alignItems: 'center' },
  plnLine: { flexDirection: 'row', alignItems: 'center', marginTop: 8, paddingHorizontal: 4, paddingVertical: 4 },
  plnLineText: { flex: 1, color: COLORS.textSecondary, fontSize: 13, marginLeft: 4 },
  plnLineChevron: { color: COLORS.primary, fontSize: 12 },
  expandBox: { backgroundColor: COLORS.surfaceVariant, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, padding: 14, marginTop: 6 },
  rateRow: { flexDirection: 'row' },
  rateDisplay: { backgroundColor: COLORS.card, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 14, paddingVertical: 13, justifyContent: 'center' },
  rateValue: { color: COLORS.text, fontSize: 15 },
  manualRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
  expandBtn: { marginTop: 10, paddingVertical: 8, alignItems: 'center' },
  expandBtnText: { color: COLORS.primary, fontSize: 13, fontWeight: '600' },
  tilesWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border },
  tileActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  tileText: { color: COLORS.textSecondary, fontSize: 14, fontWeight: '500' },
  tileTextActive: { color: COLORS.white, fontWeight: '700' },
  switchRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.surfaceVariant, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, padding: 14 },
  switchLabel: { color: COLORS.text, fontSize: 15, fontWeight: '500' },
  sharesBox: { backgroundColor: COLORS.surfaceVariant, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, padding: 14, marginTop: 8 },
  customRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  customName: { color: COLORS.text, fontSize: 14, fontWeight: '600' },
  customSub: { color: COLORS.textSecondary, fontSize: 11, marginTop: 2 },
  customInput: { width: 90, backgroundColor: COLORS.card, borderRadius: 8, borderWidth: 1, borderColor: COLORS.border, color: COLORS.text, fontSize: 14, paddingHorizontal: 10, paddingVertical: 8, textAlign: 'right' },
  customCur: { color: COLORS.textSecondary, fontSize: 13, marginLeft: 6, width: 30 },
  customTotalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: COLORS.border },
  customTotalLabel: { color: COLORS.textSecondary, fontSize: 13 },
  customTotalValue: { fontSize: 13, fontWeight: '700' },
  saveBtn: { backgroundColor: COLORS.primary, borderRadius: 12, padding: 16, alignItems: 'center', marginTop: 28 },
  saveBtnDisabled: { opacity: 0.5 },
  saveBtnText: { color: COLORS.white, fontWeight: '700', fontSize: 17 },
});
