/**
 * Racha de actividad en chats, estilo GitHub contributions: grilla de
 * semanas (columnas) × días de la semana (filas) de los últimos ~30 días,
 * casi negra en reposo y con intensidad de amarillo según cuántos
 * mensajes mandó ese día. La grilla siempre ocupa todo el ancho
 * disponible (las celdas se calculan a partir del ancho medido).
 */
import React, { useMemo, useState } from 'react';
import { LayoutChangeEvent, Pressable, Text, View } from 'react-native';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';

import { fonts, palette, softUI } from '@/theme';
import { dayKey, useChatActivity } from '@/features/community/useChatActivity';

const DAY_MS = 86400000;
const RANGE_DAYS = 30; // rango de datos pedido: últimos 30 días
const GAP = 3;
const LABEL_W = 16;
const WEEKDAY_LABELS = ['D', 'L', 'M', 'X', 'J', 'V', 'S']; // domingo..sábado (getDay())

function intensityColor(count: number): string {
  if (count <= 0) return softUI.heatmapInactive;
  if (count <= 2) return `${palette.sol}55`;
  if (count <= 5) return `${palette.sol}88`;
  if (count <= 10) return `${palette.sol}BB`;
  return palette.sol;
}

function startOfWeekSunday(d: Date): Date {
  const out = new Date(d);
  out.setDate(out.getDate() - out.getDay());
  out.setHours(0, 0, 0, 0);
  return out;
}

export function ActivityHeatmap({ userId }: { userId: string }) {
  const today = useMemo(() => {
    const t = new Date();
    t.setHours(0, 0, 0, 0);
    return t;
  }, []);

  // Alinea a semanas completas (domingo→sábado) que cubran los últimos 30 días.
  const gridStart = useMemo(
    () => startOfWeekSunday(new Date(today.getTime() - (RANGE_DAYS - 1) * DAY_MS)),
    [today]
  );
  const totalDays = Math.round((today.getTime() - gridStart.getTime()) / DAY_MS) + 1;
  const weeks = Math.ceil(totalDays / 7);

  const { counts, streak, isLoading, isError } = useChatActivity(userId, totalDays);
  const [selected, setSelected] = useState<{ date: Date; count: number } | null>(null);
  const [width, setWidth] = useState(0);

  const columns = useMemo(() => {
    const cols: { date: Date; key: string; count: number }[][] = [];
    for (let w = 0; w < weeks; w++) {
      const col: { date: Date; key: string; count: number }[] = [];
      for (let d = 0; d < 7; d++) {
        const date = new Date(gridStart.getTime() + (w * 7 + d) * DAY_MS);
        const key = dayKey(date);
        col.push({ date, key, count: date > today ? -1 : (counts?.get(key) ?? 0) });
      }
      cols.push(col);
    }
    return cols;
  }, [gridStart, weeks, counts, today]);

  const weekMessages = useMemo(() => {
    let sum = 0;
    for (let i = 0; i < 7; i++) {
      const date = new Date(today.getTime() - i * DAY_MS);
      sum += counts?.get(dayKey(date)) ?? 0;
    }
    return sum;
  }, [counts, today]);

  if (isError) {
    return (
      <Text style={{ fontFamily: fonts.body, fontSize: 12, color: softUI.textSecondary }}>
        No pudimos cargar tu racha de actividad.
      </Text>
    );
  }
  if (isLoading || !counts) {
    return <View style={{ height: 68 }} />;
  }

  const cellSize = width > 0 ? Math.max(6, (width - LABEL_W - (weeks - 1) * GAP) / weeks - GAP) : 0;
  const info = selected ?? { date: today, count: counts.get(dayKey(today)) ?? 0 };
  const isToday = dayKey(info.date) === dayKey(today);

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' }}>
        <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 13.5, color: softUI.textPrimary }}>
          {weekMessages} mensaje{weekMessages !== 1 ? 's' : ''} esta semana
        </Text>
        {streak > 0 ? (
          <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 12.5, color: palette.sol }}>
            {`  ·  🔥 racha de ${streak} día${streak !== 1 ? 's' : ''}`}
          </Text>
        ) : null}
      </View>

      <View style={{ width: '100%', flexDirection: 'row', gap: GAP }} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
        <View style={{ width: LABEL_W, justifyContent: 'space-between', paddingVertical: 1 }}>
          {cellSize > 0
            ? WEEKDAY_LABELS.map((l, i) => (
                <Text
                  key={i}
                  style={{ fontFamily: fonts.pixel, fontSize: 7, color: softUI.textSecondary, height: cellSize, lineHeight: cellSize }}
                >
                  {i % 2 === 1 ? l : ''}
                </Text>
              ))
            : null}
        </View>

        {cellSize > 0 ? (
          <View style={{ flexDirection: 'row', gap: GAP, flex: 1, justifyContent: 'space-between' }}>
            {columns.map((col, w) => (
              <View key={w} style={{ gap: GAP }}>
                {col.map((cell) => {
                  if (cell.count < 0) {
                    return <View key={cell.key} style={{ width: cellSize, height: cellSize }} />;
                  }
                  const isCurrentDay = cell.key === dayKey(today);
                  return (
                    <Pressable
                      key={cell.key}
                      accessibilityRole="button"
                      accessibilityLabel={`${format(cell.date, "d 'de' MMMM", { locale: es })}: ${cell.count} mensaje${cell.count !== 1 ? 's' : ''}`}
                      onPress={() => setSelected({ date: cell.date, count: cell.count })}
                      style={{
                        width: cellSize,
                        height: cellSize,
                        borderRadius: 4,
                        backgroundColor: intensityColor(cell.count),
                        borderWidth: isCurrentDay ? 1.5 : 0,
                        borderColor: palette.sol,
                        shadowColor: isCurrentDay ? palette.sol : 'transparent',
                        shadowOpacity: isCurrentDay ? 0.9 : 0,
                        shadowRadius: 3,
                        shadowOffset: { width: 0, height: 0 },
                      }}
                    />
                  );
                })}
              </View>
            ))}
          </View>
        ) : null}
      </View>

      <Text style={{ fontFamily: fonts.body, fontSize: 12, color: softUI.textSecondary }}>
        {isToday ? 'Hoy' : format(info.date, "d 'de' MMMM", { locale: es })}
        {' · '}
        {info.count} mensaje{info.count !== 1 ? 's' : ''}
      </Text>
    </View>
  );
}
