"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const node_assert_1 = require("node:assert");
const node_test_1 = require("node:test");
const itemSku_1 = require("./itemSku");
(0, node_test_1.test)('generates the next SKU from the highest numeric suffix', () => {
    node_assert_1.strict.equal((0, itemSku_1.getNextItemSku)(['SKU-0960', 'SKU-0961', '1106', 'POS-363363854545']), 'SKU-1107');
});
(0, node_test_1.test)('starts at SKU-0001 when there are no generated SKUs', () => {
    node_assert_1.strict.equal((0, itemSku_1.getNextItemSku)(['CUSTOM-123', 'SKU-INVALID']), 'SKU-0001');
});
