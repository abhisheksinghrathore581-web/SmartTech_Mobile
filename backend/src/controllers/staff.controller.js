const Staff = require('../models/staff.model');
const User = require('../models/user.model');
const ServiceJob = require('../models/serviceJob.model');
const asyncHandler = require('../utils/asyncHandler.util');
const { ApiError, sendSuccess, sendCreated } = require('../utils/apiResponse.util');
const { findTenantRecord } = require('../utils/referenceValidator.util');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination.util');
const { recordAuditLog } = require('../services/auditLog.service');

const STAFF_POPULATE = {
  path: 'userId',
  select: 'email status roleId lastLogin',
  populate: { path: 'roleId', select: 'name isActive' }
};

function formatStaff(doc) {
  const item = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  const userObj = item.userId && typeof item.userId === 'object' ? item.userId : null;
  return {
    ...item,
    email: userObj?.email || '',
    userStatus: userObj?.status || null,
    roleId: userObj?.roleId?._id ? String(userObj.roleId._id) : (userObj?.roleId ? String(userObj.roleId) : ''),
    roleName: userObj?.roleId?.name || item.designation || ''
  };
}

const listStaff = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = parsePagination(req.query, { defaultSort: 'name' });
  const filter = { tenantId: req.tenantId };
  if (req.query.isActive !== undefined) {
    filter.isActive = req.query.isActive === 'true';
  }

  const [items, total] = await Promise.all([
    Staff.find(filter)
      .populate(STAFF_POPULATE)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Staff.countDocuments(filter)
  ]);

  return sendSuccess(res, {
    message: 'Staff retrieved.',
    data: items.map(formatStaff),
    meta: buildPaginationMeta(total, page, limit)
  });
});

const getStaffById = asyncHandler(async (req, res) => {
  const staff = await findTenantRecord(Staff, req.params.id, req.tenantId, { label: 'Staff' });
  await staff.populate(STAFF_POPULATE);
  return sendSuccess(res, { message: 'Staff retrieved.', data: formatStaff(staff) });
});

const createStaff = asyncHandler(async (req, res) => {
  let userId = null;
  if (req.body.userId) {
    const user = await findTenantRecord(User, req.body.userId, req.tenantId, { label: 'User' });
    userId = user._id;
  }

  const staff = await Staff.create({
    tenantId: req.tenantId,
    userId,
    name: req.body.name,
    phone: req.body.phone,
    designation: req.body.designation,
    joiningDate: req.body.joiningDate,
    salary: req.body.salary,
    isActive: req.body.isActive !== undefined ? req.body.isActive : true
  });

  await staff.populate(STAFF_POPULATE);

  await recordAuditLog({
    tenantId: req.tenantId,
    userId: req.user._id,
    action: 'CREATE',
    module: 'staff',
    description: `Added staff member ${staff.name} (${staff.designation})`
  });

  return sendCreated(res, 'Staff created successfully.', formatStaff(staff));
});

const updateStaff = asyncHandler(async (req, res) => {
  const staff = await findTenantRecord(Staff, req.params.id, req.tenantId, { label: 'Staff' });

  if (req.body.userId !== undefined) {
    if (req.body.userId === null || req.body.userId === '') {
      staff.userId = null;
    } else {
      const user = await findTenantRecord(User, req.body.userId, req.tenantId, { label: 'User' });
      staff.userId = user._id;
    }
  }

  const fields = ['name', 'phone', 'designation', 'joiningDate', 'salary', 'isActive'];
  for (const field of fields) {
    if (req.body[field] !== undefined) {
      staff[field] = req.body[field];
    }
  }

  await staff.save();
  await staff.populate(STAFF_POPULATE);

  await recordAuditLog({
    tenantId: req.tenantId,
    userId: req.user._id,
    action: 'UPDATE',
    module: 'staff',
    description: `Updated staff member ${staff.name}`
  });

  return sendSuccess(res, { message: 'Staff updated successfully.', data: formatStaff(staff) });
});

const deleteStaff = asyncHandler(async (req, res) => {
  const staff = await findTenantRecord(Staff, req.params.id, req.tenantId, { label: 'Staff' });
  const assignedJobs = await ServiceJob.countDocuments({ tenantId: req.tenantId, assignedTo: staff._id });
  if (assignedJobs > 0) {
    throw new ApiError(409, 'Cannot delete staff assigned to service jobs.');
  }

  await staff.deleteOne();

  await recordAuditLog({
    tenantId: req.tenantId,
    userId: req.user._id,
    action: 'DELETE',
    module: 'staff',
    description: `Removed staff member ${staff.name}`
  });

  return sendSuccess(res, { message: 'Staff deleted successfully.', data: { id: staff._id } });
});

module.exports = {
  listStaff,
  getStaffById,
  createStaff,
  updateStaff,
  deleteStaff
};
