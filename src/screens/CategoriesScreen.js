import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, TextInput, TouchableOpacity, StyleSheet, Alert, Modal } from 'react-native';
import { COLORS, CATEGORY_PALETTE } from '../theme';
import {
  getCategories, insertCategory, updateCategory, deleteCategory,
  getPaymentMethods, insertPaymentMethod, updatePaymentMethod, deletePaymentMethod,
} from '../database/db';
import Header from '../components/Header';

// Jeden ekran: kategorie (z kolorem) i metody płatności (sama nazwa) — dodawanie, edycja, usuwanie.
export default function CategoriesScreen({ route, navigation }) {
  const { tripId, onBack } = route.params || {};
  const [categories, setCategories] = useState([]);
  const [methods, setMethods] = useState([]);
  const [editing, setEditing] = useState(null); // { kind: 'cat' | 'method', id?, name, color? }

  useEffect(() => { load(); }, []);

  const load = async () => {
    setCategories(await getCategories(tripId));
    setMethods(await getPaymentMethods(tripId));
  };

  const handleSave = async () => {
    const name = (editing.name || '').trim();
    if (!name) { Alert.alert('Błąd', 'Wpisz nazwę'); return; }
    if (editing.kind === 'cat') {
      if (editing.id) await updateCategory(editing.id, name, editing.color);
      else await insertCategory(tripId, name, editing.color);
    } else if (editing.id) await updatePaymentMethod(editing.id, name);
    else await insertPaymentMethod(tripId, name);
    setEditing(null);
    load();
  };

  const handleDelete = (kind, item) => {
    Alert.alert('Usuń', `Usunąć "${item.name}"?`, [
      { text: 'Anuluj', style: 'cancel' },
      { text: 'Usuń', style: 'destructive', onPress: async () => {
        if (kind === 'cat') await deleteCategory(item.id); else await deletePaymentMethod(item.id);
        load();
      } },
    ]);
  };

  const row = (kind, item) => (
    <View key={kind + item.id} style={styles.row}>
      {kind === 'cat' ? <View style={[styles.dot, { backgroundColor: item.color }]} /> : null}
      <Text style={styles.rowName}>{item.name}</Text>
      <TouchableOpacity style={styles.editBtn} onPress={() => setEditing({ kind, id: item.id, name: item.name, color: item.color })} hitSlop={8}><Text style={styles.editText}>✏️</Text></TouchableOpacity>
      <TouchableOpacity onPress={() => handleDelete(kind, item)} hitSlop={8}><Text style={styles.delText}>✕</Text></TouchableOpacity>
    </View>
  );

  return (
    <View style={styles.container}>
      <Header title="Kategorie i metody" showBack onBack={() => { onBack && onBack(); navigation.goBack(); }} />
      <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        <Text style={styles.section}>Kategorie</Text>
        {categories.map((c) => row('cat', c))}
        <TouchableOpacity style={styles.addBtn} onPress={() => setEditing({ kind: 'cat', name: '', color: CATEGORY_PALETTE[0] })}>
          <Text style={styles.addBtnText}>+ Dodaj kategorię</Text>
        </TouchableOpacity>

        <Text style={[styles.section, { marginTop: 28 }]}>Metody płatności</Text>
        {methods.map((m) => row('method', m))}
        <TouchableOpacity style={styles.addBtn} onPress={() => setEditing({ kind: 'method', name: '' })}>
          <Text style={styles.addBtnText}>+ Dodaj metodę</Text>
        </TouchableOpacity>
      </ScrollView>

      <Modal visible={!!editing} transparent animationType="slide" statusBarTranslucent onRequestClose={() => setEditing(null)}>
        <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={() => setEditing(null)}>
          <View style={styles.sheet} onStartShouldSetResponder={() => true}>
            <View style={styles.handle} />
            <Text style={styles.sheetTitle}>
              {editing ? (editing.kind === 'cat' ? (editing.id ? 'Edytuj kategorię' : 'Nowa kategoria') : (editing.id ? 'Edytuj metodę płatności' : 'Nowa metoda płatności')) : ''}
            </Text>
            <View style={styles.previewRow}>
              {editing && editing.kind === 'cat' ? <View style={[styles.preview, { backgroundColor: editing.color }]} /> : null}
              <TextInput style={styles.nameInput} placeholder="Nazwa" placeholderTextColor={COLORS.textSecondary}
                value={editing ? editing.name : ''} onChangeText={(v) => setEditing((e) => ({ ...e, name: v }))} autoFocus />
            </View>
            {editing && editing.kind === 'cat' ? (
              <>
                <Text style={styles.paletteLabel}>Kolor</Text>
                <View style={styles.palette}>
                  {CATEGORY_PALETTE.map((color) => (
                    <TouchableOpacity key={color} style={[styles.swatch, { backgroundColor: color }, editing.color === color && styles.swatchActive]} onPress={() => setEditing((e) => ({ ...e, color }))} />
                  ))}
                </View>
              </>
            ) : <View style={{ height: 8 }} />}
            <TouchableOpacity style={styles.saveBtn} onPress={handleSave}>
              <Text style={styles.saveBtnText}>Zapisz</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  list: { padding: 16, paddingBottom: 60 },
  section: { fontSize: 12, fontWeight: '700', color: COLORS.textSecondary, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.surface, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, padding: 14, marginBottom: 8 },
  dot: { width: 14, height: 14, borderRadius: 7, marginRight: 12 },
  rowName: { flex: 1, color: COLORS.text, fontSize: 16 },
  editBtn: { marginRight: 14 },
  editText: { fontSize: 18 },
  delText: { color: COLORS.error, fontSize: 18, fontWeight: '700' },
  addBtn: { backgroundColor: COLORS.surfaceVariant, borderRadius: 12, borderWidth: 1, borderColor: COLORS.primary, padding: 13, alignItems: 'center', marginTop: 4 },
  addBtnText: { color: COLORS.primary, fontWeight: '700', fontSize: 15 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: COLORS.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, paddingBottom: 40 },
  handle: { width: 38, height: 4, backgroundColor: COLORS.border, borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  sheetTitle: { color: COLORS.text, fontSize: 18, fontWeight: '700', marginBottom: 16, textAlign: 'center' },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  preview: { width: 40, height: 40, borderRadius: 20 },
  nameInput: { flex: 1, backgroundColor: COLORS.surfaceVariant, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, color: COLORS.text, fontSize: 16, paddingHorizontal: 14, paddingVertical: 12 },
  paletteLabel: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.7, marginBottom: 10 },
  palette: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 24 },
  swatch: { width: 36, height: 36, borderRadius: 18 },
  swatchActive: { borderWidth: 3, borderColor: COLORS.white, transform: [{ scale: 1.15 }] },
  saveBtn: { backgroundColor: COLORS.primary, borderRadius: 12, padding: 15, alignItems: 'center' },
  saveBtnText: { color: COLORS.white, fontWeight: '700', fontSize: 16 },
});
