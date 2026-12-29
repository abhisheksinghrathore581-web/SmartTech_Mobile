const ServiceJob = require('../models/serviceJob.model');
const Customer = require('../models/customer.model');
const Staff = require('../models/staff.model');
const asyncHandler = require('../utils/asyncHandler.util');
const { sendSuccess, sendCreated } = require('../utils/apiResponse.util');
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
  { path: 'assignedTo', select: 'name phone designation' }
];

function formatServiceJob(jobDoc) {
  const job = typeof jobDoc.toObject === 'function' ? jobDoc.toObject() : jobDoc;
  const prod = job.imeiId?.purchaseItemId?.productId;
  const productName = prod
    ? `${prod.name}${prod.variant ? ` (${prod.variant})` : ''}`
    : (job.imeiId?.imeiNumber ? `IMEI ${job.imeiId.imeiNumber}` : 'Walk-in Device / Service');

  return {
    ...job,
    customerName: job.customerId?.name || '',
    customerPhone: job.customerId?.phone || '',
    imeiNumber: job.imeiId?.imeiNumber || '',
    productName,
    assignedToName: job.assignedTo?.name || ''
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

  return sendSuccess(res, {
    message: 'Service jobs retrieved.',
    data: items.map(formatServiceJob),
    meta: buildPaginationMeta(total, page, limit)
  });
});

const getServiceJob = asyncHandler(async (req, res) => {
  const job = await findTenantRecord(ServiceJob, req.params.id, req.tenantId, { label: 'ServiceJob' });
  await job.populate(SERVICE_JOB_POPULATE);
  return sendSuccess(res, { message: 'Service job retrieved.', data: formatServiceJob(job) });
});

const createServiceJob = asyncHandler(async (req, res) => {
  const customer = await findTenantRecord(Customer, req.body.customerId, req.tenantId, { label: 'Customer' });

  let imeiId = null;
  if (req.body.imeiId) {
    const { imei } = await resolveImeiInTenant(req.tenantId, req.body.imeiId);
    imeiId = imei._id;
  }

  let assignedTo = null;
  if (req.body.assignedTo) {
    const staff = await findTenantRecord(Staff, req.body.assignedTo, req.tenantId, { label: 'Staff' });
    assignedTo = staff._id;
  }

  const job = await ServiceJob.create({
    tenantId: req.tenantId,
    customerId: customer._id,
    imeiId,
    assignedTo,
    jobNumber: req.body.jobNumber,
    warrantyType: req.body.warrantyType || 'out_of_warranty',
    issue: req.body.issue,
    diagnosis: req.body.diagnosis || '',
    status: req.body.status || 'received',
    estimatedCost: req.body.estimatedCost || 0,
    finalCost: req.body.finalCost || 0,
    expectedDate: req.body.expectedDate || null,
    completedAt: req.body.completedAt || null
  });

  await recordAuditLog({
    tenantId: req.tenantId,
    userId: req.user._id,
    action: 'CREATE',
    module: 'service_job',
    description: `Created service job ${job.jobNumber} for customer ${customer.name}`
  });

  return sendCreated(res, 'Service job created successfully.', job);
});

const updateServiceJob = asyncHandler(async (req, res) => {
  const job = await findTenantRecord(ServiceJob, req.params.id, req.tenantId, { label: 'ServiceJob' });

  if (req.body.customerId !== undefined) {
    const customer = await findTenantRecord(Customer, req.body.customerId, req.tenantId, { label: 'Customer' });
    job.customerId = customer._id;
  }

  if (req.body.imeiId !== undefined) {
    if (!req.body.imeiId) {
      job.imeiId = null;
    } else {
      const { imei } = await resolveImeiInTenant(req.tenantId, req.body.imeiId);
      job.imeiId = imei._id;
    }
  }

  if (req.body.assignedTo !== undefined) {
    if (!req.body.assignedTo) {
      job.assignedTo = null;
    } else {
      const staff = await findTenantRecord(Staff, req.body.assignedTo, req.tenantId, { label: 'Staff' });
      job.assignedTo = staff._id;
    }
  }

  const fields = ['warrantyType', 'issue', 'diagnosis', 'status', 'estimatedCost', 'finalCost', 'expectedDate', 'completedAt'];
  for (const field of fields) {
    if (req.body[field] !== undefined) {
      job[field] = req.body[field];
    }
  }

  if ((job.status === 'ready' || job.status === 'delivered') && !job.completedAt) {
    job.completedAt = new Date();
  }

  await job.save();
  return sendSuccess(res, { message: 'Service job updated successfully.', data: job });
});

const deleteServiceJob = asyncHandler(async (req, res) => {
  const job = await findTenantRecord(ServiceJob, req.params.id, req.tenantId, { label: 'ServiceJob' });
  await job.deleteOne();
  return sendSuccess(res, { message: 'Service job deleted successfully.', data: { id: job._id } });
});

module.exports = {
  listServiceJobs,
  getServiceJob,
  createServiceJob,
  updateServiceJob,
  deleteServiceJob
};
