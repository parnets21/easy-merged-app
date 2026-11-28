import {
  canAccess,
  canPerform,
  setLivePermissions,
  clearLivePermissions,
  hasLivePermissions,
  onPermissionsChange,
  hasFeature,
  getSubscription,
} from '../src/utils/permissions';

describe('permissions (static fallback)', () => {
  beforeEach(() => clearLivePermissions());

  it('gives owners full access', () => {
    expect(canAccess('Company Owner', 'accounts')).toBe(true);
    expect(canAccess('Wholesaler', 'profit_loss')).toBe(true);
  });

  it('limits non-owner roles to their module list', () => {
    expect(canAccess('Accountant', 'invoices')).toBe(true);
    expect(canAccess('Accountant', 'warehouses')).toBe(false);
    expect(canAccess('Warehouse Staff', 'sales')).toBe(false);
  });

  it('fails open for unknown or missing roles', () => {
    expect(canAccess(null, 'sales')).toBe(true);
    expect(canAccess('Mystery', 'sales')).toBe(true);
  });

  it('canPerform falls back to module access without live data', () => {
    expect(canPerform('Accountant', 'invoices', 'delete')).toBe(true);
    expect(canPerform('Accountant', 'warehouses', 'view')).toBe(false);
  });
});

describe('permissions (live, same data as web)', () => {
  afterEach(() => clearLivePermissions());

  const live = {
    products: { view: true, create: false, edit: true, delete: false },
    sales: { view: false, create: false },
    staff_mgmt: { view: true, create: true },
    invoices: { view: true, payment: true },
  };

  it('live view flag overrides the static role table', () => {
    // Static table would hide warehouses for an Accountant, live grants it.
    setLivePermissions({ warehouses: { view: true } });
    expect(canAccess('Accountant', 'warehouses')).toBe(true);
    // Static table would allow sales for an owner, live (plan limit) denies it.
    setLivePermissions(live);
    expect(canAccess('Company Owner', 'sales')).toBe(false);
  });

  it('canPerform reads exact action flags', () => {
    setLivePermissions(live);
    expect(canPerform('Manager', 'products', 'edit')).toBe(true);
    expect(canPerform('Manager', 'products', 'create')).toBe(false);
    expect(canPerform('Manager', 'invoices', 'payment')).toBe(true);
    expect(canPerform('Manager', 'invoices', 'cancel')).toBe(false);
  });

  it('maps mobile-only keys to the backend module', () => {
    setLivePermissions(live);
    expect(canAccess('Manager', 'product_search')).toBe(true); // -> products
    expect(canAccess('Manager', 'staff')).toBe(true);          // -> staff_mgmt
  });

  it('modules missing from live data use the static fallback', () => {
    setLivePermissions({ products: { view: true } });
    expect(canAccess('Accountant', 'invoices')).toBe(true);
    expect(canAccess('Accountant', 'warehouses')).toBe(false);
  });

  it('ignores malformed live data', () => {
    setLivePermissions([1, 2]);
    expect(hasLivePermissions()).toBe(false);
    setLivePermissions(null);
    expect(hasLivePermissions()).toBe(false);
  });

  it('hasFeature follows the subscription plan (same rule as the web)', () => {
    clearLivePermissions();
    expect(hasFeature('Company Owner', 'bulk_import')).toBe(false);        // no plan loaded
    expect(hasFeature('Super Admin', 'bulk_import')).toBe(true);           // never plan-limited
    setLivePermissions(live, { features: ['bulk_import', 'export'], enabled_modules: ['products'] });
    expect(hasFeature('Company Owner', 'bulk_import')).toBe(true);
    expect(hasFeature('Company Owner', 'inventory_advanced')).toBe(false);
    expect(getSubscription().enabled_modules).toEqual(['products']);
    clearLivePermissions();
    expect(getSubscription()).toBeNull();
  });

  it('notifies listeners on change and supports unsubscribe', () => {
    const fn = jest.fn();
    const off = onPermissionsChange(fn);
    setLivePermissions(live);
    clearLivePermissions();
    expect(fn).toHaveBeenCalledTimes(2);
    off();
    setLivePermissions(live);
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
