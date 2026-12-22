import * as Linking from 'expo-linking';
import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppHeader } from '../components/AppHeader';
import { AppLockOverlay } from '../components/AppLockOverlay';
import { BottomTabBar, type AppSection } from '../components/BottomTabBar';
import { tr } from '../locales/tr';
import { loadAppLockSettings } from '../services/app-lock';
import { parseDeepLink } from '../services/deep-linking';
import { AccountScreen } from './AccountScreen';
import { ContractDetailScreen } from './ContractDetailScreen';
import { DashboardScreen } from './DashboardScreen';
import { PortfolioScreen } from './PortfolioScreen';
import { ReportsScreen } from './ReportsScreen';
import { SearchScreen } from './SearchScreen';
import { fetchProfile, subscribeLocalData, type AccountProfile } from '../services/api-client';
import { ensureLocalDatabase } from '../services/local-data-store';
import { useColors } from '../theme/useColors';
import { space, typography } from '../theme/tokens';

const SECTION_TITLES: Record<AppSection, string> = {
  dashboard: tr.dashboard.title,
  search: tr.search.title,
  reports: tr.reports.title,
  portfolio: tr.portfolio.properties,
  account: tr.account.title,
};

export function AuthScreen(): React.JSX.Element {
  const colors = useColors();
  const insets = useSafeAreaInsets();

  const [initializing, setInitializing] = useState(true);
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [section, setSection] = useState<AppSection>('dashboard');
  const [openContractId, setOpenContractId] = useState<string | null>(null);
  const [lockEnabled, setLockEnabled] = useState(false);
  const [lockPin, setLockPin] = useState('');
  const [lockMinutes, setLockMinutes] = useState('5');
  const [lockBiometric, setLockBiometric] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profileEmail, setProfileEmail] = useState('');
  const [pendingAddProperty, setPendingAddProperty] = useState(false);
  const [dashboardKey, setDashboardKey] = useState(0);
  const [pendingPropertyId, setPendingPropertyId] = useState<string | null>(null);
  const [pendingTenantId, setPendingTenantId] = useState<string | null>(null);

  const openContract = useCallback((contractId: string) => {
    setOpenContractId(contractId);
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
    const me = await fetchProfile();
    setProfile(me);
    setProfileName(me.fullName);
    setProfileEmail(me.email);
  }

  useEffect(() => {
    void loadLocalShell().finally(() => setInitializing(false));
  }, []);

  useEffect(() => {
    return subscribeLocalData(() => {
      setDashboardKey((value) => value + 1);
    });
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

  return (
    <View style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      {initializing || !profile ? (
        <View style={[styles.loading, { paddingTop: insets.top + space[6] }]}>
          <Text style={[typography.body, { color: colors.textSecondary }]}>{tr.local.loadingData}</Text>
        </View>
      ) : (
        <AppLockOverlay active>
          <View style={styles.shell}>
            <AppHeader title={SECTION_TITLES[section]} />
            <View style={styles.body}>
              {section === 'dashboard' ? (
                <DashboardScreen
                  refreshKey={dashboardKey}
                  onAddProperty={() => {
                    setPendingAddProperty(true);
                    setSection('portfolio');
                  }}
                  onOpenProperty={(propertyId) => {
                    setPendingPropertyId(propertyId);
                    setSection('portfolio');
                  }}
                />
              ) : null}
              {section === 'search' ? (
                <SearchScreen
                  refreshKey={dashboardKey}
                  onOpenContract={openContract}
                  onOpenProperty={(propertyId) => {
                    setPendingPropertyId(propertyId);
                    setSection('portfolio');
                  }}
                  onOpenTenant={(tenantId) => {
                    setPendingTenantId(tenantId);
                    setSection('portfolio');
                  }}
                />
              ) : null}
              {section === 'reports' ? (
                <ReportsScreen
                  refreshKey={dashboardKey}
                  onOpenProperty={(propertyId) => {
                    setPendingPropertyId(propertyId);
                    setSection('portfolio');
                  }}
                />
              ) : null}
              {section === 'portfolio' ? (
                <PortfolioScreen
                  onOpenContract={openContract}
                  refreshKey={dashboardKey}
                  openAddProperty={pendingAddProperty}
                  onAddPropertyConsumed={() => setPendingAddProperty(false)}
                  openPropertyId={pendingPropertyId}
                  openTenantId={pendingTenantId}
                  onOpenConsumed={() => {
                    setPendingPropertyId(null);
                    setPendingTenantId(null);
                  }}
                />
              ) : null}
              {section === 'account' ? (
                <AccountScreen
                  profile={profile}
                  profileName={profileName}
                  profileEmail={profileEmail}
                  onProfileName={setProfileName}
                  onProfileEmail={setProfileEmail}
                  onProfileSaved={(next) => {
                    setProfile(next);
                    setProfileName(next.fullName);
                    setProfileEmail(next.email);
                  }}
                  lockEnabled={lockEnabled}
                  lockPin={lockPin}
                  lockMinutes={lockMinutes}
                  lockBiometric={lockBiometric}
                  onLockEnabled={setLockEnabled}
                  onLockPin={setLockPin}
                  onLockMinutes={setLockMinutes}
                  onLockBiometric={setLockBiometric}
                  onDataReset={async () => {
                    await loadLocalShell();
                    setDashboardKey((value) => value + 1);
                  }}
                />
              ) : null}
              {openContractId ? (
                <View style={[styles.contractOverlay, { backgroundColor: colors.bgCanvas }]}>
                  <ContractDetailScreen
                    contractId={openContractId}
                    onClose={() => {
                      setOpenContractId(null);
                      setDashboardKey((value) => value + 1);
                    }}
                  />
                </View>
              ) : null}
            </View>
            <BottomTabBar
              section={section}
              onChange={(next) => {
                setOpenContractId(null);
                setSection(next);
                if (next === 'dashboard') setDashboardKey((value) => value + 1);
              }}
            />
          </View>
        </AppLockOverlay>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  loading: {
    flex: 1,
    paddingHorizontal: space[4],
  },
  shell: {
    flex: 1,
  },
  body: {
    flex: 1,
  },
  contractOverlay: {
    ...StyleSheet.absoluteFill,
    padding: space[4],
  },
});
