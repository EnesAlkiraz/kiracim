import { Ionicons } from '@expo/vector-icons';
import type React from 'react';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { tr } from '../locales/tr';
import { useColors } from '../theme/useColors';
import { radius, space, typography } from '../theme/tokens';
import {
  buildRentReminderMessage,
  openExternalUrl,
  smsHref,
  telHref,
  whatsappHref,
} from '../utils/contact-links';

export function ReminderActions(props: {
  phone: string | null | undefined;
  tenantName: string;
  propertyName: string;
  monthLabel: string;
  amountMinor: number;
  dueDate: string;
}): React.JSX.Element {
  const colors = useColors();
  const [errorText, setErrorText] = useState<string | null>(null);
  const phone = props.phone?.trim() ?? '';
  const message = buildRentReminderMessage({
    tenantName: props.tenantName,
    propertyName: props.propertyName,
    monthLabel: props.monthLabel,
    amountMinor: props.amountMinor,
    dueDate: props.dueDate,
  });

  async function open(url: string): Promise<void> {
    setErrorText(null);
    try {
      await openExternalUrl(url);
    } catch {
      setErrorText(tr.portfolio.reminderFailed);
    }
  }

  if (!phone) {
    return (
      <Text style={[typography.caption, { color: colors.textMuted }]}>{tr.portfolio.noPhone}</Text>
    );
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr.portfolio.call}
          onPress={(event) => {
            event?.stopPropagation?.();
            void open(telHref(phone));
          }}
          style={[styles.btn, { backgroundColor: colors.accentSoft }]}
        >
          <Ionicons name="call-outline" size={14} color={colors.accentPrimary} />
          <Text style={[typography.caption, { color: colors.accentPrimary }]}>{tr.portfolio.call}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr.portfolio.sms}
          onPress={(event) => {
            event?.stopPropagation?.();
            void open(smsHref(phone, message));
          }}
          style={[styles.btn, { backgroundColor: colors.accentSoft }]}
        >
          <Ionicons name="chatbubble-outline" size={14} color={colors.accentPrimary} />
          <Text style={[typography.caption, { color: colors.accentPrimary }]}>{tr.portfolio.sms}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr.portfolio.whatsapp}
          onPress={(event) => {
            event?.stopPropagation?.();
            void open(whatsappHref(phone, message));
          }}
          style={[styles.btn, { backgroundColor: colors.statusSuccessBg }]}
        >
          <Ionicons name="logo-whatsapp" size={14} color={colors.statusSuccessFg} />
          <Text style={[typography.caption, { color: colors.statusSuccessFg }]}>
            {tr.portfolio.whatsapp}
          </Text>
        </Pressable>
      </View>
      {errorText ? (
        <Text style={[typography.caption, { color: colors.statusDangerFg }]}>{errorText}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space[1] },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space[2],
  },
  btn: {
    minHeight: 36,
    borderRadius: radius.md,
    paddingHorizontal: space[2],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[1],
    flexGrow: 1,
  },
});
