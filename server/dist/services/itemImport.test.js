"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const node_assert_1 = require("node:assert");
const node_test_1 = require("node:test");
const itemImportMatching_1 = require("./itemImportMatching");
const categories = [
    { id: 'category-1', name: 'أدوات كهربائية' },
    { id: 'category-2', name: 'زيوت وشحوم' },
];
(0, node_test_1.test)('import names match Arabic diacritics, alef forms, tatweel, and hidden characters', () => {
    node_assert_1.strict.equal((0, itemImportMatching_1.findImportReference)(categories, '\u200fأَدَوَاتــ كَهْرَبَائِيَّة\u200f')?.id, 'category-1');
    node_assert_1.strict.equal((0, itemImportMatching_1.normalizeImportName)('زيوت\u0640 وشحوم'), (0, itemImportMatching_1.normalizeImportName)('زيوت وشحوم'));
});
(0, node_test_1.test)('import references match ids and reject unrelated names', () => {
    node_assert_1.strict.equal((0, itemImportMatching_1.findImportReference)(categories, 'category-2')?.id, 'category-2');
    node_assert_1.strict.equal((0, itemImportMatching_1.findImportReference)([{ id: 'unit-1', name: 'قطعة', aliases: ['حبة'] }], 'حَبَّة')?.id, 'unit-1');
    node_assert_1.strict.equal((0, itemImportMatching_1.findImportReference)(categories, 'قطع غيار'), undefined);
});
(0, node_test_1.test)('unknown import categories can be created and reported', async () => {
    const result = await (0, itemImportMatching_1.resolveImportReference)(categories, 'فلاتر', async (name) => ({
        reference: { id: 'category-3', name },
        created: true,
    }));
    node_assert_1.strict.deepEqual(result, {
        reference: { id: 'category-3', name: 'فلاتر' },
        created: true,
    });
});
(0, node_test_1.test)('existing normalized import categories are reused without creation', async () => {
    let createCalled = false;
    const result = await (0, itemImportMatching_1.resolveImportReference)(categories, 'اَدوات كهربائية', async (name) => {
        createCalled = true;
        return { reference: { id: 'unexpected', name }, created: true };
    });
    node_assert_1.strict.equal(result.reference.id, 'category-1');
    node_assert_1.strict.equal(result.created, false);
    node_assert_1.strict.equal(createCalled, false);
});
