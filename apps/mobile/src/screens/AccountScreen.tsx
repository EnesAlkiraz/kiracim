import { Ionicons } from '@expo/vector-icons';
import type React from 'react';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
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
import { getActiveCloudUser } from '../services/cloud-session';
import { getLocalCacheGeneration, isCloudDataActive } from '../services/local-data-store';
import { useColors } from '../theme/useColors';
import { confirmAction } from '../utils/confirm-action';
import { downloadTextFile } from '../utils/download-text';
import { formatHealthLine } from '../utils/health-copy';
import { layout, radius, shadow, space, touchTarget, typography } from '../theme/tokens';

interface AccountHealthSnapshot {
  generation: number;
  health: LocalDataHealth | null;
}

let accountHealthSnapshot: AccountHealthSnapshot | null = null;

function readAccountHealthSnapshot(): LocalDataHealth | null {
  if (!accountHealthSnapshot) return null;
  if (accountHealthSnapshot.generation !== getLocalCacheGeneration()) return null;
  return accountHealthSnapshot.health;
}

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
  const cloudData = isCloudDataActive();
  const cloudSignedIn = getActiveCloudUser() !== null;
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<string | null>(null);
  const [dataFeedback, setDataFeedback] = useState<string | null>(null);
  const [health, setHealth] = useState<LocalDataHealth | null>(readAccountHealthSnapshot());
  const [healthError, setHealthError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const reloadHealth = (): void => {
      void fetchLocalDataHealth()
        .then((row) => {
          setHealth(row);
          setHealthError(null);
          accountHealthSnapshot = {
            generation: getLocalCacheGeneration(),
            health: row,
          };
        })
        .catch((err: unknown) => {
          setHealth(null);
          setHealthError(err instanceof ApiClientError ? err.message : tr.account.healthLoadError);
        });
    };
    reloadHealth();
    return subscribeLocalData(reloadHealth);
  }, []);

  async function handleSaveProfile(): Promise<void> {
    if (busy) return;
    setBusy(true);
    setProfileFeedback(null);
    try {
      const next = await updateAccountProfile({
        fullName: props.profileName.trim(),
        email: props.profileEmail.trim(),
      });
      props.onProfileSaved(next);
      setProfileFeedback(tr.local.profileSaved);
    } catch (err) {
      setProfileFeedback(err instanceof ApiClientError ? err.message : tr.auth.genericError);
    } finally {
      setBusy(false);
    }
  }

  async function handleExport(): Promise<void> {
    if (busy) return;
    setBusy(true);
    setDataFeedback(null);
    try {
      const body = await exportLocalDataBackup();
      const downloaded = downloadTextFile('kiracim-veri.json', body, 'application/json');
      setDataFeedback(downloaded ? tr.account.exportReady : tr.account.exportUnsupported);
    } catch (err) {
      setDataFeedback(err instanceof ApiClientError ? err.message : tr.account.exportError);
    } finally {
      setBusy(false);
    }
  }

  function handleClearAll(): void {
    if (busy) return;
    confirmAction(
      tr.account.clearAll,
      tr.account.clearAllConfirm,
      () => {
        setBusy(true);
        void resetLocalAppData()
          .then(() => props.onDataReset())
          .then(() => setDataFeedback(tr.account.clearAllDone))
          .catch((err: unknown) => {
            setDataFeedback(err instanceof ApiClientError ? err.message : tr.auth.genericError);
          })
          .finally(() => setBusy(false));
      },
      tr.account.clearAll,
    );
  }

  function handleLoadSample(): void {
    if (busy) return;
    confirmAction(tr.account.loadSample, tr.account.loadSampleConfirm, () => {
      setBusy(true);
      void loadSampleAppData()
        .then(() => props.onDataReset())
        .then(() => setDataFeedback(tr.account.loadSampleDone))
        .catch((err: unknown) => {
          setDataFeedback(err instanceof ApiClientError ? err.message : tr.auth.genericError);
        })
        .finally(() => setBusy(false));
    });
  }

  function handleLogout(): void {
    if (busy) return;
    confirmAction(
      tr.auth.logoutAction,
      tr.auth.logoutConfirm,
      () => {
        setBusy(true);
        void logoutAccount()
          .then(() => props.onSignedOut?.())
          .catch((err: unknown) => {
            setDataFeedback(err instanceof Error ? err.message : tr.auth.genericError);
          })
          .finally(() => setBusy(false));
      },
      tr.auth.logoutAction,
    );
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
        {cloudSignedIn ? tr.account.cloudProfileTitle : tr.local.profileTitle}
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
              <Text
                style={[
                  typography.caption,
                  {
                    color:
                      profileFeedback === tr.local.profileSaved
                        ? colors.statusSuccessFg
                        : colors.statusDangerFg,
                  },
                ]}
              >
                {profileFeedback}
              </Text>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr.portfolio.save}
              disabled={busy}
              onPress={() => void handleSaveProfile()}
              style={[
                styles.saveBtn,
                { backgroundColor: colors.accentPrimary, opacity: busy ? 0.7 : 1 },
              ]}
            >
              <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
                {busy ? tr.account.busy : tr.portfolio.save}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {healthError ? (
        <Text style={[typography.caption, { color: colors.statusDangerFg }]}>{healthError}</Text>
      ) : null}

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
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void handleExport()}
          style={[styles.row, { opacity: busy ? 0.7 : 1 }]}
        >
          <Ionicons name="download-outline" size={18} color={colors.accentPrimary} />
          <Text style={[typography.body, styles.flex, { color: colors.textPrimary }]}>
            {tr.account.exportData}
          </Text>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </Pressable>
        <View style={[styles.divider, { backgroundColor: colors.borderDefault }]} />
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={handleClearAll}
          style={[styles.row, { opacity: busy ? 0.7 : 1 }]}
        >
          <Ionicons name="trash-outline" size={18} color={colors.statusDangerFg} />
          <Text style={[typography.body, styles.flex, { color: colors.statusDangerFg }]}>
            {tr.account.clearAll}
          </Text>
        </Pressable>
        <View style={[styles.divider, { backgroundColor: colors.borderDefault }]} />
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={handleLoadSample}
          style={[styles.row, { opacity: busy ? 0.7 : 1 }]}
        >
          <Ionicons name="refresh-outline" size={18} color={colors.accentPrimary} />
          <Text style={[typography.body, styles.flex, { color: colors.textPrimary }]}>
            {tr.account.loadSample}
          </Text>
        </Pressable>
        {cloudSignedIn ? (
          <>
            <View style={[styles.divider, { backgroundColor: colors.borderDefault }]} />
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={handleLogout}
              style={[styles.row, { opacity: busy ? 0.7 : 1 }]}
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
