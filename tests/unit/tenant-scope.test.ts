import { describe, expect, test } from 'vitest';
import { isScopedModel, scopeArgs } from '../../lib/tenant-scope';

describe('company isolation', () => {
  test('limits reads, updates and deletes of owned rows to the company', () => {
    for (const operation of ['findMany', 'findUnique', 'count', 'update', 'deleteMany']) {
      expect(scopeArgs('Lead', operation, { where: { id: 'lead-1' } }, 'acme').where).toEqual({ id: 'lead-1', organizationId: 'acme' });
    }
    expect(scopeArgs('Lead', 'findMany', undefined, 'acme').where).toEqual({ organizationId: 'acme' });
  });

  test('cannot be pointed at another company by the caller', () => {
    expect(scopeArgs('Lead', 'findMany', { where: { organizationId: 'arvello' } }, 'acme').where).toEqual({ organizationId: 'acme' });
    expect(scopeArgs('Lead', 'create', { data: { organizationId: 'arvello' } }, 'acme').data).toEqual({ organizationId: 'acme' });
  });

  test('stamps the company on created rows', () => {
    expect(scopeArgs('DailyReport', 'createMany', { data: [{ id: 'a' }] }, 'acme').data).toEqual([{ id: 'a', organizationId: 'acme' }]);
    expect(scopeArgs('Goal', 'upsert', { where: {}, create: {}, update: {} }, 'acme').create).toEqual({ organizationId: 'acme' });
  });

  test('limits child rows through their parent and keeps existing conditions', () => {
    expect(scopeArgs('Activity', 'findMany', { where: { AND: [{ leadId: 'x' }] } }, 'acme').where.AND)
      .toEqual([{ leadId: 'x' }, { lead: { organizationId: 'acme' } }]);
    expect(scopeArgs('SaleLineItem', 'findMany', {}, 'acme').where.AND).toEqual([{ saleEvent: { lead: { organizationId: 'acme' } } }]);
  });

  test('gives each new company its own settings and leaves the original untouched', () => {
    const args = { where: { id: 'team' }, create: { id: 'team' }, update: {} };
    expect(scopeArgs('CrmSettings', 'upsert', args, 'acme')).toMatchObject({ where: { id: 'acme' }, create: { id: 'acme' } });
    expect(scopeArgs('CrmSettings', 'upsert', args, 'arvello')).toEqual(args);
    expect(isScopedModel('MemberCredential')).toBe(false);
  });
});
