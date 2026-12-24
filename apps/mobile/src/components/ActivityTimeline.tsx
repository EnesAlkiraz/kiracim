import { Ionicons } from '@expo/vector-icons';
import type React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatMoneyTr } from '@kiracim/shared';
import { tr } from '../locales/tr';
import type { ActivityEvent, ActivityKind } from '../services/domain-types';
import { useColors } from '../theme/useColors';
import { radius, space, typography } from '../theme/tokens';
import { formatDateTr } from '../utils/format-date';

function kindLabel(kind: ActivityKind): string {
  if (kind === 'payment') return tr.dashboard.activityPayment;
  if (kind === 'partial') return tr.dashboard.activityPartial;
  if (kind === 'expense') return tr.dashboard.activityExpense;
  if (kind === 'maintenance') return tr.dashboard.activityMaintenance;
  if (kind === 'increase') return tr.dashboard.activityIncrease;
  return tr.dashboard.activityContract;
}

function kindIcon(kind: ActivityKind): keyof typeof Ionicons.glyphMap {
  if (kind === 'payment' || kind === 'partial') return 'cash-outline';
  if (kind === 'expense') return 'receipt-outline';
  if (kind === 'maintenance') return 'construct-outline';
  if (kind === 'increase') return 'trending-up-outline';
  return 'document-text-outline';
}

export function ActivityTimeline(props: {
  events: ActivityEvent[];
  onOpenProperty?: (propertyId: string) => void;
}): React.JSX.Element {
  const colors = useColors();

  if (props.events.length === 0) {
    return (
      <Text style={[typography.caption, { color: colors.textMuted }]}>{tr.dashboard.activityEmpty}</Text>
    );
  }

  return (
    <View style={styles.list}>
      {props.events.map((event, index) => {
        const expense = event.kind === 'expense';
        return (
          <Pressable
            key={event.id}
            accessibilityRole="button"
            accessibilityLabel={`${kindLabel(event.kind)} ${event.subtitle}`}
            disabled={!event.propertyId}
            onPress={() => {
              if (event.propertyId) props.onOpenProperty?.(event.propertyId);
            }}
            style={styles.row}
          >
            <View style={styles.rail}>
              <View style={[styles.dot, { backgroundColor: colors.accentSoft }]}>
                <Ionicons name={kindIcon(event.kind)} size={14} color={colors.accentOnSoft} />
              </View>
              {index < props.events.length - 1 ? (
                <View style={[styles.line, { backgroundColor: colors.borderDefault }]} />
              ) : null}
            </View>
            <View style={styles.body}>
              <View style={styles.head}>
                <Text style={[typography.label, styles.flex, { color: colors.textPrimary }]}>
                  {event.title}
                </Text>
                <Text style={[typography.caption, { color: colors.textMuted }]}>
                  {formatDateTr(event.at)}
                </Text>
              </View>
              <Text style={[typography.caption, { color: colors.textSecondary }]} numberOfLines={2}>
                {event.subtitle}
              </Text>
              {event.amountMinor !== null ? (
                <Text
                  style={[
                    typography.caption,
                    { color: expense ? colors.statusWarningFg : colors.accentPrimary },
                  ]}
                >
                  {expense ? '−' : '+'}
                  {formatMoneyTr(event.amountMinor, 'TRY')}
                </Text>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 0 },
  row: {
    flexDirection: 'row',
    gap: space[3],
    minHeight: 56,
  },
  rail: { width: 28, alignItems: 'center' },
  dot: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  line: { width: 2, flex: 1, marginVertical: 2 },
  body: { flex: 1, paddingBottom: space[3], gap: 2 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  flex: { flex: 1 },
});
