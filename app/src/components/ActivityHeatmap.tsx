/**
 * Racha de actividad en chats: grilla de semanas (columnas) × días de la
 * semana (filas) del último año, con la paleta e íconos idénticos al
 * gráfico de contribuciones de GitHub (labels de mes arriba, labels de día
 * a la izquierda, escala de verdes y leyenda "Menos…Más"). Scrollea
 * horizontal y arranca mostrando el extremo más reciente (hoy).
 */
import React, { useMemo, useRef, useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';

import { fonts, softUI } from '@/theme';
import { dayKey, useChatActivity } from '@/features/community/useChatActivity';

const DAY_MS = 86400000;
const RANGE_DAYS = 365;
const CELL = 11;
const GAP = 3;
const LABEL_W = 20;
const WEEKDAY_LABELS = ['', 'Lun', '', 'Mié', '', 'Vie', '']; // domingo..sábado (getDay())
const MONTH_LABELS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function levelColor(count: number): string {
  const levels = softUI.heatmapLevels;
  const i = count <= 0 ? 0 : count <= 2 ? 1 : count <= 5 ? 2 : count <= 10 ? 3 : 4;
  return levels[i] ?? levels[0]!;
}

function startOfWeekSunday(d: Date): Date {
  const out = new Date(d);
  out.setDate(out.getDate() - out.getDay());
  out.setHours(0, 0, 0, 0);
  return out;
}

/**
 * Días que cubre la grilla (semanas completas del último año). Exportado para
 * que otros (stats del perfil) pidan el mismo rango y compartan la query.
 */
export function activityRangeDays(): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const gridStart = startOfWeekSunday(new Date(today.getTime() - (RANGE_DAYS - 1) * DAY_MS));
  return Math.round((today.getTime() - gridStart.getTime()) / DAY_MS) + 1;
}

export function ActivityHeatmap({ userId }: { userId: string }) {
  const scrollRef = useRef<ScrollView>(null);

  const today = useMemo(() => {
    const t = new Date();
    t.setHours(0, 0, 0, 0);
    return t;
  }, []);

  // Alinea a semanas completas (domingo→sábado) que cubran el último año.
  const gridStart = useMemo(
    () => startOfWeekSunday(new Date(today.getTime() - (RANGE_DAYS - 1) * DAY_MS)),
    [today]
  );
  const totalDays = Math.round((today.getTime() - gridStart.getTime()) / DAY_MS) + 1;
  const weeks = Math.ceil(totalDays / 7);

  const { counts, streak, isLoading, isError } = useChatActivity(userId, totalDays);
  const [selected, setSelected] = useState<{ date: Date; count: number } | null>(null);

  interface Cell { date: Date; key: string; count: number }
  interface Column { cells: Cell[]; monthLabel: string | null }

  const columns = useMemo(() => {
    const cols: Column[] = [];
    let lastMonth = -1;
    for (let w = 0; w < weeks; w++) {
      const cells: Cell[] = [];
      let monthLabel: string | null = null;
      for (let d = 0; d < 7; d++) {
        const date = new Date(gridStart.getTime() + (w * 7 + d) * DAY_MS);
        const key = dayKey(date);
        cells.push({ date, key, count: date > today ? -1 : (counts?.get(key) ?? 0) });
        if (d === 0 && date.getMonth() !== lastMonth) {
          monthLabel = MONTH_LABELS[date.getMonth()] ?? null;
          lastMonth = date.getMonth();
        }
      }
      cols.push({ cells, monthLabel });
    }
    return cols;
  }, [gridStart, weeks, counts, today]);

  const totalCount = useMemo(() => {
    let sum = 0;
    counts?.forEach((c) => { sum += c; });
    return sum;
  }, [counts]);

  if (isError) {
    return (
      <Text style={{ fontFamily: fonts.body, fontSize: 12, color: softUI.textSecondary }}>
        No pudimos cargar tu racha de actividad.
      </Text>
    );
  }
  if (isLoading || !counts) {
    return <View style={{ height: 130 }} />;
  }

  const gridWidth = weeks * CELL + (weeks - 1) * GAP;
  const info = selected ?? { date: today, count: counts.get(dayKey(today)) ?? 0 };
  const isToday = dayKey(info.date) === dayKey(today);

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' }}>
        <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 13.5, color: softUI.textPrimary }}>
          {totalCount} mensaje{totalCount !== 1 ? 's' : ''} en el último año
        </Text>
        {streak > 0 ? (
          <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 12.5, color: softUI.heatmapLevels[4] ?? softUI.accent }}>
            {`  ·  🔥 racha de ${streak} día${streak !== 1 ? 's' : ''}`}
          </Text>
        ) : null}
      </View>

      <View style={{ flexDirection: 'row' }}>
        <View style={{ width: LABEL_W, paddingTop: 16, gap: GAP }}>
          {WEEKDAY_LABELS.map((l, i) => (
            <Text
              key={i}
              style={{ fontFamily: fonts.body, fontSize: 9, color: softUI.textSecondary, height: CELL, lineHeight: CELL }}
            >
              {l}
            </Text>
          ))}
        </View>

        <ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
        >
          <View style={{ width: gridWidth }}>
            <View style={{ height: 14, flexDirection: 'row' }}>
              {columns.map(({ monthLabel }, w) => (
                <View key={w} style={{ width: CELL + GAP }}>
                  {monthLabel ? (
                    <Text style={{ fontFamily: fonts.body, fontSize: 9, color: softUI.textSecondary }}>
                      {monthLabel}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: GAP }}>
              {columns.map(({ cells }, w) => (
                <View key={w} style={{ gap: GAP }}>
                  {cells.map((cell) => {
                    if (cell.count < 0) {
                      return <View key={cell.key} style={{ width: CELL, height: CELL }} />;
                    }
                    const isCurrentDay = cell.key === dayKey(today);
                    return (
                      <TouchableOpacity
                        key={cell.key}
                        accessibilityRole="button"
                        accessibilityLabel={`${format(cell.date, "d 'de' MMMM", { locale: es })}: ${cell.count} mensaje${cell.count !== 1 ? 's' : ''}`}
                        onPress={() => setSelected({ date: cell.date, count: cell.count })}
                        activeOpacity={0.7}
                        style={{
                          width: CELL,
                          height: CELL,
                          borderRadius: 2,
                          backgroundColor: levelColor(cell.count),
                          borderWidth: isCurrentDay ? 1 : 0,
                          borderColor: softUI.textSecondary,
                        }}
                      />
                    );
                  })}
                </View>
              ))}
            </View>
          </View>
        </ScrollView>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
        <Text style={{ fontFamily: fonts.body, fontSize: 11, color: softUI.textSecondary }}>Menos</Text>
        {softUI.heatmapLevels.map((color, i) => (
          <View key={i} style={{ width: CELL, height: CELL, borderRadius: 2, backgroundColor: color }} />
        ))}
        <Text style={{ fontFamily: fonts.body, fontSize: 11, color: softUI.textSecondary }}>Más</Text>
      </View>

      <Text style={{ fontFamily: fonts.body, fontSize: 12, color: softUI.textSecondary }}>
        {isToday ? 'Hoy' : format(info.date, "d 'de' MMMM", { locale: es })}
        {' · '}
        {info.count} mensaje{info.count !== 1 ? 's' : ''}
      </Text>
    </View>
  );
}
