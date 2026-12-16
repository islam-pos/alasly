"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const prisma_1 = require("../lib/prisma");
const audit_1 = require("../middleware/audit");
const auth_1 = require("../middleware/auth");
const inventoryLots_1 = require("../services/inventoryLots");
const dismantling_1 = require("../services/dismantling");
const accounting_1 = require("../services/accounting");
const itemPriceTiers_1 = require("../services/itemPriceTiers");
const router = (0, express_1.Router)();
const canViewItemPrices = (req) => req.authenticatedRole === 'admin' || req.rolePermissions?.includes('manage_item_prices') === true;
const withoutItemPrices = (item) => {
    if (!item)
        return item;
    const { purchasePrice, avgCost, sellPrice, specialSellPrice, wholesaleSellPrice, workshopSellPrice, ...safeItem } = item;
    return safeItem;
};
const sanitizeInventoryRecord = (record, canViewPrices) => ({
    ...record,
    ...(Array.isArray(record.items) ? {
        items: record.items.map((entry) => {
            const { unitCost, totalCost, allocatedCost, ...safeEntry } = entry;
            return {
                ...safeEntry,
                ...(canViewPrices ? { unitCost, totalCost, allocatedCost } : {}),
                ...(entry.item ? { item: canViewPrices ? entry.item : withoutItemPrices(entry.item) } : {}),
            };
        }),
    } : {}),
});
router.put('/items/:id/prices', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_inventory'), (0, auth_1.requirePermission)('manage_item_prices'), async (req, res) => {
    const body = (req.body || {});
    const hasPurchasePrice = Object.prototype.hasOwnProperty.call(body, 'purchasePrice');
    const hasSellPrice = Object.prototype.hasOwnProperty.call(body, 'sellPrice');
    if (!hasPurchasePrice && !hasSellPrice) {
        return res.status(400).json({ error: 'أدخل سعر الشراء أو سعر البيع للتحديث' });
    }
    const purchasePrice = hasPurchasePrice ? (0, itemPriceTiers_1.parseItemPriceTier)(body.purchasePrice) : undefined;
    const sellPrice = hasSellPrice ? (0, itemPriceTiers_1.parseItemPriceTier)(body.sellPrice) : undefined;
    if ((hasPurchasePrice && purchasePrice === null) || (hasSellPrice && sellPrice === null)) {
        return res.status(400).json({ error: 'يجب أن تكون الأسعار أرقاماً غير سالبة ولا تتجاوز الحد المسموح' });
    }
    const authenticatedReq = req;
    try {
        const result = await prisma_1.prisma.$transaction(async (transaction) => {
            const item = await transaction.item.findUnique({
                where: { id: req.params.id },
                select: { id: true, nameAr: true, foreignPrice: true },
            });
            if (!item)
                return null;
            if (hasSellPrice && item.foreignPrice > 0) {
                throw new Error('هذا الصنف مسعّر بعملة أجنبية؛ عدّل التكلفة الأجنبية وهامش الربح من بيانات الصنف');
            }
            const data = {
                ...(hasPurchasePrice ? { purchasePrice: purchasePrice } : {}),
                ...(hasSellPrice ? { sellPrice: sellPrice } : {}),
            };
            const updatedItem = await transaction.item.update({
                where: { id: item.id },
                data,
                select: { id: true, purchasePrice: true, sellPrice: true },
            });
            const changedPrices = [
                ...(hasPurchasePrice ? [`سعر الشراء ${purchasePrice.toFixed(2)}`] : []),
                ...(hasSellPrice ? [`سعر البيع ${sellPrice.toFixed(2)}`] : []),
            ];
            await transaction.auditLog.create({
                data: {
                    userId: authenticatedReq.user.id,
                    action: 'UPDATE',
                    entity: 'ItemPrice',
                    entityId: item.id,
                    details: `تعديل ${changedPrices.join(' و ')} للصنف ${item.nameAr}`,
                    ipAddress: req.ip,
                },
            });
            return updatedItem;
        });
        if (!result)
            return res.status(404).json({ error: 'الصنف غير موجود' });
        res.json(result);
    }
    catch (error) {
        if (error instanceof Error && error.message.startsWith('هذا الصنف مسعّر')) {
            return res.status(400).json({ error: error.message });
        }
        console.error('Failed to update inventory item prices:', error);
        res.status(500).json({ error: 'تعذر تحديث أسعار الصنف' });
    }
});
router.put('/items/:id/location', async (req, res) => {
    const location = req.body?.location;
    if (typeof location !== 'string' || location.length > 120) {
        return res.status(400).json({ error: 'موقع الصنف يجب أن يكون نصاً لا يتجاوز 120 حرفاً' });
    }
    try {
        const item = await prisma_1.prisma.item.update({
            where: { id: req.params.id },
            data: { defaultLocation: location.trim() || null },
            select: { id: true, nameAr: true, defaultLocation: true },
        });
        await (0, audit_1.logAudit)({
            action: 'UPDATE',
            entity: 'Item',
            entityId: item.id,
            details: `تحديث موقع تخزين الصنف: ${item.nameAr}`,
        });
        res.json(item);
    }
    catch (err) {
        if (err.code === 'P2025')
            return res.status(404).json({ error: 'الصنف غير موجود' });
        res.status(500).json({ error: 'تعذر تحديث موقع الصنف' });
    }
});
router.get('/lots/expiry', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_inventory'), async (req, res) => {
    const parsedDays = req.query.days === undefined ? 30 : Number(req.query.days);
    if (!Number.isInteger(parsedDays) || parsedDays < 0 || parsedDays > 365) {
        return res.status(400).json({ error: 'مدة تنبيه الصلاحية يجب أن تكون بين 0 و365 يوماً' });
    }
    try {
        const today = new Date();
        today.setUTCHours(0, 0, 0, 0);
        const until = new Date(today);
        until.setUTCDate(until.getUTCDate() + parsedDays + 1);
        const lots = await prisma_1.prisma.inventoryLot.findMany({
            where: {
                remainingQuantity: { gt: 0 },
                expiresAt: { not: null, lt: until },
            },
            include: {
                item: { select: { id: true, nameAr: true, sku: true, partNumber: true } },
                warehouse: { select: { id: true, name: true } },
            },
            orderBy: [{ expiresAt: 'asc' }, { itemId: 'asc' }, { createdAt: 'asc' }],
            take: 500,
        });
        const canViewPrices = canViewItemPrices(req);
        res.json(lots.map((lot) => ({
            id: lot.id,
            item: lot.item,
            warehouse: lot.warehouse,
            remainingQuantity: lot.remainingQuantity,
            expiresAt: lot.expiresAt,
            expired: lot.expiresAt !== null && lot.expiresAt < today,
            ...(canViewPrices ? { unitCost: lot.unitCost } : {}),
        })));
    }
    catch (error) {
        console.error('Failed to load inventory lot expiry alerts:', error);
        res.status(500).json({ error: 'تعذر تحميل تنبيهات صلاحية المخزون' });
    }
});
router.get('/dismantlings', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_inventory'), async (req, res) => {
    try {
        const records = await prisma_1.prisma.dismantling.findMany({
            include: { supplier: { select: { id: true, name: true } }, warehouse: { select: { id: true, name: true } }, items: { include: { item: { select: { id: true, nameAr: true, sku: true } } } } },
            orderBy: { createdAt: 'desc' },
            take: 100,
        });
        const canViewPrices = canViewItemPrices(req);
        res.json(records.map((record) => ({
            ...record,
            ...(canViewPrices ? {} : { purchaseCost: undefined }),
            items: record.items.map((line) => ({
                ...line,
                ...(canViewPrices ? {} : { allocatedCost: undefined, unitCost: undefined }),
            })),
        })));
    }
    catch (error) {
        console.error('Failed to load dismantling records:', error);
        res.status(500).json({ error: 'تعذر تحميل سجل التفكيك' });
    }
});
router.post('/dismantlings', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_inventory'), async (req, res) => {
    const { sourceDescription, supplierId, warehouseId, purchaseCost, items } = req.body ?? {};
    const description = typeof sourceDescription === 'string' ? sourceDescription.trim() : '';
    const rawCost = Number(purchaseCost);
    const cost = Number.isFinite(rawCost) ? Math.round((rawCost + Number.EPSILON) * 100) / 100 : rawCost;
    if (!description || description.length > 200 || typeof supplierId !== 'string' || !supplierId
        || typeof warehouseId !== 'string' || !warehouseId || !Number.isFinite(cost) || cost <= 0
        || !Array.isArray(items) || items.length === 0 || items.length > 100
        || items.some((line) => typeof line?.itemId !== 'string' || !line.itemId
            || !Number.isSafeInteger(line.quantity) || line.quantity <= 0)) {
        return res.status(400).json({ error: 'بيانات عملية التفكيك غير مكتملة أو غير صالحة' });
    }
    if (new Set(items.map((line) => line.itemId)).size !== items.length) {
        return res.status(400).json({ error: 'لا يمكن تكرار الصنف في القطع الناتجة' });
    }
    try {
        const result = await prisma_1.prisma.$transaction(async (tx) => {
            const [supplier, warehouse, itemRecords] = await Promise.all([
                tx.supplier.findUnique({ where: { id: supplierId } }),
                tx.warehouse.findUnique({ where: { id: warehouseId } }),
                tx.item.findMany({ where: { id: { in: items.map((line) => line.itemId) }, active: true } }),
            ]);
            if (!supplier?.active)
                throw new Error('المورد غير موجود أو غير نشط');
            if (!warehouse?.active)
                throw new Error('المستودع غير موجود أو غير نشط');
            if (itemRecords.length !== items.length)
                throw new Error('أحد الأصناف غير موجود أو غير نشط');
            const itemById = new Map(itemRecords.map((item) => [item.id, item]));
            const allocations = (0, dismantling_1.allocateDismantlingCost)(cost, items.map((line) => ({
                itemId: line.itemId,
                quantity: line.quantity,
                estimatedUnitSellPrice: itemById.get(line.itemId).sellPrice,
            })));
            const dismantling = await tx.dismantling.create({
                data: {
                    sourceDescription: description,
                    supplierId,
                    warehouseId,
                    purchaseCost: Math.round(cost * 100) / 100,
                    branchId: warehouse.branchId,
                    createdById: req.user?.id,
                    items: { create: allocations.map(({ itemId, quantity, allocatedCost, unitCost }) => ({
                            itemId, quantity, allocatedCost, unitCost,
                        })) },
                },
            });
            for (const allocation of allocations) {
                const item = itemById.get(allocation.itemId);
                const balance = await tx.stockBalance.findUnique({
                    where: { itemId_warehouseId: { itemId: item.id, warehouseId } },
                });
                const previousQuantity = balance?.quantity ?? 0;
                if (balance) {
                    await tx.stockBalance.update({ where: { id: balance.id }, data: { quantity: { increment: allocation.quantity } } });
                }
                else {
                    await tx.stockBalance.create({ data: { itemId: item.id, warehouseId, quantity: allocation.quantity } });
                }
                await tx.item.update({
                    where: { id: item.id },
                    data: { avgCost: (previousQuantity * item.avgCost + allocation.allocatedCost) / (previousQuantity + allocation.quantity) },
                });
                const stockTransaction = await tx.stockTransaction.create({
                    data: {
                        itemId: item.id, warehouseId, type: 'PURCHASE', quantity: allocation.quantity,
                        unitCost: allocation.unitCost, totalCost: allocation.allocatedCost,
                        referenceType: 'Dismantling', referenceId: dismantling.id,
                        notes: `قطع ناتجة عن تفكيك: ${description}`, createdById: req.user?.id,
                    },
                });
                await (0, inventoryLots_1.receiveInventoryLot)(tx, {
                    itemId: item.id, warehouseId, stockTransactionId: stockTransaction.id,
                    quantity: allocation.quantity, unitCost: allocation.unitCost,
                });
            }
            await tx.supplier.update({
                where: { id: supplierId }, data: { currentBalance: { increment: cost } },
            });
            await (0, accounting_1.postJournalEntry)(tx, {
                journalCode: 'PUR', memo: `شراء للتفكيك: ${description}`,
                referenceType: 'Dismantling', referenceId: dismantling.id,
                branchId: warehouse.branchId, createdById: req.user?.id,
                lines: [
                    { accountCode: '1200', debit: Math.round(cost * 100) / 100, label: 'إضافة القطع المفككة إلى المخزون' },
                    { accountCode: '2000', credit: Math.round(cost * 100) / 100, label: 'مستحق للمورد', partnerType: 'SUPPLIER', partnerId: supplierId },
                ],
            });
            return tx.dismantling.findUniqueOrThrow({
                where: { id: dismantling.id }, include: { supplier: true, warehouse: true, items: { include: { item: true } } },
            });
        });
        await (0, audit_1.logAudit)({
            action: 'CREATE', entity: 'Dismantling', entityId: result.id,
            details: `تسجيل تفكيك ${description} بقيمة ${cost.toFixed(2)} ج.م`,
        });
        res.status(201).json(sanitizeInventoryRecord(result, canViewItemPrices(req)));
    }
    catch (error) {
        console.error('Failed to create dismantling inventory receipt:', error);
        res.status(400).json({ error: error.message || 'تعذر تسجيل عملية التفكيك' });
    }
});
// --- Live Stock Balances across Warehouses ---
router.get('/balances', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_inventory'), async (req, res) => {
    try {
        const authenticatedReq = req;
        const canViewPrices = authenticatedReq.authenticatedRole === 'admin'
            || authenticatedReq.rolePermissions?.includes('manage_item_prices') === true;
        const { warehouseId, categoryId, q } = req.query;
        const whereClause = { active: true };
        if (categoryId)
            whereClause.categoryId = String(categoryId);
        if (q) {
            const searchStr = String(q).trim();
            whereClause.OR = [
                { nameAr: { contains: searchStr } },
                { sku: { contains: searchStr } },
                { barcode: { contains: searchStr } },
                { partNumber: { contains: searchStr } },
            ];
        }
        const items = await prisma_1.prisma.item.findMany({
            where: whereClause,
            include: {
                category: true,
                unit: true,
                stockBalances: {
                    include: { warehouse: true },
                    where: warehouseId ? { warehouseId: String(warehouseId) } : undefined,
                },
            },
            orderBy: { createdAt: 'desc' },
        });
        const results = items.map((it) => {
            const totalQuantity = it.stockBalances.reduce((sum, b) => sum + b.quantity, 0);
            const totalReserved = it.stockBalances.reduce((sum, b) => sum + b.reservedQty, 0);
            const { purchasePrice, avgCost, sellPrice, specialSellPrice, wholesaleSellPrice, workshopSellPrice, ...itemDetails } = it;
            return {
                ...itemDetails,
                totalQuantity,
                availableQuantity: totalQuantity - totalReserved,
                isLowStock: totalQuantity <= it.minStock,
                ...(canViewPrices ? {
                    purchasePrice,
                    avgCost,
                    sellPrice,
                    specialSellPrice,
                    wholesaleSellPrice,
                    workshopSellPrice,
                    totalValue: totalQuantity * avgCost,
                } : {}),
            };
        });
        res.json(results);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.post('/prices/bulk', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_inventory'), (0, auth_1.requirePermission)('manage_item_prices'), async (req, res) => {
    try {
        const authenticatedReq = req;
        const { field, target, adjustmentType, operation, value } = req.body;
        if (!['purchasePrice', 'sellPrice'].includes(field)) {
            return res.status(400).json({ error: 'نوع السعر غير صالح' });
        }
        if (!target || !['category', 'items', 'item'].includes(target.type)) {
            return res.status(400).json({ error: 'نطاق تحديث الأسعار غير صالح' });
        }
        if (!['percentage', 'amount'].includes(adjustmentType)) {
            return res.status(400).json({ error: 'نوع التعديل غير صالح' });
        }
        if (!['increase', 'decrease'].includes(operation)) {
            return res.status(400).json({ error: 'اتجاه التعديل غير صالح' });
        }
        if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
            return res.status(400).json({ error: 'يجب إدخال نسبة أو مبلغ أكبر من صفر' });
        }
        let where;
        if (target.type === 'category' && typeof target.categoryId === 'string' && target.categoryId) {
            where = { active: true, categoryId: target.categoryId };
        }
        else if (target.type === 'item' &&
            typeof target.itemId === 'string' &&
            target.itemId) {
            where = { active: true, id: target.itemId };
        }
        else if (target.type === 'items' &&
            Array.isArray(target.itemIds) &&
            target.itemIds.length > 0 &&
            target.itemIds.length <= 1000 &&
            target.itemIds.every((id) => typeof id === 'string' && id.length > 0)) {
            const itemIds = [...new Set(target.itemIds)];
            if (itemIds.length !== target.itemIds.length) {
                return res.status(400).json({ error: 'قائمة الأصناف تحتوي على عناصر مكررة' });
            }
            where = { active: true, id: { in: itemIds } };
        }
        else {
            return res.status(400).json({ error: 'بيانات الأصناف المستهدفة غير صالحة' });
        }
        const items = await prisma_1.prisma.item.findMany({
            where,
            select: { id: true, nameAr: true, purchasePrice: true, sellPrice: true },
        });
        if (items.length === 0) {
            return res.status(404).json({ error: 'لا توجد أصناف نشطة مطابقة للتحديث' });
        }
        if (target.type === 'items' && items.length !== target.itemIds.length) {
            return res.status(400).json({ error: 'بعض الأصناف المحددة غير موجودة أو غير نشطة' });
        }
        const sign = operation === 'increase' ? 1 : -1;
        const updates = items.map((item) => {
            const currentPrice = item[field];
            const delta = adjustmentType === 'percentage' ? currentPrice * value / 100 : value;
            const newPrice = Math.round((currentPrice + sign * delta) * 100) / 100;
            if (!Number.isFinite(newPrice) || newPrice < 0) {
                throw new Error(`سيؤدي التعديل إلى سعر غير صالح للصنف ${item.nameAr}`);
            }
            return { id: item.id, price: newPrice };
        });
        const auditDetails = `تعديل ${field === 'purchasePrice' ? 'سعر الشراء' : 'سعر البيع'} لـ ${updates.length} صنف (${adjustmentType === 'percentage' ? `${value}%` : `${value} ج.م`} ${operation === 'increase' ? 'زيادة' : 'تخفيض'})`;
        await prisma_1.prisma.$transaction(async (transaction) => {
            for (const { id, price } of updates) {
                await transaction.item.update({ where: { id }, data: { [field]: price } });
            }
            await transaction.auditLog.create({
                data: {
                    userId: authenticatedReq.user?.id,
                    action: 'UPDATE',
                    entity: 'ItemPrice',
                    entityId: target.type === 'category' ? target.categoryId : null,
                    details: auditDetails,
                    ipAddress: req.ip,
                },
            });
        });
        res.json({ updatedCount: updates.length });
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
// --- Inter-Warehouse Transfers ---
router.get('/transfers', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_inventory'), async (req, res) => {
    try {
        const canViewPrices = canViewItemPrices(req);
        const transfers = await prisma_1.prisma.warehouseTransfer.findMany({
            include: {
                fromWarehouse: true,
                toWarehouse: true,
                items: { include: { item: true } },
            },
            orderBy: { createdAt: 'desc' },
        });
        res.json(transfers.map((transfer) => sanitizeInventoryRecord(transfer, canViewPrices)));
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.post('/transfers', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_inventory'), async (req, res) => {
    try {
        const canViewPrices = canViewItemPrices(req);
        const { fromWarehouseId, toWarehouseId, items, notes } = req.body;
        if (typeof fromWarehouseId !== 'string' || !fromWarehouseId ||
            typeof toWarehouseId !== 'string' || !toWarehouseId) {
            return res.status(400).json({ error: 'يرجى تحديد المستودع المصدر والوجهة' });
        }
        if (fromWarehouseId === toWarehouseId) {
            return res.status(400).json({ error: 'لا يمكن التحويل لنفس المخزن' });
        }
        if (!Array.isArray(items) || items.length === 0 ||
            items.some((item) => typeof item?.itemId !== 'string' || !item.itemId ||
                !Number.isInteger(item.quantity) || item.quantity <= 0)) {
            return res.status(400).json({ error: 'يجب تحديد صنف واحد على الأقل بكمية صحيحة أكبر من صفر' });
        }
        if (new Set(items.map((item) => item.itemId)).size !== items.length) {
            return res.status(400).json({ error: 'لا يمكن تكرار الصنف نفسه في التحويل' });
        }
        if (notes !== undefined && notes !== null && typeof notes !== 'string') {
            return res.status(400).json({ error: 'ملاحظات التحويل غير صحيحة' });
        }
        const count = await prisma_1.prisma.warehouseTransfer.count();
        const transferNumber = `TRF-${new Date().getFullYear()}-${String(count + 1).padStart(3, '0')}`;
        const transfer = await prisma_1.prisma.$transaction(async (tx) => {
            // 1. Create transfer record
            const trf = await tx.warehouseTransfer.create({
                data: {
                    transferNumber,
                    fromWarehouseId,
                    toWarehouseId,
                    notes: notes || null,
                    status: 'COMPLETED',
                    items: {
                        create: items.map((it) => ({
                            itemId: it.itemId,
                            quantity: it.quantity,
                        })),
                    },
                },
                include: { items: { include: { item: true } } },
            });
            // 2. Transfer stock quantities
            for (const it of items) {
                const qty = it.quantity;
                const itemObj = await tx.item.findUnique({ where: { id: it.itemId } });
                const sourceBalance = await tx.stockBalance.findUnique({
                    where: {
                        itemId_warehouseId: { itemId: it.itemId, warehouseId: fromWarehouseId },
                    },
                });
                if (!sourceBalance || sourceBalance.quantity - sourceBalance.reservedQty < qty) {
                    throw new Error(`الكمية المتاحة غير كافية للصنف ${itemObj?.nameAr || it.itemId}`);
                }
                // Decrement source warehouse
                const sourceUpdate = await tx.stockBalance.updateMany({
                    where: {
                        itemId: it.itemId,
                        warehouseId: fromWarehouseId,
                        quantity: { gte: qty },
                    },
                    data: { quantity: { decrement: qty } },
                });
                if (sourceUpdate.count !== 1) {
                    throw new Error(`تغير رصيد الصنف ${itemObj?.nameAr || it.itemId}؛ أعد المحاولة`);
                }
                // Increment target warehouse
                const targetBalance = await tx.stockBalance.findUnique({
                    where: {
                        itemId_warehouseId: { itemId: it.itemId, warehouseId: toWarehouseId },
                    },
                });
                if (targetBalance) {
                    await tx.stockBalance.update({
                        where: { id: targetBalance.id },
                        data: { quantity: { increment: qty } },
                    });
                }
                else {
                    await tx.stockBalance.create({
                        data: {
                            itemId: it.itemId,
                            warehouseId: toWarehouseId,
                            quantity: qty,
                        },
                    });
                }
                // Transactions
                const transferOutTransaction = await tx.stockTransaction.create({
                    data: {
                        itemId: it.itemId,
                        warehouseId: fromWarehouseId,
                        type: 'TRANSFER_OUT',
                        quantity: -qty,
                        unitCost: itemObj?.avgCost || 0,
                        totalCost: -(qty * (itemObj?.avgCost || 0)),
                        referenceType: 'WarehouseTransfer',
                        referenceId: trf.id,
                        notes: `تحويل مخزني صادر برقم ${transferNumber}`,
                    },
                });
                const lotAllocations = await (0, inventoryLots_1.consumeInventoryLots)(tx, {
                    itemId: it.itemId,
                    warehouseId: fromWarehouseId,
                    stockTransactionId: transferOutTransaction.id,
                    quantity: qty,
                });
                const transferInTransaction = await tx.stockTransaction.create({
                    data: {
                        itemId: it.itemId,
                        warehouseId: toWarehouseId,
                        type: 'TRANSFER_IN',
                        quantity: qty,
                        unitCost: itemObj?.avgCost || 0,
                        totalCost: qty * (itemObj?.avgCost || 0),
                        referenceType: 'WarehouseTransfer',
                        referenceId: trf.id,
                        notes: `تحويل مخزني وارد برقم ${transferNumber}`,
                    },
                });
                await (0, inventoryLots_1.transferInventoryLots)(tx, {
                    itemId: it.itemId,
                    warehouseId: toWarehouseId,
                    stockTransactionId: transferInTransaction.id,
                    allocations: lotAllocations,
                });
            }
            return trf;
        });
        await (0, audit_1.logAudit)({ action: 'TRANSFER', entity: 'WarehouseTransfer', entityId: transfer.id, details: `تنفيذ تحويل مخزني ${transferNumber}` });
        res.status(201).json(sanitizeInventoryRecord(transfer, canViewPrices));
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
// --- Inventory Count / Stocktaking (Section 9: الجرد) ---
router.get('/counts', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_inventory'), async (req, res) => {
    try {
        const canViewPrices = canViewItemPrices(req);
        const counts = await prisma_1.prisma.inventoryCount.findMany({
            include: {
                warehouse: true,
                items: { include: { item: true } },
            },
            orderBy: { createdAt: 'desc' },
        });
        res.json(counts.map((count) => sanitizeInventoryRecord(count, canViewPrices)));
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.post('/counts', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_inventory'), async (req, res) => {
    try {
        const authenticatedReq = req;
        const canViewPrices = canViewItemPrices(req);
        const { warehouseId, items, notes } = req.body;
        if (!warehouseId || !Array.isArray(items) || items.length === 0) {
            return res.status(400).json({ error: 'يجب تحديد المستودع وأصناف الجرد' });
        }
        if (items.some((item) => typeof item?.itemId !== 'string' ||
            !Number.isInteger(Number(item.physicalQty)) ||
            Number(item.physicalQty) < 0) || new Set(items.map((item) => item.itemId)).size !== items.length) {
            return res.status(400).json({ error: 'بيانات أصناف الجرد غير صالحة أو تحتوي على أصناف مكررة' });
        }
        const itemCosts = await prisma_1.prisma.item.findMany({
            where: { id: { in: items.map((item) => item.itemId) } },
            select: { id: true, avgCost: true },
        });
        if (itemCosts.length !== new Set(items.map((item) => item.itemId)).size) {
            return res.status(400).json({ error: 'بعض أصناف الجرد غير موجودة' });
        }
        const costByItemId = new Map(itemCosts.map((item) => [item.id, item.avgCost]));
        const currentBalances = await prisma_1.prisma.stockBalance.findMany({
            where: { warehouseId, itemId: { in: items.map((item) => item.itemId) } },
            select: { itemId: true, quantity: true },
        });
        const quantityByItemId = new Map(currentBalances.map((balance) => [balance.itemId, balance.quantity]));
        const countNumber = `CNT-${new Date().getFullYear()}-${String((await prisma_1.prisma.inventoryCount.count()) + 1).padStart(3, '0')}`;
        const inventoryCount = await prisma_1.prisma.inventoryCount.create({
            data: {
                countNumber,
                warehouseId,
                notes: notes || null,
                status: 'PENDING_APPROVAL',
                createdById: authenticatedReq.user.id,
                items: {
                    create: items.map((it) => ({
                        itemId: it.itemId,
                        bookQty: quantityByItemId.get(it.itemId) || 0,
                        physicalQty: Number(it.physicalQty),
                        difference: Number(it.physicalQty) - (quantityByItemId.get(it.itemId) || 0),
                        unitCost: costByItemId.get(it.itemId) || 0,
                        notes: it.notes || null,
                    })),
                },
            },
            include: { warehouse: true, items: { include: { item: true } } },
        });
        await (0, audit_1.logAudit)({
            userId: authenticatedReq.user.id,
            action: 'CREATE',
            entity: 'InventoryCount',
            entityId: inventoryCount.id,
            details: `إنشاء جرد ${countNumber} بانتظار الاعتماد`,
            ipAddress: req.ip,
        });
        res.status(201).json(sanitizeInventoryRecord(inventoryCount, canViewPrices));
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
router.post('/counts/:id/approve', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_inventory'), async (req, res) => {
    const authenticatedReq = req;
    try {
        const approvedCount = await prisma_1.prisma.$transaction(async (tx) => {
            const count = await tx.inventoryCount.findUnique({
                where: { id: req.params.id },
                include: { items: true },
            });
            if (!count)
                throw new Error('الجرد غير موجود');
            if (count.status !== 'PENDING_APPROVAL')
                throw new Error('الجرد ليس بانتظار الاعتماد');
            if (authenticatedReq.authenticatedRole !== 'admin'
                && count.createdById === authenticatedReq.user.id)
                throw new Error('لا يمكن اعتماد جرد أنشأته بنفسك');
            for (const entry of count.items) {
                const current = await tx.stockBalance.findUnique({
                    where: { itemId_warehouseId: { itemId: entry.itemId, warehouseId: count.warehouseId } },
                });
                const currentQty = current?.quantity || 0;
                if (currentQty !== entry.bookQty) {
                    throw new Error('تغير رصيد صنف بعد إجراء الجرد؛ أنشئ جرداً جديداً قبل الاعتماد');
                }
                const difference = entry.physicalQty - currentQty;
                if (difference === 0)
                    continue;
                if (current) {
                    await tx.stockBalance.update({
                        where: { id: current.id },
                        data: { quantity: entry.physicalQty },
                    });
                }
                else {
                    await tx.stockBalance.create({
                        data: { itemId: entry.itemId, warehouseId: count.warehouseId, quantity: entry.physicalQty },
                    });
                }
                const adjustmentTransaction = await tx.stockTransaction.create({
                    data: {
                        itemId: entry.itemId,
                        warehouseId: count.warehouseId,
                        type: 'ADJUSTMENT',
                        quantity: difference,
                        unitCost: entry.unitCost,
                        totalCost: difference * entry.unitCost,
                        referenceType: 'InventoryCount',
                        referenceId: count.id,
                        notes: `تسوية جرد دوري برقم ${count.countNumber}`,
                    },
                });
                if (difference > 0) {
                    await (0, inventoryLots_1.receiveInventoryLot)(tx, {
                        itemId: entry.itemId,
                        warehouseId: count.warehouseId,
                        stockTransactionId: adjustmentTransaction.id,
                        quantity: difference,
                        unitCost: entry.unitCost,
                    });
                }
                else {
                    await (0, inventoryLots_1.consumeInventoryLots)(tx, {
                        itemId: entry.itemId,
                        warehouseId: count.warehouseId,
                        stockTransactionId: adjustmentTransaction.id,
                        quantity: Math.abs(difference),
                        allowExpired: true,
                    });
                }
            }
            return tx.inventoryCount.update({
                where: { id: count.id },
                data: {
                    status: 'ADJUSTED',
                    reviewedById: authenticatedReq.user.id,
                    reviewedAt: new Date(),
                },
                include: { warehouse: true, items: { include: { item: true } } },
            });
        });
        await (0, audit_1.logAudit)({
            userId: authenticatedReq.user.id,
            action: 'APPROVE',
            entity: 'InventoryCount',
            entityId: approvedCount.id,
            details: `اعتماد جرد مخزني ${approvedCount.countNumber}`,
            ipAddress: req.ip,
        });
        res.json(sanitizeInventoryRecord(approvedCount, canViewItemPrices(authenticatedReq)));
    }
    catch (error) {
        const message = error instanceof Error ? error.message : 'تعذر اعتماد الجرد';
        res.status(message === 'الجرد غير موجود' ? 404 : 400).json({ error: message });
    }
});
router.patch('/counts/:id/items/:itemId', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_inventory'), async (req, res) => {
    try {
        if (req.authenticatedRole !== 'admin') {
            return res.status(403).json({ error: 'تعديل مراجعة صنف الجرد والاستفسار عنـه متاح للمدير فقط' });
        }
        const count = await prisma_1.prisma.inventoryCount.findUnique({
            where: { id: req.params.id },
            include: { items: true, warehouse: true },
        });
        if (!count)
            return res.status(404).json({ error: 'الجرد غير موجود' });
        if (count.status !== 'PENDING_APPROVAL') {
            return res.status(400).json({ error: 'لا يمكن مراجعة صنف من جرد غير بانتظار الاعتماد' });
        }
        const entry = count.items.find((item) => item.itemId === req.params.itemId);
        if (!entry)
            return res.status(404).json({ error: 'الصنف غير موجود في هذا الجرد' });
        const hasPhysicalQty = Object.prototype.hasOwnProperty.call(req.body || {}, 'physicalQty');
        const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
        if (question.length > 500)
            return res.status(400).json({ error: 'نص الاستفسار لا يزيد عن 500 حرف' });
        let physicalQty = entry.physicalQty;
        if (hasPhysicalQty) {
            physicalQty = Number(req.body.physicalQty);
            if (!Number.isSafeInteger(physicalQty) || physicalQty < 0) {
                return res.status(400).json({ error: 'الكمية الفعلية المعدلة يجب أن تكون عدداً صحيحاً غير سالب' });
            }
        }
        const notes = question
            ? [entry.notes, `استفسار المدير: ${question}`].filter((note) => Boolean(note?.trim())).join('\n').slice(0, 2000)
            : entry.notes;
        const updated = await prisma_1.prisma.inventoryCountItem.update({
            where: { id: entry.id },
            data: {
                physicalQty,
                difference: physicalQty - entry.bookQty,
                ...(notes ? { notes } : {}),
            },
            include: { item: true },
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'UPDATE',
            entity: 'InventoryCountItem',
            entityId: entry.id,
            details: hasPhysicalQty
                ? `تعديل الكمية الفعلية في جرد ${count.countNumber}: ${entry.physicalQty} إلى ${physicalQty}`
                : `استفسار مدير عن صنف في جرد ${count.countNumber}: ${question}`,
            ipAddress: req.ip,
        });
        res.json(updated);
    }
    catch (error) {
        console.error('Failed to review inventory count item:', error);
        res.status(500).json({ error: 'تعذر حفظ مراجعة صنف الجرد' });
    }
});
router.post('/counts/:id/reject', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_inventory'), async (req, res) => {
    const authenticatedReq = req;
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    if (!reason || reason.length > 500)
        return res.status(400).json({ error: 'سبب رفض الجرد مطلوب وبحد أقصى 500 حرف' });
    try {
        const count = await prisma_1.prisma.inventoryCount.findUnique({ where: { id: req.params.id } });
        if (!count)
            return res.status(404).json({ error: 'الجرد غير موجود' });
        if (count.status !== 'PENDING_APPROVAL')
            return res.status(400).json({ error: 'الجرد ليس بانتظار المراجعة' });
        if (authenticatedReq.authenticatedRole !== 'admin'
            && count.createdById === authenticatedReq.user.id)
            return res.status(400).json({ error: 'لا يمكن رفض جرد أنشأته بنفسك' });
        const rejected = await prisma_1.prisma.inventoryCount.update({
            where: { id: count.id },
            data: {
                status: 'REJECTED',
                reviewedById: authenticatedReq.user.id,
                reviewedAt: new Date(),
                rejectionReason: reason,
            },
            include: { warehouse: true, items: { include: { item: true } } },
        });
        await (0, audit_1.logAudit)({
            userId: authenticatedReq.user.id,
            action: 'REJECT',
            entity: 'InventoryCount',
            entityId: count.id,
            details: `رفض جرد ${count.countNumber}: ${reason}`,
            ipAddress: req.ip,
        });
        res.json(sanitizeInventoryRecord(rejected, canViewItemPrices(authenticatedReq)));
    }
    catch (error) {
        console.error('Failed to reject inventory count:', error);
        res.status(500).json({ error: 'تعذر رفض الجرد' });
    }
});
exports.default = router;
