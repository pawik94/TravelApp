import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, ScrollView, TouchableOpacity, StyleSheet, Alert, KeyboardAvoidingView, Platform, Modal, Switch } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { COLORS, CURRENCIES } from '../theme';
import { getTripById, getTravelers, insertTrip, updateTrip, insertTraveler, updateTraveler, deleteTraveler, getPairs, insertPair, deletePair } from '../database/db';
import { formatDate, toDateStr, parseDate } from '../utils/currency';
import Header from '../components/Header';
import ModalPicker from '../components/ModalPicker';
import CountryPicker from '../components/CountryPicker';
import { COUNTRY_BY_ID } from '../data/countries';

// Domyślni uczestnicy każdej nowej podróży (można usunąć)
const DEFAULT_TRAVELERS = [
  { id: -1, name: 'Jakub', weight: 1 },
  { id: -2, name: 'Beata', weight: 1 },
];
const DEFAULT_PAIRS = [
  { id: -101, name: 'Pawiczki', traveler1_id: -1, traveler2_id: -2, name1: 'Jakub', name2: 'Beata' },
];

const parseCountries = (s) => (s ? s.split(',').filter(Boolean) : []);

export default function AddTripScreen({ navigation, route }) {
  const { tripId: editId, onBack } = route.params || {};
  const [name, setName] = useState('');
  const [destination, setDestination] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [comment, setComment] = useState('');
  const [defaultCurrency, setDefaultCurrency] = useState('EUR');
  const [finished, setFinished] = useState(false);
  const [countries, setCountries] = useState([]);
  const [travelers, setTravelers] = useState(editId ? [] : DEFAULT_TRAVELERS);
  const [pairs, setPairs] = useState(editId ? [] : DEFAULT_PAIRS);
  const [newTraveler, setNewTraveler] = useState('');
  const [newDouble, setNewDouble] = useState(false);
  const [showStart, setShowStart] = useState(false);
  const [showEnd, setShowEnd] = useState(false);
  const [showPairModal, setShowPairModal] = useState(false);
  const [showCountries, setShowCountries] = useState(false);
  const [pairT1, setPairT1] = useState(null);
  const [pairT2, setPairT2] = useState(null);
  const [pairName, setPairName] = useState('');
  const [editT, setEditT] = useState(null); // edytowany uczestnik: { id, name, weight }

  useEffect(() => { if (editId) loadTrip(); }, [editId]);

  const loadTrip = async () => {
    const trip = await getTripById(editId);
    if (!trip) return;
    setName(trip.name); setDestination(trip.destination || '');
    setStartDate(trip.start_date || ''); setEndDate(trip.end_date || '');
    setComment(trip.comment || ''); setDefaultCurrency(trip.default_currency || 'EUR');
    setFinished(!!trip.finished); setCountries(parseCountries(trip.countries));
    setTravelers(await getTravelers(editId));
    setPairs(await getPairs(editId));
  };

  const handleSave = async () => {
    if (!name.trim()) { Alert.alert('Błąd', 'Wpisz nazwę podróży'); return; }
    const tripData = {
      name: name.trim(), destination: destination.trim(), start_date: startDate, end_date: endDate,
      comment: comment.trim(), default_currency: defaultCurrency, finished, countries: countries.join(','),
    };
    if (editId) {
      await updateTrip({ ...tripData, id: editId });
      onBack && onBack();
      navigation.goBack();
    } else {
      const tripId = await insertTrip(tripData);
      const idMap = {};
      for (const t of travelers) {
        idMap[t.id] = await insertTraveler(tripId, t.name, t.weight || 1);
      }
      for (const p of pairs) {
        const a = idMap[p.traveler1_id];
        const b = idMap[p.traveler2_id];
        if (a && b) await insertPair(tripId, p.name, a, b);
      }
      onBack && onBack();
      navigation.replace('Trip', { tripId, tripName: tripData.name });
    }
  };

  const addTraveler = async () => {
    const n = newTraveler.trim();
    if (!n) return;
    const weight = newDouble ? 2 : 1;
    setNewTraveler('');
    setNewDouble(false);
    if (editId) {
      const id = await insertTraveler(editId, n, weight);
      setTravelers((prev) => [...prev, { id, name: n, weight }]);
    } else {
      setTravelers((prev) => [...prev, { id: -Date.now(), name: n, weight }]);
    }
  };

  const inPair = (id) => pairs.some((p) => p.traveler1_id === id || p.traveler2_id === id);

  const saveTraveler = async () => {
    const n = editT.name.trim();
    if (!n) { Alert.alert('Błąd', 'Wpisz imię lub nazwę'); return; }
    if (editT.weight === 2 && inPair(editT.id)) {
      Alert.alert('Nie można', 'Osoba z pary nie może liczyć się jako 2 osoby. Najpierw usuń parę.');
      return;
    }
    if (editId && editT.id > 0) await updateTraveler(editT.id, n, editT.weight);
    setTravelers((prev) => prev.map((t) => (t.id === editT.id ? { ...t, name: n, weight: editT.weight } : t)));
    setPairs((prev) => prev.map((p) => ({
      ...p,
      name1: p.traveler1_id === editT.id ? n : p.name1,
      name2: p.traveler2_id === editT.id ? n : p.name2,
    })));
    setEditT(null);
  };

  const removeTraveler = async (t) => {
    if (editId && t.id > 0) {
      try { await deleteTraveler(t.id); }
      catch (e) { Alert.alert('Nie można usunąć', 'Ta osoba ma już powiązane wydatki.'); return; }
    }
    setPairs((prev) => prev.filter((p) => p.traveler1_id !== t.id && p.traveler2_id !== t.id));
    setTravelers((prev) => prev.filter((x) => x.id !== t.id));
  };

  // Do pary nadają się tylko pojedyncze osoby, które nie są jeszcze w żadnej parze
  const eligible = travelers.filter((t) => (t.weight || 1) === 1 && !pairs.some((p) => p.traveler1_id === t.id || p.traveler2_id === t.id));

  const openPairModal = () => {
    setPairT1(eligible[0] ? eligible[0].id : null);
    setPairT2(eligible[1] ? eligible[1].id : null);
    setPairName('');
    setShowPairModal(true);
  };

  const savePair = async () => {
    if (!pairT1 || !pairT2) { Alert.alert('Błąd', 'Wybierz dwie osoby'); return; }
    if (pairT1 === pairT2) { Alert.alert('Błąd', 'Wybierz dwie różne osoby'); return; }
    const t1 = travelers.find((t) => t.id === pairT1);
    const t2 = travelers.find((t) => t.id === pairT2);
    const pName = pairName.trim() || `${t1.name} + ${t2.name}`;
    if (editId) {
      const id = await insertPair(editId, pName, pairT1, pairT2);
      setPairs((prev) => [...prev, { id, name: pName, traveler1_id: pairT1, traveler2_id: pairT2, name1: t1.name, name2: t2.name }]);
    } else {
      setPairs((prev) => [...prev, { id: -Date.now(), name: pName, traveler1_id: pairT1, traveler2_id: pairT2, name1: t1.name, name2: t2.name }]);
    }
    setShowPairModal(false);
  };

  const removePair = async (p) => {
    if (editId && p.id > 0) await deletePair(p.id);
    setPairs((prev) => prev.filter((x) => x.id !== p.id));
  };

  const eligibleOptions = eligible.map((t) => ({ label: t.name, value: t.id }));

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: COLORS.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Header title={editId ? 'Edytuj Podróż' : 'Nowa Podróż'} showBack onBack={() => { onBack && onBack(); navigation.goBack(); }} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">

        <Text style={styles.section}>Szczegóły podróży</Text>
        <TextInput style={styles.input} placeholder="Nazwa podróży *" placeholderTextColor={COLORS.textSecondary} value={name} onChangeText={setName} />
        <TextInput style={styles.input} placeholder="Cel podróży (np. Islandia)" placeholderTextColor={COLORS.textSecondary} value={destination} onChangeText={setDestination} />
        <View style={styles.row}>
          <TouchableOpacity style={[styles.dateBtn, { flex: 1, marginRight: 8 }]} onPress={() => setShowStart(true)}>
            <Text style={styles.dateLbl}>Od</Text>
            <Text style={[styles.dateVal, !startDate && styles.datePlaceholder]}>{startDate ? formatDate(startDate) : 'Wybierz'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.dateBtn, { flex: 1 }]} onPress={() => setShowEnd(true)}>
            <Text style={styles.dateLbl}>Do</Text>
            <Text style={[styles.dateVal, !endDate && styles.datePlaceholder]}>{endDate ? formatDate(endDate) : 'Wybierz'}</Text>
          </TouchableOpacity>
        </View>
        {showStart && <DateTimePicker value={parseDate(startDate)} mode="date" display="default" onChange={(_, d) => { setShowStart(false); if (d) setStartDate(toDateStr(d)); }} />}
        {showEnd && <DateTimePicker value={parseDate(endDate)} mode="date" display="default" onChange={(_, d) => { setShowEnd(false); if (d) setEndDate(toDateStr(d)); }} />}
        <TextInput style={[styles.input, { height: 70, textAlignVertical: 'top' }]} placeholder="Komentarz" placeholderTextColor={COLORS.textSecondary} value={comment} onChangeText={setComment} multiline />

        <Text style={styles.section}>Domyślna waluta</Text>
        <ModalPicker value={defaultCurrency} options={CURRENCIES.map((c) => ({ label: c, value: c }))} onChange={setDefaultCurrency} title="Domyślna waluta" />

        <Text style={styles.section}>Odwiedzone kraje</Text>
        {countries.length > 0 && (
          <View style={styles.chipsWrap}>
            {countries.map((id) => (
              <TouchableOpacity key={id} style={styles.countryChip} onPress={() => setCountries((prev) => prev.filter((x) => x !== id))}>
                <Text style={styles.countryChipText}>{COUNTRY_BY_ID[id] ? COUNTRY_BY_ID[id].name : id}  ✕</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        <TouchableOpacity style={styles.addPairBtn} onPress={() => setShowCountries(true)}>
          <Text style={styles.addPairBtnText}>🌍  {countries.length ? 'Zmień kraje' : 'Wybierz kraje'}</Text>
        </TouchableOpacity>

        <View style={[styles.switchRow, { marginTop: 14 }]}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={styles.switchLabel}>Podróż zakończona</Text>
            <Text style={styles.switchHint}>Trafi do sekcji „Zakończone podróże” na liście</Text>
          </View>
          <Switch value={finished} onValueChange={setFinished} trackColor={{ false: COLORS.border, true: COLORS.primary }} thumbColor={COLORS.white} />
        </View>

        <Text style={styles.section}>Uczestnicy</Text>
        {travelers.map((t) => (
          <TouchableOpacity key={t.id} style={styles.travelerRow} onPress={() => setEditT({ id: t.id, name: t.name, weight: t.weight || 1 })} activeOpacity={0.7}>
            <Text style={styles.travelerName}>{(t.weight || 1) > 1 ? '👥' : '👤'} {t.name}{(t.weight || 1) > 1 ? '  (liczy się jako 2 osoby)' : ''}</Text>
            <Text style={styles.editIcon}>✏️</Text>
            <TouchableOpacity onPress={() => removeTraveler(t)} hitSlop={12}><Text style={styles.removeBtn}>✕</Text></TouchableOpacity>
          </TouchableOpacity>
        ))}
        <View style={styles.addRow}>
          <TextInput style={[styles.input, { flex: 1, marginBottom: 0 }]} placeholder="Imię lub nazwa (np. Ania i Tomek)" placeholderTextColor={COLORS.textSecondary} value={newTraveler} onChangeText={setNewTraveler} onSubmitEditing={addTraveler} returnKeyType="done" />
          <TouchableOpacity style={styles.addBtn} onPress={addTraveler}><Text style={styles.addBtnText}>Dodaj</Text></TouchableOpacity>
        </View>
        <View style={[styles.switchRow, { marginTop: 10 }]}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={styles.switchLabel}>Liczy się jako 2 osoby</Text>
            <Text style={styles.switchHint}>Np. znajoma para dodana jako jedno pole. W rozliczeniach będzie jedną pozycją.</Text>
          </View>
          <Switch value={newDouble} onValueChange={setNewDouble} trackColor={{ false: COLORS.border, true: COLORS.primary }} thumbColor={COLORS.white} />
        </View>

        {travelers.length >= 2 && (
          <>
            <Text style={styles.section}>Pary</Text>
            <Text style={styles.hint}>Pary ułatwiają dzielenie rachunków (np. w restauracji) i płatności za obie osoby naraz. W rozliczeniu każda osoba nadal jest osobno.</Text>
            {pairs.map((p) => (
              <View key={p.id} style={styles.pairRow}>
                <Text style={styles.pairIcon}>👫</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.pairName}>{p.name}</Text>
                  <Text style={styles.pairMembers}>{p.name1} + {p.name2}</Text>
                </View>
                <TouchableOpacity onPress={() => removePair(p)} hitSlop={12}><Text style={styles.removeBtn}>✕</Text></TouchableOpacity>
              </View>
            ))}
            {eligible.length >= 2 && (
              <TouchableOpacity style={styles.addPairBtn} onPress={openPairModal}>
                <Text style={styles.addPairBtnText}>👫  Stwórz parę</Text>
              </TouchableOpacity>
            )}
          </>
        )}

        <TouchableOpacity style={styles.saveBtn} onPress={handleSave}>
          <Text style={styles.saveBtnText}>{editId ? 'Zapisz zmiany' : 'Utwórz podróż'}</Text>
        </TouchableOpacity>
      </ScrollView>

      <CountryPicker visible={showCountries} selected={countries} onChange={setCountries} onClose={() => setShowCountries(false)} />

      <Modal visible={!!editT} transparent animationType="slide" statusBarTranslucent onRequestClose={() => setEditT(null)}>
        <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={() => setEditT(null)}>
          <View style={styles.modalSheet} onStartShouldSetResponder={() => true}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Edytuj uczestnika</Text>
            <Text style={styles.modalLabel}>Imię lub nazwa</Text>
            <TextInput style={styles.modalInput} value={editT ? editT.name : ''} onChangeText={(v) => setEditT((e) => ({ ...e, name: v }))} placeholder="np. Ania i Tomek" placeholderTextColor={COLORS.textSecondary} />
            <View style={[styles.switchRow, { marginTop: 14 }]}>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={styles.switchLabel}>Liczy się jako 2 osoby</Text>
                <Text style={styles.switchHint}>Np. znajoma para jako jedno pole</Text>
              </View>
              <Switch value={!!editT && editT.weight === 2} onValueChange={(v) => setEditT((e) => ({ ...e, weight: v ? 2 : 1 }))} trackColor={{ false: COLORS.border, true: COLORS.primary }} thumbColor={COLORS.white} />
            </View>
            <TouchableOpacity style={styles.modalSaveBtn} onPress={saveTraveler}>
              <Text style={styles.modalSaveBtnText}>Zapisz</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      <Modal visible={showPairModal} transparent animationType="slide" statusBarTranslucent onRequestClose={() => setShowPairModal(false)}>
        <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={() => setShowPairModal(false)}>
          <View style={styles.modalSheet} onStartShouldSetResponder={() => true}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Stwórz parę</Text>
            <Text style={styles.modalLabel}>Osoba 1</Text>
            <ModalPicker value={pairT1} options={eligibleOptions} onChange={setPairT1} placeholder="Wybierz..." title="Osoba 1" />
            <Text style={styles.modalLabel}>Osoba 2</Text>
            <ModalPicker value={pairT2} options={eligibleOptions} onChange={setPairT2} placeholder="Wybierz..." title="Osoba 2" />
            <Text style={styles.modalLabel}>Nazwa pary (opcjonalnie)</Text>
            <TextInput style={styles.modalInput} placeholder="np. Ania i Bartek" placeholderTextColor={COLORS.textSecondary} value={pairName} onChangeText={setPairName} />
            <TouchableOpacity style={styles.modalSaveBtn} onPress={savePair}>
              <Text style={styles.modalSaveBtnText}>Stwórz parę</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40 },
  section: { fontSize: 12, fontWeight: '700', color: COLORS.textSecondary, textTransform: 'uppercase', letterSpacing: 0.8, marginTop: 20, marginBottom: 10 },
  hint: { fontSize: 12, color: COLORS.textSecondary, marginBottom: 10 },
  input: { backgroundColor: COLORS.surfaceVariant, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, color: COLORS.text, fontSize: 15, paddingHorizontal: 14, paddingVertical: 13, marginBottom: 10 },
  row: { flexDirection: 'row', marginBottom: 10 },
  dateBtn: { backgroundColor: COLORS.surfaceVariant, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, padding: 12 },
  dateLbl: { fontSize: 11, color: COLORS.textSecondary, marginBottom: 2 },
  dateVal: { fontSize: 15, color: COLORS.text, fontWeight: '500' },
  datePlaceholder: { color: COLORS.textSecondary, fontWeight: '400' },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  countryChip: { backgroundColor: '#2a1f5a', borderWidth: 1, borderColor: COLORS.primary, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6 },
  countryChipText: { color: COLORS.primaryLight, fontSize: 13, fontWeight: '600' },
  switchRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.surfaceVariant, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, padding: 14 },
  switchLabel: { color: COLORS.text, fontSize: 15, fontWeight: '500' },
  switchHint: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  travelerRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.surfaceVariant, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 8 },
  travelerName: { flex: 1, color: COLORS.text, fontSize: 15 },
  removeBtn: { color: COLORS.error, fontSize: 18, fontWeight: '700' },
  editIcon: { fontSize: 16, marginRight: 16 },
  addRow: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  addBtn: { backgroundColor: COLORS.primary, borderRadius: 10, paddingHorizontal: 18, justifyContent: 'center', alignItems: 'center' },
  addBtnText: { color: COLORS.white, fontWeight: '700', fontSize: 15 },
  pairRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.surfaceVariant, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 8 },
  pairIcon: { fontSize: 20, marginRight: 10 },
  pairName: { color: COLORS.text, fontSize: 15, fontWeight: '600' },
  pairMembers: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  addPairBtn: { backgroundColor: COLORS.surfaceVariant, borderRadius: 10, borderWidth: 1, borderColor: COLORS.primary, padding: 13, alignItems: 'center', marginBottom: 8 },
  addPairBtnText: { color: COLORS.primary, fontWeight: '600', fontSize: 15 },
  saveBtn: { backgroundColor: COLORS.primary, borderRadius: 12, padding: 16, alignItems: 'center', marginTop: 24 },
  saveBtnText: { color: COLORS.white, fontWeight: '700', fontSize: 17 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: COLORS.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, paddingBottom: 40 },
  modalHandle: { width: 38, height: 4, backgroundColor: COLORS.border, borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  modalTitle: { color: COLORS.text, fontSize: 18, fontWeight: '700', textAlign: 'center', marginBottom: 16 },
  modalLabel: { fontSize: 12, fontWeight: '700', color: COLORS.textSecondary, textTransform: 'uppercase', letterSpacing: 0.7, marginTop: 14, marginBottom: 6 },
  modalInput: { backgroundColor: COLORS.surfaceVariant, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, color: COLORS.text, fontSize: 15, paddingHorizontal: 14, paddingVertical: 13 },
  modalSaveBtn: { backgroundColor: COLORS.primary, borderRadius: 12, padding: 15, alignItems: 'center', marginTop: 20 },
  modalSaveBtnText: { color: COLORS.white, fontWeight: '700', fontSize: 16 },
});
