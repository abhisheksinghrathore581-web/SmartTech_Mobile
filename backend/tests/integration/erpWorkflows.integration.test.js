const request = require('supertest');
const mongoose = require('mongoose');
const { startTestDatabase, clearTestDatabase, stopTestDatabase } = require('../fixtures/testDb.fixture');

const app = require('../../src/app');
const { runSeeds } = require('../../src/seeds/seed');
const Tenant = require('../../src/models/tenant.model');
const Role = require('../../src/models/role.model');
const Permission = require('../../src/models/permission.model');
const RolePermission = require('../../src/models/rolePermission.model');
const User = require('../../src/models/user.model');
const Brand = require('../../src/models/brand.model');
const Category = require('../../src/models/category.model');
const Product = require('../../src/models/product.model');
const Supplier = require('../../src/models/supplier.model');
const Customer = require('../../src/models/customer.model');
const IMEI = require('../../src/models/imei.model');
const SalesItemIMEI = require('../../src/models/salesItemIMEI.model');
const StockMovement = require('../../src/models/stockMovement.model');

describe('SmartTech Mobile ERP API & Business Logic Integration Tests', () => {
  beforeAll(async () => {
    await startTestDatabase();
  }, 60000);

  afterEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  async function setupAuthenticatedOwner() {
    const seedResult = await runSeeds();
    const tenant = seedResult.tenant;
    const ownerRole = await Role.findOne({ tenantId: tenant._id, name: 'Owner' });
    const salesRole = await Role.findOne({ tenantId: tenant._id, name: 'Sales Executive' });

    const ownerUser = await User.create({
      tenantId: tenant._id,
      roleId: ownerRole._id,
      email: 'owner@smarttech.local',
      password: 'OwnerPass123!',
      status: 'active'
    });

    const salesUser = await User.create({
      tenantId: tenant._id,
      roleId: salesRole._id,
      email: 'sales@smarttech.local',
      password: 'SalesPass123!',
      status: 'active'
    });

    const ownerLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'owner@smarttech.local', password: 'OwnerPass123!' });

    const salesLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'sales@smarttech.local', password: 'SalesPass123!' });

    return {
      tenant,
      ownerUser,
      salesUser,
      ownerToken: ownerLogin.body.data.token,
      salesToken: salesLogin.body.data.token,
      ownerLoginBody: ownerLogin.body
    };
  }

  test('health endpoint works and seed script is idempotent on repeated runs', async () => {
    const healthRes = await request(app).get('/api/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.success).toBe(true);
    expect(healthRes.body.data.databaseStatus).toBe('connected');

    const firstRun = await runSeeds();
    const secondRun = await runSeeds();

    expect(secondRun.tenant._id.toString()).toBe(firstRun.tenant._id.toString());
    expect(await Tenant.countDocuments()).toBe(1);
    expect(await Role.countDocuments()).toBe(firstRun.rolesCount);
    expect(await Permission.countDocuments()).toBe(firstRun.permissionsCount);
    expect(await RolePermission.countDocuments()).toBe(firstRun.rolePermissionCount);

    const superAdminRole = await Role.findOne({ name: 'Super Admin', tenantId: null });
    expect(superAdminRole).toBeTruthy();
    expect(superAdminRole.tenantId).toBeNull();
    const superAdminPermCount = await RolePermission.countDocuments({ roleId: superAdminRole._id });
    expect(superAdminPermCount).toBe(firstRun.permissionsCount);

    if (process.env.SEED_SUPER_ADMIN_EMAIL) {
      const superAdminUser = await User.findOne({ email: process.env.SEED_SUPER_ADMIN_EMAIL.toLowerCase() });
      expect(superAdminUser).toBeTruthy();
      expect(superAdminUser.tenantId).toBeNull();
    }
  }, 30000);

  test('unauthenticated requests are rejected, empty DB returns zeroed dashboard metrics, and RBAC enforces permissions', async () => {
    const unauthRes = await request(app).get('/api/products');
    expect(unauthRes.status).toBe(401);

    const { ownerLoginBody, ownerToken, salesToken } = await setupAuthenticatedOwner();
    expect(ownerLoginBody.data.user.password).toBeUndefined();

    // Freshly seeded empty DB must return zeros and empty lists on /api/dashboard
    const emptyDashRes = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(emptyDashRes.status).toBe(200);
    expect(emptyDashRes.body.data.metrics.netSales).toBe(0);
    expect(emptyDashRes.body.data.metrics.netPurchases).toBe(0);
    expect(emptyDashRes.body.data.metrics.stockValue).toBe(0);
    expect(emptyDashRes.body.data.metrics.totalReceivables).toBe(0);
    expect(emptyDashRes.body.data.metrics.netProfit).toBe(0);
    expect(emptyDashRes.body.data.recentSales).toEqual([]);
    expect(emptyDashRes.body.data.openJobs).toEqual([]);

    // Sales Executive cannot create suppliers (only Inventory Staff/Manager/Owner/Super Admin can)
    const forbiddenRes = await request(app)
      .post('/api/suppliers')
      .set('Authorization', `Bearer ${salesToken}`)
      .send({ name: 'Unauthorized Supplier', phone: '9876543210' });
    expect(forbiddenRes.status).toBe(403);

    if (process.env.SEED_SUPER_ADMIN_EMAIL && process.env.SEED_SUPER_ADMIN_PASSWORD) {
      // Dedicated /api/auth/sa/login route is removed; Super Admin logs in via unified /api/auth/login
      const removedPortalRes = await request(app)
        .post('/api/auth/sa/login')
        .send({
          email: process.env.SEED_SUPER_ADMIN_EMAIL,
          password: process.env.SEED_SUPER_ADMIN_PASSWORD
        });
      expect(removedPortalRes.status).toBe(404);

      const superLoginRes = await request(app)
        .post('/api/auth/login')
        .send({
          email: process.env.SEED_SUPER_ADMIN_EMAIL,
          password: process.env.SEED_SUPER_ADMIN_PASSWORD
        });
      expect(superLoginRes.status).toBe(200);
      expect(superLoginRes.body.data.user.tenantId).toBeNull();
      expect(superLoginRes.body.data.user.isPlatformSuperAdmin).toBe(true);
      expect(superLoginRes.body.data.user.role.name).toBe('Super Admin');
      expect(superLoginRes.body.data.user.permissions.length).toBeGreaterThan(50);

      const superSuppliersRes = await request(app)
        .post('/api/suppliers')
        .set('Authorization', `Bearer ${superLoginRes.body.data.token}`)
        .send({ name: 'Super Admin Supplier', phone: '9811111111' });
      expect(superSuppliersRes.status).toBe(201);

      // Platform Super Admin APIs (/api/sa/*) reject regular store Owner with 403
      const ownerSaBlocked = await request(app)
        .get('/api/sa/overview')
        .set('Authorization', `Bearer ${ownerToken}`);
      expect(ownerSaBlocked.status).toBe(403);

      // Super Admin can view platform overview, list/create/update/suspend tenants, and inspect modules
      const saToken = superLoginRes.body.data.token;
      const saOverviewRes = await request(app)
        .get('/api/sa/overview')
        .set('Authorization', `Bearer ${saToken}`);
      expect(saOverviewRes.status).toBe(200);
      expect(saOverviewRes.body.data.metrics.activeTenants).toBe(1);

      const newTenantRes = await request(app)
        .post('/api/sa/tenants')
        .set('Authorization', `Bearer ${saToken}`)
        .send({
          businessName: 'City Mobile Hub',
          ownerName: 'Amit Shah',
          email: 'city@mobilehub.local',
          phone: '9822222222',
          state: 'Gujarat',
          adminEmail: 'amit@mobilehub.local',
          adminPassword: 'Password123!'
        });
      expect(newTenantRes.status).toBe(201);
      const createdTenantId = newTenantRes.body.data._id;

      const suspendRes = await request(app)
        .patch(`/api/sa/tenants/${createdTenantId}/status`)
        .set('Authorization', `Bearer ${saToken}`)
        .send({ status: 'suspended' });
      expect(suspendRes.status).toBe(200);
      expect(suspendRes.body.data.status).toBe('suspended');

      const modulesRes = await request(app)
        .get(`/api/sa/tenants/${createdTenantId}/modules`)
        .set('Authorization', `Bearer ${saToken}`);
      expect(modulesRes.status).toBe(200);
      expect(modulesRes.body.data.roles.length).toBeGreaterThanOrEqual(6);
      expect(modulesRes.body.data.enabledModules).toContain('warranty');

      const updateModulesRes = await request(app)
        .put(`/api/sa/tenants/${createdTenantId}/modules`)
        .set('Authorization', `Bearer ${saToken}`)
        .send({
          enabledModules: modulesRes.body.data.enabledModules.filter((m) => m !== 'warranty')
        });
      expect(updateModulesRes.status).toBe(200);
      expect(updateModulesRes.body.data.enabledModules).not.toContain('warranty');

      // Disabled module is blocked for that tenant's Owner login and API calls
      const activateRes = await request(app)
        .patch(`/api/sa/tenants/${createdTenantId}/status`)
        .set('Authorization', `Bearer ${saToken}`)
        .send({ status: 'active' });
      expect(activateRes.status).toBe(200);

      const tenantOwnerLoginRes = await request(app)
        .post('/api/auth/login')
        .send({ email: 'amit@mobilehub.local', password: 'Password123!' });
      expect(tenantOwnerLoginRes.status).toBe(200);
      const tenantOwnerToken = tenantOwnerLoginRes.body.data.token;
      expect(tenantOwnerLoginRes.body.data.user.permissions.some((p) => p.startsWith('service_job:'))).toBe(false);

      const blockedServiceJobsRes = await request(app)
        .get('/api/service-jobs')
        .set('Authorization', `Bearer ${tenantOwnerToken}`);
      expect(blockedServiceJobsRes.status).toBe(403);

      const serviceJobReadPerm = modulesRes.body.data.permissions.find(
        (p) => p.module === 'service_job' && p.action === 'read'
      );
      const tenantManagerRole = modulesRes.body.data.roles.find((r) => r.name === 'Manager');
      if (serviceJobReadPerm && tenantManagerRole) {
        const escalateRes = await request(app)
          .put(`/api/roles/${tenantManagerRole._id}/permissions`)
          .set('Authorization', `Bearer ${tenantOwnerToken}`)
          .send({ permissionIds: [serviceJobReadPerm._id] });
        expect(escalateRes.status).toBe(403);
      }

      // Re-enabling module restores access cleanly
      const restoreModulesRes = await request(app)
        .put(`/api/sa/tenants/${createdTenantId}/modules`)
        .set('Authorization', `Bearer ${saToken}`)
        .send({ enabledModules: modulesRes.body.data.enabledModules });
      expect(restoreModulesRes.status).toBe(200);
      expect(restoreModulesRes.body.data.enabledModules).toContain('warranty');

      // Creating a tenant rejects mismatched adminEmail/adminPassword pairs and duplicate adminEmail before creating tenant
      const partialCredsRes = await request(app)
        .post('/api/sa/tenants')
        .set('Authorization', `Bearer ${saToken}`)
        .send({
          businessName: 'Partial Mobile Store',
          ownerName: 'Test Owner',
          email: 'partial@mobilehub.local',
          phone: '9822222233',
          adminPassword: 'Password123!'
        });
      expect(partialCredsRes.status).toBe(400);

      const dupAdminEmailRes = await request(app)
        .post('/api/sa/tenants')
        .set('Authorization', `Bearer ${saToken}`)
        .send({
          businessName: 'Duplicate Login Store',
          ownerName: 'Test Owner',
          email: 'dup@mobilehub.local',
          phone: '9822222244',
          adminEmail: 'amit@mobilehub.local',
          adminPassword: 'Password123!'
        });
      expect(dupAdminEmailRes.status).toBe(409);

      // Dotted Gmail addresses are preserved consistently across tenant creation and /api/auth/login
      const dottedTenantRes = await request(app)
        .post('/api/sa/tenants')
        .set('Authorization', `Bearer ${saToken}`)
        .send({
          businessName: 'Dotted Gmail Mobile',
          ownerName: 'Ravi Verma',
          email: 'store.dotted@gmail.com',
          phone: '9822222255',
          adminEmail: 'Ravi.Verma@Gmail.com',
          adminPassword: 'Password123!'
        });
      expect(dottedTenantRes.status).toBe(201);
      expect(dottedTenantRes.body.data.adminEmail).toBe('ravi.verma@gmail.com');

      const dottedLoginRes = await request(app)
        .post('/api/auth/login')
        .send({ email: 'ravi.verma@gmail.com', password: 'Password123!' });
      expect(dottedLoginRes.status).toBe(200);
      expect(dottedLoginRes.body.data.user.email).toBe('ravi.verma@gmail.com');

      // Store email is editable by Super Admin, while existing Tenant Owner login email is read-only
      const dottedTenantId = dottedTenantRes.body.data._id;
      const updateStoreEmailRes = await request(app)
        .put(`/api/sa/tenants/${dottedTenantId}`)
        .set('Authorization', `Bearer ${saToken}`)
        .send({ email: 'updated.store@gmail.com' });
      expect(updateStoreEmailRes.status).toBe(200);
      expect(updateStoreEmailRes.body.data.email).toBe('updated.store@gmail.com');

      const blockedAdminEmailRes = await request(app)
        .put(`/api/sa/tenants/${dottedTenantId}`)
        .set('Authorization', `Bearer ${saToken}`)
        .send({ adminEmail: 'changed.owner@gmail.com' });
      expect(blockedAdminEmailRes.status).toBe(403);

      // Super Admin can still change a tenant Owner's password via Edit Tenant Profile
      const updatePwdRes = await request(app)
        .put(`/api/sa/tenants/${dottedTenantId}`)
        .set('Authorization', `Bearer ${saToken}`)
        .send({
          businessName: 'Dotted Gmail Mobile',
          ownerName: 'Ravi Verma',
          phone: '9822222255',
          adminPassword: 'NewTenantPass99!'
        });
      expect(updatePwdRes.status).toBe(200);
      expect(updatePwdRes.body.data.adminEmail).toBe('ravi.verma@gmail.com');

      const oldPwdLoginRes = await request(app)
        .post('/api/auth/login')
        .send({ email: 'ravi.verma@gmail.com', password: 'Password123!' });
      expect(oldPwdLoginRes.status).toBe(401);

      const newPwdLoginRes = await request(app)
        .post('/api/auth/login')
        .send({ email: 'ravi.verma@gmail.com', password: 'NewTenantPass99!' });
      expect(newPwdLoginRes.status).toBe(200);
      expect(newPwdLoginRes.body.data.user.email).toBe('ravi.verma@gmail.com');
    }

    // Authenticated user can view and edit own profile and change password; Owner email stays read-only while Store Email and regular users' profile emails are editable
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(meRes.status).toBe(200);

    const blockedOwnerProfileEmailRes = await request(app)
      .put('/api/auth/profile')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: 'different.owner@smarttech.local' });
    expect(blockedOwnerProfileEmailRes.status).toBe(403);

    const allowedStoreEmailRes = await request(app)
      .put('/api/tenant')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: 'store.contact@smarttech.local' });
    expect(allowedStoreEmailRes.status).toBe(200);
    expect(allowedStoreEmailRes.body.data.email).toBe('store.contact@smarttech.local');

    const salesProfileEmailRes = await request(app)
      .put('/api/auth/profile')
      .set('Authorization', `Bearer ${salesToken}`)
      .send({ email: 'sales.updated@smarttech.local' });
    expect(salesProfileEmailRes.status).toBe(200);
    expect(salesProfileEmailRes.body.data.email).toBe('sales.updated@smarttech.local');

    const wrongPwdRes = await request(app)
      .put('/api/auth/profile')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ currentPassword: 'WrongPassword!', newPassword: 'NewOwnerPass123!' });
    expect(wrongPwdRes.status).toBe(400);

    const updateProfileRes = await request(app)
      .put('/api/auth/profile')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Store Owner Updated',
        phone: '9876501234',
        currentPassword: 'OwnerPass123!',
        newPassword: 'NewOwnerPass123!'
      });
    expect(updateProfileRes.status).toBe(200);
    expect(updateProfileRes.body.data.name).toBe('Store Owner Updated');
    expect(updateProfileRes.body.data.phone).toBe('9876501234');
    expect(updateProfileRes.body.data.password).toBeUndefined();

    const reloginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'owner@smarttech.local', password: 'NewOwnerPass123!' });
    expect(reloginRes.status).toBe(200);
    expect(reloginRes.body.data.user.name).toBe('Store Owner Updated');
  }, 30000);

  test('tenant isolation blocks cross-tenant references and invalid ObjectIds are rejected', async () => {
    const { ownerToken } = await setupAuthenticatedOwner();

    // Invalid ObjectId
    const badIdRes = await request(app)
      .get('/api/products/not-an-object-id')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(badIdRes.status).toBe(400);

    // Cross-tenant spoofing in body
    const otherTenant = await Tenant.create({
      businessName: 'Other Store',
      ownerName: 'Other Owner',
      email: 'other@store.local',
      phone: '8888888888'
    });
    const otherBrand = await Brand.create({ tenantId: otherTenant._id, name: 'OtherBrand' });
    const otherCategory = await Category.create({ tenantId: otherTenant._id, name: 'OtherCat' });

    const spoofRes = await request(app)
      .post('/api/brands')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ tenantId: otherTenant._id.toString(), name: 'SpoofBrand' });
    expect(spoofRes.status).toBe(403);

    // Cross-tenant product reference (brandId belonging to otherTenant)
    const crossRefRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        brandId: otherBrand._id.toString(),
        categoryId: otherCategory._id.toString(),
        sku: 'CROSS-001',
        name: 'Cross Tenant Phone',
        gstRate: 18,
        mrp: 10000,
        purchasePrice: 8000,
        sellingPrice: 9500
      });
    expect(crossRefRes.status).toBe(403);
  }, 30000);

  test('full ERP inventory lifecycle: purchase -> IMEI -> sale -> return limits -> stock adjustment -> payment allocation', async () => {
    const { ownerToken } = await setupAuthenticatedOwner();

    const brandRes = await request(app)
      .post('/api/brands')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Samsung' });
    expect(brandRes.status).toBe(201);
    const brandId = brandRes.body.data._id;

    const catRes = await request(app)
      .post('/api/categories')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Smartphones', type: 'smartphone', defaultGst: 18, trackImei: true });
    expect(catRes.status).toBe(201);
    const categoryId = catRes.body.data._id;

    const prodRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        brandId,
        categoryId,
        sku: 'SAM-S24-256',
        name: 'Galaxy S24',
        gstRate: 18,
        mrp: 79999,
        purchasePrice: 65000,
        sellingPrice: 74999,
        trackImei: true
      });
    expect(prodRes.status).toBe(201);
    const productId = prodRes.body.data._id;

    const supplierRes = await request(app)
      .post('/api/suppliers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Mobile Hub Distro', phone: '9898989898' });
    expect(supplierRes.status).toBe(201);
    const supplierId = supplierRes.body.data._id;

    const customerRes = await request(app)
      .post('/api/customers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Rahul Patel', phone: '9797979797', customerType: 'retail' });
    expect(customerRes.status).toBe(201);
    const customerId = customerRes.body.data._id;

    // 1. Purchase 2 IMEI-tracked units
    const purchaseRes = await request(app)
      .post('/api/purchases')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        supplierId,
        purchaseNumber: 'PO-2026-001',
        items: [
          {
            productId,
            quantity: 2,
            unitPrice: 65000,
            gstRate: 18,
            imeis: [
              { imeiNumber: '351111111111111', serialNumber: 'SN1' },
              { imeiNumber: '352222222222222', serialNumber: 'SN2' }
            ]
          }
        ]
      });
    expect(purchaseRes.status).toBe(201);
    const purchaseId = purchaseRes.body.data._id;
    const purchaseItemId = purchaseRes.body.data.items[0]._id;
    const imei1Id = purchaseRes.body.data.items[0].imeis[0]._id;
    const imei2Id = purchaseRes.body.data.items[0].imeis[1]._id;

    let prodDoc = await Product.findById(productId);
    expect(prodDoc.currentStock).toBe(2);

    // 2. Sell 1 IMEI unit (partial payment of 20,000)
    const saleRes = await request(app)
      .post('/api/sales')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        customerId,
        invoiceNumber: 'STM-2026-001',
        paidAmount: 20000,
        items: [
          {
            productId,
            quantity: 1,
            unitPrice: 70000,
            gstRate: 18,
            imeiIds: [imei1Id]
          }
        ]
      });
    expect(saleRes.status).toBe(201);
    const saleId = saleRes.body.data._id;
    const salesItemId = saleRes.body.data.items[0]._id;
    expect(saleRes.body.data.paymentStatus).toBe('partial');

    prodDoc = await Product.findById(productId);
    expect(prodDoc.currentStock).toBe(1);
    expect((await IMEI.findById(imei1Id)).status).toBe('sold');

    // Attempt to sell already-sold IMEI must fail
    const doubleSaleRes = await request(app)
      .post('/api/sales')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        customerId,
        invoiceNumber: 'STM-2026-002',
        items: [{ productId, quantity: 1, unitPrice: 70000, gstRate: 18, imeiIds: [imei1Id] }]
      });
    expect(doubleSaleRes.status).toBe(409);

    // 3. Purchase return quantity restriction (purchased 2, sold 1 -> cannot return 2!)
    const overPurchaseRetRes = await request(app)
      .post('/api/purchase-returns')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        purchaseId,
        returnNumber: 'PR-2026-001',
        reason: 'Defective',
        items: [{ purchaseItemId, quantity: 2, imeiIds: [imei1Id, imei2Id] }]
      });
    expect(overPurchaseRetRes.status).toBe(400);

    // Valid purchase return of remaining in-stock unit (imei2Id)
    const validPurchaseRetRes = await request(app)
      .post('/api/purchase-returns')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        purchaseId,
        returnNumber: 'PR-2026-001',
        reason: 'Excess stock',
        items: [{ purchaseItemId, quantity: 1, imeiIds: [imei2Id] }]
      });
    expect(validPurchaseRetRes.status).toBe(201);
    expect((await Product.findById(productId)).currentStock).toBe(0);
    expect((await IMEI.findById(imei2Id)).status).toBe('returned_to_supplier');

    // 4. Sales return quantity restriction (sold 1 -> returning 2 must fail)
    const overSalesRetRes = await request(app)
      .post('/api/sales-returns')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        salesId: saleId,
        returnNumber: 'SR-2026-001',
        reason: 'Customer changed mind',
        items: [{ salesItemId, quantity: 2, imeiIds: [imei1Id] }]
      });
    expect(overSalesRetRes.status).toBe(400);

    // Valid sales return of 1 unit restores stock & IMEI while preserving SalesItemIMEI history
    const validSalesRetRes = await request(app)
      .post('/api/sales-returns')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        salesId: saleId,
        returnNumber: 'SR-2026-001',
        reason: 'Screen defect',
        items: [{ salesItemId, quantity: 1, imeiIds: [imei1Id] }]
      });
    expect(validSalesRetRes.status).toBe(201);
    expect((await Product.findById(productId)).currentStock).toBe(1);
    expect((await IMEI.findById(imei1Id)).status).toBe('in_stock');
    expect(await SalesItemIMEI.countDocuments({ salesItemId, imeiId: imei1Id })).toBe(1);

    // 5. Stock adjustment maintains consistent balance
    const adjRes = await request(app)
      .post('/api/stock-adjustments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        productId,
        imeiId: imei1Id,
        adjustmentNumber: 'ADJ-2026-001',
        adjustmentType: 'damage',
        quantity: 1,
        reason: 'Screen cracked in store'
      });
    expect(adjRes.status).toBe(201);
    expect((await Product.findById(productId)).currentStock).toBe(0);
    expect((await IMEI.findById(imei1Id)).status).toBe('damaged');
    const movements = await StockMovement.find({ productId }).sort({ createdAt: 1 }).lean();
    expect(movements).toHaveLength(6);
    expect(movements.map((m) => m.balanceAfter)).toEqual([1, 2, 1, 0, 1, 0]);

    // 6. Payment & allocation restrictions
    const paymentRes = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        paymentType: 'receipt',
        partyType: 'Customer',
        partyId: customerId,
        paymentNumber: 'PAY-2026-001',
        amount: 50000,
        paymentMode: 'upi',
        reference: 'UPI-REF-123'
      });
    expect(paymentRes.status).toBe(201);
    const paymentId = paymentRes.body.data._id;

    // Over-allocating beyond payment amount (50000) must fail
    const overAllocRes = await request(app)
      .post('/api/payment-allocations')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        paymentId,
        invoiceType: 'Sales',
        invoiceId: saleId,
        allocatedAmount: 55000
      });
    expect(overAllocRes.status).toBe(400);

    // Valid allocation updates Sales paid/balanceAmount
    const validAllocRes = await request(app)
      .post('/api/payment-allocations')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        paymentId,
        invoiceType: 'Sales',
        invoiceId: saleId,
        allocatedAmount: 50000
      });
    expect(validAllocRes.status).toBe(201);

    const updatedSaleRes = await request(app)
      .get(`/api/sales/${saleId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(updatedSaleRes.body.data.paidAmount).toBe(70000);
    expect(updatedSaleRes.body.data.balanceAmount).toBe(12600);
    expect(updatedSaleRes.body.data.paymentStatus).toBe('partial');

    // 7. Record an expense and service job, then verify /api/dashboard live summary
    const expenseRes = await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        category: 'Shop Rent',
        description: 'Monthly showroom rent',
        amount: 5000,
        paymentMode: 'bank_transfer'
      });
    expect(expenseRes.status).toBe(201);

    const jobRes = await request(app)
      .post('/api/service-jobs')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        customerId,
        imeiId: imei1Id,
        jobNumber: 'JOB-2026-001',
        warrantyType: 'store_warranty',
        issue: 'Display check',
        status: 'diagnosing'
      });
    expect(jobRes.status).toBe(201);

    const unauthDashRes = await request(app).get('/api/dashboard');
    expect(unauthDashRes.status).toBe(401);

    const dashRes = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.success).toBe(true);
    expect(dashRes.body.data.tenant.businessName).toBe('SmartTech Mobile');
    expect(dashRes.body.data.metrics.confirmedSalesCount).toBe(1);
    expect(dashRes.body.data.metrics.totalExpenses).toBe(5000);
    expect(dashRes.body.data.metrics.activeWarranties).toBe(1);
    expect(dashRes.body.data.recentSales).toHaveLength(1);
    expect(dashRes.body.data.openJobs).toHaveLength(1);
    expect(dashRes.body.data.metrics.paymentModeSplit).toEqual([{ name: 'UPI', value: 50000 }]);

    // 8. Verify Master Data GET lists include live customer/supplier balances and PUT updates persist
    // Sale 82600 was fully returned (SR-2026-001 = 82600), so net customer receivable is 0;
    // Purchase 153400 had 1 returned unit (76700) and no payment allocation, so supplier payable is 76700.
    const [customersListRes, suppliersListRes] = await Promise.all([
      request(app).get('/api/customers').set('Authorization', `Bearer ${ownerToken}`),
      request(app).get('/api/suppliers').set('Authorization', `Bearer ${ownerToken}`)
    ]);
    expect(customersListRes.status).toBe(200);
    expect(customersListRes.body.data).toHaveLength(1);
    expect(customersListRes.body.data[0].balance).toBe(0);

    expect(suppliersListRes.status).toBe(200);
    expect(suppliersListRes.body.data).toHaveLength(1);
    expect(suppliersListRes.body.data[0].balance).toBe(76700);

    const [
      updBrandRes,
      updCatRes,
      updProdRes,
      updCustRes,
      updSupRes
    ] = await Promise.all([
      request(app)
        .put(`/api/brands/${brandId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ origin: 'South Korea', supportContact: '1800-SAMSUNG' }),
      request(app)
        .put(`/api/categories/${categoryId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ defaultHsn: '8517' }),
      request(app)
        .put(`/api/products/${productId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ variant: '12GB/256GB / Onyx Black', sellingPrice: 73999 }),
      request(app)
        .put(`/api/customers/${customerId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ state: 'Gujarat', address: 'CG Road, Ahmedabad', openingBalance: 1500 }),
      request(app)
        .put(`/api/suppliers/${supplierId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ contactPerson: 'Suresh Mehta', paymentTerms: 'Net 15' })
    ]);
    expect(updBrandRes.status).toBe(200);
    expect(updBrandRes.body.data.origin).toBe('South Korea');
    expect(updCatRes.status).toBe(200);
    expect(updCatRes.body.data.defaultHsn).toBe('8517');
    expect(updProdRes.status).toBe(200);
    expect(updProdRes.body.data.variant).toBe('12GB/256GB / Onyx Black');
    expect(updCustRes.status).toBe(200);
    expect(updCustRes.body.data.state).toBe('Gujarat');
    expect(updSupRes.status).toBe(200);
    expect(updSupRes.body.data.paymentTerms).toBe('Net 15');

    const customersAfterOpenBalRes = await request(app)
      .get('/api/customers')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(customersAfterOpenBalRes.status).toBe(200);
    expect(customersAfterOpenBalRes.body.data[0].balance).toBe(1500);

    // 9. Verify enriched purchase/return lists, draft update -> confirm, payment check, and purchase cancellation
    const [poListRes, prListRes] = await Promise.all([
      request(app).get('/api/purchases').set('Authorization', `Bearer ${ownerToken}`),
      request(app).get('/api/purchase-returns').set('Authorization', `Bearer ${ownerToken}`)
    ]);
    expect(poListRes.status).toBe(200);
    expect(poListRes.body.data[0].supplierName).toBe('Mobile Hub Distro');
    expect(poListRes.body.data[0].returnedAmount).toBe(76700);
    expect(poListRes.body.data[0].balanceAmount).toBe(76700);

    expect(prListRes.status).toBe(200);
    expect(prListRes.body.data[0].purchaseNumber).toBe('PO-2026-001');
    expect(prListRes.body.data[0].supplierName).toBe('Mobile Hub Distro');

    const draftPoRes = await request(app)
      .post('/api/purchases')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        supplierId,
        purchaseNumber: 'PO-2026-002',
        status: 'draft',
        items: [{ productId, quantity: 1, unitPrice: 64000, gstRate: 18 }]
      });
    expect(draftPoRes.status).toBe(201);
    const draftPoId = draftPoRes.body.data._id;
    expect((await Product.findById(productId)).currentStock).toBe(0);

    const confirmDraftRes = await request(app)
      .put(`/api/purchases/${draftPoId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        status: 'received',
        items: [
          {
            productId,
            quantity: 1,
            unitPrice: 64000,
            gstRate: 18,
            imeis: [{ imeiNumber: '353333333333333' }]
          }
        ]
      });
    expect(confirmDraftRes.status).toBe(200);
    expect(confirmDraftRes.body.data.status).toBe('received');
    expect((await Product.findById(productId)).currentStock).toBe(1);

    const editConfirmedRes = await request(app)
      .put(`/api/purchases/${draftPoId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ supplierInvoiceNumber: 'EDIT-FAIL' });
    expect(editConfirmedRes.status).toBe(400);

    const supPayRes = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        paymentType: 'payment',
        partyType: 'Supplier',
        partyId: supplierId,
        paymentNumber: 'PAY-SUP-001',
        amount: 20000,
        paymentMode: 'bank_transfer',
        allocations: [{ invoiceType: 'Purchase', invoiceId: draftPoId, allocatedAmount: 20000 }]
      });
    expect(supPayRes.status).toBe(201);

    const paidCancelRes = await request(app)
      .patch(`/api/purchases/${draftPoId}/cancel`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(paidCancelRes.status).toBe(409);

    const cancellablePoRes = await request(app)
      .post('/api/purchases')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        supplierId,
        purchaseNumber: 'PO-2026-003',
        status: 'received',
        items: [
          {
            productId,
            quantity: 1,
            unitPrice: 64000,
            gstRate: 18,
            imeis: [{ imeiNumber: '354444444444444' }]
          }
        ]
      });
    expect(cancellablePoRes.status).toBe(201);
    const cancellablePoId = cancellablePoRes.body.data._id;
    expect((await Product.findById(productId)).currentStock).toBe(2);

    const cancelRes = await request(app)
      .patch(`/api/purchases/${cancellablePoId}/cancel`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.status).toBe('cancelled');
    expect((await Product.findById(productId)).currentStock).toBe(1);
    expect((await IMEI.findOne({ imeiNumber: '354444444444444' })).status).toBe('returned_to_supplier');

    // 10. Verify Inventory enriched IMEI registry & stock adjustment logs
    const [imeiListRes, adjListRes] = await Promise.all([
      request(app).get('/api/imeis').set('Authorization', `Bearer ${ownerToken}`),
      request(app).get('/api/stock-adjustments').set('Authorization', `Bearer ${ownerToken}`)
    ]);
    expect(imeiListRes.status).toBe(200);
    const tracked353 = imeiListRes.body.data.find((i) => i.imeiNumber === '353333333333333');
    expect(tracked353.productName).toBe('Galaxy S24');
    expect(tracked353.purchaseNumber).toBe('PO-2026-002');
    expect(tracked353.supplierName).toBe('Mobile Hub Distro');

    expect(adjListRes.status).toBe(200);
    expect(adjListRes.body.data).toHaveLength(1);
    expect(adjListRes.body.data[0].productName).toBe('Galaxy S24');
    expect(adjListRes.body.data[0].previousQty).toBe(1);
    expect(adjListRes.body.data[0].delta).toBe(-1);
    expect(adjListRes.body.data[0].newQty).toBe(0);

    // 11. Verify enriched Sales/SalesReturn lists, draft sale edit -> confirm, and invoice cancellation
    const [salesListRes, salesRetListRes] = await Promise.all([
      request(app).get('/api/sales').set('Authorization', `Bearer ${ownerToken}`),
      request(app).get('/api/sales-returns').set('Authorization', `Bearer ${ownerToken}`)
    ]);
    expect(salesListRes.status).toBe(200);
    expect(salesListRes.body.data[0].customerName).toBe('Rahul Patel');
    expect(salesListRes.body.data[0].returnedAmount).toBe(82600);
    expect(salesListRes.body.data[0].netBalanceAmount).toBe(0);
    expect(salesListRes.body.data[0].payLabel).toBe('Returned');
    expect(salesListRes.body.data[0].paymentMode).toBe('upi');

    expect(salesRetListRes.status).toBe(200);
    expect(salesRetListRes.body.data[0].invoiceNumber).toBe('STM-2026-001');
    expect(salesRetListRes.body.data[0].customerName).toBe('Rahul Patel');

    // Re-stock 1 IMEI unit via purchase so we can test draft -> confirm -> cancel sale
    const restockPoRes = await request(app)
      .post('/api/purchases')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        supplierId,
        purchaseNumber: 'PO-2026-004',
        status: 'received',
        items: [
          {
            productId,
            quantity: 1,
            unitPrice: 64000,
            gstRate: 18,
            imeis: [{ imeiNumber: '355555555555555' }]
          }
        ]
      });
    expect(restockPoRes.status).toBe(201);
    const freshImeiId = restockPoRes.body.data.items[0].imeis[0]._id;
    expect((await Product.findById(productId)).currentStock).toBe(2);

    const draftSaleRes = await request(app)
      .post('/api/sales')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        customerId,
        invoiceNumber: 'STM-2026-003',
        status: 'draft',
        items: [{ productId, quantity: 1, unitPrice: 72000, gstRate: 18 }]
      });
    expect(draftSaleRes.status).toBe(201);
    const draftSaleId = draftSaleRes.body.data._id;
    expect((await Product.findById(productId)).currentStock).toBe(2);

    const confirmDraftSaleRes = await request(app)
      .put(`/api/sales/${draftSaleId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        status: 'completed',
        items: [{ productId, quantity: 1, unitPrice: 72000, gstRate: 18, imeiIds: [freshImeiId] }]
      });
    expect(confirmDraftSaleRes.status).toBe(200);
    expect(confirmDraftSaleRes.body.data.status).toBe('completed');
    expect((await Product.findById(productId)).currentStock).toBe(1);
    expect((await IMEI.findById(freshImeiId)).status).toBe('sold');

    const editCompletedSaleRes = await request(app)
      .put(`/api/sales/${draftSaleId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ discount: 100 });
    expect(editCompletedSaleRes.status).toBe(400);

    // Cancelling original sale with return/payment must fail (409)
    const blockedCancelSaleRes = await request(app)
      .patch(`/api/sales/${saleId}/cancel`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(blockedCancelSaleRes.status).toBe(409);

    // Cancelling unpaid completed sale restores stock & IMEI to in_stock
    const cancelSaleRes = await request(app)
      .patch(`/api/sales/${draftSaleId}/cancel`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(cancelSaleRes.status).toBe(200);
    expect(cancelSaleRes.body.data.status).toBe('cancelled');
    expect((await Product.findById(productId)).currentStock).toBe(2);
    expect((await IMEI.findById(freshImeiId)).status).toBe('in_stock');

    // 12. Verify enriched ServiceJobs list, status update (sets completedAt), and delete
    const jobsListRes = await request(app)
      .get('/api/service-jobs')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(jobsListRes.status).toBe(200);
    expect(jobsListRes.body.data).toHaveLength(1);
    const jobId = jobsListRes.body.data[0]._id;
    expect(jobsListRes.body.data[0].productName).toContain('Galaxy S24');
    expect(jobsListRes.body.data[0].customerName).toBe('Rahul Patel');
    expect(jobsListRes.body.data[0].imeiNumber).toBe('351111111111111');

    const updJobRes = await request(app)
      .put(`/api/service-jobs/${jobId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ status: 'delivered', diagnosis: 'Replaced display flex', finalCost: 1200 });
    expect(updJobRes.status).toBe(200);
    expect(updJobRes.body.data.status).toBe('delivered');
    expect(updJobRes.body.data.completedAt).toBeTruthy();

    const delJobRes = await request(app)
      .delete(`/api/service-jobs/${jobId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(delJobRes.status).toBe(200);

    // 13. Verify enriched Payments, On-Account receipt balance adjustment, payment cancel, and Expense delete
    const paymentsListRes = await request(app)
      .get('/api/payments')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(paymentsListRes.status).toBe(200);
    const allocatedPay = paymentsListRes.body.data.find((p) => p.paymentNumber === 'PAY-2026-001');
    expect(allocatedPay.partyName).toBe('Rahul Patel');
    expect(allocatedPay.refNumber).toBe('STM-2026-001');

    // On-account receipt of 500 reduces Rahul Patel's openingBalance receivable (1500 -> 1000)
    const onAccountRes = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        paymentType: 'receipt',
        partyType: 'Customer',
        partyId: customerId,
        paymentNumber: 'REC-ONACCT-001',
        amount: 500,
        paymentMode: 'cash'
      });
    expect(onAccountRes.status).toBe(201);
    const onAccountId = onAccountRes.body.data._id;

    let custBalRes = await request(app).get('/api/customers').set('Authorization', `Bearer ${ownerToken}`);
    expect(custBalRes.body.data[0].balance).toBe(1000);

    // Cancelling the on-account receipt restores balance back to 1500
    const cancelOnAcctRes = await request(app)
      .patch(`/api/payments/${onAccountId}/cancel`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(cancelOnAcctRes.status).toBe(200);
    expect(cancelOnAcctRes.body.data.status).toBe('cancelled');

    custBalRes = await request(app).get('/api/customers').set('Authorization', `Bearer ${ownerToken}`);
    expect(custBalRes.body.data[0].balance).toBe(1500);

    const expListRes = await request(app).get('/api/expenses').set('Authorization', `Bearer ${ownerToken}`);
    expect(expListRes.status).toBe(200);
    expect(expListRes.body.data).toHaveLength(1);
    const expId = expListRes.body.data[0]._id;

    const delExpRes = await request(app)
      .delete(`/api/expenses/${expId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(delExpRes.status).toBe(200);

    // 14. Verify User & Staff Directory, enriched Roles with permissions, RolePermission updates, and AuditLogs
    const [rolesListRes, permsListRes] = await Promise.all([
      request(app).get('/api/roles').set('Authorization', `Bearer ${ownerToken}`),
      request(app).get('/api/permissions').set('Authorization', `Bearer ${ownerToken}`)
    ]);
    expect(rolesListRes.status).toBe(200);
    expect(rolesListRes.body.data.length).toBeGreaterThanOrEqual(6);
    const managerRole = rolesListRes.body.data.find((r) => r.name === 'Manager');
    expect(Array.isArray(managerRole.permissions)).toBe(true);
    expect(Array.isArray(managerRole.permissionIds)).toBe(true);
    expect(managerRole.permissions.length).toBeGreaterThan(0);

    const dashboardReadPerm = permsListRes.body.data.find((p) => p.module === 'dashboard' && p.action === 'read');
    expect(dashboardReadPerm).toBeTruthy();

    const newUserRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        roleId: managerRole._id,
        email: 'priya.mgr@smarttech.local',
        password: 'Password123!'
      });
    expect(newUserRes.status).toBe(201);
    const createdUserId = newUserRes.body.data._id;

    const newStaffRes = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        userId: createdUserId,
        name: 'Priya Rathore',
        phone: '9829045121',
        designation: 'Manager',
        joiningDate: '2026-04-01',
        salary: 42000
      });
    expect(newStaffRes.status).toBe(201);
    expect(newStaffRes.body.data.email).toBe('priya.mgr@smarttech.local');
    expect(newStaffRes.body.data.roleName).toBe('Manager');
    const createdStaffId = newStaffRes.body.data._id;

    const staffListRes = await request(app).get('/api/staff').set('Authorization', `Bearer ${ownerToken}`);
    expect(staffListRes.status).toBe(200);
    expect(staffListRes.body.data).toHaveLength(1);
    expect(staffListRes.body.data[0].roleName).toBe('Manager');

    const updStaffRes = await request(app)
      .put(`/api/staff/${createdStaffId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ salary: 45000 });
    expect(updStaffRes.status).toBe(200);
    expect(updStaffRes.body.data.salary).toBe(45000);

    const updRolePermsRes = await request(app)
      .put(`/api/roles/${managerRole._id}/permissions`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ permissionIds: [dashboardReadPerm._id] });
    expect(updRolePermsRes.status).toBe(200);
    expect(updRolePermsRes.body.data.permissions).toHaveLength(1);

    const createRoleRes = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Store Supervisor',
        description: 'Supervises billing and counter stock',
        isActive: true,
        permissionIds: [dashboardReadPerm._id]
      });
    expect(createRoleRes.status).toBe(201);
    expect(createRoleRes.body.data.name).toBe('Store Supervisor');

    const reservedRoleRes = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Owner', permissionIds: [] });
    expect(reservedRoleRes.status).toBe(400);

    const ownerRoleRecord = rolesListRes.body.data.find((r) => r.name === 'Owner');
    const deleteOwnerRes = await request(app)
      .delete(`/api/roles/${ownerRoleRecord._id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(deleteOwnerRes.status).toBe(403);

    const updCustomRoleRes = await request(app)
      .put(`/api/roles/${createRoleRes.body.data._id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ description: 'Updated supervisor description' });
    expect(updCustomRoleRes.status).toBe(200);
    expect(updCustomRoleRes.body.data.description).toBe('Updated supervisor description');

    const delCustomRoleRes = await request(app)
      .delete(`/api/roles/${createRoleRes.body.data._id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(delCustomRoleRes.status).toBe(200);

    const delStaffRes = await request(app)
      .delete(`/api/staff/${createdStaffId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(delStaffRes.status).toBe(200);

    const delUserRes = await request(app)
      .delete(`/api/users/${createdUserId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(delUserRes.status).toBe(200);

    const auditLogsRes = await request(app).get('/api/audit-logs').set('Authorization', `Bearer ${ownerToken}`);
    expect(auditLogsRes.status).toBe(200);
    expect(auditLogsRes.body.data.some((l) => l.module === 'staff' && l.action === 'CREATE')).toBe(true);

    // 15. Verify Tenant Profile & TenantSettings GET / PUT persistence
    const [updTenantRes, updSettingsRes] = await Promise.all([
      request(app)
        .put('/api/tenant')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ businessName: 'SmartTech Mobile Pro', state: 'Maharashtra' }),
      request(app)
        .put('/api/tenant-settings')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ invoicePrefix: 'SMP/26-27/', gstEnabled: true, invoiceTerms: 'Subject to Ahmedabad jurisdiction.' })
    ]);
    expect(updTenantRes.status).toBe(200);
    expect(updTenantRes.body.data.businessName).toBe('SmartTech Mobile Pro');
    expect(updSettingsRes.status).toBe(200);
    expect(updSettingsRes.body.data.invoicePrefix).toBe('SMP/26-27/');

    const [getTenantRes, getSettingsRes] = await Promise.all([
      request(app).get('/api/tenant').set('Authorization', `Bearer ${ownerToken}`),
      request(app).get('/api/tenant-settings').set('Authorization', `Bearer ${ownerToken}`)
    ]);
    expect(getTenantRes.status).toBe(200);
    expect(getTenantRes.body.data.state).toBe('Maharashtra');
    expect(getSettingsRes.status).toBe(200);
    expect(getSettingsRes.body.data.invoiceTerms).toBe('Subject to Ahmedabad jurisdiction.');
  }, 30000);

  test('supplier refund after purchase return reconciles Debit Note, supplier CR balance, and dashboard payables', async () => {
    const { ownerToken } = await setupAuthenticatedOwner();

    const [brandRes, catRes] = await Promise.all([
      request(app)
        .post('/api/brands')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Anker' }),
      request(app)
        .post('/api/categories')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Chargers', type: 'accessory', defaultGst: 18, trackImei: false })
    ]);
    expect(brandRes.status).toBe(201);
    expect(catRes.status).toBe(201);

    const productRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        brandId: brandRes.body.data._id,
        categoryId: catRes.body.data._id,
        name: 'Anker 65W GaN Charger',
        sku: 'ANK-65W',
        trackImei: false,
        mrp: 15000,
        purchasePrice: 10000,
        sellingPrice: 13500,
        gstRate: 18,
        currentStock: 0
      });
    expect(productRes.status).toBe(201);
    const productId = productRes.body.data._id;

    // Supplier A has openingBalance cleared via an unallocated On-Account payment
    const [supARes, supBRes] = await Promise.all([
      request(app)
        .post('/api/suppliers')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Alpha Distributors', phone: '9876500001', openingBalance: 15000 }),
      request(app)
        .post('/api/suppliers')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Beta Distributors', phone: '9876500002', openingBalance: 0 })
    ]);
    expect(supARes.status).toBe(201);
    expect(supBRes.status).toBe(201);
    const supAId = supARes.body.data._id;
    const supBId = supBRes.body.data._id;

    const settleOpenPayRes = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        paymentType: 'payment',
        partyType: 'Supplier',
        partyId: supAId,
        paymentNumber: 'PAY-OPEN-001',
        amount: 15000,
        paymentMode: 'bank_transfer'
      });
    expect(settleOpenPayRes.status).toBe(201);

    // Purchase 2 units from Supplier B (2 * 10,000 + 18% GST = 23,600) and pay in full
    const poRes = await request(app)
      .post('/api/purchases')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        supplierId: supBId,
        purchaseNumber: 'PO-REF-001',
        status: 'received',
        items: [{ productId, quantity: 2, unitPrice: 10000, gstRate: 18 }]
      });
    expect(poRes.status).toBe(201);
    const purchaseId = poRes.body.data._id;
    const purchaseItemId = poRes.body.data.items[0]._id;

    const fullPayRes = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        paymentType: 'payment',
        partyType: 'Supplier',
        partyId: supBId,
        paymentNumber: 'PAY-REF-001',
        amount: 23600,
        paymentMode: 'bank_transfer',
        allocations: [{ invoiceType: 'Purchase', invoiceId: purchaseId, allocatedAmount: 23600 }]
      });
    expect(fullPayRes.status).toBe(201);

    // Return 1 unit (11,800) via Debit Note -> creates 11,800 refundable overpayment / supplier CR balance
    const prRes = await request(app)
      .post('/api/purchase-returns')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        purchaseId,
        returnNumber: 'DN-REF-001',
        reason: 'Defective piece',
        items: [{ purchaseItemId, quantity: 1 }]
      });
    expect(prRes.status).toBe(201);
    const returnId = prRes.body.data._id;

    const [supListBefore, prListBefore, poListBefore, dashBefore] = await Promise.all([
      request(app).get('/api/suppliers').set('Authorization', `Bearer ${ownerToken}`),
      request(app).get('/api/purchase-returns').set('Authorization', `Bearer ${ownerToken}`),
      request(app).get('/api/purchases').set('Authorization', `Bearer ${ownerToken}`),
      request(app).get('/api/dashboard').set('Authorization', `Bearer ${ownerToken}`)
    ]);

    expect(supListBefore.body.data.find((s) => s._id === supAId).balance).toBe(0);
    expect(supListBefore.body.data.find((s) => s._id === supBId).balance).toBe(-11800);
    expect(prListBefore.body.data[0].refundableAmount).toBe(11800);
    expect(prListBefore.body.data[0].refundedAmount).toBe(0);
    expect(poListBefore.body.data[0].refundableAmount).toBe(11800);
    expect(poListBefore.body.data[0].balanceAmount).toBe(0);
    expect(dashBefore.body.data.metrics.totalPayables).toBe(0);

    // Refund exceeding Debit Note refundable balance must fail
    const overRefundRes = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        paymentType: 'receipt',
        partyType: 'Supplier',
        partyId: supBId,
        paymentNumber: 'REF-FAIL-001',
        amount: 15000,
        paymentMode: 'bank_transfer',
        allocations: [{ invoiceType: 'PurchaseReturn', invoiceId: returnId, allocatedAmount: 15000 }]
      });
    expect(overRefundRes.status).toBe(400);

    // Valid linked Supplier Refund against Debit Note settles balance back to 0
    const refundRes = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        paymentType: 'receipt',
        partyType: 'Supplier',
        partyId: supBId,
        paymentNumber: 'REF-2026-001',
        amount: 11800,
        paymentMode: 'upi',
        reference: 'DN-REF-001',
        allocations: [{ invoiceType: 'PurchaseReturn', invoiceId: returnId, allocatedAmount: 11800 }]
      });
    expect(refundRes.status).toBe(201);
    const refundId = refundRes.body.data._id;

    const [supListAfter, prListAfter, poListAfter, payListAfter, dashAfter] = await Promise.all([
      request(app).get('/api/suppliers').set('Authorization', `Bearer ${ownerToken}`),
      request(app).get('/api/purchase-returns').set('Authorization', `Bearer ${ownerToken}`),
      request(app).get('/api/purchases').set('Authorization', `Bearer ${ownerToken}`),
      request(app).get('/api/payments').set('Authorization', `Bearer ${ownerToken}`),
      request(app).get('/api/dashboard').set('Authorization', `Bearer ${ownerToken}`)
    ]);

    expect(supListAfter.body.data.find((s) => s._id === supBId).balance).toBe(0);
    expect(prListAfter.body.data[0].refundedAmount).toBe(11800);
    expect(prListAfter.body.data[0].refundableAmount).toBe(0);
    expect(poListAfter.body.data[0].paidAmount).toBe(11800);
    expect(poListAfter.body.data[0].refundableAmount).toBe(0);
    expect(poListAfter.body.data[0].balanceAmount).toBe(0);
    const refundPaymentRow = payListAfter.body.data.find((p) => p._id === refundId);
    expect(refundPaymentRow.refNumber).toBe('DN-REF-001');
    // Supplier refunds must not inflate Customer Receipts split on dashboard
    expect(dashAfter.body.data.metrics.paymentModeSplit).toEqual([]);

    // Cancelling the refund restores refundable balance; On-Account refund settles it back to 0
    const cancelRefundRes = await request(app)
      .patch(`/api/payments/${refundId}/cancel`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(cancelRefundRes.status).toBe(200);

    const onAcctRefundRes = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        paymentType: 'receipt',
        partyType: 'Supplier',
        partyId: supBId,
        paymentNumber: 'REF-2026-002',
        amount: 11800,
        paymentMode: 'bank_transfer'
      });
    expect(onAcctRefundRes.status).toBe(201);

    const [supFinalRes, dashFinalRes] = await Promise.all([
      request(app).get('/api/suppliers').set('Authorization', `Bearer ${ownerToken}`),
      request(app).get('/api/dashboard').set('Authorization', `Bearer ${ownerToken}`)
    ]);
    expect(supFinalRes.body.data.find((s) => s._id === supBId).balance).toBe(0);
    expect(dashFinalRes.body.data.metrics.totalPayables).toBe(0);
  }, 30000);

  test('warranty IMEI in_service automation and paid repair sales/profit integration work end-to-end', async () => {
    const { ownerToken } = await setupAuthenticatedOwner();

    // Seed Customer, Supplier, Brand, Category, Product (IMEI-tracked, 12m warranty), Purchase & Sale
    const [brandRes, catRes, supRes, custRes] = await Promise.all([
      request(app).post('/api/brands').set('Authorization', `Bearer ${ownerToken}`).send({ name: 'Apple' }),
      request(app)
        .post('/api/categories')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Smartphones', type: 'smartphone', defaultGst: 18, trackImei: true }),
      request(app)
        .post('/api/suppliers')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Apple India Dist', phone: '9876543211' }),
      request(app)
        .post('/api/customers')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Walk-in Repair Cust', phone: '9812345678', customerType: 'walkin' })
    ]);

    const prodRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        brandId: brandRes.body.data._id,
        categoryId: catRes.body.data._id,
        name: 'iPhone 16',
        sku: 'IPH-16',
        trackImei: true,
        warrantyMonths: 12,
        mrp: 79900,
        purchasePrice: 60000,
        sellingPrice: 70000,
        gstRate: 18,
        currentStock: 0
      });
    const productId = prodRes.body.data._id;

    const poRes = await request(app)
      .post('/api/purchases')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        supplierId: supRes.body.data._id,
        purchaseNumber: 'PO-SRV-001',
        items: [{ productId, quantity: 1, unitPrice: 60000, gstRate: 18, imeis: [{ imeiNumber: '359999999999991' }] }]
      });
    expect(poRes.status).toBe(201);

    const imeisRes = await request(app).get('/api/imeis').set('Authorization', `Bearer ${ownerToken}`);
    const imeiId = imeisRes.body.data[0]._id;
    const customerId = custRes.body.data._id;

    const saleRes = await request(app)
      .post('/api/sales')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        customerId,
        invoiceNumber: 'STM-SRV-001',
        items: [{ productId, quantity: 1, unitPrice: 70000, gstRate: 18, imeiIds: [imeiId] }],
        paidAmount: 82600
      });
    expect(saleRes.status).toBe(201);
    expect((await IMEI.findById(imeiId)).status).toBe('sold');

    // 1. Opening a Brand Warranty service job flips sold IMEI -> in_service
    const warrantyJobRes = await request(app)
      .post('/api/service-jobs')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        customerId,
        imeiId,
        jobNumber: 'JOB-WR-001',
        warrantyType: 'brand_warranty',
        issue: 'Speaker distortion under warranty',
        status: 'in_progress',
        estimatedCost: 0,
        partsCost: 0,
        finalCost: 0
      });
    expect(warrantyJobRes.status).toBe(201);
    expect((await IMEI.findById(imeiId)).status).toBe('in_service');

    // Closing under Brand Warranty restores IMEI -> sold cleanly with ₹0 repair revenue/profit
    const closeWarrantyRes = await request(app)
      .put(`/api/service-jobs/${warrantyJobRes.body.data._id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ status: 'delivered', finalCost: 0, partsCost: 0 });
    expect(closeWarrantyRes.status).toBe(200);
    expect((await IMEI.findById(imeiId)).status).toBe('sold');

    // 2. Paid out-of-warranty repair on walk-in customer (₹1,500 charge - ₹400 parts = ₹1,100 profit)
    const paidJobRes = await request(app)
      .post('/api/service-jobs')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        customerId,
        jobNumber: 'JOB-PAID-001',
        warrantyType: 'out_of_warranty',
        issue: 'Back glass & charging port replacement',
        status: 'in_progress',
        estimatedCost: 1500,
        partsCost: 400
      });
    expect(paidJobRes.status).toBe(201);
    const paidJobId = paidJobRes.body.data._id;

    const deliverPaidRes = await request(app)
      .put(`/api/service-jobs/${paidJobId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        status: 'delivered',
        finalCost: 1500,
        partsCost: 400,
        collectPayment: true,
        paymentMode: 'upi'
      });
    expect(deliverPaidRes.status).toBe(200);
    expect(deliverPaidRes.body.data.repairProfit).toBe(1100);
    expect(deliverPaidRes.body.data.paidAmount).toBe(1500);
    expect(deliverPaidRes.body.data.balanceAmount).toBe(0);
    expect(deliverPaidRes.body.data.paymentNumber).toMatch(/^SRV-/);

    const [dashRes, custAfterRes, payListRes] = await Promise.all([
      request(app).get('/api/dashboard').set('Authorization', `Bearer ${ownerToken}`),
      request(app).get('/api/customers').set('Authorization', `Bearer ${ownerToken}`),
      request(app).get('/api/payments').set('Authorization', `Bearer ${ownerToken}`)
    ]);

    // Product netSales = 82,600; Product excl GST = 70,000; COGS = 60,000 -> Product Profit = 10,000
    // Repair revenue = 1,500; Repair cost = 400 -> Repair Profit = 1,100
    expect(dashRes.body.data.metrics.serviceRevenue).toBe(1500);
    expect(dashRes.body.data.metrics.serviceCost).toBe(400);
    expect(dashRes.body.data.metrics.serviceProfit).toBe(1100);
    expect(dashRes.body.data.metrics.netSales).toBe(84100);
    expect(dashRes.body.data.metrics.grossProfit).toBe(11100);
    expect(dashRes.body.data.metrics.netProfit).toBe(11100);
    expect(dashRes.body.data.metrics.totalReceivables).toBe(0);
    expect(custAfterRes.body.data[0].balance).toBe(0);
    expect(payListRes.body.data.some((p) => p.refNumber === 'JOB-PAID-001' && p.amount === 1500)).toBe(true);

    // 3. Cancelling a delivered paid service job reverses its receipt & service revenue cleanly
    const cancelPaidJobRes = await request(app)
      .put(`/api/service-jobs/${paidJobId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ status: 'cancelled' });
    expect(cancelPaidJobRes.status).toBe(200);
    expect(cancelPaidJobRes.body.data.paidAmount).toBe(0);

    const dashAfterCancelRes = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(dashAfterCancelRes.body.data.metrics.serviceRevenue).toBe(0);
    expect(dashAfterCancelRes.body.data.metrics.netSales).toBe(82600);
    expect(dashAfterCancelRes.body.data.metrics.netProfit).toBe(10000);
  }, 30000);

  test('sales return supports immediate refund, deferred refund due tracking, Pay Refund, and payment cancel reversal', async () => {
    const { ownerToken } = await setupAuthenticatedOwner();

    const [brandRes, catRes, supRes, custRes] = await Promise.all([
      request(app).post('/api/brands').set('Authorization', `Bearer ${ownerToken}`).send({ name: 'Apple' }),
      request(app)
        .post('/api/categories')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'AirPods', type: 'accessory', defaultGst: 18, trackImei: false }),
      request(app)
        .post('/api/suppliers')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Apple Access Dist', phone: '9876500111' }),
      request(app)
        .post('/api/customers')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Amit Verma', phone: '9123456780', customerType: 'retail' })
    ]);
    expect(brandRes.status).toBe(201);
    expect(catRes.status).toBe(201);
    const supId = supRes.body.data._id;
    const custId = custRes.body.data._id;

    const prodRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        brandId: brandRes.body.data._id,
        categoryId: catRes.body.data._id,
        name: 'Apple AirPods Pro',
        sku: 'APP-PRO-2',
        trackImei: false,
        mrp: 24900,
        purchasePrice: 18000,
        sellingPrice: 21000,
        gstRate: 18,
        currentStock: 0
      });
    const productId = prodRes.body.data._id;

    const poRes = await request(app)
      .post('/api/purchases')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        supplierId: supId,
        purchaseNumber: 'PO-CR-001',
        items: [{ productId, quantity: 2, unitPrice: 18000, gstRate: 18 }]
      });
    expect(poRes.status).toBe(201);

    // Sell 2 units for 49,560 and pay in full via UPI
    const saleRes = await request(app)
      .post('/api/sales')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        customerId: custId,
        invoiceNumber: 'ST/CR/001',
        items: [{ productId, quantity: 2, unitPrice: 21000, gstRate: 18 }],
        paidAmount: 0
      });
    expect(saleRes.status).toBe(201);
    const saleId = saleRes.body.data._id;
    const salesItemId = saleRes.body.data.items[0]._id;

    const collectRes = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        paymentType: 'receipt',
        partyType: 'Customer',
        partyId: custId,
        paymentNumber: 'REC-CR-001',
        amount: 49560,
        paymentMode: 'upi',
        allocations: [{ invoiceType: 'Sales', invoiceId: saleId, allocatedAmount: 49560 }]
      });
    expect(collectRes.status).toBe(201);

    // 1. Immediate refund on 1st return (CN-IMM-001 = 24,780, refunded immediately via Cash)
    const immReturnRes = await request(app)
      .post('/api/sales-returns')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        salesId: saleId,
        returnNumber: 'CN-IMM-001',
        reason: 'Customer returned 1 unit at counter',
        refundAmount: 24780,
        refundPaymentMode: 'cash',
        items: [{ salesItemId, quantity: 1 }]
      });
    expect(immReturnRes.status).toBe(201);
    expect(immReturnRes.body.data.refundedAmount).toBe(24780);
    expect(immReturnRes.body.data.refundableAmount).toBe(0);
    expect(immReturnRes.body.data.refundPayment.amount).toBe(24780);

    // Customer balance and refundableBalance remain 0 because immediate refund settled it
    let custList = await request(app).get('/api/customers').set('Authorization', `Bearer ${ownerToken}`);
    expect(custList.body.data[0].balance).toBe(0);
    expect(custList.body.data[0].refundableBalance).toBe(0);

    // 2. Deferred return on 2nd unit (CN-DEF-001 = 24,780) without immediate refund -> tracks Refund Due
    const defReturnRes = await request(app)
      .post('/api/sales-returns')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        salesId: saleId,
        returnNumber: 'CN-DEF-001',
        reason: 'Returned 2nd unit without immediate payout',
        items: [{ salesItemId, quantity: 1 }]
      });
    expect(defReturnRes.status).toBe(201);
    const defReturnId = defReturnRes.body.data._id;

    const [srListBefore, saleAfterDef, custBeforeRefund] = await Promise.all([
      request(app).get('/api/sales-returns').set('Authorization', `Bearer ${ownerToken}`),
      request(app).get(`/api/sales/${saleId}`).set('Authorization', `Bearer ${ownerToken}`),
      request(app).get('/api/customers').set('Authorization', `Bearer ${ownerToken}`)
    ]);

    const defRowBefore = srListBefore.body.data.find((r) => r._id === defReturnId);
    expect(defRowBefore.refundedAmount).toBe(0);
    expect(defRowBefore.refundableAmount).toBe(24780);
    expect(saleAfterDef.body.data.status).toBe('returned');
    expect(saleAfterDef.body.data.payLabel).toBe('Returned');
    expect(saleAfterDef.body.data.refundableAmount).toBe(24780);
    expect(custBeforeRefund.body.data[0].balance).toBe(0);
    expect(custBeforeRefund.body.data[0].refundableBalance).toBe(24780);

    // Attempting to over-refund beyond 24,780 must fail (400)
    const overRefundRes = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        paymentType: 'payment',
        partyType: 'Customer',
        partyId: custId,
        paymentNumber: 'CREF-OVER-001',
        amount: 30000,
        paymentMode: 'upi',
        allocations: [{ invoiceType: 'SalesReturn', invoiceId: defReturnId, allocatedAmount: 30000 }]
      });
    expect(overRefundRes.status).toBe(400);

    // 3. Pay Refund for CN-DEF-001 via UPI settles Credit Note & Customer refundableBalance to 0
    const payRefundRes = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        paymentType: 'payment',
        partyType: 'Customer',
        partyId: custId,
        paymentNumber: 'CREF-2026-001',
        amount: 24780,
        paymentMode: 'upi',
        allocations: [{ invoiceType: 'SalesReturn', invoiceId: defReturnId, allocatedAmount: 24780 }]
      });
    expect(payRefundRes.status).toBe(201);
    const refundPaymentId = payRefundRes.body.data._id;

    const [srListAfter, saleAfterPay, custAfterPay, dashAfterPay] = await Promise.all([
      request(app).get('/api/sales-returns').set('Authorization', `Bearer ${ownerToken}`),
      request(app).get(`/api/sales/${saleId}`).set('Authorization', `Bearer ${ownerToken}`),
      request(app).get('/api/customers').set('Authorization', `Bearer ${ownerToken}`),
      request(app).get('/api/dashboard').set('Authorization', `Bearer ${ownerToken}`)
    ]);

    const defRowAfter = srListAfter.body.data.find((r) => r._id === defReturnId);
    expect(defRowAfter.refundedAmount).toBe(24780);
    expect(defRowAfter.refundableAmount).toBe(0);
    expect(saleAfterPay.body.data.payLabel).toBe('Returned');
    expect(saleAfterPay.body.data.refundableAmount).toBe(0);
    expect(custAfterPay.body.data[0].refundableBalance).toBe(0);
    expect(dashAfterPay.body.data.metrics.netSales).toBe(0);
    expect(dashAfterPay.body.data.metrics.todaySales).toBe(0);
    expect(dashAfterPay.body.data.metrics.categorySplit).toEqual([]);
    expect(dashAfterPay.body.data.metrics.monthlyTrend).toHaveLength(1);
    expect(dashAfterPay.body.data.metrics.monthlyTrend[0].sales).toBe(0);
    expect(dashAfterPay.body.data.metrics.monthlyTrend[0].purchases).toBe(42480);
    expect(dashAfterPay.body.data.metrics.totalReceivables).toBe(0);
    expect(dashAfterPay.body.data.metrics.paymentModeSplit).toEqual([{ name: 'UPI', value: 24780 }]);

    // 4. Cancelling the customer refund payment restores refundableBalance back to 24,780
    const cancelRefRes = await request(app)
      .patch(`/api/payments/${refundPaymentId}/cancel`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(cancelRefRes.status).toBe(200);

    const custAfterCancel = await request(app).get('/api/customers').set('Authorization', `Bearer ${ownerToken}`);
    expect(custAfterCancel.body.data[0].refundableBalance).toBe(24780);
  }, 30000);
});
