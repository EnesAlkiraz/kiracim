import type { User } from '@supabase/supabase-js';
import type { LoginInput, RegisterInput } from '@kiracim/shared';
import { registerSchema, validatePasswordPolicy } from '@kiracim/shared';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import type { AccountProfile } from './domain-types';
import {
  applyLocalAccountProfile,
  ensureLocalDatabase,
  setCloudDataBridge,
} from './local-data-store';
import {
  fetchCloudProfile,
  mapAuthErrorMessage,
  pullLocalDatabase,
  pushLocalDatabase,
  upsertCloudProfile,
} from './supabase-data-store';

let activeUser: User | null = null;

export function isRemoteAuthEnabled(): boolean {
  return isSupabaseConfigured() && getSupabaseClient() !== null;
}

export function getActiveCloudUser(): User | null {
  return activeUser;
}

export function isCloudSignedIn(): boolean {
  return isRemoteAuthEnabled() && activeUser !== null;
}

async function bindAuthenticatedUser(user: User): Promise<AccountProfile> {
  activeUser = user;
  const profile = await fetchCloudProfile(user);
  setCloudDataBridge({
    storageSuffix: user.id,
    pull: () => pullLocalDatabase(user.id, profile),
    push: (db) => pushLocalDatabase(user.id, db),
  });
  await ensureLocalDatabase();
  const applied = await applyLocalAccountProfile({
    ...profile,
    userId: user.id,
    accountId: user.id,
    email: user.email ?? profile.email,
    emailVerified: Boolean(user.email_confirmed_at) || profile.emailVerified,
  });
  try {
    await upsertCloudProfile(applied);
  } catch {
    /* Şema henüz uygulanmamış olsa da oturum yerelde açılır. */
  }
  return applied;
}

export async function restoreCloudSession(): Promise<AccountProfile | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client.auth.getSession();
  if (error) throw new Error(mapAuthErrorMessage(error.message));
  const user = data.session?.user ?? null;
  if (!user) {
    activeUser = null;
    setCloudDataBridge(null);
    return null;
  }
  return bindAuthenticatedUser(user);
}

export async function signInWithEmail(input: LoginInput): Promise<AccountProfile> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Bulut oturumu yapılandırılmadı.');
  const { data, error } = await client.auth.signInWithPassword({
    email: input.email.trim().toLowerCase(),
    password: input.password,
  });
  if (error) throw new Error(mapAuthErrorMessage(error.message));
  if (!data.user) throw new Error('Giriş tamamlanamadı.');
  return bindAuthenticatedUser(data.user);
}

export async function signUpWithEmail(input: RegisterInput): Promise<{
  profile: AccountProfile | null;
  verificationRequired: boolean;
}> {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? 'Kayıt bilgileri geçersiz.');
  }
  const policy = validatePasswordPolicy(parsed.data.password, parsed.data.email);
  if (!policy.valid) {
    throw new Error('Parola en az 10 karakter olmalı; büyük/küçük harf ve rakam içermelidir.');
  }
  const client = getSupabaseClient();
  if (!client) throw new Error('Bulut oturumu yapılandırılmadı.');
  const { data, error } = await client.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: {
        full_name: parsed.data.fullName,
        ...(parsed.data.phone ? { phone: parsed.data.phone } : {}),
      },
    },
  });
  if (error) throw new Error(mapAuthErrorMessage(error.message));
  if (!data.user) throw new Error('Kayıt tamamlanamadı.');
  if (!data.session) {
    return { profile: null, verificationRequired: true };
  }
  const profile = await bindAuthenticatedUser(data.user);
  const named = await applyLocalAccountProfile({
    ...profile,
    fullName: parsed.data.fullName,
    phone: parsed.data.phone ?? profile.phone,
  });
  try {
    await upsertCloudProfile(named);
  } catch {
    /* Profil yazılamasa da oturum açıktır. */
  }
  return { profile: named, verificationRequired: false };
}

export async function signOutCloud(): Promise<void> {
  const client = getSupabaseClient();
  activeUser = null;
  setCloudDataBridge(null);
  if (!client) return;
  const { error } = await client.auth.signOut();
  if (error) throw new Error(mapAuthErrorMessage(error.message));
}

export function subscribeCloudAuth(onChange: (signedIn: boolean) => void): () => void {
  const client = getSupabaseClient();
  if (!client) return () => undefined;
  const { data } = client.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') {
      activeUser = null;
      setCloudDataBridge(null);
      onChange(false);
    }
    if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
      onChange(true);
    }
  });
  return () => {
    data.subscription.unsubscribe();
  };
}
