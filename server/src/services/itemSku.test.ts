import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { getNextItemSku } from './itemSku';

test('generates the next SKU from the highest numeric suffix', () => {
  assert.equal(
    getNextItemSku(['SKU-0960', 'SKU-0961', '1106', 'POS-363363854545']),
    'SKU-1107',
  );
});

test('starts at SKU-0001 when there are no generated SKUs', () => {
  assert.equal(getNextItemSku(['CUSTOM-123', 'SKU-INVALID']), 'SKU-0001');
});
