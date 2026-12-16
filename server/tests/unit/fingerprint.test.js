const { it } = require('node:test');
const assert = require('node:assert/strict');
const fingerprint = require('../../src/utils/fingerprint');

it('fingerprint normalises the title and respects severity, service and dedupKey', () => {
  const base = { serviceId: 's1', title: 'CPU High', severity: 'high' };
  assert.equal(fingerprint(base), fingerprint({ ...base, title: '  cpu   HIGH ' }));
  assert.notEqual(fingerprint(base), fingerprint({ ...base, severity: 'low' }));
  assert.notEqual(fingerprint(base), fingerprint({ ...base, serviceId: 's2' }));
  assert.equal(
    fingerprint({ ...base, dedupKey: 'k' }),
    fingerprint({ ...base, title: 'other', dedupKey: 'k' }),
  );
});
