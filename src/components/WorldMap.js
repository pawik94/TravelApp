import React, { useState, useRef, useEffect } from 'react';
import { View, Image, Text, StyleSheet, Modal, TouchableOpacity, PanResponder, useWindowDimensions, StatusBar } from 'react-native';
import { COLORS } from '../theme';
import { COUNTRY_BY_ID } from '../data/countries';
import { MAP_W, MAP_H, OVERLAYS } from '../data/mapImages';

const VISITED_COLOR = COLORS.primary;
const PLANNED_COLOR = COLORS.secondary;
const RATIO = MAP_H / MAP_W;
const MAX_SCALE = 8;

// Mapa świata z podświetlonymi krajami / regionami (nakładki PNG barwione na kolor)
export function MapCanvas({ visited = [], planned = [], width }) {
  const k = width / MAP_W;
  const height = MAP_H * k;
  const layer = (ids, color, prefix) =>
    ids.map((id) => {
      const o = OVERLAYS[id];
      if (!o) return null;
      return (
        <Image
          key={prefix + id}
          source={o.src}
          style={{ position: 'absolute', left: o.x * k, top: o.y * k, width: o.w * k, height: o.h * k, tintColor: color }}
          fadeDuration={0}
        />
      );
    });
  return (
    <View style={{ width, height }}>
      <Image source={require('../../assets/worldmap.png')} style={{ width, height }} resizeMode="stretch" fadeDuration={0} />
      {layer(planned, PLANNED_COLOR, 'p')}
      {layer(visited, VISITED_COLOR, 'v')}
    </View>
  );
}

// Liczymy kraje (region = jego kraj), żeby 5 stanów USA nie wyglądało jak 5 krajów
const countCountries = (ids) => new Set(ids.map((id) => (COUNTRY_BY_ID[id] && COUNTRY_BY_ID[id].parent) || id)).size;

const Legend = ({ visited, planned }) => (
  <View style={styles.legend}>
    <View style={[styles.legendDot, { backgroundColor: VISITED_COLOR }]} />
    <Text style={styles.legendText}>Odwiedzone kraje ({countCountries(visited)})</Text>
    <View style={[styles.legendDot, { backgroundColor: PLANNED_COLOR, marginLeft: 16 }]} />
    <Text style={styles.legendText}>Aktywne podróże ({countCountries(planned)})</Text>
  </View>
);

// Pełnoekranowa mapa: powiększanie dwoma palcami, przesuwanie, przyciski +/−, obraca się razem z telefonem
function ZoomableMap({ visited, planned, onClose }) {
  const { width: W, height: H } = useWindowDimensions();
  const baseW = Math.min(W, H / RATIO);
  const baseH = baseW * RATIO;

  const [t, setT] = useState({ s: 1, x: 0, y: 0 });
  const tRef = useRef(t);
  tRef.current = t;
  const dims = useRef({ W, H, baseW, baseH });
  dims.current = { W, H, baseW, baseH };
  const g = useRef({ n: 0, x: 0, y: 0, dist: 0 });

  // po obrocie ekranu wracamy do widoku całości
  useEffect(() => { setT({ s: 1, x: 0, y: 0 }); }, [W, H]);

  const clamp = (s, x, y) => {
    const d = dims.current;
    const sc = Math.min(MAX_SCALE, Math.max(1, s));
    const mx = Math.max(0, (sc * d.baseW - d.W) / 2) + 40;
    const my = Math.max(0, (sc * d.baseH - d.H) / 2) + 40;
    return { s: sc, x: Math.min(mx, Math.max(-mx, x)), y: Math.min(my, Math.max(-my, y)) };
  };

  // zoom wokół punktu ekranu (mx, my); dx/dy = dodatkowe przesunięcie
  const zoomAt = (factor, mx, my, dx = 0, dy = 0) => {
    const cur = tRef.current;
    const d = dims.current;
    const cx = d.W / 2, cy = d.H / 2;
    const ns = Math.min(MAX_SCALE, Math.max(1, cur.s * factor));
    const f = ns / cur.s;
    const nx = (mx + dx - cx) - f * (mx - cx - cur.x);
    const ny = (my + dy - cy) - f * (my - cy - cur.y);
    setT(clamp(ns, nx, ny));
  };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const ts = e.nativeEvent.touches;
        g.current = { n: ts.length, x: ts[0] ? ts[0].pageX : 0, y: ts[0] ? ts[0].pageY : 0, dist: 0 };
      },
      onPanResponderMove: (e) => {
        const ts = e.nativeEvent.touches;
        const st = g.current;
        if (ts.length >= 2) {
          const a = ts[0], b = ts[1];
          const mx = (a.pageX + b.pageX) / 2, my = (a.pageY + b.pageY) / 2;
          const dist = Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
          if (st.n === 2 && st.dist > 0) zoomAt(dist / st.dist, st.x, st.y, mx - st.x, my - st.y);
          g.current = { n: 2, x: mx, y: my, dist };
        } else if (ts.length === 1) {
          const a = ts[0];
          if (st.n === 1) {
            const cur = tRef.current;
            setT(clamp(cur.s, cur.x + (a.pageX - st.x), cur.y + (a.pageY - st.y)));
          }
          g.current = { n: 1, x: a.pageX, y: a.pageY, dist: 0 };
        }
      },
      onPanResponderRelease: () => { g.current = { n: 0, x: 0, y: 0, dist: 0 }; },
    })
  ).current;

  return (
    <View style={styles.full} {...pan.panHandlers}>
      <View style={{ position: 'absolute', left: (W - baseW) / 2, top: (H - baseH) / 2, width: baseW, height: baseH, transform: [{ translateX: t.x }, { translateY: t.y }, { scale: t.s }] }}>
        <MapCanvas visited={visited} planned={planned} width={baseW} />
      </View>

      <View style={styles.legendFull}>
        <Legend visited={visited} planned={planned} />
      </View>

      <TouchableOpacity style={styles.closeBtn} onPress={onClose} hitSlop={12}>
        <Text style={styles.closeText}>✕</Text>
      </TouchableOpacity>

      <View style={styles.zoomBtns}>
        <TouchableOpacity style={styles.zoomBtn} onPress={() => zoomAt(1.6, W / 2, H / 2)}><Text style={styles.zoomText}>+</Text></TouchableOpacity>
        <TouchableOpacity style={styles.zoomBtn} onPress={() => zoomAt(1 / 1.6, W / 2, H / 2)}><Text style={styles.zoomText}>−</Text></TouchableOpacity>
        <TouchableOpacity style={styles.zoomBtn} onPress={() => setT({ s: 1, x: 0, y: 0 })}><Text style={styles.zoomText}>⟲</Text></TouchableOpacity>
      </View>
    </View>
  );
}

// Podgląd na ekranie głównym; dotknięcie otwiera pełnoekranową mapę
export default function WorldMap({ visited = [], planned = [] }) {
  const { width: screenW } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const w = Math.max(200, screenW - 32);
  const names = visited.map((id) => (COUNTRY_BY_ID[id] ? COUNTRY_BY_ID[id].name : null)).filter(Boolean).join(', ');

  return (
    <View>
      <TouchableOpacity activeOpacity={0.9} onPress={() => setOpen(true)} style={styles.mapBox}>
        <MapCanvas visited={visited} planned={planned} width={w - 2} />
      </TouchableOpacity>
      <Text style={styles.zoomHint}>Dotknij mapy, aby powiększyć (obróć telefon, żeby zobaczyć ją większą)</Text>
      <Legend visited={visited} planned={planned} />
      {visited.length > 0 && <Text style={styles.names}>{names}</Text>}

      <Modal visible={open} animationType="fade" statusBarTranslucent onRequestClose={() => setOpen(false)}>
        <StatusBar hidden={false} />
        <ZoomableMap visited={visited} planned={planned} onClose={() => setOpen(false)} />
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  mapBox: { backgroundColor: COLORS.card, borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: COLORS.border, alignSelf: 'center' },
  zoomHint: { color: COLORS.textSecondary, fontSize: 11, marginTop: 6 },
  legend: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
  legendDot: { width: 10, height: 10, borderRadius: 5, marginRight: 6 },
  legendText: { color: COLORS.textSecondary, fontSize: 12 },
  names: { color: COLORS.textSecondary, fontSize: 12, marginTop: 8, lineHeight: 18 },
  full: { flex: 1, backgroundColor: COLORS.background, overflow: 'hidden' },
  legendFull: { position: 'absolute', left: 16, bottom: 18 },
  closeBtn: { position: 'absolute', top: (StatusBar.currentHeight || 28) + 8, right: 16, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.6)', borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center' },
  closeText: { color: COLORS.text, fontSize: 18 },
  zoomBtns: { position: 'absolute', right: 16, bottom: 18, gap: 8 },
  zoomBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.6)', borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center' },
  zoomText: { color: COLORS.text, fontSize: 22, lineHeight: 26 },
});
