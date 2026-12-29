const appConfig = require('../config/app.config');

/**
 * Parse pagination and sort options from query parameters.
 * @param {object} query
 * @param {object} [options]
 * @param {string} [options.defaultSort='-createdAt']
 * @returns {{ page: number, limit: number, skip: number, sort: string }}
 */
function parsePagination(query = {}, options = {}) {
  const { defaultPage, defaultLimit, maxLimit } = appConfig.pagination;

  let page = Number.parseInt(query.page, 10);
  if (!Number.isFinite(page) || page < 1) {
    page = defaultPage;
  }

  let limit = Number.parseInt(query.limit, 10);
  if (!Number.isFinite(limit) || limit < 1) {
    limit = defaultLimit;
  }
  if (limit > maxLimit) {
    limit = maxLimit;
  }

  const skip = (page - 1) * limit;
  const sort = typeof query.sort === 'string' && query.sort.trim()
    ? query.sort.trim()
    : (options.defaultSort || '-createdAt');

  return { page, limit, skip, sort };
}

/**
 * Build pagination metadata for list endpoints.
 * @param {number} total
 * @param {number} page
 * @param {number} limit
 */
function buildPaginationMeta(total, page, limit) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    total,
    page,
    limit,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1
  };
}

module.exports = {
  parsePagination,
  buildPaginationMeta
};
