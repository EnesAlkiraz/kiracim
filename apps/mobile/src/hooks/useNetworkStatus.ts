import * as Network from 'expo-network';
import { useCallback, useEffect, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

export interface NetworkStatus {
  isConnected: boolean;
  isInternetReachable: boolean;
}

async function readNetworkStatus(): Promise<NetworkStatus> {
  try {
    const state = await Network.getNetworkStateAsync();
    const connected = state.isConnected === true;
    const reachable =
      state.isInternetReachable === true || (state.isInternetReachable === null && connected);
    return { isConnected: connected, isInternetReachable: reachable };
  } catch {
    return { isConnected: true, isInternetReachable: true };
  }
}

export function useNetworkStatus(): NetworkStatus {
  const [status, setStatus] = useState<NetworkStatus>({
    isConnected: true,
    isInternetReachable: true,
  });

  const refresh = useCallback(() => {
    void readNetworkStatus().then(setStatus);
  }, []);

  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener('change', (next: AppStateStatus) => {
      if (next === 'active') refresh();
    });
    const interval = setInterval(refresh, 12_000);
    return () => {
      sub.remove();
      clearInterval(interval);
    };
  }, [refresh]);

  return status;
}
