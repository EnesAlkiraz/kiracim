import type React from 'react';
import { useEffect, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { EmptyState } from '../components/EmptyState';
import { loadOfflineSnapshot, saveOfflineProperties } from '../services/offline-cache';
import { tr } from '../locales/tr';
import {
  ApiClientError,
  archiveProperty,
  archiveTenant,
  createProperty,
  createTenant,
  createUnit,
  listProperties,
  listTenants,
  listUnits,
  type PropertySummary,
  type TenantSummary,
  type UnitSummary,
} from '../services/api-client';
import {
  borderWidth,
  darkColors,
  lightColors,
  radius,
  space,
  touchTarget,
  typography,
} from '../theme/tokens';

export function PortfolioScreen(): React.JSX.Element {
  const colors = useColorScheme() === 'dark' ? darkColors : lightColors;
  const [tab, setTab] = useState<'properties' | 'tenants'>('properties');
  const [query, setQuery] = useState('');
  const [properties, setProperties] = useState<PropertySummary[]>([]);
  const [tenants, setTenants] = useState<TenantSummary[]>([]);
  const [units, setUnits] = useState<UnitSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [phone, setPhone] = useState('');
  const [unitNumber, setUnitNumber] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);

  async function reload(): Promise<void> {
    setErrorText(null);
    try {
      if (tab === 'properties') {
        const rows = await listProperties(query.trim());
        setProperties(rows);
        await saveOfflineProperties(rows);
        if (selectedId) setUnits(await listUnits(selectedId));
      } else {
        setTenants(await listTenants(query.trim()));
      }
    } catch (err) {
      if (tab === 'properties') {
        const snapshot = await loadOfflineSnapshot();
        if (snapshot && snapshot.properties.length > 0) {
          setProperties(snapshot.properties);
          setErrorText(null);
          return;
        }
      }
      setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError);
    }
  }

  useEffect(() => {
    void reload();
  }, [tab]);

  async function saveProperty(): Promise<void> {
    await createProperty({ name, addressLine: address, city, district });
    setName('');
    setAddress('');
    setCity('');
    setDistrict('');
    await reload();
  }

  async function saveTenant(): Promise<void> {
    await createTenant(phone.trim() ? { fullName: name, phone: phone.trim() } : { fullName: name });
    setName('');
    setPhone('');
    await reload();
  }

  const card = { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault };
  const inputStyle = {
    backgroundColor: colors.bgSubtle,
    borderColor: colors.borderDefault,
    color: colors.textPrimary,
  };

  return (
    <View style={[styles.card, card]}>
      <View style={styles.row}>
        <Pressable accessibilityRole="button" onPress={() => setTab('properties')}>
          <Text
            style={[
              typography.label,
              { color: tab === 'properties' ? colors.accentPrimary : colors.textSecondary },
            ]}
          >
            {tr.portfolio.properties}
          </Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => setTab('tenants')}>
          <Text
            style={[
              typography.label,
              { color: tab === 'tenants' ? colors.accentPrimary : colors.textSecondary },
            ]}
          >
            {tr.portfolio.tenants}
          </Text>
        </Pressable>
      </View>
      <TextInput
        accessibilityLabel={tr.portfolio.searchPlaceholder}
        value={query}
        onChangeText={setQuery}
        onSubmitEditing={() => void reload()}
        placeholder={tr.portfolio.searchPlaceholder}
        placeholderTextColor={colors.textMuted}
        style={[styles.input, inputStyle]}
      />
      {errorText ? (
        <Text style={[typography.caption, { color: colors.statusDangerFg }]}>{errorText}</Text>
      ) : null}

      {tab === 'properties' ? (
        <>
          <FlatList
            data={properties}
            keyExtractor={(item) => item.id}
            scrollEnabled={false}
            initialNumToRender={12}
            maxToRenderPerBatch={8}
            windowSize={5}
            removeClippedSubviews
            ListEmptyComponent={<EmptyState message={tr.portfolio.emptyProperties} />}
            renderItem={({ item }) => (
              <View style={styles.row}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    void listUnits(item.id).then((rows) => {
                      setSelectedId(item.id);
                      setUnits(rows);
                    })
                  }
                  style={styles.flex}
                >
                  <Text style={[typography.label, { color: colors.textPrimary }]}>{item.name}</Text>
                  <Text style={[typography.caption, { color: colors.textSecondary }]}>
                    {item.district} / {item.city}
                    {item.ageYears !== null ? ` · ${tr.portfolio.age} ${item.ageYears}` : ''}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tr.portfolio.archive}
                  onPress={() => void archiveProperty(item.id, item.version).then(() => reload())}
                >
                  <Text style={[typography.caption, { color: colors.statusDangerFg }]}>
                    {tr.portfolio.archive}
                  </Text>
                </Pressable>
              </View>
            )}
          />
          {selectedId ? (
            <>
              {units.map((unit) => (
                <Text key={unit.id} style={[typography.caption, { color: colors.textSecondary }]}>
                  {unit.unitNumber} ·{' '}
                  {unit.occupancyStatus === 'occupied'
                    ? tr.portfolio.occupied
                    : tr.portfolio.vacant}
                </Text>
              ))}
              <TextInput
                accessibilityLabel={tr.portfolio.unitNumber}
                value={unitNumber}
                onChangeText={setUnitNumber}
                placeholder={tr.portfolio.unitNumber}
                placeholderTextColor={colors.textMuted}
                style={[styles.input, inputStyle]}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr.portfolio.addUnit}
                onPress={() =>
                  void createUnit(selectedId, unitNumber).then(() => {
                    setUnitNumber('');
                    return reload();
                  })
                }
                style={[styles.button, { backgroundColor: colors.accentPrimary }]}
              >
                <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
                  {tr.portfolio.addUnit}
                </Text>
              </Pressable>
            </>
          ) : null}
          <TextInput
            accessibilityLabel={tr.portfolio.name}
            value={name}
            onChangeText={setName}
            placeholder={tr.portfolio.name}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, inputStyle]}
          />
          <TextInput
            accessibilityLabel={tr.portfolio.address}
            value={address}
            onChangeText={setAddress}
            placeholder={tr.portfolio.address}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, inputStyle]}
          />
          <TextInput
            accessibilityLabel={tr.portfolio.city}
            value={city}
            onChangeText={setCity}
            placeholder={tr.portfolio.city}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, inputStyle]}
          />
          <TextInput
            accessibilityLabel={tr.portfolio.district}
            value={district}
            onChangeText={setDistrict}
            placeholder={tr.portfolio.district}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, inputStyle]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr.portfolio.addProperty}
            onPress={() =>
              void saveProperty().catch((err: unknown) =>
                setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
              )
            }
            style={[styles.button, { backgroundColor: colors.accentPrimary }]}
          >
            <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
              {tr.portfolio.addProperty}
            </Text>
          </Pressable>
        </>
      ) : (
        <>
          <FlatList
            data={tenants}
            keyExtractor={(item) => item.id}
            scrollEnabled={false}
            initialNumToRender={12}
            maxToRenderPerBatch={8}
            windowSize={5}
            removeClippedSubviews
            ListEmptyComponent={<EmptyState message={tr.portfolio.emptyTenants} />}
            renderItem={({ item }) => (
              <View style={styles.row}>
                <Text style={[typography.label, styles.flex, { color: colors.textPrimary }]}>
                  {item.fullName}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tr.portfolio.archive}
                  onPress={() => void archiveTenant(item.id, item.version).then(() => reload())}
                >
                  <Text style={[typography.caption, { color: colors.statusDangerFg }]}>
                    {tr.portfolio.archive}
                  </Text>
                </Pressable>
              </View>
            )}
          />
          <TextInput
            accessibilityLabel={tr.portfolio.name}
            value={name}
            onChangeText={setName}
            placeholder={tr.portfolio.name}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, inputStyle]}
          />
          <TextInput
            accessibilityLabel={tr.portfolio.phone}
            value={phone}
            onChangeText={setPhone}
            placeholder={tr.portfolio.phone}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, inputStyle]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr.portfolio.addTenant}
            onPress={() =>
              void saveTenant().catch((err: unknown) =>
                setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
              )
            }
            style={[styles.button, { backgroundColor: colors.accentPrimary }]}
          >
            <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
              {tr.portfolio.addTenant}
            </Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.md,
    borderWidth: borderWidth.hairline,
    padding: space[4],
    gap: space[3],
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[2],
    minHeight: touchTarget.minHeight,
  },
  flex: { flex: 1 },
  input: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.sm,
    borderWidth: borderWidth.hairline,
    paddingHorizontal: space[3],
    fontSize: typography.body.fontSize,
  },
  button: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
