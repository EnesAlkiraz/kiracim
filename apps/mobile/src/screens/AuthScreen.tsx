import * as Linking from 'expo-linking';
import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppHeader } from '../components/AppHeader';
import { BottomTabBar, type AppSection } from '../components/BottomTabBar';
import { tr } from '../locales/tr';
import { parseDeepLink } from '../services/deep-linking';
import { AccountScreen } from './AccountScreen';
import { ContractDetailScreen } from './ContractDetailScreen';
import { DashboardScreen } from './DashboardScreen';
import { LoginScreen } from './LoginScreen';
import { PortfolioScreen } from './PortfolioScreen';
import { ReportsScreen } from './ReportsScreen';
import { SearchScreen } from './SearchScreen';
import { fetchProfile, subscribeLocalData, type AccountProfile } from '../services/api-client';
import {
  getActiveCloudUser,
  isRemoteAuthEnabled,
  restoreCloudSession,
  subscribeCloudAuth,
} from '../services/cloud-session';
import { ensureLocalDatabase, setCloudDataBridge } from '../services/local-data-store';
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
  const remoteAuth = isRemoteAuthEnabled();

  const [initializing, setInitializing] = useState(true);
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [section, setSection] = useState<AppSection>('dashboard');
  const [openContractId, setOpenContractId] = useState<string | null>(null);
  const [profileName, setProfileName] = useState('');
  const [profileEmail, setProfileEmail] = useState('');
  const [pendingAddProperty, setPendingAddProperty] = useState(false);
  const [dashboardKey, setDashboardKey] = useState(0);
  const [pendingPropertyId, setPendingPropertyId] = useState<string | null>(null);
  const [pendingTenantId, setPendingTenantId] = useState<string | null>(null);
  const [loginVisible, setLoginVisible] = useState(false);
  const [cloudSignedIn, setCloudSignedIn] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);

  const applyProfile = useCallback((me: AccountProfile) => {
    setProfile(me);
    setProfileName(me.fullName);
    setProfileEmail(me.email);
  }, []);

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
    applyProfile(me);
  }

  async function loadRemoteShell(): Promise<void> {
    const me = await restoreCloudSession();
    if (me) {
      applyProfile(me);
      setCloudSignedIn(true);
      return;
    }
    setCloudSignedIn(false);
    await loadLocalShell();
  }

  useEffect(() => {
    let cancelled = false;
    async function boot(): Promise<void> {
      try {
        setBootError(null);
        if (remoteAuth) await loadRemoteShell();
        else await loadLocalShell();
      } catch {
        if (cancelled) return;
        setBootError(tr.auth.sessionLoadError);
        setCloudSignedIn(false);
        setCloudDataBridge(null);
        try {
          await loadLocalShell();
        } catch {
          if (!cancelled) setBootError(tr.auth.genericError);
        }
      } finally {
        if (!cancelled) setInitializing(false);
      }
    }
    void boot();
    return () => {
      cancelled = true;
    };
  }, [remoteAuth]);

  useEffect(() => {
    if (!remoteAuth) return undefined;
    return subscribeCloudAuth((signedIn) => {
      if (!signedIn) {
        setCloudSignedIn(false);
        setLoginVisible(false);
        setOpenContractId(null);
        setSection('dashboard');
        void loadLocalShell().then(() => {
          setDashboardKey((value) => value + 1);
        });
        return;
      }
      setCloudSignedIn(true);
    });
  }, [remoteAuth]);

  useEffect(() => {
    return subscribeLocalData(() => {
      setDashboardKey((value) => value + 1);
    });
  }, []);

  useEffect(() => {
    void Linking.getInitialURL().then(handleDeepLink);
    const sub = Linking.addEventListener('url', (event) => handleDeepLink(event.url));
    return () => sub.remove();
  }, [handleDeepLink]);

  if (initializing) {
    return (
      <View style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
        <View style={[styles.loading, { paddingTop: insets.top + space[6] }]}>
          <Text style={[typography.body, { color: colors.textSecondary }]}>
            {remoteAuth ? tr.auth.checkingSession : tr.local.loadingData}
          </Text>
        </View>
      </View>
    );
  }

  if (loginVisible && remoteAuth) {
    return (
      <LoginScreen
        onAuthenticated={(me) => {
          applyProfile(me);
          setCloudSignedIn(true);
          setLoginVisible(false);
          setDashboardKey((value) => value + 1);
        }}
        onCancel={() => setLoginVisible(false)}
      />
    );
  }

  if (!profile) {
    return (
      <View style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
        <View style={[styles.loading, { paddingTop: insets.top + space[6] }]}>
          <Text
            style={[
              typography.body,
              { color: bootError ? colors.statusDangerFg : colors.textSecondary },
            ]}
          >
            {bootError ?? tr.local.loadingData}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <View style={styles.shell}>
        <AppHeader title={SECTION_TITLES[section]} />
        {bootError ? (
          <Text
            style={[
              typography.caption,
              styles.bootError,
              { color: colors.statusDangerFg, backgroundColor: colors.statusDangerBg },
            ]}
          >
            {bootError}
          </Text>
        ) : null}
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
              onOpenReports={() => setSection('reports')}
              onOpenAccount={() => {
                if (remoteAuth && !cloudSignedIn && getActiveCloudUser() === null) {
                  setLoginVisible(true);
                  return;
                }
                setSection('account');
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
                applyProfile(next);
              }}
              onSignedOut={() => {
                setCloudSignedIn(false);
                setOpenContractId(null);
                setSection('dashboard');
                void loadLocalShell().then(() => {
                  setDashboardKey((value) => value + 1);
                });
              }}
              onDataReset={async () => {
                if (remoteAuth) await loadRemoteShell();
                else await loadLocalShell();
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
  bootError: {
    paddingHorizontal: space[4],
    paddingVertical: space[2],
  },
  contractOverlay: {
    ...StyleSheet.absoluteFill,
    padding: space[4],
  },
});
