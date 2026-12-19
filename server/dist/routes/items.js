"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const node_crypto_1 = require("node:crypto");
const prisma_client_1 = require("../lib/prisma-client");
const prisma_1 = require("../lib/prisma");
const audit_1 = require("../middleware/audit");
const auth_1 = require("../middleware/auth");
const itemPriceTiers_1 = require("../services/itemPriceTiers");
const branchScope_1 = require("../services/branchScope");
const itemImportMatching_1 = require("../services/itemImportMatching");
const itemCrossReference_1 = require("../services/itemCrossReference");
const inventoryLots_1 = require("../services/inventoryLots");
const fxPricing_1 = require("../services/fxPricing");
const partKits_1 = require("../services/partKits");
const itemNames_1 = require("../services/itemNames");
const itemSku_1 = require("../services/itemSku");
const router = (0, express_1.Router)();
const normalizeItemCode = (value) => value.normalize('NFKC').trim().toLocaleUpperCase();
const ITEM_QUALITY_GRADES = ['OEM', 'OES', 'COMMERCIAL_FIRST', 'USED_IMPORT'];
const findItemDuplicate = async (client, item) => {
    const candidates = await client.$queryRaw `
    SELECT "id", "sku", "barcode", "nameAr", "categoryId"
    FROM "Item"
    WHERE LOWER(TRIM("sku")) = LOWER(TRIM(${item.sku}))
      OR (${item.barcode || ''} <> '' AND "barcode" IS NOT NULL AND LOWER(TRIM("barcode")) = LOWER(TRIM(${item.barcode || ''})))
      OR "categoryId" = ${item.categoryId}
  `;
    const others = candidates.filter((candidate) => candidate.id !== item.id);
    if (others.some((candidate) => normalizeItemCode(candidate.sku) === normalizeItemCode(item.sku))) {
        return 'كود SKU مستخدم بالفعل في صنف آخر';
    }
    if (item.barcode && others.some((candidate) => candidate.barcode && normalizeItemCode(candidate.barcode) === normalizeItemCode(item.barcode))) {
        return 'الباركود مستخدم بالفعل في صنف آخر';
    }
    if (others.some((candidate) => candidate.categoryId === item.categoryId
        && (0, itemNames_1.normalizeItemName)(candidate.nameAr) === (0, itemNames_1.normalizeItemName)(item.nameAr))) {
        return 'اسم الصنف موجود بالفعل داخل التصنيف المحدد';
    }
    return null;
};
const getUniqueConstraintMessage = (error) => {
    if (error instanceof Error && [
        'كود SKU مستخدم بالفعل في صنف آخر',
        'الباركود مستخدم بالفعل في صنف آخر',
        'اسم الصنف موجود بالفعل داخل التصنيف المحدد',
    ].includes(error.message))
        return error.message;
    if (!(error instanceof prisma_client_1.Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002')
        return null;
    const target = Array.isArray(error.meta?.target) ? error.meta.target.join(' ') : String(error.meta?.target || '');
    if (target.toLowerCase().includes('barcode'))
        return 'الباركود مستخدم بالفعل في صنف آخر';
    if (target.toLowerCase().includes('sku'))
        return 'كود SKU مستخدم بالفعل في صنف آخر';
    return 'كود SKU أو الباركود مستخدم بالفعل في صنف آخر';
};
const hasPermission = (req, permission) => req.authenticatedRole === 'admin' || req.rolePermissions?.includes(permission) === true;
const parseKitComponents = (value) => {
    if (!Array.isArray(value) || value.length < 1 || value.length > 100)
        return null;
    const seen = new Set();
    const components = [];
    for (const raw of value) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw))
            return null;
        const component = raw;
        const itemId = typeof component.itemId === 'string' && component.itemId.trim() ? component.itemId.trim() : null;
        const childKitId = typeof component.childKitId === 'string' && component.childKitId.trim() ? component.childKitId.trim() : null;
        const quantity = Number(component.quantity);
        if (Number(Boolean(itemId)) + Number(Boolean(childKitId)) !== 1
            || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100_000)
            return null;
        const targetKey = itemId ? `item:${itemId}` : `kit:${childKitId}`;
        if (seen.has(targetKey))
            return null;
        seen.add(targetKey);
        components.push({ itemId, childKitId, quantity });
    }
    return components;
};
const applyExchangeRate = async (tx, rate) => {
    await tx.exchangeRate.upsert({
        where: { currencyCode: rate.currencyCode },
        create: {
            currencyCode: rate.currencyCode,
            globalRate: rate.globalRate,
            addedMargin: rate.addedMargin,
            roundTo: rate.roundTo,
            source: rate.source,
        },
        update: {
            globalRate: rate.globalRate,
            addedMargin: rate.addedMargin,
            roundTo: rate.roundTo,
            source: rate.source,
        },
    });
    const pricedItems = await tx.item.findMany({
        where: { currency: rate.currencyCode, foreignPrice: { gt: 0 } },
        select: { id: true, foreignPrice: true, profitMarginPct: true },
    });
    for (const item of pricedItems) {
        const sellPrice = (0, fxPricing_1.calculateLocalSellingPrice)(item.foreignPrice, rate, item.profitMarginPct);
        await tx.item.update({ where: { id: item.id }, data: { sellPrice } });
    }
    return pricedItems.length;
};
const hideUnauthorizedPrices = (item, req) => {
    const canViewPurchasePrice = hasPermission(req, 'manage_item_prices') || hasPermission(req, 'manage_purchases');
    const canViewSellPrice = hasPermission(req, 'manage_item_prices')
        || hasPermission(req, 'manage_sales')
        || hasPermission(req, 'pos_access')
        || hasPermission(req, 'approve_estimate');
    const { purchasePrice, avgCost, foreignPrice, profitMarginPct, sellPrice, specialSellPrice, wholesaleSellPrice, workshopSellPrice, ...safeItem } = item;
    const safeTransactions = Array.isArray(safeItem.stockTransactions) && !canViewPurchasePrice
        ? safeItem.stockTransactions.map(({ unitCost, totalCost, ...transaction }) => transaction)
        : safeItem.stockTransactions;
    return {
        ...safeItem,
        ...(safeTransactions ? { stockTransactions: safeTransactions } : {}),
        ...(canViewPurchasePrice ? { purchasePrice, avgCost } : {}),
        ...(canViewPurchasePrice ? { foreignPrice, profitMarginPct } : {}),
        ...(canViewSellPrice ? { sellPrice, specialSellPrice, wholesaleSellPrice, workshopSellPrice } : {}),
    };
};
const parseImportedNumber = (value, fallback) => {
    if (value === null || value === undefined || value === '')
        return fallback;
    const digits = '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹';
    const normalized = String(value)
        .replace(/[٠-٩۰-۹]/g, (digit) => String(digits.indexOf(digit) % 10))
        .replace(/[٬,]/g, '')
        .replace(/٫/g, '.')
        .trim();
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : NaN;
};
// Search or list items
router.get('/', auth_1.authenticate, auth_1.loadUserPermissions, async (req, res) => {
    try {
        const authenticatedReq = req;
        const { q, categoryId, warehouseId, lowStock } = req.query;
        const whereClause = { active: true };
        if (q) {
            const searchStr = String(q).trim();
            whereClause.OR = [
                { nameAr: { contains: searchStr } },
                { nameEn: { contains: searchStr } },
                { sku: { contains: searchStr } },
                { barcode: { contains: searchStr } },
                { partNumber: { contains: searchStr } },
            ];
        }
        if (categoryId) {
            whereClause.categoryId = String(categoryId);
        }
        const items = await prisma_1.prisma.item.findMany({
            where: whereClause,
            include: {
                category: true,
                unit: true,
                stockBalances: {
                    include: { warehouse: true },
                },
            },
            orderBy: { createdAt: 'desc' },
        });
        // Calculate total available quantity and filter low stock if requested
        const formatted = items.map((item) => {
            const totalQty = item.stockBalances.reduce((sum, sb) => sum + sb.quantity, 0);
            const totalReserved = item.stockBalances.reduce((sum, sb) => sum + sb.reservedQty, 0);
            return {
                ...hideUnauthorizedPrices(item, authenticatedReq),
                totalQuantity: totalQty,
                availableQuantity: totalQty - totalReserved,
                isLowStock: totalQty <= item.minStock,
            };
        });
        if (lowStock === 'true') {
            return res.json(formatted.filter((i) => i.isLowStock));
        }
        res.json(formatted);
    }
    catch (error) {
        res.status(500).json({ error: error.message });
    }
});
router.post('/import', async (req, res) => {
    const rows = req.body?.rows;
    const requestedActions = req.body?.actions;
    if (!Array.isArray(rows) || rows.length === 0) {
        return res.status(400).json({ error: 'ملف الاستيراد لا يحتوي على أصناف' });
    }
    if (rows.length > 2000) {
        return res.status(400).json({ error: 'الحد الأقصى للاستيراد هو 2000 صنف في المرة الواحدة' });
    }
    try {
        const authenticatedReq = req;
        const canManagePrices = hasPermission(authenticatedReq, 'manage_item_prices');
        const canManageInventory = hasPermission(authenticatedReq, 'manage_inventory');
        const actions = {
            prices: requestedActions?.prices === true,
            quantities: requestedActions?.quantities === true,
            newItems: requestedActions?.newItems === true,
        };
        if (!actions.prices && !actions.quantities && !actions.newItems) {
            return res.status(400).json({ error: 'حدد نوع التعديل المطلوب قبل استيراد الملف' });
        }
        if (actions.prices && !canManagePrices) {
            return res.status(403).json({ error: 'ليست لديك صلاحية تعديل أسعار الأصناف' });
        }
        if (actions.quantities && !canManageInventory) {
            return res.status(403).json({ error: 'ليست لديك صلاحية تعديل كميات المخزون' });
        }
        const [categories, units, warehouses] = await Promise.all([
            prisma_1.prisma.itemCategory.findMany({ select: { id: true, name: true } }),
            prisma_1.prisma.unit.findMany({ select: { id: true, name: true, symbol: true } }),
            prisma_1.prisma.warehouse.findMany({
                select: { id: true, name: true },
                where: { active: true, ...(0, branchScope_1.branchWhere)(authenticatedReq) },
            }),
        ]);
        const unitReferences = units.map(({ id, name, symbol }) => ({ id, name, aliases: [symbol] }));
        const createdCategories = new Map();
        const created = [];
        const updated = [];
        const duplicates = [];
        const errors = [];
        const seenSkus = new Set();
        const seenBarcodes = new Set();
        const seenNames = new Set();
        for (const [index, rawRow] of rows.entries()) {
            const rowNumber = index + 2;
            if (!rawRow || typeof rawRow !== 'object' || Array.isArray(rawRow)) {
                errors.push({ row: rowNumber, reason: 'بيانات الصف غير صالحة' });
                continue;
            }
            const row = rawRow;
            const nameAr = String(row.nameAr || '').trim();
            const sku = String(row.sku || '').trim();
            const barcode = String(row.barcode || '').trim();
            const qualityGrade = String(row.qualityGrade || '').trim();
            const amperage = row.amperage === undefined || row.amperage === '' ? null : parseImportedNumber(row.amperage, NaN);
            const pinCount = row.pinCount === undefined || row.pinCount === '' ? null : parseImportedNumber(row.pinCount, NaN);
            const categoryValue = String(row.categoryId || row.category || '').trim();
            const unitValue = String(row.unitId || row.unit || '').trim();
            const category = (0, itemImportMatching_1.findImportReference)(categories, categoryValue);
            const unit = (0, itemImportMatching_1.findImportReference)(unitReferences, unitValue);
            const warehouseValue = String(row.initialWarehouseId || row.warehouse || '').trim();
            const warehouse = warehouseValue
                ? (0, itemImportMatching_1.findImportReference)(warehouses, warehouseValue)
                : undefined;
            const purchasePrice = canManagePrices ? parseImportedNumber(row.purchasePrice, 0) : 0;
            const sellPrice = canManagePrices ? parseImportedNumber(row.sellPrice, 0) : 0;
            const specialSellPrice = canManagePrices ? parseImportedNumber(row.specialSellPrice, 0) : 0;
            const wholesaleSellPrice = canManagePrices ? parseImportedNumber(row.wholesaleSellPrice, 0) : 0;
            const workshopSellPrice = canManagePrices ? parseImportedNumber(row.workshopSellPrice, 0) : 0;
            const minStock = parseImportedNumber(row.minStock, 5);
            const maxStock = parseImportedNumber(row.maxStock, 100);
            const initialStock = parseImportedNumber(row.initialStock, 0);
            const priceFields = ['purchasePrice', 'sellPrice', 'specialSellPrice', 'wholesaleSellPrice', 'workshopSellPrice'];
            const priceUpdates = Object.fromEntries(priceFields
                .filter((field) => Object.prototype.hasOwnProperty.call(row, field))
                .map((field) => [field, parseImportedNumber(row[field], 0)]));
            if (actions.prices && !priceFields.some((field) => Object.prototype.hasOwnProperty.call(row, field))) {
                errors.push({ row: rowNumber, sku, reason: 'ملف تعديل الأسعار لا يحتوي على أي عمود أسعار' });
                continue;
            }
            if (actions.quantities && !Object.prototype.hasOwnProperty.call(row, 'initialStock')) {
                errors.push({ row: rowNumber, sku, reason: 'ملف تعديل الكميات لا يحتوي على عمود الكمية الافتتاحية' });
                continue;
            }
            const existingMatches = await prisma_1.prisma.$queryRaw `
        SELECT "id"
        FROM "Item"
        WHERE LOWER(TRIM("sku")) = LOWER(TRIM(${sku}))
        LIMIT 1
      `;
            const existingItem = existingMatches[0]
                ? await prisma_1.prisma.item.findUnique({ where: { id: existingMatches[0].id } })
                : null;
            const shouldUpdateExisting = existingItem && (actions.prices || actions.quantities);
            if (!sku || (!existingItem && actions.newItems && (!nameAr || !categoryValue || !unit))) {
                errors.push({
                    row: rowNumber,
                    sku: sku || undefined,
                    reason: !sku
                        ? 'كود SKU مطلوب'
                        : !nameAr
                            ? 'اسم الصنف مطلوب'
                            : !categoryValue
                                ? 'التصنيف مطلوب؛ أدخل اسم التصنيف في الملف'
                                : 'الوحدة غير موجودة؛ استخدم اسم وحدة مسجلًا في النظام',
                });
                continue;
            }
            if ([purchasePrice, sellPrice, specialSellPrice, minStock, maxStock, initialStock].some((value) => Number.isNaN(value) || value < 0)
                || [wholesaleSellPrice, workshopSellPrice].some((value) => Number.isNaN(value) || value < 0 || value > 1_000_000_000)
                || !Number.isInteger(minStock) || !Number.isInteger(maxStock) || !Number.isInteger(initialStock)) {
                errors.push({ row: rowNumber, sku, reason: 'الأسعار والكميات يجب أن تكون أرقامًا غير سالبة، والكميات أعدادًا صحيحة' });
                continue;
            }
            const importedSpecifications = ['partNumber', 'oemPartNumber', 'sizeSpec', 'viscosity']
                .map((field) => String(row[field] || '').trim());
            if ((qualityGrade && !ITEM_QUALITY_GRADES.includes(qualityGrade))
                || importedSpecifications.some((value) => value.length > 100)
                || (amperage !== null && (!Number.isFinite(amperage) || amperage < 0 || amperage > 10000))
                || (pinCount !== null && (!Number.isInteger(pinCount) || pinCount < 1 || pinCount > 100))) {
                errors.push({ row: rowNumber, sku, reason: 'تصنيف الجودة أو مواصفات البديل غير صالحة' });
                continue;
            }
            if (initialStock > 0 && !warehouse) {
                errors.push({ row: rowNumber, sku, reason: 'حدد مخزنًا صحيحًا عند استيراد رصيد افتتاحي أكبر من صفر' });
                continue;
            }
            if (actions.quantities && !warehouse) {
                errors.push({ row: rowNumber, sku, reason: 'حدد مخزنًا صحيحًا عند تعديل الكميات' });
                continue;
            }
            const skuKey = normalizeItemCode(sku);
            const barcodeKey = normalizeItemCode(barcode);
            const nameKey = `${(0, itemNames_1.normalizeItemName)(category?.name || categoryValue)}:${(0, itemNames_1.normalizeItemName)(nameAr)}`;
            const duplicateReason = seenSkus.has(skuKey)
                ? 'كود SKU مكرر داخل الملف؛ تم تخطي الصف'
                : barcode && seenBarcodes.has(barcodeKey)
                    ? 'الباركود مكرر داخل الملف؛ تم تخطي الصف'
                    : seenNames.has(nameKey)
                        ? 'اسم الصنف مكرر داخل التصنيف داخل الملف؛ تم تخطي الصف'
                        : existingItem && !shouldUpdateExisting
                            ? 'الصنف موجود بالفعل؛ تم تخطي الصف'
                            : !existingItem && !actions.newItems
                                ? 'الصنف غير موجود؛ فعّل إضافة أصناف جديدة لإنشاءه'
                                : existingItem && shouldUpdateExisting
                                    ? null
                                    : category
                                        ? await findItemDuplicate(prisma_1.prisma, { sku, barcode, nameAr, categoryId: category.id })
                                        : null;
            if (duplicateReason) {
                duplicates.push({ row: rowNumber, sku, reason: `${duplicateReason}؛ تم تخطي الصف` });
                continue;
            }
            try {
                const result = await prisma_1.prisma.$transaction(async (tx) => {
                    if (existingItem && shouldUpdateExisting) {
                        const updatedItem = actions.prices
                            ? await tx.item.update({ where: { id: existingItem.id }, data: priceUpdates })
                            : existingItem;
                        if (actions.quantities && warehouse) {
                            const currentBalance = await tx.stockBalance.findUnique({
                                where: { itemId_warehouseId: { itemId: existingItem.id, warehouseId: warehouse.id } },
                            });
                            const currentQuantity = currentBalance?.quantity || 0;
                            const difference = initialStock - currentQuantity;
                            if (difference !== 0) {
                                if (currentBalance) {
                                    await tx.stockBalance.update({
                                        where: { id: currentBalance.id },
                                        data: { quantity: initialStock },
                                    });
                                }
                                else {
                                    await tx.stockBalance.create({
                                        data: { itemId: existingItem.id, warehouseId: warehouse.id, quantity: initialStock },
                                    });
                                }
                                const adjustmentTransaction = await tx.stockTransaction.create({
                                    data: {
                                        itemId: existingItem.id,
                                        warehouseId: warehouse.id,
                                        type: 'ADJUSTMENT',
                                        quantity: difference,
                                        unitCost: existingItem.avgCost,
                                        totalCost: difference * existingItem.avgCost,
                                        referenceType: 'Import',
                                        notes: 'تعديل الكمية عند استيراد ملف الأصناف',
                                    },
                                });
                                if (difference > 0) {
                                    await (0, inventoryLots_1.receiveInventoryLot)(tx, {
                                        itemId: existingItem.id,
                                        warehouseId: warehouse.id,
                                        stockTransactionId: adjustmentTransaction.id,
                                        quantity: difference,
                                        unitCost: existingItem.avgCost,
                                    });
                                }
                                else {
                                    await (0, inventoryLots_1.consumeInventoryLots)(tx, {
                                        itemId: existingItem.id,
                                        warehouseId: warehouse.id,
                                        stockTransactionId: adjustmentTransaction.id,
                                        quantity: Math.abs(difference),
                                        allowExpired: true,
                                    });
                                }
                            }
                        }
                        return { item: updatedItem, newCategory: undefined, updated: true };
                    }
                    let resolvedCategory = category;
                    let newCategory;
                    if (!resolvedCategory) {
                        const existingCategory = await tx.itemCategory.findUnique({ where: { name: categoryValue } });
                        resolvedCategory = await tx.itemCategory.upsert({
                            where: { name: categoryValue },
                            create: { name: categoryValue },
                            update: {},
                            select: { id: true, name: true },
                        });
                        if (!existingCategory)
                            newCategory = resolvedCategory;
                    }
                    const transactionDuplicate = await findItemDuplicate(tx, {
                        sku,
                        barcode,
                        nameAr,
                        categoryId: resolvedCategory.id,
                    });
                    if (transactionDuplicate)
                        throw new Error(transactionDuplicate);
                    if (!unit)
                        throw new Error('الوحدة غير موجودة؛ استخدم اسم وحدة مسجلًا في النظام');
                    const createdItem = await tx.item.create({
                        data: {
                            nameAr,
                            nameEn: String(row.nameEn || '').trim() || null,
                            sku,
                            barcode: barcode || null,
                            partNumber: importedSpecifications[0] || null,
                            oemPartNumber: importedSpecifications[1] || null,
                            qualityGrade: qualityGrade || null,
                            sizeSpec: importedSpecifications[2] || null,
                            amperage,
                            viscosity: importedSpecifications[3] || null,
                            pinCount,
                            categoryId: resolvedCategory.id,
                            unitId: unit.id,
                            manufacturer: String(row.manufacturer || '').trim() || null,
                            countryOfOrigin: String(row.countryOfOrigin || '').trim() || null,
                            fitment: String(row.fitment || '').trim() || null,
                            defaultLocation: String(row.defaultLocation || '').trim() || null,
                            purchasePrice,
                            avgCost: purchasePrice,
                            sellPrice,
                            specialSellPrice,
                            wholesaleSellPrice,
                            workshopSellPrice,
                            minStock,
                            maxStock,
                        },
                    });
                    if (initialStock > 0 && warehouse) {
                        await tx.stockBalance.create({
                            data: { itemId: createdItem.id, warehouseId: warehouse.id, quantity: initialStock },
                        });
                        const openingTransaction = await tx.stockTransaction.create({
                            data: {
                                itemId: createdItem.id,
                                warehouseId: warehouse.id,
                                type: 'ADJUSTMENT',
                                quantity: initialStock,
                                unitCost: purchasePrice,
                                totalCost: initialStock * purchasePrice,
                                referenceType: 'Initial',
                                notes: 'رصيد افتتاحي عند استيراد الصنف',
                            },
                        });
                        await (0, inventoryLots_1.receiveInventoryLot)(tx, {
                            itemId: createdItem.id,
                            warehouseId: warehouse.id,
                            stockTransactionId: openingTransaction.id,
                            quantity: initialStock,
                            unitCost: purchasePrice,
                        });
                    }
                    return { item: createdItem, newCategory, updated: false };
                });
                const { item, newCategory, updated: wasUpdated } = result;
                seenSkus.add(skuKey);
                if (barcode)
                    seenBarcodes.add(barcodeKey);
                if (nameAr && category)
                    seenNames.add(nameKey);
                if (wasUpdated) {
                    updated.push(item.nameAr);
                }
                else {
                    created.push(item.nameAr);
                }
                if (newCategory) {
                    categories.push(newCategory);
                    createdCategories.set(newCategory.id, newCategory.name);
                    await (0, audit_1.logAudit)({
                        action: 'CREATE',
                        entity: 'ItemCategory',
                        entityId: newCategory.id,
                        details: `إنشاء تصنيف أثناء استيراد الأصناف: ${newCategory.name}`,
                    });
                }
                await (0, audit_1.logAudit)({
                    action: wasUpdated ? 'UPDATE' : 'CREATE',
                    entity: 'Item',
                    entityId: item.id,
                    details: wasUpdated
                        ? `تحديث صنف من ملف الاستيراد: ${item.nameAr} (${item.sku})`
                        : `استيراد صنف: ${item.nameAr} (${item.sku})`,
                });
            }
            catch (error) {
                console.error(`Failed to import item at row ${rowNumber}:`, error);
                const message = error instanceof Error ? error.message : '';
                if (message.includes('مستخدم بالفعل') || message.includes('موجود بالفعل')) {
                    duplicates.push({ row: rowNumber, sku, reason: `${message}؛ تم تخطي الصف` });
                }
                else {
                    errors.push({ row: rowNumber, sku, reason: 'فشل حفظ الصنف؛ تحقق من البيانات المرتبطة' });
                }
            }
        }
        res.json({
            created: created.length,
            updated: updated.length,
            createdCategories: [...createdCategories.values()],
            duplicates,
            errors,
        });
    }
    catch (error) {
        console.error('Failed to import item spreadsheet:', error);
        res.status(500).json({ error: 'تعذر استيراد ملف الأصناف' });
    }
});
router.post('/bulk/archive', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_items'), async (req, res) => {
    const itemIds = req.body?.itemIds;
    if (!Array.isArray(itemIds) || itemIds.length === 0 || itemIds.length > 5000
        || itemIds.some((id) => typeof id !== 'string' || !id.trim())) {
        return res.status(400).json({ error: 'حدد من 1 إلى 5000 صنف صالح للأرشفة' });
    }
    if (new Set(itemIds).size !== itemIds.length) {
        return res.status(400).json({ error: 'قائمة الأصناف المحددة تحتوي على عناصر مكررة' });
    }
    try {
        const result = await prisma_1.prisma.$transaction(async (tx) => {
            const archivedItems = [];
            const skippedItems = [];
            for (let offset = 0; offset < itemIds.length; offset += 500) {
                const batchIds = itemIds.slice(offset, offset + 500);
                const items = await tx.item.findMany({
                    where: { id: { in: batchIds }, active: true },
                    select: {
                        id: true,
                        nameAr: true,
                        stockBalances: { select: { quantity: true, reservedQty: true } },
                    },
                });
                const itemById = new Map(items.map((item) => [item.id, item]));
                const eligibleIds = [];
                for (const id of batchIds) {
                    const item = itemById.get(id);
                    if (!item) {
                        skippedItems.push({ id, nameAr: id, reason: 'الصنف غير موجود أو مؤرشف مسبقاً' });
                        continue;
                    }
                    if (item.stockBalances.some((balance) => balance.quantity !== 0 || balance.reservedQty !== 0)) {
                        skippedItems.push({ id: item.id, nameAr: item.nameAr, reason: 'له رصيد أو كمية محجوزة في المخزون' });
                        continue;
                    }
                    eligibleIds.push(item.id);
                }
                if (eligibleIds.length === 0)
                    continue;
                const updated = await tx.item.updateMany({
                    where: {
                        id: { in: eligibleIds },
                        active: true,
                        stockBalances: {
                            none: {
                                OR: [{ quantity: { not: 0 } }, { reservedQty: { not: 0 } }],
                            },
                        },
                    },
                    data: { active: false },
                });
                const archivedIdSet = new Set(eligibleIds);
                if (updated.count !== eligibleIds.length) {
                    const stillActive = await tx.item.findMany({
                        where: { id: { in: eligibleIds }, active: true },
                        select: { id: true, nameAr: true },
                    });
                    for (const item of stillActive) {
                        archivedIdSet.delete(item.id);
                        skippedItems.push({ id: item.id, nameAr: item.nameAr, reason: 'تغير رصيد المخزون أثناء تنفيذ الأرشفة' });
                    }
                }
                archivedItems.push(...items
                    .filter((item) => archivedIdSet.has(item.id))
                    .map(({ id, nameAr }) => ({ id, nameAr })));
            }
            return { archivedItems, skippedItems };
        });
        if (result.archivedItems.length > 0) {
            await (0, audit_1.logAudit)({
                action: 'BULK_ARCHIVE',
                entity: 'Item',
                details: `أرشفة ${result.archivedItems.length} صنف من المخزون`,
            });
        }
        res.json({
            archivedCount: result.archivedItems.length,
            skipped: result.skippedItems,
        });
    }
    catch (error) {
        console.error('Bulk item archive failed:', error);
        res.status(500).json({ error: 'تعذر أرشفة الأصناف المحددة' });
    }
});
// Fast lookup by barcode or SKU for POS and scanner
router.get('/lookup/:code', auth_1.authenticate, auth_1.loadUserPermissions, async (req, res) => {
    try {
        const authenticatedReq = req;
        const code = req.params.code.trim();
        const item = await prisma_1.prisma.item.findFirst({
            where: {
                OR: [
                    { barcode: code },
                    { sku: code },
                    { partNumber: code },
                    { oemPartNumber: code },
                ],
                active: true,
            },
            include: {
                category: true,
                unit: true,
                stockBalances: { include: { warehouse: true } },
            },
        });
        if (!item) {
            return res.status(404).json({ error: 'لم يتم العثور على صنف بهذا الباركود أو كود المصنع أو كود SKU' });
        }
        const totalQty = item.stockBalances.reduce((sum, sb) => sum + sb.quantity, 0);
        res.json({
            ...hideUnauthorizedPrices(item, authenticatedReq),
            totalQuantity: totalQty,
            availableQuantity: totalQty,
        });
    }
    catch (error) {
        res.status(500).json({ error: error.message });
    }
});
router.get('/cross-reference', auth_1.authenticate, auth_1.loadUserPermissions, async (req, res) => {
    const authenticatedReq = req;
    const partNumber = typeof req.query.partNumber === 'string' ? req.query.partNumber.trim() : '';
    const sizeSpec = typeof req.query.sizeSpec === 'string' ? req.query.sizeSpec.trim() : '';
    const viscosity = typeof req.query.viscosity === 'string' ? req.query.viscosity.trim() : '';
    const amperage = req.query.amperage === undefined || req.query.amperage === '' ? undefined : Number(req.query.amperage);
    const pinCount = req.query.pinCount === undefined || req.query.pinCount === '' ? undefined : Number(req.query.pinCount);
    if (partNumber.length > 100 || sizeSpec.length > 100 || viscosity.length > 100
        || (amperage !== undefined && (!Number.isFinite(amperage) || amperage < 0 || amperage > 10000))
        || (pinCount !== undefined && (!Number.isSafeInteger(pinCount) || pinCount < 1 || pinCount > 100))) {
        return res.status(400).json({ error: 'قيمة رقم القطعة أو المواصفات غير صالحة' });
    }
    if (!partNumber && !sizeSpec && !viscosity && amperage === undefined && pinCount === undefined) {
        return res.status(400).json({ error: 'أدخل رقم القطعة أو مواصفة واحدة على الأقل للبحث' });
    }
    try {
        const catalog = await prisma_1.prisma.item.findMany({
            where: { active: true },
            select: {
                id: true,
                partNumber: true,
                oemPartNumber: true,
                sizeSpec: true,
                amperage: true,
                viscosity: true,
                pinCount: true,
            },
        });
        const candidateIds = (0, itemCrossReference_1.findCrossReferenceItemIds)(catalog, {
            partNumber: partNumber || undefined,
            sizeSpec: sizeSpec || undefined,
            amperage,
            viscosity: viscosity || undefined,
            pinCount,
        });
        const qualityOrder = {
            OEM: 0,
            OES: 1,
            COMMERCIAL_FIRST: 2,
            USED_IMPORT: 3,
        };
        const results = candidateIds.length
            ? await prisma_1.prisma.item.findMany({
                where: { id: { in: candidateIds }, active: true },
                select: {
                    id: true,
                    sku: true,
                    barcode: true,
                    nameAr: true,
                    nameEn: true,
                    partNumber: true,
                    oemPartNumber: true,
                    manufacturer: true,
                    countryOfOrigin: true,
                    qualityGrade: true,
                    sizeSpec: true,
                    amperage: true,
                    viscosity: true,
                    pinCount: true,
                    defaultLocation: true,
                    category: { select: { name: true } },
                    unit: { select: { name: true, symbol: true } },
                    stockBalances: {
                        select: {
                            quantity: true,
                            reservedQty: true,
                            warehouse: { select: { id: true, name: true } },
                        },
                    },
                },
            })
            : [];
        results.sort((left, right) => (qualityOrder[left.qualityGrade || ''] ?? 4) - (qualityOrder[right.qualityGrade || ''] ?? 4)
            || left.nameAr.localeCompare(right.nameAr, 'ar'));
        const safeResults = results.slice(0, 100).map((item) => ({
            ...item,
            availableQuantity: item.stockBalances.reduce((sum, balance) => sum + balance.quantity - balance.reservedQty, 0),
        }));
        return res.json({ items: safeResults, total: results.length });
    }
    catch (error) {
        console.error('Cross-reference item search failed:', error);
        return res.status(500).json({ error: 'تعذر البحث عن بدائل القطعة' });
    }
});
router.get('/exchange-rates', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_item_prices'), async (_req, res) => {
    try {
        res.json(await prisma_1.prisma.exchangeRate.findMany({ orderBy: { currencyCode: 'asc' } }));
    }
    catch (error) {
        console.error('Failed to load exchange rates:', error);
        res.status(500).json({ error: 'تعذر تحميل أسعار العملات' });
    }
});
router.put('/exchange-rates/:currencyCode', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_item_prices'), async (req, res) => {
    const parsed = (0, fxPricing_1.parseExchangeRateInput)({
        currencyCode: req.params.currencyCode,
        globalRate: req.body?.globalRate,
        addedMargin: req.body?.addedMargin,
        roundTo: req.body?.roundTo,
    });
    if (!parsed)
        return res.status(400).json({ error: 'بيانات سعر الصرف أو الهامش أو التقريب غير صالحة' });
    if (parsed.currencyCode === 'EGP' && (parsed.globalRate !== 1 || parsed.addedMargin !== 0 || parsed.roundTo !== 0)) {
        return res.status(400).json({ error: 'سعر الجنيه المصري ثابت عند 1 ولا يقبل هامش تحويل' });
    }
    try {
        const repricedCount = await prisma_1.prisma.$transaction((tx) => applyExchangeRate(tx, { ...parsed, source: 'MANUAL' }));
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'UPDATE',
            entity: 'ExchangeRate',
            entityId: parsed.currencyCode,
            details: `تحديث سعر صرف ${parsed.currencyCode} وإعادة تسعير ${repricedCount} صنف`,
            ipAddress: req.ip,
        });
        const rate = await prisma_1.prisma.exchangeRate.findUniqueOrThrow({ where: { currencyCode: parsed.currencyCode } });
        res.json({ ...rate, repricedCount });
    }
    catch (error) {
        console.error('Failed to update exchange rate:', error);
        res.status(500).json({ error: 'تعذر حفظ سعر الصرف وإعادة تسعير الأصناف' });
    }
});
router.post('/exchange-rates/:currencyCode/refresh', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_item_prices'), async (req, res) => {
    const currencyCode = (0, fxPricing_1.normalizeCurrencyCode)(req.params.currencyCode);
    if (!/^[A-Z]{3}$/.test(currencyCode) || currencyCode === 'EGP') {
        return res.status(400).json({ error: 'اختر عملة أجنبية صحيحة لتحديث سعرها' });
    }
    let currentRate = null;
    try {
        currentRate = await prisma_1.prisma.exchangeRate.findUnique({ where: { currencyCode } });
        const marginValue = req.body?.addedMargin === undefined ? currentRate?.addedMargin ?? 0 : Number(req.body.addedMargin);
        const roundingValue = req.body?.roundTo === undefined ? currentRate?.roundTo ?? 5 : Number(req.body.roundTo);
        if (!Number.isFinite(marginValue) || marginValue < 0 || marginValue > 1_000_000
            || !Number.isFinite(roundingValue) || roundingValue < 0 || roundingValue > 100_000)
            return res.status(400).json({ error: 'هامش العملة أو قيمة التقريب غير صالحة' });
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 8_000);
        try {
            const response = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(currencyCode)}`, {
                signal: controller.signal,
            });
            if (!response.ok)
                throw new Error(`مزود أسعار الصرف أعاد الحالة ${response.status}`);
            const data = await response.json();
            const parsed = (0, fxPricing_1.parseExchangeRateInput)({
                currencyCode,
                globalRate: data.result === 'success' ? data.rates?.EGP : undefined,
                addedMargin: marginValue,
                roundTo: roundingValue,
            });
            if (!parsed)
                throw new Error('لم يرسل مزود أسعار الصرف قيمة EGP صالحة');
            const repricedCount = await prisma_1.prisma.$transaction((tx) => applyExchangeRate(tx, { ...parsed, source: 'LIVE' }));
            await (0, audit_1.logAudit)({
                userId: req.user?.id,
                action: 'UPDATE',
                entity: 'ExchangeRate',
                entityId: currencyCode,
                details: `تحديث حي لسعر صرف ${currencyCode} وإعادة تسعير ${repricedCount} صنف`,
                ipAddress: req.ip,
            });
            const rate = await prisma_1.prisma.exchangeRate.findUniqueOrThrow({ where: { currencyCode } });
            res.json({ ...rate, repricedCount });
        }
        finally {
            clearTimeout(timeout);
        }
    }
    catch (error) {
        console.error(`Failed to refresh exchange rate ${currencyCode}:`, error);
        res.status(502).json({
            error: 'تعذر تحديث سعر الصرف الآن؛ تم الاحتفاظ بالسعر المحفوظ دون تغييره',
            currentRate,
        });
    }
});
router.get('/kits', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('pos_access'), async (_req, res) => {
    try {
        const [allKits, mainWarehouse] = await Promise.all([
            prisma_1.prisma.partKit.findMany({ include: { components: true }, orderBy: { name: 'asc' } }),
            prisma_1.prisma.warehouse.findFirst({ where: { code: 'WH-MAIN' }, select: { id: true } }),
        ]);
        const definitions = allKits.map((kit) => ({
            id: kit.id,
            discountPercent: kit.discountPercent,
            components: kit.components.map(({ itemId, childKitId, quantity }) => ({ itemId, childKitId, quantity })),
        }));
        const activeKits = allKits.filter((kit) => kit.active);
        const requirementSets = activeKits.map((kit) => ({
            kit,
            requirements: (0, partKits_1.flattenKitRequirements)(definitions, kit.id),
        }));
        const itemIds = [...new Set(requirementSets.flatMap(({ requirements }) => requirements.map(({ itemId }) => itemId)))];
        const items = itemIds.length
            ? await prisma_1.prisma.item.findMany({
                where: { id: { in: itemIds }, active: true },
                select: {
                    id: true,
                    nameAr: true,
                    sku: true,
                    sellPrice: true,
                    stockBalances: {
                        where: mainWarehouse ? { warehouseId: mainWarehouse.id } : { id: '__none__' },
                        select: { quantity: true, reservedQty: true },
                    },
                },
            })
            : [];
        const itemById = new Map(items.map((item) => [item.id, item]));
        const availableByItemId = new Map(items.map((item) => [
            item.id,
            item.stockBalances.reduce((sum, balance) => sum + balance.quantity - balance.reservedQty, 0),
        ]));
        const priceByItemId = new Map(items.map((item) => [item.id, item.sellPrice]));
        res.json(requirementSets.map(({ kit, requirements }) => {
            const allComponentsActive = requirements.every(({ itemId }) => itemById.has(itemId));
            const availableQuantity = allComponentsActive ? (0, partKits_1.getKitAvailableQuantity)(requirements, availableByItemId) : 0;
            const unitPrice = allComponentsActive ? (0, partKits_1.getKitBasePrice)(requirements, priceByItemId, kit.discountPercent) : 0;
            return {
                id: kit.id,
                code: kit.code,
                name: kit.name,
                description: kit.description,
                discountPercent: kit.discountPercent,
                unitPrice,
                availableQuantity,
                requirements: requirements.map((requirement) => {
                    const item = itemById.get(requirement.itemId);
                    const unitPrice = item
                        ? Math.round(item.sellPrice * (1 - kit.discountPercent / 100) * 100) / 100
                        : 0;
                    return {
                        ...requirement,
                        name: item?.nameAr || 'صنف غير نشط',
                        sku: item?.sku || '',
                        unitPrice,
                    };
                }),
            };
        }));
    }
    catch (error) {
        console.error('Failed to load kits for POS:', error);
        res.status(500).json({ error: 'تعذر تحميل الأطقم ومكوناتها' });
    }
});
router.get('/kits/admin', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_items'), async (_req, res) => {
    try {
        res.json(await prisma_1.prisma.partKit.findMany({
            include: { components: { include: {
                        item: { select: { id: true, nameAr: true, sku: true, active: true } },
                        childKit: { select: { id: true, name: true, code: true, active: true } },
                    } } },
            orderBy: { createdAt: 'desc' },
        }));
    }
    catch (error) {
        console.error('Failed to load kit definitions:', error);
        res.status(500).json({ error: 'تعذر تحميل تعريفات الأطقم' });
    }
});
router.post('/kits', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_items'), (0, auth_1.requirePermission)('manage_item_prices'), async (req, res) => {
    const code = typeof req.body?.code === 'string' ? normalizeItemCode(req.body.code) : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const discountPercent = Number(req.body?.discountPercent ?? 0);
    const components = parseKitComponents(req.body?.components);
    if (!code || code.length > 50 || !name || name.length > 150
        || description.length > 500
        || !Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 100
        || !components)
        return res.status(400).json({ error: 'بيانات الطقم أو مكوناته غير مكتملة أو غير صالحة' });
    try {
        const kit = await prisma_1.prisma.$transaction(async (tx) => {
            const id = (0, node_crypto_1.randomUUID)();
            const children = components.filter((component) => component.childKitId);
            const activeChildren = children.length
                ? await tx.partKit.count({ where: { id: { in: children.map((component) => component.childKitId) }, active: true } })
                : 0;
            if (activeChildren !== children.length)
                throw new Error('اختر أطقمًا فرعية موجودة ونشطة');
            const itemComponents = components.filter((component) => component.itemId);
            const activeItems = itemComponents.length
                ? await tx.item.count({ where: { id: { in: itemComponents.map((component) => component.itemId) }, active: true } })
                : 0;
            if (activeItems !== itemComponents.length)
                throw new Error('اختر أصنافًا موجودة ونشطة');
            const definitions = await tx.partKit.findMany({ include: { components: true } });
            const candidate = { id, discountPercent, components };
            (0, partKits_1.flattenKitRequirements)([...definitions.map((entry) => ({
                    id: entry.id,
                    discountPercent: entry.discountPercent,
                    components: entry.components.map(({ itemId, childKitId, quantity }) => ({ itemId, childKitId, quantity })),
                })), candidate], id);
            return tx.partKit.create({
                data: {
                    id,
                    code,
                    name,
                    description: description || null,
                    discountPercent,
                    components: { create: components },
                },
                include: { components: true },
            });
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'CREATE',
            entity: 'PartKit',
            entityId: kit.id,
            details: `تعريف طقم ${kit.name}`,
            ipAddress: req.ip,
        });
        res.status(201).json(kit);
    }
    catch (error) {
        const message = error instanceof Error ? error.message : '';
        if (message.includes('طقمًا فرعية') || message.includes('أصنافًا موجودة') || message.includes('حلقة')) {
            return res.status(400).json({ error: message });
        }
        console.error('Failed to create kit:', error);
        res.status(409).json({ error: 'تعذر إنشاء الطقم؛ تحقق من عدم تكرار الكود' });
    }
});
router.put('/kits/:id', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_items'), (0, auth_1.requirePermission)('manage_item_prices'), async (req, res) => {
    const code = typeof req.body?.code === 'string' ? normalizeItemCode(req.body.code) : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const discountPercent = Number(req.body?.discountPercent ?? 0);
    const components = parseKitComponents(req.body?.components);
    if (!code || code.length > 50 || !name || name.length > 150
        || description.length > 500
        || !Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 100
        || !components
        || (req.body?.active !== undefined && typeof req.body.active !== 'boolean'))
        return res.status(400).json({ error: 'بيانات الطقم أو مكوناته غير مكتملة أو غير صالحة' });
    try {
        const kit = await prisma_1.prisma.$transaction(async (tx) => {
            const current = await tx.partKit.findUnique({
                where: { id: req.params.id },
                include: { components: true },
            });
            if (!current)
                throw new Error('الطقم غير موجود');
            const children = components.filter((component) => component.childKitId);
            const activeChildren = new Set(children.length
                ? (await tx.partKit.findMany({
                    where: { id: { in: children.map((component) => component.childKitId) }, active: true },
                    select: { id: true },
                })).map((child) => child.id)
                : []);
            if (children.some((component) => !activeChildren.has(component.childKitId)
                && !current.components.some((existing) => existing.childKitId === component.childKitId && existing.quantity === component.quantity)))
                throw new Error('اختر أطقمًا فرعية موجودة ونشطة، أو احتفظ بالمكون غير النشط كما هو');
            const itemComponents = components.filter((component) => component.itemId);
            const activeItems = new Set(itemComponents.length
                ? (await tx.item.findMany({
                    where: { id: { in: itemComponents.map((component) => component.itemId) }, active: true },
                    select: { id: true },
                })).map((item) => item.id)
                : []);
            if (itemComponents.some((component) => !activeItems.has(component.itemId)
                && !current.components.some((existing) => existing.itemId === component.itemId && existing.quantity === component.quantity)))
                throw new Error('اختر أصنافًا موجودة ونشطة، أو احتفظ بالمكون غير النشط كما هو');
            const definitions = await tx.partKit.findMany({
                where: { id: { not: current.id } },
                include: { components: true },
            });
            const candidate = { id: current.id, discountPercent, components };
            (0, partKits_1.flattenKitRequirements)([...definitions.map((entry) => ({
                    id: entry.id,
                    discountPercent: entry.discountPercent,
                    components: entry.components.map(({ itemId, childKitId, quantity }) => ({ itemId, childKitId, quantity })),
                })), candidate], current.id);
            return tx.partKit.update({
                where: { id: current.id },
                data: {
                    code,
                    name,
                    description: description || null,
                    discountPercent,
                    active: req.body.active ?? current.active,
                    components: {
                        deleteMany: {},
                        create: components,
                    },
                },
                include: { components: true },
            });
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'UPDATE',
            entity: 'PartKit',
            entityId: kit.id,
            details: `تحديث تعريف الطقم ${kit.name}`,
            ipAddress: req.ip,
        });
        res.json(kit);
    }
    catch (error) {
        const message = error instanceof Error ? error.message : '';
        if (message === 'الطقم غير موجود' || message.includes('طقمًا فرعية') || message.includes('أصنافًا موجودة') || message.includes('حلقة')) {
            return res.status(message === 'الطقم غير موجود' ? 404 : 400).json({ error: message });
        }
        console.error('Failed to update kit:', error);
        res.status(409).json({ error: 'تعذر تحديث الطقم؛ تحقق من عدم تكرار الكود' });
    }
});
router.get('/alternatives/:id', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('pos_access'), async (req, res) => {
    try {
        const mainWarehouse = await prisma_1.prisma.warehouse.findFirst({ where: { code: 'WH-MAIN' }, select: { id: true } });
        const alternatives = await prisma_1.prisma.itemAlternative.findMany({
            where: { itemId: req.params.id, alternativeItem: { active: true } },
            include: {
                alternativeItem: {
                    select: {
                        id: true,
                        sku: true,
                        nameAr: true,
                        partNumber: true,
                        sellPrice: true,
                        stockBalances: {
                            where: mainWarehouse ? { warehouseId: mainWarehouse.id } : { id: '__none__' },
                            select: { quantity: true, reservedQty: true },
                        },
                    },
                },
            },
        });
        res.json(alternatives.map(({ alternativeItem }) => ({
            ...alternativeItem,
            availableQuantity: alternativeItem.stockBalances.reduce((sum, balance) => sum + balance.quantity - balance.reservedQty, 0),
        })));
    }
    catch (error) {
        console.error('Failed to load explicit item alternatives:', error);
        res.status(500).json({ error: 'تعذر تحميل بدائل الصنف' });
    }
});
router.get('/alternatives', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_items'), async (_req, res) => {
    try {
        res.json(await prisma_1.prisma.itemAlternative.findMany({
            where: { item: { active: true } },
            include: {
                item: { select: { id: true, nameAr: true, sku: true, partNumber: true } },
                alternativeItem: { select: { id: true, nameAr: true, sku: true, partNumber: true } },
            },
            orderBy: { item: { nameAr: 'asc' } },
        }));
    }
    catch (error) {
        console.error('Failed to load item alternative mappings:', error);
        res.status(500).json({ error: 'تعذر تحميل روابط البدائل' });
    }
});
router.post('/alternatives', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_items'), async (req, res) => {
    const itemId = typeof req.body?.itemId === 'string' ? req.body.itemId.trim() : '';
    const alternativeItemId = typeof req.body?.alternativeItemId === 'string' ? req.body.alternativeItemId.trim() : '';
    if (!itemId || !alternativeItemId || itemId === alternativeItemId) {
        return res.status(400).json({ error: 'اختر صنفين مختلفين لربطهما كبدائل' });
    }
    try {
        const result = await prisma_1.prisma.$transaction(async (tx) => {
            const activeItems = await tx.item.count({ where: { id: { in: [itemId, alternativeItemId] }, active: true } });
            if (activeItems !== 2)
                throw new Error('يجب اختيار صنفين موجودين ونشطين');
            await tx.itemAlternative.upsert({
                where: { itemId_alternativeItemId: { itemId, alternativeItemId } },
                create: { itemId, alternativeItemId },
                update: {},
            });
            await tx.itemAlternative.upsert({
                where: { itemId_alternativeItemId: { itemId: alternativeItemId, alternativeItemId: itemId } },
                create: { itemId: alternativeItemId, alternativeItemId: itemId },
                update: {},
            });
            return tx.itemAlternative.findMany({
                where: { OR: [{ itemId, alternativeItemId }, { itemId: alternativeItemId, alternativeItemId: itemId }] },
            });
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'CREATE',
            entity: 'ItemAlternative',
            entityId: result[0]?.id,
            details: `ربط الصنفين ${itemId} و${alternativeItemId} كبدائل متبادلة`,
            ipAddress: req.ip,
        });
        res.status(201).json(result);
    }
    catch (error) {
        const message = error instanceof Error ? error.message : '';
        if (message.includes('صنفين موجودين'))
            return res.status(400).json({ error: message });
        console.error('Failed to link item alternatives:', error);
        res.status(500).json({ error: 'تعذر حفظ بدائل الصنف' });
    }
});
router.delete('/alternatives/:itemId/:alternativeItemId', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_items'), async (req, res) => {
    try {
        const removed = await prisma_1.prisma.itemAlternative.deleteMany({
            where: {
                OR: [
                    { itemId: req.params.itemId, alternativeItemId: req.params.alternativeItemId },
                    { itemId: req.params.alternativeItemId, alternativeItemId: req.params.itemId },
                ],
            },
        });
        if (removed.count === 0)
            return res.status(404).json({ error: 'رابط البديل غير موجود' });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'DELETE',
            entity: 'ItemAlternative',
            details: `إلغاء ربط البديلين ${req.params.itemId} و${req.params.alternativeItemId}`,
            ipAddress: req.ip,
        });
        res.json({ success: true });
    }
    catch (error) {
        console.error('Failed to remove item alternatives:', error);
        res.status(500).json({ error: 'تعذر حذف رابط البديل' });
    }
});
// Single item details with movement history
router.get('/:id/units', auth_1.authenticate, auth_1.loadUserPermissions, async (req, res) => {
    try {
        const units = await prisma_1.prisma.itemUnit.findMany({
            where: { itemId: req.params.id },
            orderBy: { unitName: 'asc' },
        });
        res.json({ data: units });
    }
    catch (error) {
        console.error('Failed to load item units:', error);
        res.status(500).json({ error: 'تعذر تحميل وحدات الصنف' });
    }
});
router.post('/:id/units', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_items'), async (req, res) => {
    try {
        const item = await prisma_1.prisma.item.findUnique({ where: { id: req.params.id }, select: { id: true } });
        if (!item)
            return res.status(404).json({ error: 'الصنف غير موجود' });
        const unitName = typeof req.body?.unitName === 'string' ? req.body.unitName.trim() : '';
        const conversionFactor = Number(req.body?.conversionFactor);
        if (!unitName || unitName.length > 50 || !Number.isFinite(conversionFactor) || conversionFactor <= 0) {
            return res.status(400).json({ error: 'بيانات وحدة الصنف غير صالحة' });
        }
        const barcode = typeof req.body?.barcode === 'string' && req.body.barcode.trim() ? req.body.barcode.trim().slice(0, 100) : null;
        const retailPrice = Number(req.body?.retailPrice ?? 0);
        const wholesalePrice = Number(req.body?.wholesalePrice ?? 0);
        const fleetPrice = Number(req.body?.fleetPrice ?? 0);
        if ([retailPrice, wholesalePrice, fleetPrice].some((value) => !Number.isFinite(value) || value < 0)) {
            return res.status(400).json({ error: 'أسعار الوحدة غير صالحة' });
        }
        const unit = await prisma_1.prisma.itemUnit.create({
            data: {
                itemId: item.id,
                unitName,
                conversionFactor,
                barcode,
                retailPrice,
                wholesalePrice,
                fleetPrice,
            },
        });
        res.status(201).json({ data: unit });
    }
    catch (error) {
        if (error?.code === 'P2002')
            return res.status(409).json({ error: 'يوجد وحدة بهذا الاسم للصنف نفسه' });
        console.error('Failed to create item unit:', error);
        res.status(500).json({ error: 'تعذر إضافة وحدة الصنف' });
    }
});
router.delete('/units/:id', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_items'), async (req, res) => {
    try {
        await prisma_1.prisma.itemUnit.delete({ where: { id: req.params.id } });
        res.json({ success: true });
    }
    catch (error) {
        if (error?.code === 'P2025')
            return res.status(404).json({ error: 'وحدة الصنف غير موجودة' });
        console.error('Failed to delete item unit:', error);
        res.status(500).json({ error: 'تعذر حذف وحدة الصنف' });
    }
});
router.get('/:id', auth_1.authenticate, auth_1.loadUserPermissions, async (req, res) => {
    try {
        const authenticatedReq = req;
        const item = await prisma_1.prisma.item.findUnique({
            where: { id: req.params.id },
            include: {
                category: true,
                unit: true,
                stockBalances: { include: { warehouse: true } },
                stockTransactions: {
                    take: 20,
                    orderBy: { createdAt: 'desc' },
                    include: { warehouse: true },
                },
            },
        });
        if (!item)
            return res.status(404).json({ error: 'الصنف غير موجود' });
        const totalQty = item.stockBalances.reduce((sum, sb) => sum + sb.quantity, 0);
        res.json({
            ...hideUnauthorizedPrices(item, authenticatedReq),
            totalQuantity: totalQty,
        });
    }
    catch (error) {
        res.status(500).json({ error: error.message });
    }
});
// Create item
router.post('/', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_items'), async (req, res) => {
    try {
        const authenticatedReq = req;
        const { initialWarehouseId, initialStock, ...itemData } = req.body;
        const canManagePrices = hasPermission(authenticatedReq, 'manage_item_prices');
        const { purchasePrice: requestedPurchasePrice, sellPrice: requestedSellPrice, specialSellPrice: requestedSpecialSellPrice, wholesaleSellPrice: requestedWholesaleSellPrice, workshopSellPrice: requestedWorkshopSellPrice, currency: requestedCurrency, foreignPrice: requestedForeignPrice, profitMarginPct: requestedProfitMarginPct, ...safeItemData } = itemData;
        const wholesaleSellPrice = canManagePrices ? (0, itemPriceTiers_1.parseItemPriceTier)(requestedWholesaleSellPrice) : 0;
        const workshopSellPrice = canManagePrices ? (0, itemPriceTiers_1.parseItemPriceTier)(requestedWorkshopSellPrice) : 0;
        const purchasePrice = canManagePrices ? (0, itemPriceTiers_1.parseItemPriceTier)(requestedPurchasePrice) : 0;
        const requestedSpecialSellPriceValue = canManagePrices ? (0, itemPriceTiers_1.parseItemPriceTier)(requestedSpecialSellPrice) : 0;
        if (wholesaleSellPrice === null || workshopSellPrice === null
            || purchasePrice === null || requestedSpecialSellPriceValue === null) {
            return res.status(400).json({ error: 'سعر الجملة وسعر الورش يجب أن يكونا رقمين غير سالبين' });
        }
        const currency = canManagePrices ? (0, fxPricing_1.normalizeCurrencyCode)(requestedCurrency || 'EGP') : 'EGP';
        const foreignPrice = canManagePrices ? (0, itemPriceTiers_1.parseItemPriceTier)(requestedForeignPrice) : 0;
        const profitMarginPct = canManagePrices
            ? requestedProfitMarginPct === undefined || requestedProfitMarginPct === ''
                ? 25
                : Number(requestedProfitMarginPct)
            : 25;
        if (!/^[A-Z]{3}$/.test(currency)
            || foreignPrice === null
            || !Number.isFinite(profitMarginPct) || profitMarginPct < 0 || profitMarginPct > 10_000)
            return res.status(400).json({ error: 'بيانات العملة أو التكلفة الأجنبية أو هامش الربح غير صالحة' });
        const exchangeRate = canManagePrices
            ? await prisma_1.prisma.exchangeRate.findUnique({ where: { currencyCode: currency } })
            : null;
        if (canManagePrices && !exchangeRate) {
            return res.status(400).json({ error: `سعر صرف العملة ${currency} غير مسجل؛ أضفه أولاً من إعدادات العملات` });
        }
        let sellPrice = canManagePrices ? (0, itemPriceTiers_1.parseItemPriceTier)(requestedSellPrice) : 0;
        if (sellPrice === null)
            return res.status(400).json({ error: 'سعر البيع يجب أن يكون رقمًا غير سالب' });
        if (canManagePrices && foreignPrice > 0 && exchangeRate) {
            sellPrice = (0, fxPricing_1.calculateLocalSellingPrice)(foreignPrice, exchangeRate, profitMarginPct);
        }
        const qualityGrade = String(safeItemData.qualityGrade || '').trim();
        const amperage = safeItemData.amperage === undefined || safeItemData.amperage === null || safeItemData.amperage === ''
            ? null
            : Number(safeItemData.amperage);
        const pinCount = safeItemData.pinCount === undefined || safeItemData.pinCount === null || safeItemData.pinCount === ''
            ? null
            : Number(safeItemData.pinCount);
        const specificationValues = ['partNumber', 'oemPartNumber', 'sizeSpec', 'viscosity']
            .map((field) => String(safeItemData[field] || '').trim());
        if (specificationValues.some((value) => value.length > 100)
            || (qualityGrade && !ITEM_QUALITY_GRADES.includes(qualityGrade))
            || (amperage !== null && (!Number.isFinite(amperage) || amperage < 0 || amperage > 10000))
            || (pinCount !== null && (!Number.isSafeInteger(pinCount) || pinCount < 1 || pinCount > 100))) {
            return res.status(400).json({ error: 'بيانات رقم القطعة أو تصنيف الجودة أو المواصفات غير صالحة' });
        }
        const itemNameAr = String(safeItemData.nameAr || '').trim();
        const categoryId = String(safeItemData.categoryId || '').trim();
        let sku = normalizeItemCode(String(safeItemData.sku || ''));
        if (!sku) {
            const generatedSkus = await prisma_1.prisma.item.findMany({
                select: { sku: true },
            });
            let nextSku = (0, itemSku_1.getNextItemSku)(generatedSkus.map(({ sku: value }) => value));
            do {
                sku = nextSku;
                const currentNumber = Number(sku.slice(4));
                nextSku = `SKU-${String(currentNumber + 1).padStart(4, '0')}`;
            } while ((await prisma_1.prisma.$queryRaw `
        SELECT "id" FROM "Item" WHERE LOWER(TRIM("sku")) = LOWER(TRIM(${sku})) LIMIT 1
      `).length > 0);
        }
        let barcode = normalizeItemCode(String(safeItemData.barcode || ''));
        if (!barcode) {
            const timeSuffix = String(Date.now()).slice(-9);
            do {
                barcode = `628${timeSuffix}${String(Math.floor(Math.random() * 1000)).padStart(3, '0')}`;
            } while ((await prisma_1.prisma.$queryRaw `
        SELECT "id" FROM "Item" WHERE LOWER(TRIM("barcode")) = LOWER(TRIM(${barcode})) LIMIT 1
      `).length > 0);
        }
        const itemDataToCreate = {
            ...safeItemData,
            nameAr: itemNameAr,
            categoryId,
            sku,
            barcode,
            partNumber: specificationValues[0] || null,
            oemPartNumber: specificationValues[1] || null,
            qualityGrade: qualityGrade || null,
            sizeSpec: specificationValues[2] || null,
            amperage,
            viscosity: specificationValues[3] || null,
            pinCount,
            purchasePrice,
            avgCost: purchasePrice,
            sellPrice: canManagePrices ? sellPrice : 0,
            currency,
            foreignPrice,
            profitMarginPct,
            specialSellPrice: canManagePrices
                ? requestedSpecialSellPriceValue || sellPrice * 0.9 || 0
                : 0,
            wholesaleSellPrice,
            workshopSellPrice,
            minStock: parseInt(itemData.minStock) || 5,
            maxStock: parseInt(itemData.maxStock) || 100,
        };
        const duplicateReason = await findItemDuplicate(prisma_1.prisma, {
            sku,
            barcode,
            nameAr: itemNameAr,
            categoryId,
        });
        if (duplicateReason)
            return res.status(409).json({ error: duplicateReason });
        const item = await prisma_1.prisma.$transaction(async (tx) => {
            const transactionDuplicate = await findItemDuplicate(tx, {
                sku,
                barcode,
                nameAr: itemNameAr,
                categoryId,
            });
            if (transactionDuplicate)
                throw new Error(transactionDuplicate);
            const createdItem = await tx.item.create({ data: itemDataToCreate });
            if (initialWarehouseId && initialStock > 0) {
                await tx.stockBalance.create({
                    data: {
                        itemId: createdItem.id,
                        warehouseId: initialWarehouseId,
                        quantity: parseInt(initialStock),
                    },
                });
                const openingTransaction = await tx.stockTransaction.create({
                    data: {
                        itemId: createdItem.id,
                        warehouseId: initialWarehouseId,
                        type: 'ADJUSTMENT',
                        quantity: parseInt(initialStock),
                        unitCost: createdItem.avgCost,
                        totalCost: parseInt(initialStock) * createdItem.avgCost,
                        referenceType: 'Initial',
                        notes: 'رصيد افتتاحي عند تعريف الصنف',
                    },
                });
                await (0, inventoryLots_1.receiveInventoryLot)(tx, {
                    itemId: createdItem.id,
                    warehouseId: initialWarehouseId,
                    stockTransactionId: openingTransaction.id,
                    quantity: parseInt(initialStock),
                    unitCost: createdItem.avgCost,
                });
            }
            return createdItem;
        });
        await (0, audit_1.logAudit)({ action: 'CREATE', entity: 'Item', entityId: item.id, details: `إضافة صنف جديد: ${item.nameAr}` });
        res.status(201).json(hideUnauthorizedPrices(item, authenticatedReq));
    }
    catch (error) {
        const duplicateMessage = getUniqueConstraintMessage(error);
        res.status(duplicateMessage ? 409 : 400).json({ error: duplicateMessage || error.message });
    }
});
// Update item
router.put('/:id', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_items'), async (req, res) => {
    try {
        const authenticatedReq = req;
        const updateData = { ...req.body };
        if (!hasPermission(authenticatedReq, 'manage_item_prices')) {
            delete updateData.purchasePrice;
            delete updateData.sellPrice;
            delete updateData.specialSellPrice;
            delete updateData.wholesaleSellPrice;
            delete updateData.workshopSellPrice;
            delete updateData.currency;
            delete updateData.foreignPrice;
            delete updateData.profitMarginPct;
        }
        delete updateData.avgCost;
        if (updateData.qualityGrade !== undefined) {
            const qualityGrade = String(updateData.qualityGrade || '').trim();
            if (qualityGrade && !ITEM_QUALITY_GRADES.includes(qualityGrade)) {
                return res.status(400).json({ error: 'تصنيف جودة القطعة غير صالح' });
            }
            updateData.qualityGrade = qualityGrade || null;
        }
        for (const [field, maximum] of [['partNumber', 100], ['oemPartNumber', 100], ['sizeSpec', 100], ['viscosity', 100]]) {
            if (updateData[field] === undefined)
                continue;
            const value = typeof updateData[field] === 'string' ? updateData[field].trim() : '';
            if (value.length > maximum)
                return res.status(400).json({ error: 'بيانات رقم القطعة أو المواصفات طويلة أكثر من اللازم' });
            updateData[field] = value || null;
        }
        if (updateData.amperage !== undefined) {
            const amperage = updateData.amperage === null || updateData.amperage === '' ? null : Number(updateData.amperage);
            if (amperage !== null && (!Number.isFinite(amperage) || amperage < 0 || amperage > 10000)) {
                return res.status(400).json({ error: 'قيمة الأمبير غير صالحة' });
            }
            updateData.amperage = amperage;
        }
        if (updateData.pinCount !== undefined) {
            const pinCount = updateData.pinCount === null || updateData.pinCount === '' ? null : Number(updateData.pinCount);
            if (pinCount !== null && (!Number.isSafeInteger(pinCount) || pinCount < 1 || pinCount > 100)) {
                return res.status(400).json({ error: 'عدد السنون غير صالح' });
            }
            updateData.pinCount = pinCount;
        }
        for (const field of ['wholesaleSellPrice', 'workshopSellPrice']) {
            if (updateData[field] === undefined)
                continue;
            const price = (0, itemPriceTiers_1.parseItemPriceTier)(updateData[field]);
            if (price === null) {
                return res.status(400).json({ error: 'سعر الجملة وسعر الورش يجب أن يكونا رقمين غير سالبين' });
            }
            updateData[field] = price;
        }
        const currentItem = await prisma_1.prisma.item.findUnique({ where: { id: req.params.id } });
        if (!currentItem)
            return res.status(404).json({ error: 'الصنف غير موجود' });
        const minStock = updateData.minStock === undefined ? currentItem.minStock : Number(updateData.minStock);
        const maxStock = updateData.maxStock === undefined ? currentItem.maxStock : Number(updateData.maxStock);
        if (!Number.isSafeInteger(minStock) || minStock < 0
            || !Number.isSafeInteger(maxStock) || maxStock < minStock) {
            return res.status(400).json({ error: 'حد الطلب والحد الأقصى للمخزون يجب أن يكونا عددين صحيحين، والحد الأقصى لا يقل عن حد الطلب' });
        }
        if (updateData.minStock !== undefined)
            updateData.minStock = minStock;
        if (updateData.maxStock !== undefined)
            updateData.maxStock = maxStock;
        if (hasPermission(authenticatedReq, 'manage_item_prices')) {
            const hasForeignPricingInput = ['currency', 'foreignPrice', 'profitMarginPct']
                .some((field) => Object.prototype.hasOwnProperty.call(updateData, field));
            const currency = (0, fxPricing_1.normalizeCurrencyCode)(updateData.currency ?? currentItem.currency);
            const foreignPrice = (0, itemPriceTiers_1.parseItemPriceTier)(updateData.foreignPrice ?? currentItem.foreignPrice);
            const profitMarginPct = updateData.profitMarginPct === undefined
                ? currentItem.profitMarginPct
                : Number(updateData.profitMarginPct);
            if ((hasForeignPricingInput && !/^[A-Z]{3}$/.test(currency))
                || foreignPrice === null
                || !Number.isFinite(profitMarginPct) || profitMarginPct < 0 || profitMarginPct > 10_000)
                return res.status(400).json({ error: 'بيانات العملة أو التكلفة الأجنبية أو هامش الربح غير صالحة' });
            if (hasForeignPricingInput) {
                updateData.currency = currency;
                updateData.foreignPrice = foreignPrice;
                updateData.profitMarginPct = profitMarginPct;
            }
            if (hasForeignPricingInput || foreignPrice > 0) {
                const exchangeRate = await prisma_1.prisma.exchangeRate.findUnique({ where: { currencyCode: currency } });
                if (!exchangeRate) {
                    return res.status(400).json({ error: `سعر صرف العملة ${currency} غير مسجل؛ أضفه أولاً من إعدادات العملات` });
                }
                if (foreignPrice > 0) {
                    updateData.sellPrice = (0, fxPricing_1.calculateLocalSellingPrice)(foreignPrice, exchangeRate, profitMarginPct);
                }
            }
        }
        const duplicateCandidate = {
            id: currentItem.id,
            sku: normalizeItemCode(String(updateData.sku ?? currentItem.sku)),
            barcode: updateData.barcode === undefined
                ? currentItem.barcode
                : normalizeItemCode(String(updateData.barcode || '')) || null,
            nameAr: String(updateData.nameAr ?? currentItem.nameAr).trim(),
            categoryId: String(updateData.categoryId ?? currentItem.categoryId),
        };
        const duplicateReason = await findItemDuplicate(prisma_1.prisma, duplicateCandidate);
        if (duplicateReason)
            return res.status(409).json({ error: duplicateReason });
        const item = await prisma_1.prisma.$transaction(async (tx) => {
            const transactionDuplicate = await findItemDuplicate(tx, duplicateCandidate);
            if (transactionDuplicate)
                throw new Error(transactionDuplicate);
            return tx.item.update({
                where: { id: req.params.id },
                data: {
                    ...updateData,
                    ...(updateData.sku !== undefined ? { sku: duplicateCandidate.sku } : {}),
                    ...(updateData.barcode !== undefined ? { barcode: duplicateCandidate.barcode } : {}),
                    purchasePrice: updateData.purchasePrice === undefined ? undefined : parseFloat(updateData.purchasePrice),
                    sellPrice: updateData.sellPrice === undefined ? undefined : parseFloat(updateData.sellPrice),
                    specialSellPrice: updateData.specialSellPrice === undefined ? undefined : parseFloat(updateData.specialSellPrice),
                    wholesaleSellPrice: updateData.wholesaleSellPrice === undefined ? undefined : parseFloat(updateData.wholesaleSellPrice),
                    workshopSellPrice: updateData.workshopSellPrice === undefined ? undefined : parseFloat(updateData.workshopSellPrice),
                },
            });
        });
        await (0, audit_1.logAudit)({ action: 'UPDATE', entity: 'Item', entityId: item.id, details: `تحديث بيانات الصنف: ${item.nameAr}` });
        res.json(hideUnauthorizedPrices(item, authenticatedReq));
    }
    catch (error) {
        const duplicateMessage = getUniqueConstraintMessage(error);
        res.status(duplicateMessage ? 409 : 400).json({ error: duplicateMessage || error.message });
    }
});
exports.default = router;
