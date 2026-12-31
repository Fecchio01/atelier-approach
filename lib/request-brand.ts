import { unstable_rethrow } from 'next/navigation';
import { cache } from 'react';

import { getCurrentUser } from './auth';
import { getCompanyBrand } from './company-brand';

/** The brand of whoever is signed in, read once per page. A failure leaves the default brand. */
export const getRequestBrand = cache(async function getRequestBrand() {
  try {
    return await getCurrentUser() ? await getCompanyBrand() : null;
  } catch (error) {
    unstable_rethrow(error);
    console.error('[brand] Could not load the company brand', error);
    return null;
  }
});
