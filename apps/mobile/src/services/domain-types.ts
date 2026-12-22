import type { LeaseLifecycleStatus } from '@kiracim/shared';

export interface SessionSummary {
  sessionId: string;
  deviceName: string;
  ipMasked: string | null;
  lastUsedAt: string;
  expiresAt: string;
  createdAt: string;
  isCurrent: boolean;
}

export interface AccountProfile {
  userId: string;
  accountId: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: 'owner';
  emailVerified: boolean;
  totpEnabled: boolean;
  accountStatus: string;
}

export type PropertyKind = 'house' | 'apartment' | 'shop';
export type PropertyStatus = 'rented' | 'vacant' | 'renovation';

export interface MaintenanceNote {
  id: string;
  text: string;
  done: boolean;
  createdAt: string;
}

export interface PropertySummary {
  id: string;
  name: string;
  city: string;
  district: string;
  ageYears: number | null;
  version: number;
  kind: PropertyKind;
  status: PropertyStatus;
  monthlyRentMinor: number;
  duesMinor: number;
  depositMinor: number;
  paymentDay: number;
  notes: string;
  tenantId: string | null;
  tenantName: string | null;
  maintenanceNotes: MaintenanceNote[];
}

export interface UnitSummary {
  id: string;
  propertyId: string;
  unitNumber: string;
  occupancyStatus: 'vacant' | 'occupied';
  version: number;
}

export interface TenantSummary {
  id: string;
  fullName: string;
  phone: string | null;
  version: number;
  email: string | null;
  startDate: string | null;
  endDate: string | null;
  propertyId: string | null;
  propertyName: string | null;
  monthlyRentMinor: number | null;
}

export interface PanelSummary {
  totalProperties: number;
  activeTenants: number;
  totalUnits: number;
  vacantUnits: number;
  occupancyRatePercent: number;
  renovationProperties: number;
  vacantProperties: number;
  monthlyExpectedRent: { currency: string; amountMinor: number }[];
  monthlyRecordedRent: { currency: string; amountMinor: number }[];
  priorityCards: {
    kind: string;
    title: string;
    subtitle: string;
    dueOrEventDate: string | null;
  }[];
  disclaimer: string;
}

export interface SearchHit {
  type: 'property' | 'tenant' | 'contract' | 'rent';
  id: string;
  title: string;
  subtitle: string;
  propertyId?: string;
  tenantId?: string;
}

export interface RentYieldRow {
  propertyId: string;
  propertyName: string;
  unitLabel: string;
  tenantName: string | null;
  currentMonthlyRentMinor: number | null;
  currency: string | null;
  collectedYtdMinor: number;
}

export interface YearlyRentSummary {
  year: number;
  currency: string;
  months: { month: number; expectedMinor: number; recordedMinor: number }[];
  totalExpectedMinor: number;
  totalRecordedMinor: number;
  disclaimer: string;
}

export interface LeaseContractDetail {
  id: string;
  unitId: string;
  tenancyId: string;
  startDate: string;
  endDate: string | null;
  monthlyRentMinor: number;
  currency: string;
  paymentDay: number;
  lifecycleStatus: LeaseLifecycleStatus;
  version: number;
}

export interface RentPeriodSummary {
  id: string;
  contractId: string;
  dueDate: string;
  amountMinor: number;
  currency: string;
  paymentStatus: 'pending' | 'paid' | 'partial' | 'cancelled';
  paidAmountMinor?: number;
  version: number;
}