import React from 'react';
import { View, Image, Text, StyleSheet, useWindowDimensions } from 'react-native';
import { COLORS } from '../theme';
import { COUNTRY_BY_ID } from '../data/countries';

// Mapa (assets/worldmap.png) obejmuje szerokości od 84° do -58°, cały zakres długości
const LAT_TOP = 84;
const LAT_BOTTOM = -58;

export default function WorldMap({ visited = [], planned = [] }) {
  const { width: screenW } = useWindowDimensions();
  const w = Math.max(200, screenW - 32);
  const h = (w * (LAT_TOP - LAT_BOTTOM)) / 360;

  const renderPins = (ids, color, prefix) =>
    ids.map((id) => {
      const c = COUNTRY_BY_ID[id];
      if (!c) return null;
      const x = ((c.lon + 180) / 360) * w;
      const y = ((LAT_TOP - c.lat) / (LAT_TOP - LAT_BOTTOM)) * h;
      return <View key={prefix + id} style={[styles.pin, { left: x - 6, top: y - 6, backgroundColor: color }]} />;
    });

  const names = (ids) => ids.map((id) => (COUNTRY_BY_ID[id] ? COUNTRY_BY_ID[id].name : null)).filter(Boolean).join(', ');

  return (
    <View>
      <View style={[styles.mapBox, { width: w, height: h }]}>
        <Image source={require('../../assets/worldmap.png')} style={{ width: w, height: h }} resizeMode="stretch" />
        {renderPins(planned, COLORS.secondary, 'p')}
        {renderPins(visited, COLORS.primary, 'v')}
      </View>
      <View style={styles.legend}>
        <View style={[styles.legendDot, { backgroundColor: COLORS.primary }]} />
        <Text style={styles.legendText}>Odwiedzone ({visited.length})</Text>
        <View style={[styles.legendDot, { backgroundColor: COLORS.secondary, marginLeft: 16 }]} />
        <Text style={styles.legendText}>Aktywne podróże ({planned.length})</Text>
      </View>
      {visited.length > 0 && <Text style={styles.names}>{names(visited)}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  mapBox: { backgroundColor: COLORS.card, borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: COLORS.border },
  pin: { position: 'absolute', width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: COLORS.white },
  legend: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
  legendDot: { width: 10, height: 10, borderRadius: 5, marginRight: 6 },
  legendText: { color: COLORS.textSecondary, fontSize: 12 },
  names: { color: COLORS.textSecondary, fontSize: 12, marginTop: 8, lineHeight: 18 },
});
