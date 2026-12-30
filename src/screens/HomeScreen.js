import React, { useState, useCallback, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert, RefreshControl, ScrollView, Modal } from 'react-native';
import { COLORS } from '../theme';
import { getTrips, deleteTrip, getTripStats, reorderTrips, setTripFinished, getGlobalStats } from '../database/db';
import { formatPLN, formatDate } from '../utils/currency';
import Header from '../components/Header';
import SortableList from '../components/SortableList';
import WorldMap from '../components/WorldMap';

const parseCountries = (s) => (s ? s.split(',').filter(Boolean) : []);

export default function HomeScreen({ navigation }) {
  const [trips, setTrips] = useState([]);
  const [stats, setStats] = useState({});
  const [globalRows, setGlobalRows] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [showFinished, setShowFinished] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [yearFilter, setYearFilter] = useState('all');
  const [menuTrip, setMenuTrip] = useState(null);

  const loadData = useCallback(async () => {
    setRefreshing(true);
    const data = await getTrips();
    setTrips(data);
    const s = {};
    for (const t of data) { s[t.id] = await getTripStats(t.id); }
    setStats(s);
    setGlobalRows(await getGlobalStats());
    setRefreshing(false);
  }, []);

  useEffect(() => { loadData(); }, []);

  const active = trips.filter((t) => !t.finished);
  const finished = trips.filter((t) => t.finished);

  const handleReorder = async (newActive) => {
    setTrips([...newActive, ...finished]);
    await reorderTrips(newActive.map((t) => t.id));
  };

  const confirmDelete = (trip) => {
    Alert.alert('Usuń podróż', `Usunąć "${trip.name}"?\nWszystkie wydatki zostaną usunięte.`, [
      { text: 'Anuluj', style: 'cancel' },
      { text: 'Usuń', style: 'destructive', onPress: async () => { await deleteTrip(trip.id); loadData(); } },
    ]);
  };

  const menuAction = async (action) => {
    const trip = menuTrip;
    setMenuTrip(null);
    if (!trip) return;
    if (action === 'edit') navigation.navigate('AddTrip', { tripId: trip.id });
    if (action === 'finish') { await setTripFinished(trip.id, !trip.finished); loadData(); }
    if (action === 'delete') confirmDelete(trip);
  };

  const renderCard = (item, dp) => {
    const s = stats[item.id] || { count: 0, total: 0 };
    return (
      <TouchableOpacity
        style={[styles.card, dp && dp.isDragging && styles.cardDragging, item.finished ? styles.cardFinished : null]}
        onPress={() => navigation.navigate('Trip', { tripId: item.id, tripName: item.name })}
        onLongPress={dp ? dp.onLongPress : () => setMenuTrip(item)}
        delayLongPress={350}
        onPressOut={dp ? dp.onPressOut : undefined}
        activeOpacity={0.8}
      >
        <View style={styles.cardTop}>
          <Text style={styles.tripName} numberOfLines={1}>{item.name}</Text>
          <Text style={styles.tripTotal}>{formatPLN(s.total)}</Text>
          <TouchableOpacity onPress={() => setMenuTrip(item)} hitSlop={10} style={styles.menuBtn}>
            <Text style={styles.menuIcon}>⋯</Text>
          </TouchableOpacity>
        </View>
        {item.destination ? <Text style={styles.meta}>📍 {item.destination}</Text> : null}
        {item.start_date ? <Text style={styles.meta}>📅 {formatDate(item.start_date)}{item.end_date ? ` – ${formatDate(item.end_date)}` : ''}</Text> : null}
        <Text style={styles.count}>{s.count} wydatków</Text>
      </TouchableOpacity>
    );
  };

  // ── Statystyki ──
  const years = [...new Set(globalRows.map((r) => r.year))].sort().reverse();
  const yf = yearFilter === 'all' || years.includes(yearFilter) ? yearFilter : 'all';
  const shown = yf === 'all' ? globalRows : globalRows.filter((r) => r.year === yf);
  const totalShown = shown.reduce((s, r) => s + r.total, 0);
  const catAgg = {};
  shown.forEach((r) => {
    if (!catAgg[r.cat]) catAgg[r.cat] = { name: r.cat, color: r.color, total: 0 };
    catAgg[r.cat].total += r.total;
  });
  const cats = Object.values(catAgg).sort((a, b) => b.total - a.total);
  const yearAgg = {};
  globalRows.forEach((r) => { yearAgg[r.year] = (yearAgg[r.year] || 0) + r.total; });

  const visitedIds = [...new Set(finished.flatMap((t) => parseCountries(t.countries)))];
  const plannedIds = [...new Set(active.flatMap((t) => parseCountries(t.countries)))].filter((id) => !visitedIds.includes(id));

  return (
    <View style={styles.container}>
      <Header title="Moje Podróże" />
      <ScrollView
        contentContainerStyle={styles.list}
        scrollEnabled={!dragging}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadData} tintColor={COLORS.primary} enabled={!dragging} />}
      >
        {trips.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyIcon}>✈️</Text>
            <Text style={styles.emptyTitle}>Brak podróży</Text>
            <Text style={styles.emptyHint}>Naciśnij + aby dodać pierwszą podróż</Text>
          </View>
        ) : null}

        {active.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>Aktywne podróże</Text>
            <Text style={styles.sectionHint}>Przytrzymaj kafelek i przesuń, żeby zmienić kolejność</Text>
            <SortableList
              data={active}
              keyExtractor={(t) => String(t.id)}
              renderItem={renderCard}
              onReorder={handleReorder}
              onDragChange={setDragging}
            />
          </>
        )}

        {finished.length > 0 && (
          <>
            <TouchableOpacity style={styles.collapseBtn} onPress={() => setShowFinished((v) => !v)} activeOpacity={0.7}>
              <Text style={styles.collapseText}>{showFinished ? '▼' : '▶'}  Zakończone podróże ({finished.length})</Text>
            </TouchableOpacity>
            {showFinished && finished.map((t) => <View key={t.id}>{renderCard(t, null)}</View>)}
          </>
        )}

        {trips.length > 0 && (
          <>
            <TouchableOpacity style={[styles.collapseBtn, { marginTop: 20 }]} onPress={() => setShowStats((v) => !v)} activeOpacity={0.7}>
              <Text style={styles.collapseText}>{showStats ? '▼' : '▶'}  Statystyki wszystkich podróży</Text>
            </TouchableOpacity>
            {!showStats ? null : globalRows.length === 0 ? (
              <Text style={styles.sectionHint}>Brak wydatków do podsumowania</Text>
            ) : (
              <View style={styles.statsBox}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.yearChips}>
                  <TouchableOpacity style={[styles.chip, yf === 'all' && styles.chipActive]} onPress={() => setYearFilter('all')}>
                    <Text style={[styles.chipText, yf === 'all' && styles.chipTextActive]}>Wszystkie lata</Text>
                  </TouchableOpacity>
                  {years.map((y) => (
                    <TouchableOpacity key={y} style={[styles.chip, yf === y && styles.chipActive]} onPress={() => setYearFilter(y)}>
                      <Text style={[styles.chipText, yf === y && styles.chipTextActive]}>{y}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>

                <Text style={styles.statLabel}>Łączne koszty{yf === 'all' ? '' : ` w ${yf}`}</Text>
                <Text style={styles.statTotal}>{formatPLN(totalShown)}</Text>

                {yf === 'all' && years.length > 0 && (
                  <>
                    <Text style={styles.statLabel}>Według lat</Text>
                    {years.map((y) => (
                      <View key={y} style={styles.statRow}>
                        <Text style={styles.statName}>{y}</Text>
                        <Text style={styles.statValue}>{formatPLN(yearAgg[y])}</Text>
                      </View>
                    ))}
                  </>
                )}

                <Text style={styles.statLabel}>Według kategorii</Text>
                {cats.map((c) => (
                  <View key={c.name} style={styles.catRow}>
                    <View style={styles.catTop}>
                      <View style={[styles.catDot, { backgroundColor: c.color }]} />
                      <Text style={styles.statName}>{c.name}</Text>
                      <Text style={styles.statValue}>{formatPLN(c.total)}</Text>
                    </View>
                    <View style={styles.barBg}>
                      <View style={[styles.barFill, { backgroundColor: c.color, width: `${Math.max(2, (c.total / totalShown) * 100)}%` }]} />
                    </View>
                  </View>
                ))}
              </View>
            )}

            <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Mapa podróży</Text>
            {visitedIds.length === 0 && plannedIds.length === 0 ? (
              <Text style={styles.sectionHint}>Dodaj kraje w ustawieniach podróży (⚙️ w widoku podróży), a pojawią się tutaj.</Text>
            ) : null}
            <WorldMap visited={visitedIds} planned={plannedIds} />
          </>
        )}
      </ScrollView>

      <TouchableOpacity style={styles.fab} onPress={() => navigation.navigate('AddTrip')} activeOpacity={0.85}>
        <Text style={styles.fabIcon}>+</Text>
      </TouchableOpacity>

      <Modal visible={!!menuTrip} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setMenuTrip(null)}>
        <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={() => setMenuTrip(null)}>
          <View style={styles.menuSheet} onStartShouldSetResponder={() => true}>
            <Text style={styles.menuTitle} numberOfLines={1}>{menuTrip ? menuTrip.name : ''}</Text>
            <TouchableOpacity style={styles.menuItem} onPress={() => menuAction('edit')}><Text style={styles.menuItemText}>✏️  Edytuj podróż</Text></TouchableOpacity>
            <TouchableOpacity style={styles.menuItem} onPress={() => menuAction('finish')}>
              <Text style={styles.menuItemText}>{menuTrip && menuTrip.finished ? '↩️  Przywróć do aktywnych' : '✅  Oznacz jako zakończoną'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.menuItem} onPress={() => menuAction('delete')}><Text style={[styles.menuItemText, { color: COLORS.error }]}>🗑️  Usuń podróż</Text></TouchableOpacity>
            <TouchableOpacity style={[styles.menuItem, { borderBottomWidth: 0 }]} onPress={() => setMenuTrip(null)}><Text style={[styles.menuItemText, { color: COLORS.textSecondary }]}>Anuluj</Text></TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  list: { padding: 16, paddingBottom: 100 },
  sectionTitle: { fontSize: 12, fontWeight: '700', color: COLORS.textSecondary, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 6 },
  sectionHint: { fontSize: 12, color: COLORS.textSecondary, marginBottom: 12 },
  card: { backgroundColor: COLORS.surface, borderRadius: 14, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: COLORS.border },
  cardDragging: { borderColor: COLORS.primary },
  cardFinished: { opacity: 0.8 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8 },
  tripName: { flex: 1, fontSize: 18, fontWeight: '700', color: COLORS.text, marginRight: 8 },
  tripTotal: { fontSize: 18, fontWeight: '700', color: COLORS.primary },
  menuBtn: { marginLeft: 10, paddingHorizontal: 4 },
  menuIcon: { color: COLORS.textSecondary, fontSize: 22, lineHeight: 22, fontWeight: '700' },
  meta: { fontSize: 13, color: COLORS.textSecondary, marginBottom: 3 },
  count: { fontSize: 12, color: COLORS.textSecondary, marginTop: 4 },
  collapseBtn: { backgroundColor: COLORS.surface, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, padding: 14, marginTop: 8, marginBottom: 12 },
  collapseText: { color: COLORS.text, fontSize: 15, fontWeight: '600' },
  empty: { alignItems: 'center', marginTop: 60, marginBottom: 20 },
  emptyIcon: { fontSize: 64, marginBottom: 16 },
  emptyTitle: { fontSize: 20, color: COLORS.text, fontWeight: '700' },
  emptyHint: { fontSize: 14, color: COLORS.textSecondary, marginTop: 8, textAlign: 'center' },
  statsBox: { backgroundColor: COLORS.surface, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 16 },
  yearChips: { gap: 8, paddingBottom: 12 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, backgroundColor: COLORS.surfaceVariant, borderWidth: 1, borderColor: COLORS.border },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipText: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '500' },
  chipTextActive: { color: COLORS.white },
  statLabel: { fontSize: 11, fontWeight: '700', color: COLORS.textSecondary, textTransform: 'uppercase', letterSpacing: 0.8, marginTop: 14, marginBottom: 6 },
  statTotal: { fontSize: 32, fontWeight: '800', color: COLORS.primary },
  statRow: { flexDirection: 'row', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  statName: { flex: 1, color: COLORS.text, fontSize: 14 },
  statValue: { color: COLORS.text, fontSize: 14, fontWeight: '700' },
  catRow: { marginBottom: 10 },
  catTop: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  catDot: { width: 10, height: 10, borderRadius: 5, marginRight: 8 },
  barBg: { height: 6, borderRadius: 3, backgroundColor: COLORS.surfaceVariant, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3 },
  fab: { position: 'absolute', right: 20, bottom: 28, width: 58, height: 58, borderRadius: 29, backgroundColor: COLORS.primary, alignItems: 'center', justifyContent: 'center', elevation: 8 },
  fabIcon: { color: COLORS.white, fontSize: 32, lineHeight: 36 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', padding: 24 },
  menuSheet: { backgroundColor: COLORS.surface, borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, overflow: 'hidden' },
  menuTitle: { color: COLORS.textSecondary, fontSize: 13, textAlign: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  menuItem: { paddingVertical: 16, paddingHorizontal: 20, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  menuItemText: { color: COLORS.text, fontSize: 16 },
});
