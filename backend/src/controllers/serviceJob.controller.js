const ServiceJob = require('../models/serviceJob.model');
const Customer = require('../models/customer.model');
const Staff = require('../models/staff.model');
const IMEI = require('../models/imei.model');
const Payment = require('../models/payment.model');
const PaymentAllocation = require('../models/paymentAllocation.model');
const { runInTransaction } = require('../config/database.config');
const asyncHandler = require('../utils/asyncHandler.util');
const { ApiError, sendSuccess, sendCreated } = require('../utils/apiResponse.util');
const { findTenantRecord } = require('../utils/referenceValidator.util');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination.util');
const { resolveImeiInTenant } = require('../services/imei.service');
const { recordAuditLog } = require('../services/auditLog.service');

const SERVICE_JOB_POPULATE = [
  { path: 'customerId', select: 'name phone email' },
  {
    path: 'imeiId',
    select: 'imeiNumber serialNumber status purchaseItemId',
    populate: {
      path: 'purchaseItemId',
      select: 'productId',
      populate: { path: 'productId', select: 'name sku variant warrantyMonths' }
    }
  },
  { path: 'assignedTo', select: 'name phone designation' },
  { path: 'paymentId', select: 'paymentNumber amount paymentMode paymentDate status' }
];

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function isActiveJobStatus(status) {
  return !['delivered', 'cancelled'].includes(status);
}

async function restoreImeiIfIdle({ tenantId, imeiId, previousStatus, excludeJobId = null, session = null }) {
  if (!imeiId || previousStatus !== 'sold') return;
  const openFilter = {
    tenantId,
    imeiId,
    status: { $nin: ['delivered', 'cancelled'] }
  };
  if (excludeJobId) {
    openFilter._id = { $ne: excludeJobId };
  }
  const otherOpen = await ServiceJob.countDocuments(openFilter).session(session || null);
  if (otherOpen > 0) return;

  const imeiDoc = await IMEI.findById(imeiId).session(session || null);
  if (imeiDoc && imeiDoc.status === 'in_service') {
    imeiDoc.status = 'sold';
    await imeiDoc.save({ session });
  }
}

async function markImeiInServiceIfSold({ imei, session = null }) {
  if (imei && imei.status === 'sold') {
    imei.status = 'in_service';
    await imei.save({ session });
    return 'sold';
  }
  return '';
}

async function generateUniqueServicePaymentNumber(tenantId, jobNumber, session = null) {
  const base = `SRV-${String(jobNumber || 'JOB').replace(/[^A-Z0-9-]/gi, '')}`;
  if (!(await Payment.exists({ tenantId, paymentNumber: base }).session(session || null))) {
    return base;
  }
  let counter = 2;
  while (counter < 1000) {
    const candidate = `${base}-${counter}`;
    if (!(await Payment.exists({ tenantId, paymentNumber: candidate }).session(session || null))) {
      return candidate;
    }
    counter += 1;
  }
  return `SRV-${Date.now().toString(36).toUpperCase()}`;
}

async function releaseJobPayments({ tenantId, jobId, session = null }) {
  const allocs = await PaymentAllocation.find({
    invoiceType: 'ServiceJob',
    invoiceId: jobId
  }).session(session || null);

  for (const alloc of allocs) {
    const paymentId = alloc.paymentId;
    await alloc.deleteOne({ session });

    const remainingAllocs = await PaymentAllocation.countDocuments({ paymentId }).session(session || null);
    if (remainingAllocs === 0) {
      const payment = await Payment.findOne({ _id: paymentId, tenantId }).session(session || null);
      if (payment && payment.status !== 'cancelled') {
        payment.status = 'cancelled';
        await payment.save({ session });
      }
    }
  }
}

async function getJobPaidAmount(jobId, session = null) {
  const allocs = await PaymentAllocation.find({
    invoiceType: 'ServiceJob',
    invoiceId: jobId
  })
    .session(session || null)
    .lean();
  return round2(allocs.reduce((sum, a) => sum + (Number(a.allocatedAmount) || 0), 0));
}

async function collectServiceJobPayment({ tenantId, userId, job, paymentMode, session = null }) {
  const finalCost = round2(Number(job.finalCost) || 0);
  if (finalCost <= 0) return null;

  const alreadyPaid = await getJobPaidAmount(job._id, session);
  const dueAmount = round2(Math.max(0, finalCost - alreadyPaid));
  if (dueAmount <= 0) return null;

  const mode = paymentMode || job.paymentMode || 'upi';
  const paymentNumber = await generateUniqueServicePaymentNumber(tenantId, job.jobNumber, session);
  const [payment] = await Payment.create(
    [
      {
        tenantId,
        userId,
        paymentType: 'receipt',
        partyType: 'Customer',
        partyId: job.customerId,
        paymentNumber,
        paymentDate: job.completedAt || new Date(),
        amount: dueAmount,
        paymentMode: mode,
        reference: job.jobNumber,
        notes: `Repair & service charge against ${job.jobNumber}`,
        status: 'completed'
      }
    ],
    { session }
  );

  await PaymentAllocation.create(
    [
      {
        paymentId: payment._id,
        invoiceType: 'ServiceJob',
        invoiceId: job._id,
        allocatedAmount: dueAmount,
        allocatedDate: job.completedAt || new Date()
      }
    ],
    { session }
  );

  job.paymentId = payment._id;
  job.paymentMode = mode;

  await recordAuditLog({
    tenantId,
    userId,
    action: 'CREATE',
    module: 'payment',
    description: `Recorded customer receipt ${paymentNumber} (${dueAmount}) for service job ${job.jobNumber}`,
    session
  });

  return payment;
}

function formatServiceJob(jobDoc, paidMap = null) {
  const job = typeof jobDoc.toObject === 'function' ? jobDoc.toObject() : jobDoc;
  const prod = job.imeiId?.purchaseItemId?.productId;
  const productName = prod
    ? `${prod.name}${prod.variant ? ` (${prod.variant})` : ''}`
    : (job.imeiId?.imeiNumber ? `IMEI ${job.imeiId.imeiNumber}` : 'Walk-in Device / Service');

  const finalCost = round2(Number(job.finalCost) || 0);
  const partsCost = round2(Number(job.partsCost) || 0);
  const repairProfit = round2(finalCost - partsCost);
  const paidAmount = paidMap ? round2(paidMap.get(String(job._id)) || 0) : (job.paymentId && job.paymentId.status !== 'cancelled' ? finalCost : 0);
  const balanceAmount = job.status === 'delivered' ? round2(Math.max(0, finalCost - paidAmount)) : 0;

  return {
    ...job,
    customerName: job.customerId?.name || '',
    customerPhone: job.customerId?.phone || '',
    imeiNumber: job.imeiId?.imeiNumber || '',
    productName,
    assignedToName: job.assignedTo?.name || '',
    partsCost,
    finalCost,
    repairProfit,
    paidAmount,
    balanceAmount,
    paymentNumber: job.paymentId?.status !== 'cancelled' ? (job.paymentId?.paymentNumber || '') : ''
  };
}

const listServiceJobs = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = parsePagination(req.query);
  const filter = { tenantId: req.tenantId };
  if (req.query.status) filter.status = req.query.status;
  if (req.query.warrantyType) filter.warrantyType = req.query.warrantyType;
  if (req.query.customerId) filter.customerId = req.query.customerId;
  if (req.query.assignedTo) filter.assignedTo = req.query.assignedTo;

  const [items, total] = await Promise.all([
    ServiceJob.find(filter)
      .populate(SERVICE_JOB_POPULATE)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    ServiceJob.countDocuments(filter)
  ]);

  const jobIds = items.map((j) => j._id);
  const allocs = jobIds.length > 0
    ? await PaymentAllocation.find({ invoiceType: 'ServiceJob', invoiceId: { $in: jobIds } }).lean()
    : [];
  const paidMap = new Map();
  for (const alloc of allocs) {
    const key = String(alloc.invoiceId);
    paidMap.set(key, round2((paidMap.get(key) || 0) + (Number(alloc.allocatedAmount) || 0)));
  }

  return sendSuccess(res, {
    message: 'Service jobs retrieved.',
    data: items.map((item) => formatServiceJob(item, paidMap)),
    meta: buildPaginationMeta(total, page, limit)
  });
});

const getServiceJob = asyncHandler(async (req, res) => {
  const job = await findTenantRecord(ServiceJob, req.params.id, req.tenantId, { label: 'ServiceJob' });
  await job.populate(SERVICE_JOB_POPULATE);
  const paidAmount = await getJobPaidAmount(job._id);
  const paidMap = new Map([[String(job._id), paidAmount]]);
  return sendSuccess(res, { message: 'Service job retrieved.', data: formatServiceJob(job, paidMap) });
});

const createServiceJob = asyncHandler(async (req, res) => {
  const created = await runInTransaction(async (session) => {
    const customer = await findTenantRecord(Customer, req.body.customerId, req.tenantId, {
      label: 'Customer',
      session
    });

    const status = req.body.status || 'received';
    const wantCollect = req.body.collectPayment === true && status === 'delivered' && Number(req.body.finalCost || 0) > 0;
    if (wantCollect && (!req.user.permissions || !req.user.permissions.has('payment:create'))) {
      throw new ApiError(403, 'Insufficient permissions. Required: payment:create.');
    }

    let imeiId = null;
    let imeiPreviousStatus = '';
    if (req.body.imeiId) {
      const { imei } = await resolveImeiInTenant(req.tenantId, req.body.imeiId, session);
      imeiId = imei._id;
      if (isActiveJobStatus(status)) {
        imeiPreviousStatus = await markImeiInServiceIfSold({ imei, session });
      }
    }

    let assignedTo = null;
    if (req.body.assignedTo) {
      const staff = await findTenantRecord(Staff, req.body.assignedTo, req.tenantId, {
        label: 'Staff',
        session
      });
      assignedTo = staff._id;
    }

    const completedAt =
      req.body.completedAt || ((status === 'ready' || status === 'delivered') ? new Date() : null);

    const [job] = await ServiceJob.create(
      [
        {
          tenantId: req.tenantId,
          customerId: customer._id,
          imeiId,
          assignedTo,
          jobNumber: req.body.jobNumber,
          warrantyType: req.body.warrantyType || 'out_of_warranty',
          issue: req.body.issue,
          diagnosis: req.body.diagnosis || '',
          status,
          estimatedCost: req.body.estimatedCost || 0,
          partsCost: req.body.partsCost || 0,
          finalCost: req.body.finalCost || 0,
          paymentMode: req.body.paymentMode || '',
          imeiPreviousStatus,
          expectedDate: req.body.expectedDate || null,
          completedAt
        }
      ],
      { session }
    );

    if (wantCollect) {
      await collectServiceJobPayment({
        tenantId: req.tenantId,
        userId: req.user._id,
        job,
        paymentMode: req.body.paymentMode,
        session
      });
      await job.save({ session });
    }

    await recordAuditLog({
      tenantId: req.tenantId,
      userId: req.user._id,
      action: 'CREATE',
      module: 'service_job',
      description: `Created service job ${job.jobNumber} for customer ${customer.name}`,
      session
    });

    await job.populate(SERVICE_JOB_POPULATE);
    const paidAmount = await getJobPaidAmount(job._id, session);
    const paidMap = new Map([[String(job._id), paidAmount]]);
    return formatServiceJob(job, paidMap);
  });

  return sendCreated(res, 'Service job created successfully.', created);
});

const updateServiceJob = asyncHandler(async (req, res) => {
  const updated = await runInTransaction(async (session) => {
    const job = await findTenantRecord(ServiceJob, req.params.id, req.tenantId, {
      label: 'ServiceJob',
      session
    });

    const oldImeiId = job.imeiId ? String(job.imeiId) : null;
    const oldPrevStatus = job.imeiPreviousStatus || '';
    const oldStatus = job.status;

    if (req.body.customerId !== undefined) {
      const customer = await findTenantRecord(Customer, req.body.customerId, req.tenantId, {
        label: 'Customer',
        session
      });
      job.customerId = customer._id;
    }

    let nextImeiDoc = null;
    if (req.body.imeiId !== undefined) {
      if (!req.body.imeiId) {
        job.imeiId = null;
      } else {
        const { imei } = await resolveImeiInTenant(req.tenantId, req.body.imeiId, session);
        job.imeiId = imei._id;
        nextImeiDoc = imei;
      }
    }

    if (req.body.assignedTo !== undefined) {
      if (!req.body.assignedTo) {
        job.assignedTo = null;
      } else {
        const staff = await findTenantRecord(Staff, req.body.assignedTo, req.tenantId, {
          label: 'Staff',
          session
        });
        job.assignedTo = staff._id;
      }
    }

    const fields = ['warrantyType', 'issue', 'diagnosis', 'status', 'estimatedCost', 'partsCost', 'finalCost', 'paymentMode', 'expectedDate', 'completedAt'];
    for (const field of fields) {
      if (req.body[field] !== undefined) {
        job[field] = req.body[field];
      }
    }

    if ((job.status === 'ready' || job.status === 'delivered') && !job.completedAt) {
      job.completedAt = new Date();
    }

    const newImeiId = job.imeiId ? String(job.imeiId) : null;
    const activeNow = isActiveJobStatus(job.status);

    // Release old IMEI if swapped out or job closed (delivered / cancelled)
    if (oldImeiId && oldPrevStatus === 'sold' && (oldImeiId !== newImeiId || !activeNow)) {
      await restoreImeiIfIdle({
        tenantId: req.tenantId,
        imeiId: oldImeiId,
        previousStatus: oldPrevStatus,
        excludeJobId: job._id,
        session
      });
      job.imeiPreviousStatus = '';
    }

    // Move IMEI to in_service if newly linked or job reopened while sold
    if (newImeiId && activeNow && (newImeiId !== oldImeiId || !isActiveJobStatus(oldStatus))) {
      const targetImei = nextImeiDoc || (await resolveImeiInTenant(req.tenantId, newImeiId, session)).imei;
      job.imeiPreviousStatus = await markImeiInServiceIfSold({ imei: targetImei, session });
    }

    // Handle payment automation / reversal
    if (job.status !== 'delivered') {
      await releaseJobPayments({ tenantId: req.tenantId, jobId: job._id, session });
      job.paymentId = null;
      if (job.status === 'cancelled') {
        job.paymentMode = '';
      }
    } else if (req.body.collectPayment === true && Number(job.finalCost || 0) > 0) {
      if (!req.user.permissions || !req.user.permissions.has('payment:create')) {
        throw new ApiError(403, 'Insufficient permissions. Required: payment:create.');
      }
      await collectServiceJobPayment({
        tenantId: req.tenantId,
        userId: req.user._id,
        job,
        paymentMode: req.body.paymentMode,
        session
      });
    } else if (job.paymentId && Number(job.finalCost || 0) === 0) {
      await releaseJobPayments({ tenantId: req.tenantId, jobId: job._id, session });
      job.paymentId = null;
      job.paymentMode = '';
    }

    await job.save({ session });
    await job.populate(SERVICE_JOB_POPULATE);
    const paidAmount = await getJobPaidAmount(job._id, session);
    const paidMap = new Map([[String(job._id), paidAmount]]);
    return formatServiceJob(job, paidMap);
  });

  return sendSuccess(res, { message: 'Service job updated successfully.', data: updated });
});

const deleteServiceJob = asyncHandler(async (req, res) => {
  const deletedId = await runInTransaction(async (session) => {
    const job = await findTenantRecord(ServiceJob, req.params.id, req.tenantId, {
      label: 'ServiceJob',
      session
    });

    if (job.imeiId && job.imeiPreviousStatus === 'sold') {
      await restoreImeiIfIdle({
        tenantId: req.tenantId,
        imeiId: job.imeiId,
        previousStatus: job.imeiPreviousStatus,
        excludeJobId: job._id,
        session
      });
    }

    await releaseJobPayments({ tenantId: req.tenantId, jobId: job._id, session });
    await job.deleteOne({ session });
    return job._id;
  });

  return sendSuccess(res, { message: 'Service job deleted successfully.', data: { id: deletedId } });
});

module.exports = {
  listServiceJobs,
  getServiceJob,
  createServiceJob,
  updateServiceJob,
  deleteServiceJob
};
