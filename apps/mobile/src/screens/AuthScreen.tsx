import * as Linking from 'expo-linking';
import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { AppLockOverlay } from '../components/AppLockOverlay';
import { tr } from '../locales/tr';
import {
  loadAppLockSettings,
  markUnlocked,
  saveAppLockSettings,
  type AppLockSettings,
} from '../services/app-lock';
import { parseDeepLink } from '../services/deep-linking';
import { ContractDetailScreen } from './ContractDetailScreen';
import { DashboardScreen } from './DashboardScreen';
import { PortfolioScreen } from './PortfolioScreen';
import { ReportsScreen } from './ReportsScreen';
import { SearchScreen } from './SearchScreen';
import {
  fetchProfile,
  fetchSessions,
  type AccountProfile,
  type SessionSummary,
  updateAccountProfile,
} from '../services/api-client';
import { ensureLocalDatabase } from '../services/local-data-store';
import {
  borderWidth,
  darkColors,
  lightColors,
  radius,
  space,
  touchTarget,
  typography,
} from '../theme/tokens';

export function AuthScreen(): React.JSX.Element {
  const scheme = useColorScheme();
  const colors = scheme === 'dark' ? darkColors : lightColors;

  const [initializing, setInitializing] = useState(true);
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [section, setSection] = useState<
    'dashboard' | 'search' | 'reports' | 'portfolio' | 'account'
  >('dashboard');
  const [openContractId, setOpenContractId] = useState<string | null>(null);
  const [lockEnabled, setLockEnabled] = useState(false);
  const [lockPin, setLockPin] = useState('');
  const [lockMinutes, setLockMinutes] = useState('5');
  const [lockBiometric, setLockBiometric] = useState(false);
  const [lockFeedback, setLockFeedback] = useState<string | null>(null);
  const [profileName, setProfileName] = useState('');
  const [profileEmail, setProfileEmail] = useState('');
  const [profileFeedback, setProfileFeedback] = useState<string | null>(null);

  const openContract = useCallback((contractId: string) => {
    setOpenContractId(contractId);
    setSection('search');
  }, []);

  const handleDeepLink = useCallback(
    (url: string | null) => {
      const parsed = parseDeepLink(url);
      if (parsed?.kind === 'contract') {
        openContract(parsed.contractId);
      }
    },
    [openContract],
  );

  async function loadLocalShell(): Promise<void> {
    await ensureLocalDatabase();
    const [me, list] = await Promise.all([fetchProfile(), fetchSessions()]);
    setProfile(me);
    setSessions(list);
    setProfileName(me.fullName);
    setProfileEmail(me.email);
  }

  useEffect(() => {
    void loadLocalShell().finally(() => setInitializing(false));
  }, []);

  useEffect(() => {
    void loadAppLockSettings().then((settings) => {
      setLockEnabled(settings.enabled);
      setLockPin(settings.pin ?? '');
      setLockMinutes(String(settings.lockAfterMinutes));
      setLockBiometric(settings.useBiometric);
    });
    void Linking.getInitialURL().then(handleDeepLink);
    const sub = Linking.addEventListener('url', (event) => handleDeepLink(event.url));
    return () => sub.remove();
  }, [handleDeepLink]);

  async function handleSaveProfile(): Promise<void> {
    const next = await updateAccountProfile({
      fullName: profileName.trim(),
      email: profileEmail.trim(),
    });
    setProfile(next);
    setProfileFeedback(tr.local.profileSaved);
  }

  async function handleSaveLockSettings(): Promise<void> {
    const minutes = Number.parseInt(lockMinutes, 10);
    const next: AppLockSettings = {
      enabled: lockEnabled,
      pin: lockPin.trim().length >= 4 ? lockPin.trim() : null,
      lockAfterMinutes: Number.isFinite(minutes) ? minutes : 5,
      useBiometric: lockBiometric,
    };
    await saveAppLockSettings(next);
    setLockFeedback(tr.appLock.saved);
    await markUnlocked();
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={[typography.titleLg, { color: colors.textPrimary }]}>{tr.appName}</Text>
        <Text style={[typography.body, styles.subtitle, { color: colors.textSecondary }]}>
          {tr.tagline}
        </Text>
        <Text style={[typography.caption, { color: colors.textMuted }]}>{tr.local.modeNotice}</Text>

        {initializing || !profile ? (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
            ]}
          >
            <Text style={[typography.body, { color: colors.textSecondary }]}>
              {tr.local.loadingData}
            </Text>
          </View>
        ) : (
          <AppLockOverlay active>
            <View style={styles.stack}>
              <View style={[styles.sessionRow, styles.navWrap]}>
                {(
                  [
                    ['dashboard', tr.portfolio.tabDashboard],
                    ['search', tr.portfolio.tabSearch],
                    ['reports', tr.portfolio.tabReports],
                    ['portfolio', tr.portfolio.tabPortfolio],
                    ['account', tr.portfolio.tabAccount],
                  ] as const
                ).map(([key, label]) => (
                  <Pressable
                    key={key}
                    accessibilityRole="button"
                    accessibilityLabel={label}
                    onPress={() => setSection(key)}
                  >
                    <Text
                      style={[
                        typography.label,
                        { color: section === key ? colors.accentPrimary : colors.textSecondary },
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {section === 'dashboard' ? <DashboardScreen /> : null}
              {section === 'search' ? <SearchScreen onOpenContract={openContract} /> : null}
              {openContractId ? (
                <ContractDetailScreen
                  contractId={openContractId}
                  onClose={() => setOpenContractId(null)}
                />
              ) : null}
              {section === 'reports' ? <ReportsScreen /> : null}
              {section === 'portfolio' ? (
                <PortfolioScreen onOpenContract={openContract} />
              ) : null}
              {section === 'account' ? (
                <View
                  style={[
                    styles.card,
                    { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
                  ]}
                >
                  <Text style={[typography.titleMd, { color: colors.textPrimary }]}>
                    {tr.local.profileTitle}
                  </Text>
                  <View style={styles.fieldGroup}>
                    <Text style={[typography.label, { color: colors.textPrimary }]}>
                      {tr.auth.fullNameLabel}
                    </Text>
                    <TextInput
                      accessibilityLabel={tr.auth.fullNameLabel}
                      value={profileName}
                      onChangeText={setProfileName}
                      style={[
                        styles.input,
                        {
                          backgroundColor: colors.bgSubtle,
                          borderColor: colors.borderDefault,
                          color: colors.textPrimary,
                        },
                      ]}
                    />
                  </View>
                  <View style={styles.fieldGroup}>
                    <Text style={[typography.label, { color: colors.textPrimary }]}>
                      {tr.auth.emailLabel}
                    </Text>
                    <TextInput
                      accessibilityLabel={tr.auth.emailLabel}
                      value={profileEmail}
                      onChangeText={setProfileEmail}
                      autoCapitalize="none"
                      keyboardType="email-address"
                      style={[
                        styles.input,
                        {
                          backgroundColor: colors.bgSubtle,
                          borderColor: colors.borderDefault,
                          color: colors.textPrimary,
                        },
                      ]}
                    />
                  </View>
                  {profileFeedback ? (
                    <Text style={[typography.caption, { color: colors.statusSuccessFg }]}>
                      {profileFeedback}
                    </Text>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tr.portfolio.save}
                    onPress={() => void handleSaveProfile()}
                    style={[styles.secondaryBtn, { borderColor: colors.borderDefault }]}
                  >
                    <Text style={[typography.label, { color: colors.accentPrimary }]}>
                      {tr.portfolio.save}
                    </Text>
                  </Pressable>

                  <Text
                    style={[typography.label, styles.sectionTitle, { color: colors.textPrimary }]}
                  >
                    {tr.auth.activeSessionsTitle}
                  </Text>
                  {sessions.map((item) => (
                    <View
                      key={item.sessionId}
                      style={[
                        styles.sessionRow,
                        { backgroundColor: colors.bgSubtle, borderColor: colors.borderDefault },
                      ]}
                    >
                      <View style={styles.sessionInfo}>
                        <Text style={[typography.label, { color: colors.textPrimary }]}>
                          {item.deviceName}
                        </Text>
                        <Text style={[typography.caption, { color: colors.textMuted }]}>
                          {tr.auth.currentDeviceBadge}
                        </Text>
                      </View>
                    </View>
                  ))}

                  <Text
                    style={[typography.label, styles.sectionTitle, { color: colors.textPrimary }]}
                  >
                    {tr.appLock.settingsTitle}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tr.appLock.enable}
                    onPress={() => setLockEnabled((value) => !value)}
                  >
                    <Text style={[typography.body, { color: colors.textSecondary }]}>
                      {tr.appLock.enable}: {lockEnabled ? '✓' : '—'}
                    </Text>
                  </Pressable>
                  <View style={styles.fieldGroup}>
                    <Text style={[typography.label, { color: colors.textPrimary }]}>
                      {tr.appLock.newPin}
                    </Text>
                    <TextInput
                      accessibilityLabel={tr.appLock.newPin}
                      value={lockPin}
                      onChangeText={setLockPin}
                      secureTextEntry
                      keyboardType="number-pad"
                      maxLength={8}
                      placeholder={tr.appLock.pinPlaceholder}
                      placeholderTextColor={colors.textMuted}
                      style={[
                        styles.input,
                        {
                          backgroundColor: colors.bgSubtle,
                          borderColor: colors.borderDefault,
                          color: colors.textPrimary,
                        },
                      ]}
                    />
                  </View>
                  <View style={styles.fieldGroup}>
                    <Text style={[typography.label, { color: colors.textPrimary }]}>
                      {tr.appLock.lockTimeout}
                    </Text>
                    <TextInput
                      accessibilityLabel={tr.appLock.lockTimeout}
                      value={lockMinutes}
                      onChangeText={setLockMinutes}
                      keyboardType="number-pad"
                      maxLength={2}
                      style={[
                        styles.input,
                        {
                          backgroundColor: colors.bgSubtle,
                          borderColor: colors.borderDefault,
                          color: colors.textPrimary,
                        },
                      ]}
                    />
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tr.appLock.biometricToggle}
                    onPress={() => setLockBiometric((value) => !value)}
                  >
                    <Text style={[typography.body, { color: colors.textSecondary }]}>
                      {tr.appLock.biometricToggle}: {lockBiometric ? '✓' : '—'}
                    </Text>
                  </Pressable>
                  {lockFeedback ? (
                    <Text style={[typography.caption, { color: colors.statusSuccessFg }]}>
                      {lockFeedback}
                    </Text>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tr.appLock.save}
                    onPress={() => void handleSaveLockSettings()}
                    style={[styles.secondaryBtn, { borderColor: colors.borderDefault }]}
                  >
                    <Text style={[typography.label, { color: colors.accentPrimary }]}>
                      {tr.appLock.save}
                    </Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          </AppLockOverlay>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  container: {
    padding: space[4],
    gap: space[3],
  },
  subtitle: {
    marginBottom: space[2],
  },
  card: {
    borderRadius: radius.md,
    borderWidth: borderWidth.hairline,
    padding: space[4],
    gap: space[3],
  },
  fieldGroup: {
    gap: space[1],
  },
  input: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.sm,
    borderWidth: borderWidth.hairline,
    paddingHorizontal: space[3],
    fontSize: typography.body.fontSize,
  },
  secondaryBtn: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.sm,
    borderWidth: borderWidth.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space[3],
  },
  sectionTitle: {
    marginTop: space[2],
  },
  sessionRow: {
    borderRadius: radius.sm,
    borderWidth: borderWidth.hairline,
    padding: space[3],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[2],
  },
  navWrap: {
    flexWrap: 'wrap',
    borderWidth: 0,
    paddingHorizontal: 0,
  },
  sessionInfo: {
    flex: 1,
    gap: space[1],
  },
  stack: {
    gap: space[3],
  },
});