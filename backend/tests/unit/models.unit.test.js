const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');
const { startTestDatabase, clearTestDatabase, stopTestDatabase } = require('../fixtures/testDb.fixture');

// Load all 29 models explicitly
const Tenant = require('../../src/models/tenant.model');
const TenantSetting = require('../../src/models/tenantSetting.model');
const Role = require('../../src/models/role.model');
const Permission = require('../../src/models/permission.model');
const RolePermission = require('../../src/models/rolePermission.model');
const User = require('../../src/models/user.model');
const Staff = require('../../src/models/staff.model');
const AuditLog = require('../../src/models/auditLog.model');
const Brand = require('../../src/models/brand.model');
const Category = require('../../src/models/category.model');
const Product = require('../../src/models/product.model');
const Customer = require('../../src/models/customer.model');
const Supplier = require('../../src/models/supplier.model');
const Purchase = require('../../src/models/purchase.model');
const PurchaseItem = require('../../src/models/purchaseItem.model');
const PurchaseReturn = require('../../src/models/purchaseReturn.model');
const PurchaseReturnItem = require('../../src/models/purchaseReturnItem.model');
const IMEI = require('../../src/models/imei.model');
const StockAdjustment = require('../../src/models/stockAdjustment.model');
const StockMovement = require('../../src/models/stockMovement.model');
const Sales = require('../../src/models/sales.model');
const SalesItem = require('../../src/models/salesItem.model');
const SalesItemIMEI = require('../../src/models/salesItemIMEI.model');
const SalesReturn = require('../../src/models/salesReturn.model');
const SalesReturnItem = require('../../src/models/salesReturnItem.model');
const Payment = require('../../src/models/payment.model');
const PaymentAllocation = require('../../src/models/paymentAllocation.model');
const Expense = require('../../src/models/expense.model');
const ServiceJob = require('../../src/models/serviceJob.model');

const ALL_MODELS = [
  Tenant,
  TenantSetting,
  Role,
  Permission,
  RolePermission,
  User,
  Staff,
  AuditLog,
  Brand,
  Category,
  Product,
  Customer,
  Supplier,
  Purchase,
  PurchaseItem,
  PurchaseReturn,
  PurchaseReturnItem,
  IMEI,
  StockAdjustment,
  StockMovement,
  Sales,
  SalesItem,
  SalesItemIMEI,
  SalesReturn,
  SalesReturnItem,
  Payment,
  PaymentAllocation,
  Expense,
  ServiceJob
];

describe('Mongoose Models & Schema Integrity (All 29 Models)', () => {
  beforeAll(async () => {
    await startTestDatabase();
  }, 60000);

  afterEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  test('exactly 29 model files exist and all 29 models import without errors', () => {
    const modelsDir = path.resolve(__dirname, '../../src/models');
    const files = fs.readdirSync(modelsDir).filter((f) => f.endsWith('.model.js'));
    expect(files).toHaveLength(29);
    expect(ALL_MODELS).toHaveLength(29);
    for (const Model of ALL_MODELS) {
      expect(typeof Model).toBe('function');
      expect(Model.modelName).toBeTruthy();
    }
  });

  test('all direct model refs resolve to registered Mongoose models', () => {
    const registeredNames = new Set(mongoose.modelNames());
    for (const Model of ALL_MODELS) {
      const paths = Model.schema.paths;
      for (const schemaPath of Object.values(paths)) {
        const ref = schemaPath.options && schemaPath.options.ref;
        if (ref) {
          expect(registeredNames.has(ref)).toBe(true);
        }
      }
    }
    // IMEI must NOT have a direct productId field per ERD rules
    expect(IMEI.schema.path('productId')).toBeUndefined();
  });

  test('required fields and enum fields reject invalid documents', async () => {
    await expect(Tenant.create({})).rejects.toThrow();
    await expect(
      Tenant.create({
        businessName: 'Test Store',
        ownerName: 'Owner',
        email: 'test@store.local',
        phone: '9999999999',
        status: 'invalid_status'
      })
    ).rejects.toThrow();

    await expect(
      Customer.create({
        tenantId: new mongoose.Types.ObjectId(),
        name: 'John',
        phone: '9876543210',
        customerType: 'unknown_type'
      })
    ).rejects.toThrow();

    // Non-10-digit phone numbers must be rejected
    await expect(
      Tenant.create({
        businessName: 'Short Phone Store',
        ownerName: 'Owner',
        email: 'short@store.local',
        phone: '1234567'
      })
    ).rejects.toThrow();

    await expect(
      Customer.create({
        tenantId: new mongoose.Types.ObjectId(),
        name: 'Long Phone Customer',
        phone: '919876543210'
      })
    ).rejects.toThrow();
  });

  test('unique indexes prevent duplicate TenantSetting, Product SKU, and IMEI numbers', async () => {
    const tenant = await Tenant.create({
      businessName: 'SmartTech Mobile',
      ownerName: 'Owner',
      email: 'owner@smarttech.local',
      phone: '9999999999'
    });

    await TenantSetting.create({ tenantId: tenant._id });
    await expect(TenantSetting.create({ tenantId: tenant._id })).rejects.toThrow();

    const brand = await Brand.create({ tenantId: tenant._id, name: 'Apple' });
    const category = await Category.create({ tenantId: tenant._id, name: 'Smartphones', trackImei: true });

    await Product.create({
      tenantId: tenant._id,
      brandId: brand._id,
      categoryId: category._id,
      sku: 'IPH-15-128',
      name: 'iPhone 15',
      gstRate: 18,
      mrp: 79900,
      purchasePrice: 70000,
      sellingPrice: 76900,
      trackImei: true
    });

    await expect(
      Product.create({
        tenantId: tenant._id,
        brandId: brand._id,
        categoryId: category._id,
        sku: 'IPH-15-128',
        name: 'iPhone 15 Duplicate',
        gstRate: 18,
        mrp: 79900,
        purchasePrice: 70000,
        sellingPrice: 76900,
        trackImei: true
      })
    ).rejects.toThrow();

    const supplier = await Supplier.create({ tenantId: tenant._id, name: 'Distro', phone: '9876543210' });
    const purchase = await Purchase.create({
      tenantId: tenant._id,
      supplierId: supplier._id,
      purchaseNumber: 'PO-001',
      subtotal: 70000,
      taxAmount: 12600,
      grandTotal: 82600
    });
    const product = await Product.findOne({ tenantId: tenant._id, sku: 'IPH-15-128' });
    const purchaseItem = await PurchaseItem.create({
      purchaseId: purchase._id,
      productId: product._id,
      quantity: 2,
      unitPrice: 70000,
      taxableAmount: 140000,
      taxAmount: 25200,
      totalAmount: 165200
    });

    await IMEI.create({ purchaseItemId: purchaseItem._id, imeiNumber: '356938035643809' });
    await expect(
      IMEI.create({ purchaseItemId: purchaseItem._id, imeiNumber: '356938035643809' })
    ).rejects.toThrow();
  });

  test('Staff userId enforces uniqueness only when present and User hashes password without exposing it', async () => {
    const tenant = await Tenant.create({
      businessName: 'SmartTech Mobile',
      ownerName: 'Owner',
      email: 'owner2@smarttech.local',
      phone: '9999999999'
    });
    const role = await Role.create({ tenantId: tenant._id, name: 'Owner' });

    const user = await User.create({
      tenantId: tenant._id,
      roleId: role._id,
      email: 'Admin@SmartTech.Local',
      password: 'StrongPassword123!'
    });

    expect(user.email).toBe('admin@smarttech.local');
    const userJson = user.toJSON();
    expect(userJson.password).toBeUndefined();

    const userWithHash = await User.findById(user._id).select('+password');
    expect(userWithHash.password).not.toBe('StrongPassword123!');
    expect(userWithHash.password.startsWith('$2')).toBe(true);
    expect(await userWithHash.comparePassword('StrongPassword123!')).toBe(true);

    // Two staff without userId must succeed
    await Staff.create({
      tenantId: tenant._id,
      name: 'Staff One',
      phone: '9000000001',
      designation: 'Technician',
      joiningDate: new Date(),
      salary: 15000
    });
    await Staff.create({
      tenantId: tenant._id,
      name: 'Staff Two',
      phone: '9000000002',
      designation: 'Sales',
      joiningDate: new Date(),
      salary: 18000
    });

    // Two staff with the same userId must fail
    await Staff.create({
      tenantId: tenant._id,
      userId: user._id,
      name: 'Linked Staff 1',
      phone: '9000000003',
      designation: 'Manager',
      joiningDate: new Date(),
      salary: 25000
    });
    await expect(
      Staff.create({
        tenantId: tenant._id,
        userId: user._id,
        name: 'Linked Staff 2',
        phone: '9000000004',
        designation: 'Manager',
        joiningDate: new Date(),
        salary: 25000
      })
    ).rejects.toThrow();
  });
});
