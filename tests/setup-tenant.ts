import { vi } from 'vitest';

// Unit tests run as the primary company, without a signed-in session.
vi.mock('@/lib/tenant', () => ({
  PRIMARY_ORGANIZATION_ID: 'arvello',
  runAsOrganization: async (_id: string, work: () => Promise<unknown>) => await work(),
  currentOrganizationId: async () => 'arvello',
  isPrimaryOrganization: async () => true
}));
