"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ensureDefaultPurchaseWarehouse = void 0;
const ensureDefaultPurchaseWarehouse = async (tx, branchId) => {
    const mainWarehouse = await tx.warehouse.findFirst({
        where: { code: 'WH-MAIN', active: true },
    });
    if (mainWarehouse)
        return mainWarehouse;
    const activeWarehouse = await tx.warehouse.findFirst({
        where: { active: true },
        orderBy: { createdAt: 'asc' },
    });
    if (activeWarehouse)
        return activeWarehouse;
    const existingMainWarehouse = await tx.warehouse.findUnique({
        where: { code: 'WH-MAIN' },
    });
    if (existingMainWarehouse) {
        return tx.warehouse.update({
            where: { id: existingMainWarehouse.id },
            data: { active: true },
        });
    }
    return tx.warehouse.create({
        data: {
            code: 'WH-MAIN',
            name: 'المخزن الرئيسي',
            active: true,
            ...(branchId ? { branchId } : {}),
        },
    });
};
exports.ensureDefaultPurchaseWarehouse = ensureDefaultPurchaseWarehouse;
