import React, { useRef, useState } from 'react';
import { View, Animated, PanResponder } from 'react-native';
import { computeTargetIndex, computeShift } from '../utils/reorder';

// Lista z przeciąganiem: przytrzymaj kafelek (long-press), przesuń i puść.
// renderItem(item, { onLongPress, onPressOut, isDragging }) — te funkcje podpinasz pod kafelek.
export default function SortableList({ data, keyExtractor, renderItem, onReorder, onDragChange }) {
  const [dragId, setDragId] = useState(null);
  const [hover, setHover] = useState(-1);
  const layouts = useRef({});
  const snap = useRef([]);
  const drag = useRef({ id: null, granted: false, index: -1, hover: -1 });
  const dragY = useRef(new Animated.Value(0)).current;

  const latest = useRef({});
  latest.current = { data, keyExtractor, onReorder, onDragChange };

  const startDrag = (id) => {
    const { data: list, keyExtractor: kx, onDragChange: odc } = latest.current;
    const s = list.map((it) => {
      const k = kx(it);
      const l = layouts.current[k] || { y: 0, h: 0 };
      return { id: k, y: l.y, h: l.h };
    });
    const index = s.findIndex((x) => x.id === id);
    if (index < 0) return;
    snap.current = s;
    drag.current = { id, granted: false, index, hover: index };
    dragY.setValue(0);
    setDragId(id);
    setHover(index);
    if (odc) odc(true);
  };

  const finish = (commit) => {
    const d = drag.current;
    if (d.id === null) return;
    const from = d.index;
    const to = d.hover;
    drag.current = { id: null, granted: false, index: -1, hover: -1 };
    setDragId(null);
    setHover(-1);
    dragY.setValue(0);
    const { data: list, onReorder: or, onDragChange: odc } = latest.current;
    if (odc) odc(false);
    if (commit && from !== to && or) {
      const next = [...list];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      or(next);
    }
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponderCapture: () => drag.current.id !== null,
      onMoveShouldSetPanResponder: () => drag.current.id !== null,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => { drag.current.granted = true; },
      onPanResponderMove: (e, g) => {
        const d = drag.current;
        if (d.id === null) return;
        dragY.setValue(g.dy);
        const h = computeTargetIndex(snap.current, d.index, g.dy);
        if (h !== d.hover) { d.hover = h; setHover(h); }
      },
      onPanResponderRelease: () => finishRef.current(true),
      onPanResponderTerminate: () => finishRef.current(false),
    })
  ).current;

  // Puszczenie palca po długim naciśnięciu, bez ruchu = anulowanie
  const handlePressOut = () => {
    setTimeout(() => {
      const d = drag.current;
      if (d.id !== null && !d.granted) finishRef.current(false);
    }, 80);
  };

  const dragHeight = drag.current.index >= 0 && snap.current[drag.current.index] ? snap.current[drag.current.index].h : 0;

  return (
    <View {...pan.panHandlers}>
      {data.map((item, index) => {
        const key = keyExtractor(item);
        const isDragging = key === dragId;
        const shift = dragId !== null && !isDragging ? computeShift(index, drag.current.index, hover, dragHeight) : 0;
        const style = isDragging
          ? { zIndex: 20, elevation: 12, opacity: 0.95, transform: [{ translateY: dragY }] }
          : { transform: [{ translateY: shift }] };
        return (
          <Animated.View
            key={key}
            style={style}
            onLayout={(e) => { layouts.current[key] = { y: e.nativeEvent.layout.y, h: e.nativeEvent.layout.height }; }}
          >
            {renderItem(item, { onLongPress: () => startDrag(key), onPressOut: handlePressOut, isDragging })}
          </Animated.View>
        );
      })}
    </View>
  );
}
