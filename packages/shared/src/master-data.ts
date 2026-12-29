import type { BaseUnit, LocationType, Role, StorageType, UomCategory } from './enums';

export const BASE_UNIT_LABELS: Record<BaseUnit, string> = {
  KG: 'kg',
  LITRE: 'litre',
  PIECE: 'piece',
};

export const STORAGE_TYPE_LABELS: Record<StorageType, string> = {
  DRY: 'Dry',
  CHILLED: 'Chilled',
  FROZEN: 'Frozen',
};

export const LOCATION_TYPE_LABELS: Record<LocationType, string> = {
  STORE: 'Main store',
  COLD_ROOM: 'Cold room',
  FREEZER: 'Freezer',
  KITCHEN: 'Kitchen',
  VEHICLE: 'Vehicle',
  BIN: 'Bin',
};

export interface UnitOfMeasureRecord {
  id: string;
  code: string;
  description: string;
  category: UomCategory;
  baseUnit: BaseUnit;
  conversionFactor: string;
  active: boolean;
}

export interface OverGroupRecord {
  id: string;
  name: string;
  sortOrder: number;
  active: boolean;
}

export interface MajorGroupRecord {
  id: string;
  overGroupId: string;
  overGroupName: string;
  name: string;
  sortOrder: number;
  active: boolean;
}

export interface ItemGroupRecord {
  id: string;
  majorGroupId: string;
  majorGroupName: string;
  overGroupId: string;
  overGroupName: string;
  name: string;
  sortOrder: number;
  active: boolean;
}

export interface ItemRecord {
  id: string;
  code: string;
  name: string;
  category: string;
  itemGroupId: string | null;
  itemGroupName: string | null;
  majorGroupName: string | null;
  overGroupName: string | null;
  baseUnit: BaseUnit;
  purchaseUnit: string;
  conversionToBase: string;
  reorderLevel: string;
  /** The most to keep. Null means no limit was set. */
  maximumLevel: string | null;
  shelfLifeDays: number;
  storageType: StorageType;
  active: boolean;
  supplierIds: string[];
}

export interface SupplierRecord {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  taxNumber: string | null;
  paymentTermsDays: number;
  active: boolean;
  itemIds: string[];
}

export interface LocationRecord {
  id: string;
  name: string;
  type: LocationType;
  parentId: string | null;
  active: boolean;
}

export interface LoginResult {
  accessToken: string;
  user: {
    id: string;
    email: string;
    name: string;
    role: Role;
    organisationId: string;
    branchId: string | null;
  };
}
