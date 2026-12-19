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
import { NetworkBanner } from '../components/NetworkBanner';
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
  ApiClientError,
  fetchProfile,
  fetchSessions,
  loginAccount,
  logoutAccount,
  registerAccount,
  revokeSession,
  type AccountProfile,
  type SessionSummary,
} from '../services/api-client';
import { clearLocalAuthData, loadTokens } from '../services/secure-storage';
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

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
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

  async function loadSessionState(): Promise<void> {
    setSessionError(null);
    try {
      const stored = await loadTokens();
      if (!stored) {
        setProfile(null);
        setSessions([]);
        return;
      }
      const [me, list] = await Promise.all([fetchProfile(), fetchSessions()]);
      setProfile(me);
      setSessions(list);
    } catch (err) {
      setProfile(null);
      setSessions([]);
      if (err instanceof ApiClientError && err.status === 401) {
        await clearLocalAuthData().catch(() => undefined);
        return;
      }
      if (err instanceof ApiClientError) {
        setSessionError(tr.auth.sessionLoadError);
        return;
      }
      await clearLocalAuthData().catch(() => undefined);
    } finally {
      setInitializing(false);
    }
  }

  useEffect(() => {
    void loadSessionState();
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

  async function handleSubmit(): Promise<void> {
    setLoading(true);
    setErrorText(null);
    setFeedback(null);
    try {
      if (mode === 'register') {
        await registerAccount({ fullName, email, password });
        setFeedback(tr.auth.registerSuccess);
        setMode('login');
      } else {
        await loginAccount({
          email,
          password,
          ...(totpCode.trim() ? { totpCode: totpCode.trim() } : {}),
        });
        await markUnlocked();
        await loadSessionState();
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorText(err.message);
      } else {
        setErrorText(tr.auth.genericError);
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout(): Promise<void> {
    setLoading(true);
    try {
      await logoutAccount();
      setProfile(null);
      setSessions([]);
      setPassword('');
      setTotpCode('');
    } finally {
      setLoading(false);
    }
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

  async function handleRevokeSession(sessionId: string): Promise<void> {
    setLoading(true);
    try {
      await revokeSession(sessionId);
      await loadSessionState();
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={[typography.titleLg, { color: colors.textPrimary }]}>{tr.appName}</Text>
        <Text style={[typography.body, styles.subtitle, { color: colors.textSecondary }]}>
          {tr.tagline}
        </Text>

        {initializing ? (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
            ]}
          >
            <Text style={[typography.body, { color: colors.textSecondary }]}>
              {tr.auth.checkingSession}
            </Text>
          </View>
        ) : sessionError ? (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
            ]}
          >
            <Text style={[typography.body, { color: colors.statusDangerFg }]}>{sessionError}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr.auth.retryAction}
              onPress={() => {
                setInitializing(true);
                void loadSessionState();
              }}
              style={[styles.primaryBtn, { backgroundColor: colors.accentPrimary }]}
            >
              <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
                {tr.auth.retryAction}
              </Text>
            </Pressable>
          </View>
        ) : profile ? (
          <AppLockOverlay active>
            <View style={styles.stack}>
              <NetworkBanner />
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
              {section === 'portfolio' ? <PortfolioScreen /> : null}
              {section === 'account' ? (
                <View
                  style={[
                    styles.card,
                    { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
                  ]}
                >
                  <Text style={[typography.titleMd, { color: colors.textPrimary }]}>
                    {tr.auth.sessionActiveTitle}
                  </Text>
                  <Text style={[typography.body, { color: colors.textSecondary }]}>
                    {profile.fullName} ({profile.email})
                  </Text>

                  <Text
                    style={[typography.label, styles.sectionTitle, { color: colors.textPrimary }]}
                  >
                    {tr.auth.activeSessionsTitle}
                  </Text>
                  {sessions.length === 0 ? (
                    <Text style={[typography.caption, { color: colors.textMuted }]}>
                      {tr.auth.emptySessions}
                    </Text>
                  ) : (
                    sessions.map((item) => (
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
                            {item.isCurrent ? tr.auth.currentDeviceBadge : (item.ipMasked ?? '')}
                          </Text>
                        </View>
                        {!item.isCurrent ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`${item.deviceName} — ${tr.auth.revokeSessionAction}`}
                            onPress={() => void handleRevokeSession(item.sessionId)}
                            style={[styles.secondaryBtn, { borderColor: colors.borderDefault }]}
                          >
                            <Text style={[typography.label, { color: colors.statusDangerFg }]}>
                              {tr.auth.revokeSessionAction}
                            </Text>
                          </Pressable>
                        ) : null}
                      </View>
                    ))
                  )}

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

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tr.auth.logoutAction}
                    disabled={loading}
                    onPress={() => void handleLogout()}
                    style={[styles.primaryBtn, { backgroundColor: colors.accentPrimary }]}
                  >
                    <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
                      {loading ? tr.auth.loading : tr.auth.logoutAction}
                    </Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          </AppLockOverlay>
        ) : (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
            ]}
          >
            <Text style={[typography.titleMd, { color: colors.textPrimary }]}>
              {mode === 'login' ? tr.auth.loginTitle : tr.auth.registerTitle}
            </Text>

            {mode === 'register' ? (
              <View style={styles.fieldGroup}>
                <Text style={[typography.label, { color: colors.textPrimary }]}>
                  {tr.auth.fullNameLabel}
                </Text>
                <TextInput
                  accessibilityLabel={tr.auth.fullNameLabel}
                  value={fullName}
                  onChangeText={setFullName}
                  placeholder={tr.auth.fullNamePlaceholder}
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
            ) : null}

            <View style={styles.fieldGroup}>
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                {tr.auth.emailLabel}
              </Text>
              <TextInput
                accessibilityLabel={tr.auth.emailLabel}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                placeholder={tr.auth.emailPlaceholder}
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
                {tr.auth.passwordLabel}
              </Text>
              <TextInput
                accessibilityLabel={tr.auth.passwordLabel}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                placeholder={tr.auth.passwordHint}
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

            {mode === 'login' ? (
              <View style={styles.fieldGroup}>
                <Text style={[typography.label, { color: colors.textPrimary }]}>
                  {tr.auth.totpLabel}
                </Text>
                <TextInput
                  accessibilityLabel={tr.auth.totpLabel}
                  value={totpCode}
                  onChangeText={setTotpCode}
                  keyboardType="number-pad"
                  maxLength={6}
                  placeholder={tr.auth.totpPlaceholder}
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
            ) : null}

            {errorText ? (
              <Text style={[typography.caption, { color: colors.statusDangerFg }]}>
                {errorText}
              </Text>
            ) : null}
            {feedback ? (
              <Text style={[typography.caption, { color: colors.statusSuccessFg }]}>
                {feedback}
              </Text>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={mode === 'login' ? tr.auth.loginAction : tr.auth.registerAction}
              disabled={loading}
              onPress={() => void handleSubmit()}
              style={[styles.primaryBtn, { backgroundColor: colors.accentPrimary }]}
            >
              <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
                {loading
                  ? tr.auth.loading
                  : mode === 'login'
                    ? tr.auth.loginAction
                    : tr.auth.registerAction}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                mode === 'login' ? tr.auth.switchToRegister : tr.auth.switchToLogin
              }
              onPress={() => setMode(mode === 'login' ? 'register' : 'login')}
              style={styles.linkBtn}
            >
              <Text style={[typography.label, { color: colors.accentPrimary }]}>
                {mode === 'login' ? tr.auth.switchToRegister : tr.auth.switchToLogin}
              </Text>
            </Pressable>

            <Text style={[typography.caption, { color: colors.textMuted }]}>
              {tr.auth.securityNotice}
            </Text>
          </View>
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
  primaryBtn: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space[4],
  },
  secondaryBtn: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.sm,
    borderWidth: borderWidth.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space[3],
  },
  linkBtn: {
    minHeight: touchTarget.minHeight,
    alignItems: 'center',
    justifyContent: 'center',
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
