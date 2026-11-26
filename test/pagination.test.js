const { test } = require('node:test');
const assert = require('node:assert/strict');
const pagination = require('../src/shared/utils/pagination.js');
const search = require('../src/shared/utils/search.js');
test('optional pagination preserves legacy requests and rejects unbounded or ambiguous queries', () => {
    assert.equal(pagination.parse({}), null);
    assert.deepEqual(pagination.parse({ limit: '24' }), { page: 1, limit: 24 });
    for (const query of [{ page: '0' }, { page: '-1' }, { limit: '101' }, { page: ['1', '2'] }, { page: '1e9' }, { limit: {} }, { page: '100001' }]) {
        assert.throws(() => pagination.parse(query), error => error.status === 400);
    }
});
test('Vietnamese list search is accent-insensitive for composed/decomposed text and treats regex characters literally', () => {
    for (const text of ['Guitar đệm hát', 'GUITAR ĐỆM HÁT', 'Guitar đệm hát'.normalize('NFD')]) assert.ok(new RegExp(search('dem hat'), 'i').test(text));
    assert.ok(new RegExp(search('not.(1).pdf'), 'i').test('Nốt.(1).pdf'));
    assert.ok(new RegExp(search('.*')).test('Literal .* sample'));
    assert.ok(!new RegExp(search('.*')).test('any other title'));
    assert.throws(() => search('x'.repeat(201)), error => error.status === 400);
});
