import { Ionicons } from '@expo/vector-icons';
import type React from 'react';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { tr } from '../locales/tr';
import {
  ApiClientError,
  exportLocalDataBackup,
  fetchLocalDataHealth,
  loadSampleAppData,
  logoutAccount,
  resetLocalAppData,
  subscribeLocalData,
  updateAccountProfile,
  type AccountProfile,
  type LocalDataHealth,
} from '../services/api-client';
import { isRemoteAuthEnabled } from '../services/cloud-session';
import { isCloudDataActive } from '../services/local-data-store';
import { useColors } from '../theme/useColors';
import { downloadTextFile } from '../utils/download-text';
import { formatHealthLine } from '../utils/health-copy';
import { layout, radius, shadow, space, touchTarget, typography } from '../theme/tokens';

export function AccountScreen(props: {
  profile: AccountProfile;
  profileName: string;
  profileEmail: string;
  onProfileName: (value: string) => void;
  onProfileEmail: (value: string) => void;
  onProfileSaved: (profile: AccountProfile) => void;
  onDataReset: () => Promise<void>;
  onSignedOut?: () => void;
}): React.JSX.Element {
  const colors = useColors();
  const remoteAuth = isRemoteAuthEnabled();
  const cloudData = isCloudDataActive();
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<string | null>(null);
  const [dataFeedback, setDataFeedback] = useState<string | null>(null);
  const [health, setHealth] = useState<LocalDataHealth | null>(null);

  useEffect(() => {
    const reloadHealth = (): void => {
      void fetchLocalDataHealth().then(setHealth).catch(() => setHealth(null));
    };
    reloadHealth();
    return subscribeLocalData(reloadHealth);
  }, []);

  async function handleSaveProfile(): Promise<void> {
    const next = await updateAccountProfile({
      fullName: props.profileName.trim(),
      email: props.profileEmail.trim(),
    });
    props.onProfileSaved(next);
    setProfileFeedback(tr.local.profileSaved);
  }

  async function handleExport(): Promise<void> {
    setDataFeedback(null);
    try {
      const body = await exportLocalDataBackup();
      const downloaded = downloadTextFile('kiracim-veri.json', body, 'application/json');
      setDataFeedback(downloaded ? tr.account.exportReady : tr.account.exportUnsupported);
    } catch (err) {
      setDataFeedback(err instanceof ApiClientError ? err.message : tr.account.exportError);
    }
  }

  function handleClearAll(): void {
    Alert.alert(tr.account.clearAll, tr.account.clearAllConfirm, [
      { text: tr.portfolio.cancel, style: 'cancel' },
      {
        text: tr.account.clearAll,
        style: 'destructive',
        onPress: () => {
          void resetLocalAppData()
            .then(() => props.onDataReset())
            .then(() => setDataFeedback(tr.account.clearAllDone));
        },
      },
    ]);
  }

  function handleLoadSample(): void {
    Alert.alert(tr.account.loadSample, tr.account.loadSampleConfirm, [
      { text: tr.portfolio.cancel, style: 'cancel' },
      {
        text: tr.account.loadSample,
        onPress: () => {
          void loadSampleAppData()
            .then(() => props.onDataReset())
            .then(() => setDataFeedback(tr.account.loadSampleDone));
        },
      },
    ]);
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
        {remoteAuth ? tr.account.cloudProfileTitle : tr.local.profileTitle}
      </Text>
      <View
        style={[
          styles.group,
          styles.cardChrome,
          { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
        ]}
      >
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

      {health ? (
        <View
          style={[
            styles.group,
            styles.cardChrome,
            styles.healthCard,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
          ]}
        >
          <Text style={[typography.label, { color: colors.textPrimary }]}>{tr.account.healthTitle}</Text>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            {formatHealthLine(tr.account.healthLine, health)}
          </Text>
          <Text style={[typography.caption, { color: colors.textMuted }]}>
            {cloudData ? tr.account.healthHintCloud : tr.account.healthHint}
          </Text>
        </View>
      ) : null}

      <Text style={[typography.caption, styles.groupLabel, { color: colors.textMuted }]}>
        {tr.account.dataTitle}
      </Text>
      <View
        style={[
          styles.group,
          styles.cardChrome,
          { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
        ]}
      >
        <Pressable accessibilityRole="button" onPress={() => void handleExport()} style={styles.row}>
          <Ionicons name="download-outline" size={18} color={colors.accentPrimary} />
          <Text style={[typography.body, styles.flex, { color: colors.textPrimary }]}>
            {tr.account.exportData}
          </Text>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </Pressable>
        <View style={[styles.divider, { backgroundColor: colors.borderDefault }]} />
        <Pressable accessibilityRole="button" onPress={handleClearAll} style={styles.row}>
          <Ionicons name="trash-outline" size={18} color={colors.statusDangerFg} />
          <Text style={[typography.body, styles.flex, { color: colors.statusDangerFg }]}>
            {tr.account.clearAll}
          </Text>
        </Pressable>
        <View style={[styles.divider, { backgroundColor: colors.borderDefault }]} />
        <Pressable accessibilityRole="button" onPress={handleLoadSample} style={styles.row}>
          <Ionicons name="refresh-outline" size={18} color={colors.accentPrimary} />
          <Text style={[typography.body, styles.flex, { color: colors.textPrimary }]}>
            {tr.account.loadSample}
          </Text>
        </Pressable>
        {remoteAuth ? (
          <>
            <View style={[styles.divider, { backgroundColor: colors.borderDefault }]} />
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                void logoutAccount()
                  .then(() => props.onSignedOut?.())
                  .catch((err: unknown) => {
                    setDataFeedback(err instanceof Error ? err.message : tr.auth.genericError);
                  });
              }}
              style={styles.row}
            >
              <Ionicons name="log-out-outline" size={18} color={colors.accentPrimary} />
              <Text style={[typography.body, styles.flex, { color: colors.textPrimary }]}>
                {tr.auth.logoutAction}
              </Text>
            </Pressable>
          </>
        ) : null}
        {dataFeedback ? (
          <Text
            style={[
              typography.caption,
              styles.feedback,
              {
                color:
                  dataFeedback === tr.account.exportReady ||
                  dataFeedback === tr.account.clearAllDone ||
                  dataFeedback === tr.account.loadSampleDone
                    ? colors.statusSuccessFg
                    : colors.statusWarningFg,
              },
            ]}
          >
            {dataFeedback}
          </Text>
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
    paddingBottom: layout.scrollBottomPad,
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
  cardChrome: {
    borderWidth: 1,
    ...shadow.card,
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
  healthCard: {
    padding: space[4],
    gap: space[1],
  },
});
