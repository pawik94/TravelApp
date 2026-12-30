import React, { useState, useMemo } from 'react';
import { Modal, View, Text, TextInput, FlatList, TouchableOpacity, StyleSheet, StatusBar } from 'react-native';
import { COLORS } from '../theme';
import { COUNTRIES, REGIONS, REGIONS_BY_PARENT, COUNTRY_BY_ID } from '../data/countries';

// Lista krajów; kraje z regionami (USA, Kanada, Rosja...) mają przycisk "Regiony ›" do wyboru stanów / prowincji.
export default function CountryPicker({ visible, selected, onChange, onClose }) {
  const [query, setQuery] = useState('');
  const [drill, setDrill] = useState(null); // id kraju, którego regiony przeglądamy

  const q = query.trim().toLowerCase();
  const list = useMemo(() => {
    if (drill) return (REGIONS_BY_PARENT[drill] || []).map((r) => ({ id: r[0], name: r[5], full: r[1], isRegion: true }));
    if (q) {
      const c = COUNTRIES.filter((x) => x[1].toLowerCase().includes(q)).map((x) => ({ id: x[0], name: x[1], hasRegions: !!REGIONS_BY_PARENT[x[0]] }));
      const r = REGIONS.filter((x) => x[1].toLowerCase().includes(q)).map((x) => ({ id: x[0], name: x[1], isRegion: true }));
      return [...c, ...r];
    }
    return COUNTRIES.map((x) => ({ id: x[0], name: x[1], hasRegions: !!REGIONS_BY_PARENT[x[0]] }));
  }, [q, drill]);

  const toggle = (id) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const close = () => { setDrill(null); setQuery(''); onClose(); };
  const parent = drill ? COUNTRY_BY_ID[drill] : null;
  const regionCount = drill ? (REGIONS_BY_PARENT[drill] || []).filter((r) => selected.includes(r[0])).length : 0;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={drill ? () => setDrill(null) : close} statusBarTranslucent>
      <View style={[styles.container, { paddingTop: (StatusBar.currentHeight || 28) + 8 }]}>
        <View style={styles.top}>
          {drill ? (
            <TouchableOpacity onPress={() => setDrill(null)} hitSlop={12}><Text style={styles.back}>‹ Kraje</Text></TouchableOpacity>
          ) : <View style={{ width: 60 }} />}
          <Text style={styles.title} numberOfLines={1}>
            {drill ? `${parent.name.replace(' (USA)', '')} — regiony (${regionCount})` : `Odwiedzone kraje (${selected.filter((id) => COUNTRY_BY_ID[id] && !COUNTRY_BY_ID[id].parent).length})`}
          </Text>
          <TouchableOpacity onPress={close} hitSlop={12}><Text style={styles.done}>Gotowe</Text></TouchableOpacity>
        </View>
        {!drill && (
          <TextInput style={styles.search} placeholder="Szukaj kraju lub regionu (np. Teksas)..." placeholderTextColor={COLORS.textSecondary} value={query} onChangeText={setQuery} />
        )}
        {drill && <Text style={styles.hint}>Zaznacz tylko te regiony, które odwiedziłeś — zostaną podświetlone na mapie.</Text>}
        <FlatList
          data={list}
          keyExtractor={(c) => c.id}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={30}
          renderItem={({ item }) => {
            const on = selected.includes(item.id);
            return (
              <TouchableOpacity style={[styles.row, on && styles.rowOn]} onPress={() => toggle(item.id)} activeOpacity={0.7}>
                <Text style={[styles.rowText, on && styles.rowTextOn]}>{item.name}</Text>
                {item.hasRegions && !q ? (
                  <TouchableOpacity style={styles.regBtn} onPress={() => { setDrill(item.id); setQuery(''); }} hitSlop={6}>
                    <Text style={styles.regBtnText}>Regiony ›</Text>
                  </TouchableOpacity>
                ) : null}
                {on && <Text style={styles.check}>✓</Text>}
              </TouchableOpacity>
            );
          }}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 12 },
  title: { flex: 1, color: COLORS.text, fontSize: 17, fontWeight: '700', textAlign: 'center', marginHorizontal: 8 },
  back: { color: COLORS.primary, fontSize: 16, width: 60 },
  done: { color: COLORS.primary, fontSize: 16, fontWeight: '700' },
  hint: { color: COLORS.textSecondary, fontSize: 12, paddingHorizontal: 16, paddingBottom: 8 },
  search: { backgroundColor: COLORS.surfaceVariant, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, color: COLORS.text, fontSize: 15, marginHorizontal: 16, marginBottom: 8, paddingHorizontal: 14, paddingVertical: 12 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 20, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  rowOn: { backgroundColor: COLORS.surfaceVariant },
  rowText: { flex: 1, color: COLORS.text, fontSize: 16 },
  rowTextOn: { color: COLORS.primary, fontWeight: '700' },
  regBtn: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 14, borderWidth: 1, borderColor: COLORS.primary, marginRight: 10 },
  regBtnText: { color: COLORS.primary, fontSize: 12, fontWeight: '600' },
  check: { color: COLORS.primary, fontSize: 18 },
});
