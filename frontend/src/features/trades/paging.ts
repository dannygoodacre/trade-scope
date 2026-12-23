export const LIMITS = [10, 25, 50];

export interface Paging {
  page: number;
  limit: number;
}

/** FI3: reads the list state from the URL. `valid` is false if the URL asked for something else and needs correcting. */
export function readPaging(params: URLSearchParams): Paging & { valid: boolean } {
  const page = params.get('page') ?? '1';
  const limit = params.get('limit') ?? '25';
  // String checks, because Number() would also accept '1e1', '0x1' and ' 10'.
  const pageValid = /^[1-9]\d*$/.test(page) && Number.isSafeInteger(Number(page));
  const limitValid = LIMITS.map(String).includes(limit);
  return { page: pageValid ? Number(page) : 1, limit: limitValid ? Number(limit) : 25, valid: pageValid && limitValid };
}

export const tradesUrl = ({ page, limit }: Paging) => `/trades?page=${page}&limit=${limit}`;
