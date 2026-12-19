import { Ionicons } from '@expo/vector-icons';
import type React from 'react';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { tr } from '../locales/tr';
import {
  exportInsightsReport,
  resetLocalAppData,
  updateAccountProfile,
  type AccountProfile,
} from '../services/api-client';
import {
  saveAppLockSettings,
  markUnlocked,
  type AppLockSettings,
} from '../services/app-lock';
import { useColors } from '../theme/useColors';
import { downloadTextFile } from '../utils/download-text';
import { radius, space, touchTarget, typography } from '../theme/tokens';

export function AccountScreen(props: {
  profile: AccountProfile;
  profileName: string;
  profileEmail: string;
  onProfileName: (value: string) => void;
  onProfileEmail: (value: string) => void;
  onProfileSaved: (profile: AccountProfile) => void;
  lockEnabled: boolean;
  lockPin: string;
  lockMinutes: string;
  lockBiometric: boolean;
  onLockEnabled: (value: boolean) => void;
  onLockPin: (value: string) => void;
  onLockMinutes: (value: string) => void;
  onLockBiometric: (value: boolean) => void;
  onDataReset: () => Promise<void>;
}): React.JSX.Element {
  const colors = useColors();
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<string | null>(null);
  const [dataFeedback, setDataFeedback] = useState<string | null>(null);
  const [lockFeedback, setLockFeedback] = useState<string | null>(null);

  async function handleSaveProfile(): Promise<void> {
    const next = await updateAccountProfile({
      fullName: props.profileName.trim(),
      email: props.profileEmail.trim(),
    });
    props.onProfileSaved(next);
    setProfileFeedback(tr.local.profileSaved);
  }

  async function handleExport(): Promise<void> {
    const body = await exportInsightsReport('rent_yield', 'json');
    downloadTextFile('kiracim-veri.json', body, 'application/json');
    setDataFeedback(tr.account.exportReady);
  }

  function handleReset(): void {
    Alert.alert(tr.account.resetSample, tr.account.resetConfirm, [
      { text: tr.portfolio.cancel, style: 'cancel' },
      {
        text: tr.account.resetSample,
        style: 'destructive',
        onPress: () => {
          void resetLocalAppData()
            .then(() => props.onDataReset())
            .then(() => setDataFeedback(tr.account.resetDone));
        },
      },
    ]);
  }

  async function handleSaveLockSettings(): Promise<void> {
    const minutes = Number.parseInt(props.lockMinutes, 10);
    const next: AppLockSettings = {
      enabled: props.lockEnabled,
      pin: props.lockPin.trim().length >= 4 ? props.lockPin.trim() : null,
      lockAfterMinutes: Number.isFinite(minutes) ? minutes : 5,
      useBiometric: props.lockBiometric,
    };
    await saveAppLockSettings(next);
    setLockFeedback(tr.appLock.saved);
    await markUnlocked();
  }

  const inputStyle = {
    backgroundColor: colors.bgSubtle,
    borderColor: colors.borderDefault,
    color: colors.textPrimary,
  };

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={[typography.caption, styles.groupLabel, { color: colors.textMuted }]}>
        {tr.local.profileTitle}
      </Text>
      <View style={[styles.group, { backgroundColor: colors.bgSurface }]}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setProfileOpen((value) => !value)}
          style={styles.row}
        >
          <View style={styles.flex}>
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              {props.profile.fullName}
            </Text>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              {props.profile.email}
            </Text>
          </View>
          <Ionicons
            name={profileOpen ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={colors.textMuted}
          />
        </Pressable>
        {profileOpen ? (
          <View style={styles.fields}>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              {tr.auth.fullNameLabel}
            </Text>
            <TextInput
              accessibilityLabel={tr.auth.fullNameLabel}
              value={props.profileName}
              onChangeText={props.onProfileName}
              style={[styles.input, inputStyle]}
            />
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              {tr.auth.emailLabel}
            </Text>
            <TextInput
              accessibilityLabel={tr.auth.emailLabel}
              value={props.profileEmail}
              onChangeText={props.onProfileEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              style={[styles.input, inputStyle]}
            />
            {profileFeedback ? (
              <Text style={[typography.caption, { color: colors.statusSuccessFg }]}>
                {profileFeedback}
              </Text>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr.portfolio.save}
              onPress={() => void handleSaveProfile()}
              style={[styles.saveBtn, { backgroundColor: colors.accentPrimary }]}
            >
              <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
                {tr.portfolio.save}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      <Text style={[typography.caption, styles.groupLabel, { color: colors.textMuted }]}>
        {tr.account.dataTitle}
      </Text>
      <View style={[styles.group, { backgroundColor: colors.bgSurface }]}>
        <Pressable accessibilityRole="button" onPress={() => void handleExport()} style={styles.row}>
          <Ionicons name="download-outline" size={18} color={colors.accentPrimary} />
          <Text style={[typography.body, styles.flex, { color: colors.textPrimary }]}>
            {tr.account.exportData}
          </Text>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </Pressable>
        <View style={[styles.divider, { backgroundColor: colors.borderDefault }]} />
        <Pressable accessibilityRole="button" onPress={handleReset} style={styles.row}>
          <Ionicons name="refresh-outline" size={18} color={colors.statusDangerFg} />
          <Text style={[typography.body, styles.flex, { color: colors.statusDangerFg }]}>
            {tr.account.resetSample}
          </Text>
        </Pressable>
        {dataFeedback ? (
          <Text style={[typography.caption, styles.feedback, { color: colors.statusSuccessFg }]}>
            {dataFeedback}
          </Text>
        ) : null}
      </View>

      <Text style={[typography.caption, styles.groupLabel, { color: colors.textMuted }]}>
        {tr.account.pinTitle}
      </Text>
      <View style={[styles.group, { backgroundColor: colors.bgSurface }]}>
        <View style={styles.row}>
          <View style={styles.flex}>
            <Text style={[typography.body, { color: colors.textPrimary }]}>{tr.appLock.enable}</Text>
            <Text style={[typography.caption, { color: colors.textMuted }]}>
              {tr.appLock.optionalHint}
            </Text>
          </View>
          <Switch
            accessibilityLabel={tr.appLock.enable}
            value={props.lockEnabled}
            onValueChange={props.onLockEnabled}
            trackColor={{ false: colors.borderDefault, true: colors.accentPrimary }}
          />
        </View>
        {props.lockEnabled ? (
          <View style={styles.fields}>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              {tr.appLock.newPin}
            </Text>
            <TextInput
              accessibilityLabel={tr.appLock.newPin}
              value={props.lockPin}
              onChangeText={props.onLockPin}
              secureTextEntry
              keyboardType="number-pad"
              maxLength={8}
              placeholder={tr.appLock.pinPlaceholder}
              placeholderTextColor={colors.textMuted}
              style={[styles.input, inputStyle]}
            />
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              {tr.appLock.lockTimeout}
            </Text>
            <TextInput
              accessibilityLabel={tr.appLock.lockTimeout}
              value={props.lockMinutes}
              onChangeText={props.onLockMinutes}
              keyboardType="number-pad"
              maxLength={2}
              style={[styles.input, inputStyle]}
            />
            <View style={styles.row}>
              <Text style={[typography.body, styles.flex, { color: colors.textPrimary }]}>
                {tr.appLock.biometricToggle}
              </Text>
              <Switch
                accessibilityLabel={tr.appLock.biometricToggle}
                value={props.lockBiometric}
                onValueChange={props.onLockBiometric}
                trackColor={{ false: colors.borderDefault, true: colors.accentPrimary }}
              />
            </View>
            {lockFeedback ? (
              <Text style={[typography.caption, { color: colors.statusSuccessFg }]}>
                {lockFeedback}
              </Text>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr.appLock.save}
              onPress={() => void handleSaveLockSettings()}
              style={[styles.saveBtn, { backgroundColor: colors.accentPrimary }]}
            >
              <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
                {tr.appLock.save}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    padding: space[4],
    gap: space[2],
    paddingBottom: space[8],
  },
  groupLabel: {
    marginTop: space[2],
    marginLeft: space[1],
    textTransform: 'uppercase',
  },
  group: {
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  row: {
    minHeight: 56,
    paddingHorizontal: space[4],
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
  },
  fields: {
    paddingHorizontal: space[4],
    paddingBottom: space[4],
    gap: space[2],
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: space[4],
  },
  input: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingHorizontal: space[3],
    fontSize: typography.body.fontSize,
  },
  saveBtn: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  feedback: {
    paddingHorizontal: space[4],
    paddingBottom: space[3],
  },
});
