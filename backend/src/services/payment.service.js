const Payment = require('../models/payment.model');
const PaymentAllocation = require('../models/paymentAllocation.model');
const Customer = require('../models/customer.model');
const Supplier = require('../models/supplier.model');
const Sales = require('../models/sales.model');
const SalesReturn = require('../models/salesReturn.model');
const Purchase = require('../models/purchase.model');
const PurchaseReturn = require('../models/purchaseReturn.model');
const ServiceJob = require('../models/serviceJob.model');
const { runInTransaction } = require('../config/database.config');
const { ApiError } = require('../utils/apiResponse.util');
const { findTenantRecord, assertValidObjectId } = require('../utils/referenceValidator.util');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination.util');
const { resolvePaymentStatus } = require('./sales.service');
const { recordAuditLog } = require('./auditLog.service');

async function validateParty(tenantId, partyType, partyId, session = null) {
  if (partyType === 'Customer') {
    return findTenantRecord(Customer, partyId, tenantId, { label: 'Customer', session });
  }
  if (partyType === 'Supplier') {
    return findTenantRecord(Supplier, partyId, tenantId, { label: 'Supplier', session });
  }
  throw new ApiError(400, 'partyType must be Customer or Supplier.');
}

async function validateAllocationTarget(tenantId, paymentMeta, allocationData, session = null) {
  if ((paymentMeta.status || 'completed') !== 'completed') {
    throw new ApiError(400, `Cannot allocate a payment with status "${paymentMeta.status}".`);
  }

  const { invoiceType, invoiceId } = allocationData;
  const allocatedAmount = Number(allocationData.allocatedAmount);
  if (!Number.isFinite(allocatedAmount) || allocatedAmount <= 0) {
    throw new ApiError(400, 'Allocated amount must be greater than 0.');
  }

  let invoice;
  let parentPurchase = null;
  let parentSale = null;
  if (invoiceType === 'Sales') {
    if (paymentMeta.partyType !== 'Customer') {
      throw new ApiError(400, 'Sales invoices can only be allocated from Customer payments.');
    }
    invoice = await findTenantRecord(Sales, invoiceId, tenantId, { label: 'Sales', session });
    if (String(invoice.customerId) !== String(paymentMeta.partyId)) {
      throw new ApiError(400, 'Sales invoice customer does not match the payment party.');
    }
  } else if (invoiceType === 'SalesReturn') {
    if (paymentMeta.partyType !== 'Customer' || paymentMeta.paymentType !== 'payment') {
      throw new ApiError(400, 'Sales returns can only be allocated from Customer refund payouts.');
    }
    invoice = await findTenantRecord(SalesReturn, invoiceId, tenantId, {
      label: 'SalesReturn',
      session
    });
    parentSale = await findTenantRecord(Sales, invoice.salesId, tenantId, {
      label: 'Sales',
      session
    });
    if (String(parentSale.customerId) !== String(paymentMeta.partyId)) {
      throw new ApiError(400, 'Credit Note customer does not match the payment party.');
    }
  } else if (invoiceType === 'Purchase') {
    if (paymentMeta.partyType !== 'Supplier') {
      throw new ApiError(400, 'Purchase invoices can only be allocated from Supplier payments.');
    }
    invoice = await findTenantRecord(Purchase, invoiceId, tenantId, { label: 'Purchase', session });
    if (String(invoice.supplierId) !== String(paymentMeta.partyId)) {
      throw new ApiError(400, 'Purchase invoice supplier does not match the payment party.');
    }
  } else if (invoiceType === 'PurchaseReturn') {
    if (paymentMeta.partyType !== 'Supplier' || paymentMeta.paymentType !== 'receipt') {
      throw new ApiError(400, 'Purchase returns can only be allocated from Supplier refund receipts.');
    }
    invoice = await findTenantRecord(PurchaseReturn, invoiceId, tenantId, {
      label: 'PurchaseReturn',
      session
    });
    parentPurchase = await findTenantRecord(Purchase, invoice.purchaseId, tenantId, {
      label: 'Purchase',
      session
    });
    if (String(parentPurchase.supplierId) !== String(paymentMeta.partyId)) {
      throw new ApiError(400, 'Debit Note supplier does not match the payment party.');
    }
  } else if (invoiceType === 'ServiceJob') {
    if (paymentMeta.partyType !== 'Customer' || paymentMeta.paymentType !== 'receipt') {
      throw new ApiError(400, 'Service jobs can only be allocated from Customer receipts.');
    }
    invoice = await findTenantRecord(ServiceJob, invoiceId, tenantId, {
      label: 'ServiceJob',
      session
    });
    if (String(invoice.customerId) !== String(paymentMeta.partyId)) {
      throw new ApiError(400, 'Service job customer does not match the payment party.');
    }
    if (invoiceType === 'ServiceJob' && invoice.status !== 'delivered') {
      throw new ApiError(400, 'Payments can only be allocated to delivered service jobs.');
    }
  } else {
    throw new ApiError(400, 'invoiceType must be Sales, SalesReturn, Purchase, PurchaseReturn, or ServiceJob.');
  }

  if (invoice.status === 'cancelled') {
    throw new ApiError(400, `Cannot allocate payment to a cancelled ${invoiceType}.`);
  }

  // Check remaining invoice / refundable balance
  const existingInvoiceAllocs = await PaymentAllocation.find({ invoiceType, invoiceId: invoice._id })
    .session(session || null)
    .lean();
  const invoiceAllocatedTotal = existingInvoiceAllocs.reduce((sum, a) => sum + a.allocatedAmount, 0);

  let invoiceRemaining = 0;
  if (invoiceType === 'Sales') {
    invoiceRemaining = Number(invoice.balanceAmount.toFixed(2));
  } else if (invoiceType === 'SalesReturn') {
    const activeReturns = await SalesReturn.find({
      tenantId,
      salesId: parentSale._id,
      status: { $ne: 'cancelled' }
    })
      .session(session || null)
      .lean();
    const saleReturnIds = activeReturns.map((sr) => sr._id);
    const saleReturnedTotal = activeReturns.reduce((sum, sr) => sum + (Number(sr.grandTotal) || 0), 0);
    const saleRefundAllocs = saleReturnIds.length > 0
      ? await PaymentAllocation.find({ invoiceType: 'SalesReturn', invoiceId: { $in: saleReturnIds } })
          .session(session || null)
          .lean()
      : [];
    const saleRefundedTotal = saleRefundAllocs.reduce((sum, a) => sum + a.allocatedAmount, 0);
    const saleNetDue = Math.max(0, Number((parentSale.grandTotal - saleReturnedTotal).toFixed(2)));
    const saleOverpaidRemaining = Math.max(
      0,
      Number(((Number(parentSale.paidAmount) || 0) - saleNetDue - saleRefundedTotal).toFixed(2))
    );
    const returnRemaining = Math.max(0, Number((invoice.grandTotal - invoiceAllocatedTotal).toFixed(2)));
    invoiceRemaining = Math.min(returnRemaining, saleOverpaidRemaining);
  } else if (invoiceType === 'Purchase') {
    const activeReturns = await PurchaseReturn.find({
      tenantId,
      purchaseId: invoice._id,
      status: { $ne: 'cancelled' }
    })
      .session(session || null)
      .lean();
    const returnedTotal = activeReturns.reduce((sum, pr) => sum + (Number(pr.grandTotal) || 0), 0);
    const netPayable = Math.max(0, Number((invoice.grandTotal - returnedTotal).toFixed(2)));
    invoiceRemaining = Math.max(0, Number((netPayable - invoiceAllocatedTotal).toFixed(2)));
  } else {
    const activeReturns = await PurchaseReturn.find({
      tenantId,
      purchaseId: parentPurchase._id,
      status: { $ne: 'cancelled' }
    })
      .session(session || null)
      .lean();
    const poReturnIds = activeReturns.map((pr) => pr._id);
    const poReturnedTotal = activeReturns.reduce((sum, pr) => sum + (Number(pr.grandTotal) || 0), 0);
    const [poPaidAllocs, poRefundAllocs] = await Promise.all([
      PaymentAllocation.find({ invoiceType: 'Purchase', invoiceId: parentPurchase._id })
        .session(session || null)
        .lean(),
      poReturnIds.length > 0
        ? PaymentAllocation.find({ invoiceType: 'PurchaseReturn', invoiceId: { $in: poReturnIds } })
            .session(session || null)
            .lean()
        : []
    ]);
    const poPaidTotal = poPaidAllocs.reduce((sum, a) => sum + a.allocatedAmount, 0);
    const poRefundedTotal = poRefundAllocs.reduce((sum, a) => sum + a.allocatedAmount, 0);
    const poNetPayable = Math.max(0, Number((parentPurchase.grandTotal - poReturnedTotal).toFixed(2)));
    const poOverpaidRemaining = Math.max(0, Number((poPaidTotal - poNetPayable - poRefundedTotal).toFixed(2)));
    const returnRemaining = Math.max(0, Number((invoice.grandTotal - invoiceAllocatedTotal).toFixed(2)));
    invoiceRemaining = Math.min(returnRemaining, poOverpaidRemaining);
  }
  if (invoiceType === 'ServiceJob') {
    invoiceRemaining = Math.max(0, Number(((Number(invoice.finalCost) || 0) - invoiceAllocatedTotal).toFixed(2)));
  }

  if (allocatedAmount > invoiceRemaining) {
    throw new ApiError(
      400,
      `Allocation (${allocatedAmount}) exceeds remaining ${invoiceType} balance (${invoiceRemaining}).`
    );
  }

  return { invoice, invoiceType, allocatedAmount };
}

async function allocateInsideTransaction(tenantId, payment, allocationData, session = null) {
  const { invoice, invoiceType, allocatedAmount } = await validateAllocationTarget(
    tenantId,
    payment,
    allocationData,
    session
  );

  // Check remaining unallocated amount on the payment
  const existingPaymentAllocs = await PaymentAllocation.find({ paymentId: payment._id })
    .session(session || null)
    .lean();
  const paymentAllocatedTotal = existingPaymentAllocs.reduce((sum, a) => sum + a.allocatedAmount, 0);
  const paymentRemaining = Number((payment.amount - paymentAllocatedTotal).toFixed(2));

  if (allocatedAmount > paymentRemaining) {
    throw new ApiError(
      400,
      `Allocation (${allocatedAmount}) exceeds remaining unallocated payment amount (${paymentRemaining}).`
    );
  }

  const [allocation] = await PaymentAllocation.create(
    [
      {
        paymentId: payment._id,
        invoiceType,
        invoiceId: invoice._id,
        allocatedAmount,
        allocatedDate: allocationData.allocatedDate || new Date()
      }
    ],
    { session }
  );

  if (invoiceType === 'Sales') {
    const newPaid = Number((invoice.paidAmount + allocatedAmount).toFixed(2));
    invoice.paidAmount = Math.min(invoice.grandTotal, newPaid);
    invoice.balanceAmount = Math.max(0, Number((invoice.grandTotal - invoice.paidAmount).toFixed(2)));
    invoice.paymentStatus = resolvePaymentStatus(invoice.grandTotal, invoice.paidAmount);
    await invoice.save({ session });
  }

  return allocation;
}

async function createPayment(tenantId, userId, data) {
  return runInTransaction(async (session) => {
    await validateParty(tenantId, data.partyType, data.partyId, session);

    const status = data.status || 'completed';
    const rawAllocations = Array.isArray(data.allocations) ? data.allocations : [];
    if (rawAllocations.length > 0) {
      let runningAllocated = 0;
      const paymentMeta = {
        status,
        partyType: data.partyType,
        partyId: data.partyId,
        paymentType: data.paymentType
      };
      for (const alloc of rawAllocations) {
        const { allocatedAmount } = await validateAllocationTarget(tenantId, paymentMeta, alloc, session);
        runningAllocated = Number((runningAllocated + allocatedAmount).toFixed(2));
        if (runningAllocated > Number(data.amount)) {
          throw new ApiError(
            400,
            `Allocation (${runningAllocated}) exceeds payment amount (${data.amount}).`
          );
        }
      }
    }

    const [payment] = await Payment.create(
      [
        {
          tenantId,
          userId,
          paymentType: data.paymentType,
          partyType: data.partyType,
          partyId: data.partyId,
          paymentNumber: data.paymentNumber,
          paymentDate: data.paymentDate || new Date(),
          amount: data.amount,
          paymentMode: data.paymentMode,
          reference: data.reference || '',
          notes: data.notes || '',
          status
        }
      ],
      { session }
    );

    const allocations = [];
    for (const alloc of rawAllocations) {
      const createdAlloc = await allocateInsideTransaction(tenantId, payment, alloc, session);
      allocations.push(createdAlloc);
    }

    await recordAuditLog({
      tenantId,
      userId,
      action: 'CREATE',
      module: 'payment',
      description: `Created ${payment.paymentType} ${payment.paymentNumber} for ${payment.partyType} (${payment.amount})`,
      session
    });

    return {
      ...payment.toObject(),
      allocations
    };
  });
}

async function allocatePayment(tenantId, userId, data) {
  return runInTransaction(async (session) => {
    const payment = await findTenantRecord(Payment, data.paymentId, tenantId, {
      label: 'Payment',
      session
    });

    const allocation = await allocateInsideTransaction(tenantId, payment, data, session);

    await recordAuditLog({
      tenantId,
      userId,
      action: 'ALLOCATE',
      module: 'payment_allocation',
      description: `Allocated ${allocation.allocatedAmount} from payment ${payment.paymentNumber} to ${allocation.invoiceType}`,
      session
    });

    return allocation;
  });
}

async function deletePaymentAllocation(tenantId, userId, allocationId) {
  return runInTransaction(async (session) => {
    const validId = assertValidObjectId(allocationId, 'PaymentAllocation ID');
    const allocation = await PaymentAllocation.findById(validId).session(session || null);
    if (!allocation) {
      throw new ApiError(404, 'Payment allocation not found.');
    }

    const payment = await findTenantRecord(Payment, allocation.paymentId, tenantId, {
      label: 'Payment',
      session
    });

    if (allocation.invoiceType === 'Sales') {
      const sale = await findTenantRecord(Sales, allocation.invoiceId, tenantId, {
        label: 'Sales',
        session
      });
      sale.paidAmount = Math.max(0, Number((sale.paidAmount - allocation.allocatedAmount).toFixed(2)));
      sale.balanceAmount = Math.max(0, Number((sale.grandTotal - sale.paidAmount).toFixed(2)));
      sale.paymentStatus = resolvePaymentStatus(sale.grandTotal, sale.paidAmount);
      await sale.save({ session });
    } else if (allocation.invoiceType === 'ServiceJob') {
      const job = await ServiceJob.findOne({ _id: allocation.invoiceId, tenantId }).session(session || null);
      if (job && String(job.paymentId) === String(payment._id)) {
        job.paymentId = null;
        job.paymentMode = '';
        await job.save({ session });
      }
    }

    await allocation.deleteOne({ session });

    await recordAuditLog({
      tenantId,
      userId,
      action: 'DELETE',
      module: 'payment_allocation',
      description: `Removed allocation ${allocation._id} from payment ${payment.paymentNumber}`,
      session
    });

    return { id: allocation._id };
  });
}

async function cancelPayment(tenantId, userId, paymentId) {
  return runInTransaction(async (session) => {
    const payment = await findTenantRecord(Payment, paymentId, tenantId, {
      label: 'Payment',
      session
    });

    if (payment.status === 'cancelled') {
      throw new ApiError(400, 'Payment is already cancelled.');
    }

    const allocations = await PaymentAllocation.find({ paymentId: payment._id }).session(session || null);
    for (const allocation of allocations) {
      if (allocation.invoiceType === 'Sales') {
        const sale = await findTenantRecord(Sales, allocation.invoiceId, tenantId, {
          label: 'Sales',
          session
        });
        sale.paidAmount = Math.max(0, Number((sale.paidAmount - allocation.allocatedAmount).toFixed(2)));
        sale.balanceAmount = Math.max(0, Number((sale.grandTotal - sale.paidAmount).toFixed(2)));
        sale.paymentStatus = resolvePaymentStatus(sale.grandTotal, sale.paidAmount);
        await sale.save({ session });
      } else if (allocation.invoiceType === 'ServiceJob') {
        const job = await ServiceJob.findOne({ _id: allocation.invoiceId, tenantId }).session(session || null);
        if (job && String(job.paymentId) === String(payment._id)) {
          job.paymentId = null;
          job.paymentMode = '';
          await job.save({ session });
        }
      }
      await allocation.deleteOne({ session });
    }

    payment.status = 'cancelled';
    await payment.save({ session });

    await recordAuditLog({
      tenantId,
      userId,
      action: 'CANCEL',
      module: 'payment',
      description: `Cancelled ${payment.paymentType} ${payment.paymentNumber} (${payment.amount})`,
      session
    });

    return payment.toObject();
  });
}

async function listPayments(tenantId, query = {}) {
  const { page, limit, skip, sort } = parsePagination(query, { defaultSort: '-paymentDate' });
  const filter = { tenantId };
  if (query.partyType) filter.partyType = query.partyType;
  if (query.partyId) filter.partyId = query.partyId;
  if (query.paymentType) filter.paymentType = query.paymentType;
  if (query.status) filter.status = query.status;

  const [items, total] = await Promise.all([
    Payment.find(filter)
      .populate('partyId', 'name phone')
      .populate('userId', 'email')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Payment.countDocuments(filter)
  ]);

  const paymentIds = items.map((p) => p._id);
  const allocations = paymentIds.length > 0
    ? await PaymentAllocation.find({ paymentId: { $in: paymentIds } })
        .populate('invoiceId', 'invoiceNumber purchaseNumber returnNumber jobNumber')
        .lean()
    : [];

  const allocsByPaymentId = new Map();
  for (const alloc of allocations) {
    const key = String(alloc.paymentId);
    if (!allocsByPaymentId.has(key)) allocsByPaymentId.set(key, []);
    const docNum = alloc.invoiceId?.invoiceNumber || alloc.invoiceId?.purchaseNumber || alloc.invoiceId?.returnNumber || alloc.invoiceId?.jobNumber || '';
    allocsByPaymentId.get(key).push({
      _id: alloc._id,
      invoiceType: alloc.invoiceType,
      invoiceId: alloc.invoiceId?._id || alloc.invoiceId,
      docNumber: docNum,
      allocatedAmount: alloc.allocatedAmount
    });
  }

  const enrichedItems = items.map((p) => {
    const allocList = allocsByPaymentId.get(String(p._id)) || [];
    const docNums = allocList.map((a) => a.docNumber).filter(Boolean);
    return {
      ...p,
      partyName: p.partyId?.name || '',
      partyPhone: p.partyId?.phone || '',
      allocatedDocs: allocList,
      refNumber: docNums.length > 0 ? docNums.join(', ') : 'On Account'
    };
  });

  return { items: enrichedItems, meta: buildPaginationMeta(total, page, limit) };
}

async function getPaymentById(tenantId, paymentId) {
  const payment = await findTenantRecord(Payment, paymentId, tenantId, { label: 'Payment' });
  await payment.populate([
    { path: 'partyId', select: 'name phone' },
    { path: 'userId', select: 'email' }
  ]);
  const allocations = await PaymentAllocation.find({ paymentId: payment._id })
    .populate('invoiceId')
    .lean();

  return {
    ...payment.toObject(),
    allocations
  };
}

async function listPaymentAllocations(tenantId, query = {}) {
  const { page, limit, skip, sort } = parsePagination(query, { defaultSort: '-allocatedDate' });
  const tenantPaymentIds = await Payment.find({ tenantId }).distinct('_id');

  const filter = { paymentId: { $in: tenantPaymentIds } };
  if (query.paymentId) {
    await findTenantRecord(Payment, query.paymentId, tenantId, { label: 'Payment' });
    filter.paymentId = query.paymentId;
  }
  if (query.invoiceType) filter.invoiceType = query.invoiceType;
  if (query.invoiceId) filter.invoiceId = query.invoiceId;

  const [items, total] = await Promise.all([
    PaymentAllocation.find(filter)
      .populate('paymentId', 'paymentNumber paymentDate amount partyType')
      .populate('invoiceId')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    PaymentAllocation.countDocuments(filter)
  ]);

  return { items, meta: buildPaginationMeta(total, page, limit) };
}

module.exports = {
  createPayment,
  cancelPayment,
  allocatePayment,
  deletePaymentAllocation,
  listPayments,
  getPaymentById,
  listPaymentAllocations
};
