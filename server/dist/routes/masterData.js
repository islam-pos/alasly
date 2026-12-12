"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const prisma_1 = require("../lib/prisma");
const audit_1 = require("../middleware/audit");
const auth_1 = require("../middleware/auth");
const permissions_1 = require("../lib/permissions");
const vehicleValidation_1 = require("../services/vehicleValidation");
const creditLimit_1 = require("../services/creditLimit");
const qrcode_1 = __importDefault(require("qrcode"));
const router = (0, express_1.Router)();
// --- Company Settings ---
router.get('/company', async (req, res) => {
    try {
        let company = await prisma_1.prisma.companySetting.findFirst();
        if (!company) {
            company = await prisma_1.prisma.companySetting.create({ data: {} });
        }
        res.json(company);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.put('/company', async (req, res) => {
    try {
        const input = req.body;
        const data = {};
        if (typeof input.logoUrl === 'string' && input.logoUrl.trim()) {
            const logoUrl = input.logoUrl.trim();
            const isDataImage = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(logoUrl);
            const isHttpUrl = /^https?:\/\/\S+$/i.test(logoUrl);
            if ((!isDataImage && !isHttpUrl) || logoUrl.length > 3 * 1024 * 1024) {
                return res.status(400).json({ error: 'رابط الشعار غير صالح أو يتجاوز الحجم المسموح' });
            }
        }
        const stringFields = [
            'name', 'nameEn', 'logoUrl', 'taxNumber', 'commercialRegister', 'address',
            'city', 'country', 'phone', 'mobile', 'email', 'website', 'currency',
            'currencySymbol', 'invoiceHeader', 'invoiceFooter', 'termsAndConditions',
            'supportTitle', 'supportDescription', 'supportPhoneLabel', 'supportPhone',
        ];
        for (const field of stringFields) {
            if (typeof input[field] === 'string') {
                Object.assign(data, { [field]: input[field] });
            }
            else if (input[field] === null
                && ['nameEn', 'logoUrl', 'invoiceHeader', 'invoiceFooter', 'termsAndConditions'].includes(field)) {
                Object.assign(data, { [field]: null });
            }
        }
        data.currency = 'EGP';
        data.currencySymbol = 'ج.م';
        data.currency = 'EGP';
        data.currencySymbol = 'ج.م';
        if (input.commercialRegister === undefined && typeof input.crNumber === 'string') {
            data.commercialRegister = input.crNumber;
        }
        if (typeof input.printSettings === 'string') {
            data.printSettings = input.printSettings;
        }
        else if (input.printSettings && typeof input.printSettings === 'object') {
            data.printSettings = JSON.stringify(input.printSettings);
        }
        else if (input.printSettings !== undefined) {
            return res.status(400).json({ error: 'إعدادات الطباعة غير صالحة' });
        }
        let company = await prisma_1.prisma.companySetting.findFirst();
        if (!company) {
            company = await prisma_1.prisma.companySetting.create({ data });
        }
        else {
            company = await prisma_1.prisma.companySetting.update({
                where: { id: company.id },
                data,
            });
        }
        await (0, audit_1.logAudit)({ action: 'UPDATE', entity: 'CompanySetting', entityId: company.id, details: 'تحديث بيانات المنشأة' });
        res.json(company);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
// --- Branches ---
router.get('/branches', async (req, res) => {
    try {
        const branches = await prisma_1.prisma.branch.findMany({
            include: {
                warehouses: true,
                cashboxes: true,
                manager: { select: { id: true, username: true, fullName: true, active: true, role: { select: { nameAr: true } } } },
                teamMembers: { include: { employee: { select: { id: true, code: true, name: true, department: true, active: true } } } },
                _count: { select: { employees: true, repairOrders: true, salesInvoices: true } },
            },
        });
        res.json(branches);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.post('/branches', async (req, res) => {
    try {
        const { name, code, city, address, phone, managerUserId, teamEmployeeIds = [] } = req.body || {};
        if (typeof name !== 'string' || !name.trim()
            || typeof code !== 'string' || !code.trim()
            || (city !== undefined && city !== null && typeof city !== 'string')
            || (address !== undefined && address !== null && typeof address !== 'string')
            || (phone !== undefined && phone !== null && typeof phone !== 'string')
            || (managerUserId !== undefined && managerUserId !== null && typeof managerUserId !== 'string')
            || !Array.isArray(teamEmployeeIds)
            || !teamEmployeeIds.every((id) => typeof id === 'string' && id.length > 0)
            || new Set(teamEmployeeIds).size !== teamEmployeeIds.length) {
            return res.status(400).json({ error: 'بيانات الفرع أو فريق العمل غير صالحة' });
        }
        const employeeIds = teamEmployeeIds;
        const managerId = typeof managerUserId === 'string' && managerUserId.trim() ? managerUserId : null;
        if (managerId && await prisma_1.prisma.user.count({ where: { id: managerId, active: true } }) !== 1) {
            return res.status(400).json({ error: 'حساب مدير الفرع غير موجود أو غير نشط' });
        }
        if (employeeIds.length && await prisma_1.prisma.employee.count({ where: { id: { in: employeeIds } } }) !== employeeIds.length) {
            return res.status(400).json({ error: 'أحد الموظفين المحددين غير موجود' });
        }
        const branch = await prisma_1.prisma.branch.create({
            data: {
                name: name.trim(),
                code: code.trim(),
                city: typeof city === 'string' && city.trim() ? city.trim() : null,
                address: typeof address === 'string' && address.trim() ? address.trim() : null,
                phone: typeof phone === 'string' && phone.trim() ? phone.trim() : null,
                managerUserId: managerId,
                teamMembers: { create: employeeIds.map((employeeId) => ({ employeeId })) },
            },
        });
        res.status(201).json(branch);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
router.patch('/branches/:id/staff', async (req, res) => {
    const { managerUserId, teamEmployeeIds } = req.body || {};
    if ((managerUserId !== null && typeof managerUserId !== 'string')
        || !Array.isArray(teamEmployeeIds)
        || !teamEmployeeIds.every((id) => typeof id === 'string' && id.length > 0)
        || new Set(teamEmployeeIds).size !== teamEmployeeIds.length) {
        return res.status(400).json({ error: 'بيانات مدير الفرع أو فريق العمل غير صالحة' });
    }
    const managerId = typeof managerUserId === 'string' && managerUserId.trim() ? managerUserId : null;
    try {
        if (managerId && await prisma_1.prisma.user.count({ where: { id: managerId, active: true } }) !== 1) {
            const currentManager = await prisma_1.prisma.branch.findUnique({
                where: { id: req.params.id },
                select: { managerUserId: true },
            });
            if (currentManager?.managerUserId !== managerId) {
                return res.status(400).json({ error: 'حساب مدير الفرع غير موجود أو غير نشط' });
            }
        }
        if (teamEmployeeIds.length && await prisma_1.prisma.employee.count({ where: { id: { in: teamEmployeeIds } } }) !== teamEmployeeIds.length) {
            return res.status(400).json({ error: 'أحد الموظفين المحددين غير موجود' });
        }
        const branch = await prisma_1.prisma.$transaction(async (transaction) => {
            const current = await transaction.branch.findUnique({ where: { id: req.params.id }, select: { id: true } });
            if (!current)
                return null;
            await transaction.branch.update({ where: { id: current.id }, data: { managerUserId: managerId } });
            await transaction.branchEmployee.deleteMany({ where: { branchId: current.id } });
            if (teamEmployeeIds.length) {
                await transaction.branchEmployee.createMany({
                    data: teamEmployeeIds.map((employeeId) => ({ branchId: current.id, employeeId })),
                });
            }
            return transaction.branch.findUnique({
                where: { id: current.id },
                include: {
                    manager: { select: { id: true, username: true, fullName: true, active: true, role: { select: { nameAr: true } } } },
                    teamMembers: { include: { employee: { select: { id: true, code: true, name: true, department: true, active: true } } } },
                },
            });
        });
        if (!branch)
            return res.status(404).json({ error: 'الفرع غير موجود' });
        res.json(branch);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
router.get('/location-staff', async (_req, res) => {
    try {
        const [users, employees] = await Promise.all([
            prisma_1.prisma.user.findMany({
                select: {
                    id: true,
                    username: true,
                    fullName: true,
                    active: true,
                    role: { select: { nameAr: true } },
                },
                orderBy: { fullName: 'asc' },
            }),
            prisma_1.prisma.employee.findMany({
                select: { id: true, code: true, name: true, department: true, active: true, branchId: true },
                orderBy: { name: 'asc' },
            }),
        ]);
        res.json({ users, employees });
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
// --- Categories ---
router.get('/categories', async (req, res) => {
    try {
        const categories = await prisma_1.prisma.itemCategory.findMany({
            include: {
                _count: { select: { items: true } },
                parent: true,
                children: true,
            },
        });
        res.json(categories);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.post('/categories', async (req, res) => {
    try {
        const cat = await prisma_1.prisma.itemCategory.create({ data: req.body });
        res.status(201).json(cat);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
// --- Units ---
router.get('/units', async (req, res) => {
    try {
        const units = await prisma_1.prisma.unit.findMany({
            include: { _count: { select: { items: true } } },
        });
        res.json(units);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.post('/units', async (req, res) => {
    try {
        const unit = await prisma_1.prisma.unit.create({ data: req.body });
        res.status(201).json(unit);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
// --- Warehouses ---
router.get('/warehouses', async (req, res) => {
    try {
        const warehouses = await prisma_1.prisma.warehouse.findMany({
            include: {
                branch: true,
                manager: { select: { id: true, username: true, fullName: true, active: true, role: { select: { nameAr: true } } } },
                teamMembers: { include: { employee: { select: { id: true, code: true, name: true, department: true, active: true } } } },
                locations: true,
                _count: { select: { stockBalances: true } },
            },
        });
        res.json(warehouses);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.post('/warehouses', async (req, res) => {
    try {
        const { name, code, location, branchId, managerUserId, teamEmployeeIds = [] } = req.body || {};
        if (typeof name !== 'string' || !name.trim()
            || typeof code !== 'string' || !code.trim()
            || (location !== undefined && location !== null && typeof location !== 'string')
            || (branchId !== undefined && branchId !== null && typeof branchId !== 'string')
            || (managerUserId !== undefined && managerUserId !== null && typeof managerUserId !== 'string')
            || !Array.isArray(teamEmployeeIds)
            || !teamEmployeeIds.every((id) => typeof id === 'string' && id.length > 0)
            || new Set(teamEmployeeIds).size !== teamEmployeeIds.length) {
            return res.status(400).json({ error: 'بيانات المستودع أو فريق العمل غير صالحة' });
        }
        const employeeIds = teamEmployeeIds;
        const managerId = typeof managerUserId === 'string' && managerUserId.trim() ? managerUserId : null;
        const normalizedBranchId = typeof branchId === 'string' && branchId.trim() ? branchId : null;
        if (managerId && await prisma_1.prisma.user.count({ where: { id: managerId, active: true } }) !== 1) {
            return res.status(400).json({ error: 'حساب مدير المستودع غير موجود أو غير نشط' });
        }
        if (employeeIds.length && await prisma_1.prisma.employee.count({ where: { id: { in: employeeIds } } }) !== employeeIds.length) {
            return res.status(400).json({ error: 'أحد الموظفين المحددين غير موجود' });
        }
        if (normalizedBranchId && await prisma_1.prisma.branch.count({ where: { id: normalizedBranchId, active: true } }) !== 1) {
            return res.status(400).json({ error: 'الفرع المحدد غير موجود أو غير نشط' });
        }
        const wh = await prisma_1.prisma.warehouse.create({
            data: {
                name: name.trim(),
                code: code.trim(),
                location: typeof location === 'string' && location.trim() ? location.trim() : null,
                branchId: normalizedBranchId,
                managerUserId: managerId,
                teamMembers: { create: employeeIds.map((employeeId) => ({ employeeId })) },
            },
        });
        res.status(201).json(wh);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
router.patch('/warehouses/:id/staff', async (req, res) => {
    const { managerUserId, teamEmployeeIds } = req.body || {};
    if ((managerUserId !== null && typeof managerUserId !== 'string')
        || !Array.isArray(teamEmployeeIds)
        || !teamEmployeeIds.every((id) => typeof id === 'string' && id.length > 0)
        || new Set(teamEmployeeIds).size !== teamEmployeeIds.length) {
        return res.status(400).json({ error: 'بيانات مدير المستودع أو فريق العمل غير صالحة' });
    }
    const managerId = typeof managerUserId === 'string' && managerUserId.trim() ? managerUserId : null;
    try {
        if (managerId && await prisma_1.prisma.user.count({ where: { id: managerId, active: true } }) !== 1) {
            const currentManager = await prisma_1.prisma.warehouse.findUnique({
                where: { id: req.params.id },
                select: { managerUserId: true },
            });
            if (currentManager?.managerUserId !== managerId) {
                return res.status(400).json({ error: 'حساب مدير المستودع غير موجود أو غير نشط' });
            }
        }
        if (teamEmployeeIds.length && await prisma_1.prisma.employee.count({ where: { id: { in: teamEmployeeIds } } }) !== teamEmployeeIds.length) {
            return res.status(400).json({ error: 'أحد الموظفين المحددين غير موجود' });
        }
        const warehouse = await prisma_1.prisma.$transaction(async (transaction) => {
            const current = await transaction.warehouse.findUnique({ where: { id: req.params.id }, select: { id: true } });
            if (!current)
                return null;
            await transaction.warehouse.update({ where: { id: current.id }, data: { managerUserId: managerId } });
            await transaction.warehouseEmployee.deleteMany({ where: { warehouseId: current.id } });
            if (teamEmployeeIds.length) {
                await transaction.warehouseEmployee.createMany({
                    data: teamEmployeeIds.map((employeeId) => ({ warehouseId: current.id, employeeId })),
                });
            }
            return transaction.warehouse.findUnique({
                where: { id: current.id },
                include: {
                    manager: { select: { id: true, username: true, fullName: true, active: true, role: { select: { nameAr: true } } } },
                    teamMembers: { include: { employee: { select: { id: true, code: true, name: true, department: true, active: true } } } },
                },
            });
        });
        if (!warehouse)
            return res.status(404).json({ error: 'المستودع غير موجود' });
        res.json(warehouse);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
// --- Suppliers ---
router.get('/suppliers', async (req, res) => {
    try {
        const suppliers = await prisma_1.prisma.supplier.findMany({
            orderBy: { createdAt: 'desc' },
            include: {
                customer: { select: { id: true, code: true } },
                _count: { select: { purchaseInvoices: true, purchaseOrders: true } },
            },
        });
        res.json(suppliers);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.post('/suppliers', async (req, res) => {
    try {
        const { alsoCustomer = false, ...supplierData } = req.body;
        const count = await prisma_1.prisma.supplier.count();
        const customerCount = alsoCustomer ? await prisma_1.prisma.customer.count() : 0;
        const code = supplierData.code || `SUP-${String(count + 1).padStart(2, '0')}`;
        const supplier = await prisma_1.prisma.$transaction(async (tx) => {
            const createdSupplier = await tx.supplier.create({
                data: {
                    ...supplierData,
                    code,
                    currentBalance: supplierData.currentBalance ?? supplierData.openingBalance ?? 0,
                },
            });
            if (!alsoCustomer)
                return createdSupplier;
            const customer = await tx.customer.create({
                data: {
                    code: `CUS-${String(customerCount + 1).padStart(3, '0')}`,
                    name: supplierData.name,
                    phone: supplierData.phone,
                    whatsappNumber: supplierData.whatsappNumber || null,
                    whatsappOptIn: supplierData.whatsappOptIn === true,
                    mobile: supplierData.mobile || null,
                    email: supplierData.email || null,
                    address: supplierData.address || null,
                    taxNumber: supplierData.taxNumber || null,
                    customerType: supplierData.company ? 'COMPANY' : 'INDIVIDUAL',
                    openingBalance: supplierData.openingBalance || 0,
                    currentBalance: supplierData.currentBalance ?? supplierData.openingBalance ?? 0,
                    creditLimit: supplierData.creditLimit || 0,
                    notes: supplierData.notes || null,
                },
            });
            return tx.supplier.update({
                where: { id: createdSupplier.id },
                data: { customerId: customer.id },
                include: { customer: { select: { id: true, code: true } } },
            });
        });
        res.status(201).json(supplier);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
router.put('/suppliers/:id', async (req, res) => {
    try {
        const supplier = await prisma_1.prisma.supplier.update({
            where: { id: req.params.id },
            data: req.body,
        });
        res.json(supplier);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
router.patch('/suppliers/:id/credit-limit', async (req, res) => {
    const creditLimit = (0, creditLimit_1.parseCreditLimit)(req.body?.creditLimit);
    if (creditLimit === null) {
        return res.status(400).json({ error: 'الحد الائتماني يجب أن يكون رقماً غير سالب' });
    }
    try {
        const supplier = await prisma_1.prisma.$transaction(async (transaction) => {
            const current = await transaction.supplier.findUnique({
                where: { id: req.params.id },
                select: { id: true, name: true, creditLimit: true },
            });
            if (!current)
                return null;
            const updated = await transaction.supplier.update({
                where: { id: current.id },
                data: { creditLimit },
            });
            await transaction.auditLog.create({
                data: {
                    userId: req.user?.id,
                    action: 'UPDATE',
                    entity: 'SupplierCreditLimit',
                    entityId: current.id,
                    details: `تعديل الحد الائتماني للمورد ${current.name} من ${current.creditLimit} إلى ${creditLimit} ج.م`,
                    ipAddress: req.ip,
                },
            });
            return updated;
        });
        if (!supplier)
            return res.status(404).json({ error: 'المورد غير موجود' });
        res.json(supplier);
    }
    catch (error) {
        console.error('Failed to update supplier credit limit:', error);
        res.status(500).json({ error: 'تعذر تحديث الحد الائتماني للمورد' });
    }
});
// --- Customers ---
router.get('/customers', async (req, res) => {
    try {
        const customers = await prisma_1.prisma.customer.findMany({
            orderBy: { createdAt: 'desc' },
            include: {
                supplier: { select: { id: true, code: true } },
                vehicles: true,
                _count: { select: { repairOrders: true, salesInvoices: true } },
            },
        });
        res.json(customers);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.post('/customers', async (req, res) => {
    try {
        const { alsoSupplier = false, ...customerData } = req.body;
        const count = await prisma_1.prisma.customer.count();
        const supplierCount = alsoSupplier ? await prisma_1.prisma.supplier.count() : 0;
        const code = customerData.code || `CUS-${String(count + 1).padStart(3, '0')}`;
        const customer = await prisma_1.prisma.$transaction(async (tx) => {
            const createdCustomer = await tx.customer.create({
                data: {
                    ...customerData,
                    code,
                    currentBalance: customerData.currentBalance ?? customerData.openingBalance ?? 0,
                },
            });
            if (!alsoSupplier)
                return createdCustomer;
            const supplier = await tx.supplier.create({
                data: {
                    code: `SUP-${String(supplierCount + 1).padStart(2, '0')}`,
                    name: customerData.name,
                    company: customerData.customerType === 'COMPANY' ? customerData.name : null,
                    phone: customerData.phone,
                    whatsappNumber: customerData.whatsappNumber || null,
                    whatsappOptIn: customerData.whatsappOptIn === true,
                    mobile: customerData.mobile || null,
                    email: customerData.email || null,
                    address: customerData.address || null,
                    taxNumber: customerData.taxNumber || null,
                    openingBalance: customerData.openingBalance || 0,
                    currentBalance: customerData.currentBalance ?? customerData.openingBalance ?? 0,
                    creditLimit: customerData.creditLimit || 0,
                    notes: customerData.notes || null,
                    customerId: createdCustomer.id,
                },
            });
            return tx.customer.findUniqueOrThrow({
                where: { id: createdCustomer.id },
                include: { supplier: { select: { id: true, code: true } } },
            });
        });
        res.status(201).json(customer);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
router.put('/customers/:id', async (req, res) => {
    try {
        const customer = await prisma_1.prisma.customer.update({
            where: { id: req.params.id },
            data: req.body,
        });
        res.json(customer);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
router.patch('/customers/:id/credit-limit', async (req, res) => {
    const creditLimit = (0, creditLimit_1.parseCreditLimit)(req.body?.creditLimit);
    if (creditLimit === null) {
        return res.status(400).json({ error: 'الحد الائتماني يجب أن يكون رقماً غير سالب' });
    }
    try {
        const customer = await prisma_1.prisma.$transaction(async (transaction) => {
            const current = await transaction.customer.findUnique({
                where: { id: req.params.id },
                select: { id: true, name: true, creditLimit: true },
            });
            if (!current)
                return null;
            const updated = await transaction.customer.update({
                where: { id: current.id },
                data: { creditLimit },
            });
            await transaction.auditLog.create({
                data: {
                    userId: req.user?.id,
                    action: 'UPDATE',
                    entity: 'CustomerCreditLimit',
                    entityId: current.id,
                    details: `تعديل الحد الائتماني للعميل ${current.name} من ${current.creditLimit} إلى ${creditLimit} ج.م`,
                    ipAddress: req.ip,
                },
            });
            return updated;
        });
        if (!customer)
            return res.status(404).json({ error: 'العميل غير موجود' });
        res.json(customer);
    }
    catch (error) {
        console.error('Failed to update customer credit limit:', error);
        res.status(500).json({ error: 'تعذر تحديث الحد الائتماني للعميل' });
    }
});
// --- Vehicles (Section 22: Vehicle Profile with tabs) ---
router.get('/vehicles', async (req, res) => {
    try {
        const vehicles = await prisma_1.prisma.vehicle.findMany({
            include: {
                customer: true,
                _count: { select: { repairOrders: true, salesInvoices: true } },
            },
            orderBy: { createdAt: 'desc' },
        });
        res.json(vehicles);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.get('/vehicles/:id', async (req, res) => {
    try {
        const vehicle = await prisma_1.prisma.vehicle.findUnique({
            where: { id: req.params.id },
            include: {
                customer: true,
                repairOrders: {
                    include: {
                        technician: true,
                        serviceAdvisor: true,
                        inspections: true,
                        estimates: { include: { items: true } },
                        parts: { include: { item: true } },
                        labors: true,
                        salesInvoice: true,
                    },
                    orderBy: { createdAt: 'desc' },
                },
                salesInvoices: {
                    include: { items: { include: { item: true } } },
                    orderBy: { createdAt: 'desc' },
                },
            },
        });
        if (!vehicle)
            return res.status(404).json({ error: 'السيارة غير موجودة' });
        // Aggregate parts replaced over time
        const replacedParts = [];
        vehicle.repairOrders.forEach((ro) => {
            ro.parts.forEach((p) => {
                if (p.usedQty > 0) {
                    replacedParts.push({
                        date: ro.createdAt,
                        orderNumber: ro.orderNumber,
                        partName: p.item?.nameAr || p.description || 'قطعة غيار',
                        sku: p.item?.sku || null,
                        quantity: p.usedQty,
                        unitPrice: p.unitPrice,
                        total: p.total,
                    });
                }
            });
        });
        // Aggregate services performed over time
        const performedServices = [];
        vehicle.repairOrders.forEach((ro) => {
            ro.labors.forEach((l) => {
                performedServices.push({
                    date: ro.createdAt,
                    orderNumber: ro.orderNumber,
                    serviceName: l.serviceName,
                    technician: l.technicianId,
                    hours: l.hours,
                    total: l.total,
                    status: l.status,
                });
            });
        });
        res.json({
            vehicle,
            replacedParts,
            performedServices,
        });
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.post('/vehicles', async (req, res) => {
    try {
        const data = { ...req.body };
        const odometer = (0, vehicleValidation_1.parseOdometerReading)(data.currentOdometer);
        if (odometer === null)
            delete data.currentOdometer;
        else
            data.currentOdometer = odometer;
        const vehicle = await prisma_1.prisma.vehicle.create({
            data,
            include: { customer: true },
        });
        res.status(201).json(vehicle);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
router.put('/vehicles/:id', async (req, res) => {
    try {
        const currentVehicle = await prisma_1.prisma.vehicle.findUnique({
            where: { id: req.params.id },
            select: { id: true, plateNumber: true, currentOdometer: true },
        });
        if (!currentVehicle)
            return res.status(404).json({ error: 'السيارة غير موجودة' });
        const data = { ...req.body };
        const odometer = (0, vehicleValidation_1.parseOdometerReading)(data.currentOdometer);
        if (odometer === null)
            delete data.currentOdometer;
        else if (odometer < currentVehicle.currentOdometer) {
            return res.status(400).json({ error: 'قراءة العداد لا يمكن أن تقل عن آخر قراءة مسجلة' });
        }
        else
            data.currentOdometer = odometer;
        const vehicle = await prisma_1.prisma.vehicle.update({
            where: { id: req.params.id },
            data,
        });
        await (0, audit_1.logAudit)({
            action: 'UPDATE',
            entity: 'Vehicle',
            entityId: vehicle.id,
            details: `تحديث بيانات السيارة ${vehicle.plateNumber}`,
            changes: currentVehicle.currentOdometer === vehicle.currentOdometer ? undefined : {
                currentOdometer: { before: currentVehicle.currentOdometer, after: vehicle.currentOdometer },
            },
        });
        res.json(vehicle);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
router.get('/vehicles/:id/reminders', async (req, res) => {
    try {
        const vehicle = await prisma_1.prisma.vehicle.findUnique({
            where: { id: req.params.id },
            select: { id: true },
        });
        if (!vehicle)
            return res.status(404).json({ error: 'السيارة غير موجودة' });
        const reminders = await prisma_1.prisma.maintenanceReminder.findMany({
            where: { vehicleId: vehicle.id },
            orderBy: [{ status: 'asc' }, { dueDate: 'asc' }, { dueOdometer: 'asc' }],
        });
        res.json(reminders);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.post('/vehicles/:id/reminders', async (req, res) => {
    try {
        const vehicle = await prisma_1.prisma.vehicle.findUnique({
            where: { id: req.params.id },
            select: { id: true, currentOdometer: true },
        });
        if (!vehicle)
            return res.status(404).json({ error: 'السيارة غير موجودة' });
        const serviceName = typeof req.body.serviceName === 'string' ? req.body.serviceName.trim() : '';
        if (!serviceName)
            return res.status(400).json({ error: 'اسم الصيانة مطلوب' });
        const dueDate = req.body.dueDate ? new Date(req.body.dueDate) : null;
        if (dueDate && Number.isNaN(dueDate.getTime())) {
            return res.status(400).json({ error: 'تاريخ التذكير غير صالح' });
        }
        const dueOdometer = (0, vehicleValidation_1.parseOdometerReading)(req.body.dueOdometer);
        if (!dueDate && dueOdometer === null) {
            return res.status(400).json({ error: 'حدد تاريخ الاستحقاق أو قراءة العداد' });
        }
        if (dueOdometer !== null && dueOdometer < vehicle.currentOdometer) {
            return res.status(400).json({ error: 'قراءة الاستحقاق أقل من العداد الحالي للسيارة' });
        }
        const reminder = await prisma_1.prisma.maintenanceReminder.create({
            data: {
                vehicleId: vehicle.id,
                serviceName,
                dueDate,
                dueOdometer,
                notes: typeof req.body.notes === 'string' ? req.body.notes.trim() || null : null,
            },
        });
        await (0, audit_1.logAudit)({
            action: 'CREATE',
            entity: 'MaintenanceReminder',
            entityId: reminder.id,
            details: `إنشاء تذكير صيانة للسيارة ${vehicle.id}`,
        });
        res.status(201).json(reminder);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
router.post('/vehicles/:id/oil-change-sticker', async (req, res) => {
    try {
        const vehicle = await prisma_1.prisma.vehicle.findUnique({
            where: { id: req.params.id },
            include: { customer: { select: { name: true } } },
        });
        if (!vehicle)
            return res.status(404).json({ error: 'السيارة غير موجودة' });
        const settings = await prisma_1.prisma.notificationIntegration.findUnique({
            where: { id: 1 },
            select: { whatsappPhone: true },
        });
        const rawBusinessPhone = (settings?.whatsappPhone || '').replace(/\D/g, '');
        const businessPhone = rawBusinessPhone.startsWith('00')
            ? rawBusinessPhone.slice(2)
            : rawBusinessPhone.startsWith('0')
                ? `20${rawBusinessPhone.slice(1)}`
                : rawBusinessPhone;
        if (businessPhone.length < 10 || businessPhone.length > 15) {
            return res.status(409).json({ error: 'سجل رقم WhatsApp المركز من إعدادات الإشعارات أولاً' });
        }
        const dueDate = req.body?.dueDate ? new Date(req.body.dueDate) : null;
        if (dueDate && !Number.isFinite(dueDate.getTime())) {
            return res.status(400).json({ error: 'تاريخ الاستحقاق غير صالح' });
        }
        const dueOdometer = (0, vehicleValidation_1.parseOdometerReading)(req.body?.dueOdometer);
        if (!dueDate && dueOdometer === null) {
            return res.status(400).json({ error: 'حدد تاريخ تغيير الزيت القادم أو قراءة العداد المستهدفة' });
        }
        if (dueOdometer !== null && dueOdometer < vehicle.currentOdometer) {
            return res.status(400).json({ error: 'قراءة الاستحقاق أقل من العداد الحالي للسيارة' });
        }
        const message = `مرحباً، أريد حجز موعد تغيير زيت للسيارة ${vehicle.plateNumber}.`;
        const whatsappUrl = `https://wa.me/${businessPhone}?text=${encodeURIComponent(message)}`;
        const qrCodeDataUrl = await qrcode_1.default.toDataURL(whatsappUrl, { errorCorrectionLevel: 'M', margin: 2, width: 320 });
        const reminder = await prisma_1.prisma.maintenanceReminder.create({
            data: {
                vehicleId: vehicle.id,
                serviceName: 'تغيير زيت المحرك',
                dueDate,
                dueOdometer,
                notes: typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 500) || null : null,
            },
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'CREATE',
            entity: 'MaintenanceReminder',
            entityId: reminder.id,
            details: `إنشاء تذكير وملصق تغيير زيت للسيارة ${vehicle.plateNumber}`,
            ipAddress: req.ip,
        });
        res.status(201).json({
            reminder,
            qrCodeDataUrl,
            whatsappUrl,
            vehicle: {
                plateNumber: vehicle.plateNumber,
                make: vehicle.make,
                model: vehicle.model,
                customerName: vehicle.customer.name,
                currentOdometer: vehicle.currentOdometer,
            },
        });
    }
    catch (error) {
        console.error('Creating oil change sticker failed:', error);
        res.status(500).json({ error: 'تعذر إنشاء ملصق تغيير الزيت' });
    }
});
router.patch('/vehicles/:id/reminders/:reminderId', async (req, res) => {
    try {
        const { status } = req.body;
        if (!['PENDING', 'COMPLETED', 'CANCELLED'].includes(status)) {
            return res.status(400).json({ error: 'حالة التذكير غير صالحة' });
        }
        const result = await prisma_1.prisma.maintenanceReminder.updateMany({
            where: { id: req.params.reminderId, vehicleId: req.params.id },
            data: {
                status,
                ...(status === 'PENDING' ? { sentAt: null, lastAttemptAt: null } : {}),
            },
        });
        if (!result.count)
            return res.status(404).json({ error: 'تذكير الصيانة غير موجود' });
        const reminder = await prisma_1.prisma.maintenanceReminder.findUnique({ where: { id: req.params.reminderId } });
        res.json(reminder);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
// --- Employees & Jobs ---
router.get('/workshop-employees', async (req, res) => {
    try {
        const branchId = req.user?.branchId;
        const employees = await prisma_1.prisma.employee.findMany({
            where: {
                active: true,
                ...(branchId ? { OR: [{ branchId }, { branchId: null }] } : {}),
            },
            select: {
                id: true,
                name: true,
                code: true,
                department: true,
                active: true,
                job: { select: { name: true } },
            },
            orderBy: { name: 'asc' },
        });
        res.json(employees);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.get('/employees', async (req, res) => {
    try {
        const employees = await prisma_1.prisma.employee.findMany({
            include: {
                job: true,
                branch: true,
                _count: { select: { assignedRepairs: true, commissions: true } },
            },
            orderBy: { createdAt: 'desc' },
        });
        res.json(employees);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.post('/employees', async (req, res) => {
    try {
        const { name, phone, email, nationalId, jobId, department, hireDate, salary, commissionRate, branchId, active } = req.body || {};
        if (typeof name !== 'string' || !name.trim() ||
            typeof phone !== 'string' || !phone.trim() ||
            typeof jobId !== 'string' || !jobId ||
            !Number.isFinite(Number(salary)) || Number(salary) < 0 ||
            (commissionRate !== undefined && (!Number.isFinite(Number(commissionRate)) || Number(commissionRate) < 0 || Number(commissionRate) > 100)) ||
            (email !== undefined && email !== null && typeof email !== 'string') ||
            (nationalId !== undefined && nationalId !== null && typeof nationalId !== 'string') ||
            (branchId !== undefined && branchId !== null && typeof branchId !== 'string') ||
            (active !== undefined && typeof active !== 'boolean') ||
            (hireDate !== undefined && Number.isNaN(new Date(hireDate).getTime()))) {
            return res.status(400).json({ error: 'بيانات الموظف غير صالحة' });
        }
        const count = await prisma_1.prisma.employee.count();
        const code = req.body.code || `EMP-${String(count + 101)}`;
        const employee = await prisma_1.prisma.$transaction(async (transaction) => {
            const created = await transaction.employee.create({
                data: {
                    code,
                    name: name.trim(),
                    phone: phone.trim(),
                    email: typeof email === 'string' && email.trim() ? email.trim() : null,
                    nationalId: typeof nationalId === 'string' && nationalId.trim() ? nationalId.trim() : null,
                    jobId,
                    department: typeof department === 'string' && department.trim() ? department.trim() : 'الورشة',
                    hireDate: hireDate ? new Date(hireDate) : new Date(),
                    salary: Number(salary),
                    commissionRate: Number(commissionRate || 0),
                    branchId: typeof branchId === 'string' && branchId ? branchId : null,
                    active: active ?? true,
                },
            });
            if (typeof branchId === 'string' && branchId) {
                await transaction.branchEmployee.create({ data: { branchId, employeeId: created.id } });
            }
            return transaction.employee.findUniqueOrThrow({
                where: { id: created.id },
                include: { job: true, branch: true },
            });
        });
        await (0, audit_1.logAudit)({ userId: req.user?.id, action: 'CREATE', entity: 'Employee', entityId: employee.id, details: `إضافة الموظف ${employee.name}`, ipAddress: req.ip });
        res.status(201).json(employee);
    }
    catch (err) {
        console.error('Failed to create employee:', err);
        if (err.code === 'P2002')
            return res.status(409).json({ error: 'رقم الهوية أو كود الموظف مستخدم بالفعل' });
        res.status(400).json({ error: err.message });
    }
});
router.patch('/employees/:id', async (req, res) => {
    const body = req.body || {};
    const allowedFields = ['name', 'phone', 'email', 'nationalId', 'jobId', 'department', 'hireDate', 'salary', 'commissionRate', 'branchId', 'active'];
    if (!Object.keys(body).length || Object.keys(body).some((key) => !allowedFields.includes(key))) {
        return res.status(400).json({ error: 'بيانات تعديل الموظف غير صالحة' });
    }
    if ((body.name !== undefined && (typeof body.name !== 'string' || !body.name.trim())) ||
        (body.phone !== undefined && (typeof body.phone !== 'string' || !body.phone.trim())) ||
        (body.email !== undefined && body.email !== null && typeof body.email !== 'string') ||
        (body.nationalId !== undefined && body.nationalId !== null && typeof body.nationalId !== 'string') ||
        (body.jobId !== undefined && (typeof body.jobId !== 'string' || !body.jobId)) ||
        (body.department !== undefined && typeof body.department !== 'string') ||
        (body.branchId !== undefined && body.branchId !== null && typeof body.branchId !== 'string') ||
        (body.hireDate !== undefined && Number.isNaN(new Date(body.hireDate).getTime())) ||
        (body.salary !== undefined && (!Number.isFinite(Number(body.salary)) || Number(body.salary) < 0)) ||
        (body.commissionRate !== undefined && (!Number.isFinite(Number(body.commissionRate)) || Number(body.commissionRate) < 0 || Number(body.commissionRate) > 100)) ||
        (body.active !== undefined && typeof body.active !== 'boolean')) {
        return res.status(400).json({ error: 'بيانات تعديل الموظف غير صالحة' });
    }
    const data = {
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(body.phone !== undefined ? { phone: body.phone.trim() } : {}),
        ...(body.email !== undefined ? { email: typeof body.email === 'string' && body.email.trim() ? body.email.trim() : null } : {}),
        ...(body.nationalId !== undefined ? { nationalId: typeof body.nationalId === 'string' && body.nationalId.trim() ? body.nationalId.trim() : null } : {}),
        ...(body.jobId !== undefined ? { jobId: body.jobId } : {}),
        ...(body.department !== undefined ? { department: body.department.trim() } : {}),
        ...(body.hireDate !== undefined ? { hireDate: new Date(body.hireDate) } : {}),
        ...(body.salary !== undefined ? { salary: Number(body.salary) } : {}),
        ...(body.commissionRate !== undefined ? { commissionRate: Number(body.commissionRate) } : {}),
        ...(body.branchId !== undefined ? { branchId: body.branchId || null } : {}),
        ...(body.active !== undefined ? { active: body.active } : {}),
    };
    try {
        const employee = await prisma_1.prisma.$transaction(async (transaction) => {
            const updated = await transaction.employee.update({
                where: { id: req.params.id },
                data,
                include: { job: true, branch: true },
            });
            if (typeof body.branchId === 'string' && body.branchId) {
                await transaction.branchEmployee.upsert({
                    where: { branchId_employeeId: { branchId: body.branchId, employeeId: updated.id } },
                    create: { branchId: body.branchId, employeeId: updated.id },
                    update: {},
                });
            }
            if (body.active === false) {
                await transaction.user.updateMany({ where: { employeeId: updated.id }, data: { active: false } });
            }
            return updated;
        });
        await (0, audit_1.logAudit)({ userId: req.user?.id, action: 'UPDATE', entity: 'Employee', entityId: employee.id, details: `تعديل الموظف ${employee.name}`, ipAddress: req.ip });
        res.json(employee);
    }
    catch (err) {
        console.error('Failed to update employee:', err);
        if (err.code === 'P2025')
            return res.status(404).json({ error: 'الموظف غير موجود' });
        if (err.code === 'P2002')
            return res.status(409).json({ error: 'رقم الهوية مستخدم بالفعل' });
        res.status(400).json({ error: 'تعذر تعديل بيانات الموظف' });
    }
});
router.delete('/employees/:id', async (req, res) => {
    try {
        const employee = await prisma_1.prisma.$transaction(async (transaction) => {
            const updated = await transaction.employee.update({
                where: { id: req.params.id },
                data: { active: false },
            });
            await transaction.user.updateMany({ where: { employeeId: updated.id }, data: { active: false } });
            return updated;
        });
        await (0, audit_1.logAudit)({ userId: req.user?.id, action: 'DELETE', entity: 'Employee', entityId: employee.id, details: `إيقاف الموظف ${employee.name}`, ipAddress: req.ip });
        res.json({ success: true, employee });
    }
    catch (err) {
        console.error('Failed to deactivate employee:', err);
        if (err.code === 'P2025')
            return res.status(404).json({ error: 'الموظف غير موجود' });
        res.status(400).json({ error: 'تعذر إيقاف الموظف' });
    }
});
router.get('/jobs', async (req, res) => {
    try {
        const jobs = await prisma_1.prisma.jobTitle.findMany();
        res.json(jobs);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.post('/jobs', async (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    if (!name || name.length > 100 || description.length > 500) {
        return res.status(400).json({ error: 'المسمى الوظيفي غير صالح' });
    }
    try {
        const job = await prisma_1.prisma.jobTitle.create({
            data: { name, description: description || null },
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'CREATE',
            entity: 'JobTitle',
            entityId: job.id,
            details: `إضافة المسمى الوظيفي ${job.name}`,
            ipAddress: req.ip,
        });
        res.status(201).json(job);
    }
    catch (err) {
        console.error('Failed to create job title:', err);
        if (err.code === 'P2002')
            return res.status(409).json({ error: 'هذا المسمى الوظيفي موجود بالفعل' });
        res.status(400).json({ error: 'تعذر إضافة المسمى الوظيفي' });
    }
});
router.get('/roles', async (req, res) => {
    try {
        const roles = await prisma_1.prisma.role.findMany({
            include: { _count: { select: { users: true } } },
        });
        res.json(roles);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.put('/roles/:id/permissions', auth_1.authenticate, auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_settings'), async (req, res) => {
    try {
        const authenticatedReq = req;
        const { permissions } = req.body;
        if (!Array.isArray(permissions) ||
            permissions.some((permission) => typeof permission !== 'string' || !(0, permissions_1.isPermissionKey)(permission))) {
            return res.status(400).json({ error: 'قائمة الصلاحيات غير صالحة' });
        }
        const role = await prisma_1.prisma.role.findUnique({ where: { id: req.params.id } });
        if (!role)
            return res.status(404).json({ error: 'الدور غير موجود' });
        if (role.name === 'admin') {
            return res.status(400).json({ error: 'لا يمكن تعديل صلاحيات مدير النظام' });
        }
        const uniquePermissions = [...new Set(permissions)];
        const updatedRole = await prisma_1.prisma.role.update({
            where: { id: role.id },
            data: { permissions: JSON.stringify(uniquePermissions) },
        });
        await (0, audit_1.logAudit)({
            userId: authenticatedReq.user?.id,
            action: 'UPDATE',
            entity: 'RolePermissions',
            entityId: role.id,
            details: `تحديث صلاحيات الدور ${role.nameAr}`,
            ipAddress: req.ip,
        });
        res.json(updatedRole);
    }
    catch (error) {
        res.status(500).json({ error: error.message });
    }
});
exports.default = router;
