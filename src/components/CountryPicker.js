import React, { useState, useMemo } from 'react';
import { Modal, View, Text, TextInput, FlatList, TouchableOpacity, StyleSheet, StatusBar } from 'react-native';
import { COLORS } from '../theme';
import { COUNTRIES } from '../data/countries';

export default function CountryPicker({ visible, selected, onChange, onClose }) {
  const [query, setQuery] = useState('');
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? COUNTRIES.filter((c) => c[1].toLowerCase().includes(q)) : COUNTRIES;
  }, [query]);

  const toggle = (id) => {
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.container, { paddingTop: (StatusBar.currentHeight || 28) + 8 }]}>
        <View style={styles.top}>
          <Text style={styles.title}>Odwiedzone kraje ({selected.length})</Text>
          <TouchableOpacity onPress={onClose} hitSlop={12}>
            <Text style={styles.done}>Gotowe</Text>
          </TouchableOpacity>
        </View>
        <TextInput
          style={styles.search}
          placeholder="Szukaj kraju..."
          placeholderTextColor={COLORS.textSecondary}
          value={query}
          onChangeText={setQuery}
        />
        <FlatList
          data={list}
          keyExtractor={(c) => c[0]}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={30}
          renderItem={({ item }) => {
            const on = selected.includes(item[0]);
            return (
              <TouchableOpacity style={[styles.row, on && styles.rowOn]} onPress={() => toggle(item[0])} activeOpacity={0.7}>
                <Text style={[styles.rowText, on && styles.rowTextOn]}>{item[1]}</Text>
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
  title: { color: COLORS.text, fontSize: 18, fontWeight: '700' },
  done: { color: COLORS.primary, fontSize: 16, fontWeight: '700' },
  search: { backgroundColor: COLORS.surfaceVariant, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, color: COLORS.text, fontSize: 15, marginHorizontal: 16, marginBottom: 8, paddingHorizontal: 14, paddingVertical: 12 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 20, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  rowOn: { backgroundColor: COLORS.surfaceVariant },
  rowText: { flex: 1, color: COLORS.text, fontSize: 16 },
  rowTextOn: { color: COLORS.primary, fontWeight: '700' },
  check: { color: COLORS.primary, fontSize: 18 },
});
