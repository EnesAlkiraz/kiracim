import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

function trimEnv(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

// Expo yalnızca `process.env.EXPO_PUBLIC_*` nokta erişimini web/native bundle'a gömer.
// `process.env[name]` dinamik okuma üretim derlemesinde boş kalır.
const supabaseUrl = trimEnv(process.env.EXPO_PUBLIC_SUPABASE_URL);
const supabaseAnonKey = trimEnv(process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY);

export function isSupabaseConfigured(): boolean {
  return supabaseUrl.length > 0 && supabaseAnonKey.length > 0;
}

function createSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  try {
    return createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        ...(Platform.OS !== 'web' ? { storage: AsyncStorage } : {}),
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: Platform.OS === 'web',
      },
    });
  } catch {
    return null;
  }
}

export const supabase: SupabaseClient | null = createSupabaseClient();

if (supabase && Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      void supabase.auth.startAutoRefresh();
    } else {
      void supabase.auth.stopAutoRefresh();
    }
  });
}

export function getSupabaseClient(): SupabaseClient | null {
  return supabase;
}
