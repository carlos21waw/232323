export function paginateItems(items, page = 1, pageSize = 8) {
  const safeSize = Math.max(1, pageSize);
  const totalItems = Array.isArray(items) ? items.length : 0;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const currentPage = Math.max(1, Math.min(page, totalPages));
  const start = (currentPage - 1) * safeSize;
  const slice = items.slice(start, start + safeSize);

  return {
    items: slice,
    currentPage,
    totalPages,
    totalItems,
    hasPrev: currentPage > 1,
    hasNext: currentPage < totalPages,
  };
}
