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
  });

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

    // Sales Executive cannot create suppliers (only Inventory Staff/Manager/Owner can)
    const forbiddenRes = await request(app)
      .post('/api/suppliers')
      .set('Authorization', `Bearer ${salesToken}`)
      .send({ name: 'Unauthorized Supplier', phone: '9876543210' });
    expect(forbiddenRes.status).toBe(403);
  });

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
  });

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
  });
});
