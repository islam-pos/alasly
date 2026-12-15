"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.startHrPayrollScheduler = void 0;
const express_1 = require("express");
const prisma_client_1 = require("../lib/prisma-client");
const prisma_1 = require("../lib/prisma");
const audit_1 = require("../middleware/audit");
const accounting_1 = require("../services/accounting");
const payrollCalculations_1 = require("../services/payrollCalculations");
const router = (0, express_1.Router)();
const CAIRO_TIME_ZONE = 'Africa/Cairo';
const DEFAULT_STANDARD_MONTHLY_HOURS = 208;
const fs = require('fs');
const path = require('path');
const saveAttendanceFaceImage = (employeeId, kind, dataUrl) => {
    const match = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(dataUrl);
    if (!match)
        throw new Error('صيغة صورة الوردية غير مدعومة');
    const extension = match[1] === 'jpeg' ? 'jpg' : match[1];
    const buffer = Buffer.from(match[2], 'base64');
    if (!buffer.length || buffer.length > 4 * 1024 * 1024)
        throw new Error('صورة الوردية غير صالحة');
    const dataDirectory = process.env.DATA_DIR
        ? path.resolve(process.env.DATA_DIR)
        : path.resolve(require('os').homedir(), 'autocare-erp-data');
    const directory = path.join(dataDirectory, 'attendance-faces');
    fs.mkdirSync(directory, { recursive: true });
    const fileName = `${kind}-${employeeId}-${Date.now()}.${extension}`;
    const filePath = path.join(directory, fileName);
    fs.writeFileSync(filePath, buffer, { mode: 0o600 });
    return path.relative(dataDirectory, filePath).replace(/\\/g, '/');
};
const cairoParts = (date) => {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: CAIRO_TIME_ZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(date);
    const part = (type) => Number(parts.find((value) => value.type === type)?.value);
    return { year: part('year'), month: part('month'), day: part('day') };
};
const cairoOffsetAt = (date) => {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: CAIRO_TIME_ZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
    }).formatToParts(date);
    const part = (type) => Number(parts.find((value) => value.type === type)?.value);
    const asUtc = Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second'));
    return asUtc - date.getTime();
};
const cairoMidnightUtc = (year, month, day) => {
    const nominalUtc = new Date(Date.UTC(year, month - 1, day));
    return new Date(nominalUtc.getTime() - cairoOffsetAt(nominalUtc));
};
const monthRangeUtc = (year, month) => ({
    start: cairoMidnightUtc(year, month, 1),
    end: month === 12 ? cairoMidnightUtc(year + 1, 1, 1) : cairoMidnightUtc(year, month + 1, 1),
});
const roundMoney = (amount) => Math.round((amount + Number.EPSILON) * 100) / 100;
const hasFinancialPermission = (req, permission) => req.authenticatedRole === 'admin' || req.rolePermissions?.includes(permission) === true;
const isUniqueConstraintError = (error) => error instanceof prisma_client_1.Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
const getHrSetting = async () => {
    const setting = await prisma_1.prisma.hrSetting.upsert({
        where: { id: 1 },
        create: { id: 1, standardMonthlyHours: DEFAULT_STANDARD_MONTHLY_HOURS },
        update: {},
    });
    return setting;
};
const generatePayrollForMonth = async (month, year) => {
    const setting = await getHrSetting();
    const { start, end } = monthRangeUtc(year, month);
    const employees = await prisma_1.prisma.employee.findMany({
        where: { active: true },
    });
    const generated = [];
    const failures = [];
    for (const employee of employees) {
        try {
            const payroll = await prisma_1.prisma.$transaction(async (transaction) => {
                const existing = await transaction.payroll.findFirst({
                    where: { employeeId: employee.id, month, year },
                });
                if (existing)
                    return null;
                const [attendance, pendingCommissions, pendingAdjustments, activeAdvances] = await Promise.all([
                    transaction.attendance.findMany({
                        where: {
                            employeeId: employee.id,
                            date: { gte: start, lt: end },
                            checkIn: { not: null },
                            checkOut: { not: null },
                        },
                        select: { checkIn: true, checkOut: true, workMinutes: true },
                    }),
                    transaction.commission.findMany({
                        where: {
                            employeeId: employee.id,
                            status: 'PENDING',
                            createdAt: { gte: start, lt: end },
                        },
                        select: { amount: true },
                    }),
                    transaction.salaryAdjustment.findMany({
                        where: { employeeId: employee.id, month, year, payrollId: null },
                    }),
                    transaction.employeeAdvance.findMany({
                        where: { employeeId: employee.id, status: 'ACTIVE', remainingAmount: { gt: 0 } },
                        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
                    }),
                ]);
                const attendedMinutes = attendance.reduce((total, record) => {
                    if (record.workMinutes !== null)
                        return total + Math.max(0, record.workMinutes);
                    if (!record.checkIn || !record.checkOut)
                        return total;
                    return total + Math.max(0, Math.floor((record.checkOut.getTime() - record.checkIn.getTime()) / 60_000));
                }, 0);
                const hourlyRate = employee.salary / setting.standardMonthlyHours;
                const regularPay = roundMoney((hourlyRate * attendedMinutes) / 60);
                const commissions = roundMoney(pendingCommissions.reduce((sum, commission) => sum + commission.amount, 0));
                if (pendingAdjustments.some((adjustment) => !['BONUS', 'DEDUCTION'].includes(adjustment.type))) {
                    throw new Error('يوجد استحقاق أو خصم بنوع غير صالح');
                }
                const baseTotals = (0, payrollCalculations_1.calculatePayrollTotals)({
                    basicSalary: regularPay,
                    commissions,
                    bonuses: pendingAdjustments
                        .filter((adjustment) => adjustment.type === 'BONUS')
                        .reduce((sum, adjustment) => sum + adjustment.amount, 0),
                    deductions: pendingAdjustments
                        .filter((adjustment) => adjustment.type === 'DEDUCTION')
                        .reduce((sum, adjustment) => sum + adjustment.amount, 0),
                });
                const advanceRepayments = (0, payrollCalculations_1.calculateAdvanceRepayments)(activeAdvances, baseTotals.netSalary);
                const totals = (0, payrollCalculations_1.calculatePayrollTotals)({
                    basicSalary: regularPay,
                    commissions,
                    bonuses: pendingAdjustments
                        .filter((adjustment) => adjustment.type === 'BONUS')
                        .reduce((sum, adjustment) => sum + adjustment.amount, 0),
                    deductions: pendingAdjustments
                        .filter((adjustment) => adjustment.type === 'DEDUCTION')
                        .reduce((sum, adjustment) => sum + adjustment.amount, 0),
                    advances: advanceRepayments.total,
                });
                const payroll = await transaction.payroll.create({
                    data: {
                        employeeId: employee.id,
                        month,
                        year,
                        basicSalary: totals.basicSalary,
                        standardMonthlyHours: setting.standardMonthlyHours,
                        attendedMinutes,
                        allowances: totals.bonuses,
                        commissions: totals.commissions,
                        overtimeAmount: 0,
                        deductions: totals.deductions,
                        advances: 0,
                        netSalary: totals.netSalary,
                        status: 'DRAFT',
                        notes: `أجر الساعات الفعلية ${attendedMinutes} دقيقة من ${setting.standardMonthlyHours} ساعة معيارية، بالإضافة إلى العمولات والاستحقاقات والخصومات المسجلة للشهر`,
                    },
                    include: { employee: true },
                });
                if (pendingAdjustments.length > 0) {
                    const applied = await transaction.salaryAdjustment.updateMany({
                        where: { id: { in: pendingAdjustments.map((adjustment) => adjustment.id) }, payrollId: null },
                        data: { payrollId: payroll.id },
                    });
                    if (applied.count !== pendingAdjustments.length) {
                        throw new Error('تغيرت استحقاقات الموظف أثناء توليد المسير؛ أعد المحاولة');
                    }
                }
                for (const repayment of advanceRepayments.repayments) {
                    const advance = activeAdvances.find((record) => record.id === repayment.advanceId);
                    if (!advance)
                        throw new Error('تغيرت بيانات السلفة أثناء توليد المسير؛ أعد المحاولة');
                    const remainingAmount = roundMoney(advance.remainingAmount - repayment.amount);
                    const updated = await transaction.employeeAdvance.updateMany({
                        where: {
                            id: advance.id,
                            status: 'ACTIVE',
                            remainingAmount: advance.remainingAmount,
                        },
                        data: {
                            remainingAmount,
                            status: remainingAmount === 0 ? 'SETTLED' : 'ACTIVE',
                        },
                    });
                    if (updated.count !== 1)
                        throw new Error('تغير رصيد السلفة أثناء توليد المسير؛ أعد المحاولة');
                    await transaction.employeeAdvanceRepayment.create({
                        data: {
                            advanceId: advance.id,
                            payrollId: payroll.id,
                            amount: repayment.amount,
                            method: 'PAYROLL',
                            notes: `خصم قسط سلفة من مسير ${month}/${year}`,
                        },
                    });
                }
                return payroll;
            });
            if (payroll)
                generated.push(payroll);
        }
        catch (error) {
            if (isUniqueConstraintError(error))
                continue;
            failures.push({
                employeeId: employee.id,
                employeeName: employee.name,
                error: error instanceof Error ? error.message : 'تعذر توليد مسير الموظف',
            });
        }
    }
    return { generated, failures };
};
// --- HR payroll settings ---
router.get('/settings', async (_req, res) => {
    try {
        res.json(await getHrSetting());
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.put('/settings', async (req, res) => {
    try {
        const standardMonthlyHours = Number(req.body?.standardMonthlyHours);
        if (!Number.isFinite(standardMonthlyHours) || standardMonthlyHours < 1 || standardMonthlyHours > 744) {
            return res.status(400).json({ error: 'يجب أن تكون ساعات العمل الشهرية بين 1 و744 ساعة' });
        }
        const setting = await prisma_1.prisma.hrSetting.upsert({
            where: { id: 1 },
            create: { id: 1, standardMonthlyHours },
            update: { standardMonthlyHours },
        });
        return res.json(setting);
    }
    catch (err) {
        return res.status(400).json({ error: err.message });
    }
});
// --- Attendance ---
router.get('/attendance', async (req, res) => {
    try {
        const { employeeId, date } = req.query;
        const whereClause = {};
        if (employeeId)
            whereClause.employeeId = String(employeeId);
        if (date) {
            const parsed = new Date(String(date));
            if (Number.isNaN(parsed.getTime()))
                return res.status(400).json({ error: 'تاريخ الحضور غير صالح' });
            const parts = cairoParts(parsed);
            whereClause.date = { gte: cairoMidnightUtc(parts.year, parts.month, parts.day), lt: cairoMidnightUtc(parts.year, parts.month, parts.day + 1) };
        }
        const attendances = await prisma_1.prisma.attendance.findMany({
            where: whereClause,
            include: { employee: { include: { job: true } } },
            orderBy: { date: 'desc' },
        });
        res.json(attendances);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.post('/attendance/check-in', async (req, res) => {
    try {
        const employeeId = typeof req.body?.employeeId === 'string' ? req.body.employeeId.trim() : '';
        if (!employeeId)
            return res.status(400).json({ error: 'يجب اختيار موظف صالح' });
        const faceImage = typeof req.body?.faceImage === 'string' ? req.body.faceImage : '';
        if (req.body?.faceImage != null && typeof req.body.faceImage !== 'string') {
            return res.status(400).json({ error: 'صورة الوردية غير صالحة' });
        }
        if (faceImage && !faceImage.startsWith('data:image/')) {
            return res.status(400).json({ error: 'صيغة صورة الوردية غير صالحة' });
        }
        if (faceImage.length > 6_000_000) {
            return res.status(400).json({ error: 'صورة الوردية كبيرة جدًا' });
        }
        const employeeRecord = await prisma_1.prisma.employee.findFirst({
            where: { id: employeeId, active: true },
            select: { id: true, name: true },
        });
        if (!employeeRecord)
            return res.status(404).json({ error: 'الموظف غير موجود أو غير نشط' });
        const employee = await prisma_1.prisma.employee.findFirst({ where: { id: employeeId, active: true }, select: { id: true } });
        if (!employee)
            return res.status(404).json({ error: 'الموظف غير موجود أو غير نشط' });
        const now = new Date();
        const { year, month, day } = cairoParts(now);
        const dayStart = cairoMidnightUtc(year, month, day);
        const dayEnd = cairoMidnightUtc(year, month, day + 1);
        const openShift = await prisma_1.prisma.attendance.findFirst({ where: { employeeId, checkIn: { not: null }, checkOut: null } });
        if (openShift)
            return res.status(409).json({ error: 'لدى الموظف وردية مفتوحة؛ سجّل الانصراف أولاً' });
        const existingToday = await prisma_1.prisma.attendance.findFirst({
            where: { employeeId, date: { gte: dayStart, lt: dayEnd } },
        });
        if (existingToday)
            return res.status(409).json({ error: 'تم تسجيل حضور هذا الموظف بالفعل اليوم' });
        const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';
        const checkInPhotoUrl = faceImage
            ? saveAttendanceFaceImage(employeeId, 'check-in', faceImage)
            : null;
        const record = await prisma_1.prisma.attendance.create({
            data: {
                employeeId,
                date: now,
                checkIn: now,
                checkInPhotoUrl,
                checkInDevice: typeof req.body?.deviceName === 'string' ? req.body.deviceName.trim().slice(0, 200) : null,
                status: 'PRESENT',
                notes: notes || null,
            },
            include: { employee: true },
        });
        return res.status(201).json(record);
    }
    catch (err) {
        if (isUniqueConstraintError(err))
            return res.status(409).json({ error: 'لدى الموظف وردية مفتوحة بالفعل' });
        return res.status(400).json({ error: err.message });
    }
});
router.post('/attendance/check-out', async (req, res) => {
    try {
        const attendanceId = typeof req.body?.attendanceId === 'string' ? req.body.attendanceId.trim() : '';
        if (!attendanceId)
            return res.status(400).json({ error: 'معرّف سجل الحضور مطلوب' });
        const faceImage = typeof req.body?.faceImage === 'string' ? req.body.faceImage : '';
        if (!faceImage || !faceImage.startsWith('data:image/')) {
            return res.status(400).json({ error: 'يجب فتح الكاميرا والتقاط صورة الوجه لإنهاء الوردية' });
        }
        const record = await prisma_1.prisma.attendance.findUnique({ where: { id: attendanceId } });
        if (!record || !record.checkIn)
            return res.status(404).json({ error: 'سجل الحضور غير موجود' });
        if (record.checkOut)
            return res.status(409).json({ error: 'تم تسجيل الانصراف لهذا السجل بالفعل' });
        const now = new Date();
        const workMinutes = Math.floor((now.getTime() - record.checkIn.getTime()) / 60_000);
        if (workMinutes <= 0)
            return res.status(400).json({ error: 'وقت الانصراف يجب أن يكون بعد وقت الحضور بدقيقة واحدة على الأقل' });
        const checkOutPhotoUrl = saveAttendanceFaceImage(record.employeeId, 'check-out', faceImage);
        const result = await prisma_1.prisma.attendance.updateMany({
            where: { id: attendanceId, checkOut: null, checkIn: { lte: now } },
            data: {
                checkOut: now,
                workMinutes,
                workHours: workMinutes / 60,
                checkOutPhotoUrl,
                checkOutDevice: typeof req.body?.deviceName === 'string' ? req.body.deviceName.trim().slice(0, 200) : null,
            },
        });
        if (!result.count)
            return res.status(409).json({ error: 'تم إغلاق الوردية بالفعل أو أن سجل الحضور غير صالح' });
        return res.json(await prisma_1.prisma.attendance.findUnique({ where: { id: attendanceId } }));
    }
    catch (err) {
        return res.status(400).json({ error: err.message });
    }
});
// --- Technician Commissions ---
router.get('/commissions', async (req, res) => {
    try {
        const { employeeId, status } = req.query;
        const whereClause = {};
        if (employeeId)
            whereClause.employeeId = String(employeeId);
        if (status)
            whereClause.status = String(status);
        const commissions = await prisma_1.prisma.commission.findMany({
            where: whereClause,
            include: {
                employee: { include: { job: true } },
                repairOrder: { include: { vehicle: true, customer: true } },
            },
            orderBy: { createdAt: 'desc' },
        });
        res.json(commissions);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.put('/commissions/:id', async (req, res) => {
    const calculatedOn = Number(req.body?.calculatedOn);
    const rate = Number(req.body?.rate);
    const amount = Number(req.body?.amount);
    if (![calculatedOn, rate, amount].every(Number.isFinite)
        || calculatedOn < 0 || rate < 0 || rate > 100 || amount < 0) {
        return res.status(400).json({ error: 'قيمة المصنعية أو نسبة العمولة أو مبلغها غير صالح' });
    }
    const roundedCalculatedOn = roundMoney(calculatedOn);
    const roundedRate = Math.round((rate + Number.EPSILON) * 100) / 100;
    const roundedAmount = roundMoney(amount);
    try {
        const updatedCommission = await prisma_1.prisma.$transaction(async (transaction) => {
            const commission = await transaction.commission.findUnique({ where: { id: req.params.id } });
            if (!commission)
                throw Object.assign(new Error('العمولة غير موجودة'), { statusCode: 404 });
            if (commission.status !== 'PENDING') {
                throw Object.assign(new Error('لا يمكن تعديل عمولة تم صرفها'), { statusCode: 409 });
            }
            const { year, month } = cairoParts(commission.createdAt);
            const [paidPayroll, draftPayroll] = await Promise.all([
                transaction.payroll.findFirst({
                    where: { employeeId: commission.employeeId, year, month, status: 'PAID' },
                    select: { id: true },
                }),
                transaction.payroll.findFirst({
                    where: { employeeId: commission.employeeId, year, month, status: 'DRAFT' },
                }),
            ]);
            if (paidPayroll) {
                throw Object.assign(new Error('لا يمكن تعديل العمولة بعد صرف مسير الرواتب المرتبط بها'), { statusCode: 409 });
            }
            const updated = await transaction.commission.updateMany({
                where: { id: commission.id, status: 'PENDING', amount: commission.amount },
                data: { calculatedOn: roundedCalculatedOn, rate: roundedRate, amount: roundedAmount },
            });
            if (updated.count !== 1) {
                throw Object.assign(new Error('تغيرت بيانات العمولة؛ حدّث الصفحة ثم حاول مجددًا'), { statusCode: 409 });
            }
            if (draftPayroll) {
                const { start, end } = monthRangeUtc(year, month);
                const pendingCommissions = await transaction.commission.aggregate({
                    where: {
                        employeeId: commission.employeeId,
                        status: 'PENDING',
                        createdAt: { gte: start, lt: end },
                    },
                    _sum: { amount: true },
                });
                const nextCommissions = roundMoney(pendingCommissions._sum.amount || 0);
                const nextNetSalary = roundMoney(draftPayroll.netSalary + nextCommissions - draftPayroll.commissions);
                const payrollUpdated = await transaction.payroll.updateMany({
                    where: {
                        id: draftPayroll.id,
                        status: 'DRAFT',
                        commissions: draftPayroll.commissions,
                        netSalary: draftPayroll.netSalary,
                    },
                    data: { commissions: nextCommissions, netSalary: nextNetSalary },
                });
                if (payrollUpdated.count !== 1) {
                    throw Object.assign(new Error('تغير مسير الرواتب أثناء تعديل العمولة؛ أعد المحاولة'), { statusCode: 409 });
                }
            }
            return transaction.commission.findUniqueOrThrow({
                where: { id: commission.id },
                include: {
                    employee: { include: { job: true } },
                    repairOrder: { include: { vehicle: true, customer: true } },
                },
            });
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'UPDATE_COMMISSION',
            entity: 'Commission',
            entityId: updatedCommission.id,
            details: `تعديل عمولة ${updatedCommission.employee.name}: مصنعية ${roundedCalculatedOn} ج.م، نسبة ${roundedRate}%، مبلغ ${roundedAmount} ج.م`,
            ipAddress: req.ip,
        });
        return res.json(updatedCommission);
    }
    catch (error) {
        if (typeof error?.statusCode === 'number')
            return res.status(error.statusCode).json({ error: error.message });
        console.error('Commission update failed:', error);
        return res.status(500).json({ error: 'تعذر تعديل العمولة' });
    }
});
// --- Payroll Management ---
router.get('/payroll/employees', async (_req, res) => {
    try {
        const employees = await prisma_1.prisma.employee.findMany({
            where: { active: true },
            select: { id: true, name: true, job: { select: { name: true } } },
            orderBy: { name: 'asc' },
        });
        res.json(employees);
    }
    catch (error) {
        console.error('Failed to load payroll employees:', error);
        res.status(500).json({ error: 'تعذر تحميل قائمة الموظفين' });
    }
});
router.get('/salary-adjustments', async (req, res) => {
    const month = Number(req.query.month);
    const year = Number(req.query.year);
    if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2000 || year > 9999) {
        return res.status(400).json({ error: 'الشهر أو السنة غير صالحين' });
    }
    try {
        const adjustments = await prisma_1.prisma.salaryAdjustment.findMany({
            where: { month, year },
            include: {
                employee: { select: { id: true, name: true } },
                payroll: { select: { id: true, status: true } },
            },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        });
        res.json(adjustments);
    }
    catch (error) {
        console.error('Failed to load salary adjustments:', error);
        res.status(500).json({ error: 'تعذر تحميل استحقاقات وخصومات الرواتب' });
    }
});
router.post('/salary-adjustments', async (req, res) => {
    const employeeId = typeof req.body?.employeeId === 'string' ? req.body.employeeId.trim() : '';
    const month = Number(req.body?.month);
    const year = Number(req.body?.year);
    const type = req.body?.type;
    const amount = Number(req.body?.amount);
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    if (!employeeId
        || !Number.isInteger(month) || month < 1 || month > 12
        || !Number.isInteger(year) || year < 2000 || year > 9999
        || !['BONUS', 'DEDUCTION'].includes(type)
        || !Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000
        || Math.round(amount * 100) / 100 !== amount
        || !reason || reason.length > 300) {
        return res.status(400).json({ error: 'بيانات الاستحقاق أو الخصم غير صالحة' });
    }
    try {
        const adjustment = await prisma_1.prisma.$transaction(async (transaction) => {
            const employee = await transaction.employee.findFirst({
                where: { id: employeeId, active: true },
                select: { id: true },
            });
            if (!employee)
                throw new Error('الموظف غير موجود أو غير نشط');
            const existingPayroll = await transaction.payroll.findUnique({
                where: { employeeId_year_month: { employeeId, year, month } },
                select: {
                    id: true,
                    status: true,
                    basicSalary: true,
                    commissions: true,
                    allowances: true,
                    deductions: true,
                    advances: true,
                    netSalary: true,
                },
            });
            if (existingPayroll && existingPayroll.status !== 'DRAFT') {
                throw new Error('لا يمكن تعديل مسير تم صرفه');
            }
            if (existingPayroll) {
                const totals = (0, payrollCalculations_1.calculatePayrollWithAdjustment)(existingPayroll, type, amount);
                const updatedPayroll = await transaction.payroll.updateMany({
                    where: {
                        id: existingPayroll.id,
                        status: 'DRAFT',
                        allowances: existingPayroll.allowances,
                        deductions: existingPayroll.deductions,
                        netSalary: existingPayroll.netSalary,
                    },
                    data: {
                        allowances: totals.bonuses,
                        deductions: totals.deductions,
                        netSalary: totals.netSalary,
                    },
                });
                if (updatedPayroll.count !== 1) {
                    throw new Error('تغير مسير الموظف أثناء حفظ التعديل؛ أعد المحاولة');
                }
            }
            return transaction.salaryAdjustment.create({
                data: {
                    employeeId,
                    payrollId: existingPayroll?.id,
                    month,
                    year,
                    type,
                    amount: Math.round(amount * 100) / 100,
                    reason,
                    createdById: req.user?.id,
                },
                include: {
                    employee: { select: { id: true, name: true } },
                    payroll: { select: { id: true, status: true, netSalary: true } },
                },
            });
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'CREATE',
            entity: 'SalaryAdjustment',
            entityId: adjustment.id,
            details: `${adjustment.payrollId ? 'تطبيق' : 'تسجيل'} ${type === 'BONUS' ? 'مكافأة' : 'خصم'} للموظف ${adjustment.employee.name} بمبلغ ${adjustment.amount} ج.م لشهر ${month}/${year}`,
            ipAddress: req.ip,
        });
        res.status(201).json(adjustment);
    }
    catch (error) {
        const message = error instanceof Error ? error.message : 'تعذر تسجيل الاستحقاق أو الخصم';
        res.status(message.includes('الموظف غير موجود') ? 404 : 400).json({ error: message });
    }
});
router.delete('/salary-adjustments/:id', async (req, res) => {
    try {
        const adjustment = await prisma_1.prisma.salaryAdjustment.findUnique({ where: { id: req.params.id } });
        if (!adjustment)
            return res.status(404).json({ error: 'الاستحقاق أو الخصم غير موجود' });
        if (adjustment.payrollId) {
            return res.status(409).json({ error: 'لا يمكن حذف تعديل أُدرج في مسير رواتب' });
        }
        const deleted = await prisma_1.prisma.salaryAdjustment.deleteMany({
            where: { id: adjustment.id, payrollId: null },
        });
        if (deleted.count !== 1)
            return res.status(409).json({ error: 'تغيرت حالة التعديل؛ أعد تحميل القائمة' });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'DELETE',
            entity: 'SalaryAdjustment',
            entityId: adjustment.id,
            details: `حذف ${adjustment.type === 'BONUS' ? 'مكافأة' : 'خصم'} بقيمة ${adjustment.amount} ج.م قبل توليد المسير`,
            ipAddress: req.ip,
        });
        res.json({ success: true });
    }
    catch (error) {
        console.error('Failed to delete salary adjustment:', error);
        res.status(500).json({ error: 'تعذر حذف الاستحقاق أو الخصم' });
    }
});
router.get('/advances', async (req, res) => {
    try {
        const employeeId = typeof req.query.employeeId === 'string' ? req.query.employeeId : undefined;
        const status = typeof req.query.status === 'string' ? req.query.status : undefined;
        if (status && !['ACTIVE', 'SETTLED'].includes(status)) {
            return res.status(400).json({ error: 'حالة السلفة غير صالحة' });
        }
        const advances = await prisma_1.prisma.employeeAdvance.findMany({
            where: { ...(employeeId ? { employeeId } : {}), ...(status ? { status } : {}) },
            include: {
                employee: { select: { id: true, name: true, code: true } },
                cashTransaction: { include: { cashbox: { select: { id: true, name: true } } } },
                repayments: {
                    include: { payroll: { select: { month: true, year: true, status: true } } },
                    orderBy: { createdAt: 'desc' },
                },
            },
            orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        });
        return res.json(advances);
    }
    catch (error) {
        console.error('Failed to load employee advances:', error);
        return res.status(500).json({ error: 'تعذر تحميل سلف الموظفين' });
    }
});
router.post('/advances', async (req, res) => {
    const employeeId = typeof req.body?.employeeId === 'string' ? req.body.employeeId.trim() : '';
    const amount = Number(req.body?.amount);
    const installmentAmount = Number(req.body?.installmentAmount);
    const paymentMethod = req.body?.paymentMethod;
    const cashboxId = typeof req.body?.cashboxId === 'string' ? req.body.cashboxId.trim() : '';
    const bankId = typeof req.body?.bankId === 'string' ? req.body.bankId.trim() : '';
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';
    if (!employeeId
        || !Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000
        || roundMoney(amount) !== amount
        || !Number.isFinite(installmentAmount) || installmentAmount <= 0 || installmentAmount > amount
        || roundMoney(installmentAmount) !== installmentAmount
        || !['CASH', 'BANK'].includes(paymentMethod)
        || (paymentMethod === 'CASH' && !cashboxId)
        || (paymentMethod === 'BANK' && !bankId)
        || notes.length > 300) {
        return res.status(400).json({ error: 'بيانات السلفة أو طريقة الصرف غير صالحة' });
    }
    const requiredFinancialPermission = paymentMethod === 'CASH' ? 'manage_cashbox' : 'manage_banks';
    if (!hasFinancialPermission(req, requiredFinancialPermission)) {
        return res.status(403).json({ error: 'تحتاج إلى صلاحية إدارة الخزينة أو البنوك لصرف السلفة' });
    }
    try {
        const advance = await prisma_1.prisma.$transaction(async (transaction) => {
            const employee = await transaction.employee.findFirst({
                where: { id: employeeId, active: true },
                select: { id: true, name: true },
            });
            if (!employee)
                throw new Error('الموظف غير موجود أو غير نشط');
            const sourceAccount = paymentMethod === 'CASH' ? '1000' : '1020';
            let cashbox = null;
            let bank = null;
            if (paymentMethod === 'CASH') {
                cashbox = await transaction.cashbox.findFirst({
                    where: { id: cashboxId, active: true },
                    select: { id: true, name: true, balance: true },
                });
                if (!cashbox)
                    throw new Error('الخزينة غير موجودة أو غير نشطة');
                if (cashbox.balance < amount)
                    throw new Error('رصيد الخزينة لا يكفي لصرف السلفة');
            }
            else {
                bank = await transaction.bank.findFirst({
                    where: { id: bankId, active: true },
                    select: { id: true, bankName: true, currentBalance: true },
                });
                if (!bank)
                    throw new Error('الحساب البنكي غير موجود أو غير نشط');
                if (bank.currentBalance < amount)
                    throw new Error('رصيد البنك لا يكفي لصرف السلفة');
            }
            const created = await transaction.employeeAdvance.create({
                data: {
                    employeeId,
                    totalAmount: amount,
                    remainingAmount: amount,
                    installmentAmount,
                    notes: notes || null,
                    createdById: req.user?.id,
                },
            });
            if (cashbox) {
                const updatedCashbox = await transaction.cashbox.updateMany({
                    where: { id: cashbox.id, active: true, balance: { gte: amount } },
                    data: { balance: { decrement: amount } },
                });
                if (updatedCashbox.count !== 1)
                    throw new Error('تغير رصيد الخزينة أثناء تسجيل السلفة؛ أعد المحاولة');
                const cashTransaction = await transaction.cashTransaction.create({
                    data: {
                        cashboxId: cashbox.id,
                        type: 'PAYMENT',
                        amount,
                        referenceType: 'EMPLOYEE_ADVANCE',
                        referenceId: created.id,
                        partyType: 'EMPLOYEE',
                        partyName: employee.name,
                        description: `صرف سلفة للموظف ${employee.name}`,
                        createdById: req.user?.id,
                    },
                });
                await transaction.employeeAdvance.update({
                    where: { id: created.id },
                    data: { cashTransactionId: cashTransaction.id },
                });
            }
            else if (bank) {
                const updatedBank = await transaction.bank.updateMany({
                    where: { id: bank.id, active: true, currentBalance: { gte: amount } },
                    data: { currentBalance: { decrement: amount } },
                });
                if (updatedBank.count !== 1)
                    throw new Error('تغير رصيد البنك أثناء تسجيل السلفة؛ أعد المحاولة');
                await transaction.bankTransaction.create({
                    data: {
                        bankId: bank.id,
                        type: 'WITHDRAWAL',
                        amount,
                        referenceNumber: `EMP-ADV-${created.id}`,
                        description: `صرف سلفة للموظف ${employee.name}`,
                        createdById: req.user?.id,
                    },
                });
            }
            await (0, accounting_1.postJournalEntry)(transaction, {
                journalCode: paymentMethod === 'CASH' ? 'CSH' : 'BNK',
                memo: `صرف سلفة للموظف ${employee.name}`,
                referenceType: 'EmployeeAdvance',
                referenceId: created.id,
                createdById: req.user?.id,
                lines: [
                    { accountCode: '1260', debit: amount, label: 'سلف الموظفين', partnerType: 'EMPLOYEE', partnerId: employeeId },
                    { accountCode: sourceAccount, credit: amount, label: paymentMethod === 'CASH' ? 'صرف من الخزينة' : 'صرف من البنك' },
                ],
            });
            return transaction.employeeAdvance.findUniqueOrThrow({
                where: { id: created.id },
                include: {
                    employee: { select: { id: true, name: true, code: true } },
                    cashTransaction: { include: { cashbox: { select: { id: true, name: true } } } },
                    repayments: true,
                },
            });
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'CREATE',
            entity: 'EmployeeAdvance',
            entityId: advance.id,
            details: `صرف سلفة للموظف ${advance.employee.name} بمبلغ ${amount} ج.م وقسط شهري ${installmentAmount} ج.م`,
            ipAddress: req.ip,
        });
        return res.status(201).json(advance);
    }
    catch (error) {
        const message = error instanceof Error ? error.message : 'تعذر صرف السلفة';
        return res.status(message.includes('الموظف غير موجود') ? 404 : 400).json({ error: message });
    }
});
router.post('/advances/:id/repay', async (req, res) => {
    const amount = Number(req.body?.amount);
    const paymentMethod = req.body?.paymentMethod;
    const cashboxId = typeof req.body?.cashboxId === 'string' ? req.body.cashboxId.trim() : '';
    const bankId = typeof req.body?.bankId === 'string' ? req.body.bankId.trim() : '';
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000
        || roundMoney(amount) !== amount
        || !['CASH', 'BANK'].includes(paymentMethod)
        || (paymentMethod === 'CASH' && !cashboxId)
        || (paymentMethod === 'BANK' && !bankId)
        || notes.length > 300) {
        return res.status(400).json({ error: 'بيانات سداد السلفة غير صالحة' });
    }
    const requiredFinancialPermission = paymentMethod === 'CASH' ? 'manage_cashbox' : 'manage_banks';
    if (!hasFinancialPermission(req, requiredFinancialPermission)) {
        return res.status(403).json({ error: 'تحتاج إلى صلاحية إدارة الخزينة أو البنوك لاستلام السداد' });
    }
    try {
        const repayment = await prisma_1.prisma.$transaction(async (transaction) => {
            const advance = await transaction.employeeAdvance.findUnique({
                where: { id: req.params.id },
                include: { employee: { select: { id: true, name: true } } },
            });
            if (!advance)
                throw new Error('السلفة غير موجودة');
            if (advance.status !== 'ACTIVE' || amount > advance.remainingAmount) {
                throw new Error('مبلغ السداد يتجاوز الرصيد المتبقي أو أن السلفة مسددة');
            }
            const sourceAccount = paymentMethod === 'CASH' ? '1000' : '1020';
            let cashbox = null;
            let bank = null;
            if (paymentMethod === 'CASH') {
                cashbox = await transaction.cashbox.findFirst({
                    where: { id: cashboxId, active: true },
                    select: { id: true, name: true },
                });
                if (!cashbox)
                    throw new Error('الخزينة غير موجودة أو غير نشطة');
            }
            else {
                bank = await transaction.bank.findFirst({
                    where: { id: bankId, active: true },
                    select: { id: true, bankName: true },
                });
                if (!bank)
                    throw new Error('الحساب البنكي غير موجود أو غير نشط');
            }
            const updatedAdvanceBalance = roundMoney(advance.remainingAmount - amount);
            const updated = await transaction.employeeAdvance.updateMany({
                where: { id: advance.id, status: 'ACTIVE', remainingAmount: advance.remainingAmount },
                data: {
                    remainingAmount: updatedAdvanceBalance,
                    status: updatedAdvanceBalance === 0 ? 'SETTLED' : 'ACTIVE',
                },
            });
            if (updated.count !== 1)
                throw new Error('تغير رصيد السلفة أثناء السداد؛ أعد المحاولة');
            const createdRepayment = await transaction.employeeAdvanceRepayment.create({
                data: {
                    advanceId: advance.id,
                    amount,
                    method: paymentMethod,
                    notes: notes || null,
                    createdById: req.user?.id,
                },
            });
            if (cashbox) {
                await transaction.cashbox.update({
                    where: { id: cashbox.id },
                    data: { balance: { increment: amount } },
                });
                const cashTransaction = await transaction.cashTransaction.create({
                    data: {
                        cashboxId: cashbox.id,
                        type: 'RECEIPT',
                        amount,
                        referenceType: 'EMPLOYEE_ADVANCE_REPAYMENT',
                        referenceId: createdRepayment.id,
                        partyType: 'EMPLOYEE',
                        partyName: advance.employee.name,
                        description: `سداد سلفة من الموظف ${advance.employee.name}`,
                        createdById: req.user?.id,
                    },
                });
                await transaction.employeeAdvanceRepayment.update({
                    where: { id: createdRepayment.id },
                    data: { cashTransactionId: cashTransaction.id },
                });
            }
            else if (bank) {
                await transaction.bank.update({
                    where: { id: bank.id },
                    data: { currentBalance: { increment: amount } },
                });
                await transaction.bankTransaction.create({
                    data: {
                        bankId: bank.id,
                        type: 'DEPOSIT',
                        amount,
                        referenceNumber: `EMP-REPAY-${createdRepayment.id}`,
                        description: `سداد سلفة من الموظف ${advance.employee.name}`,
                        createdById: req.user?.id,
                    },
                });
            }
            await (0, accounting_1.postJournalEntry)(transaction, {
                journalCode: paymentMethod === 'CASH' ? 'CSH' : 'BNK',
                memo: `تحصيل سداد سلفة من الموظف ${advance.employee.name}`,
                referenceType: 'EmployeeAdvanceRepayment',
                referenceId: createdRepayment.id,
                createdById: req.user?.id,
                lines: [
                    { accountCode: sourceAccount, debit: amount, label: paymentMethod === 'CASH' ? 'تحصيل بالخزينة' : 'تحصيل بالبنك' },
                    { accountCode: '1260', credit: amount, label: 'تخفيض رصيد سلف الموظفين', partnerType: 'EMPLOYEE', partnerId: advance.employeeId },
                ],
            });
            return transaction.employeeAdvanceRepayment.findUniqueOrThrow({
                where: { id: createdRepayment.id },
                include: { advance: { include: { employee: { select: { id: true, name: true } } } } },
            });
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'CREATE',
            entity: 'EmployeeAdvanceRepayment',
            entityId: repayment.id,
            details: `تحصيل ${amount} ج.م من سلفة الموظف ${repayment.advance.employee.name}`,
            ipAddress: req.ip,
        });
        return res.status(201).json(repayment);
    }
    catch (error) {
        const message = error instanceof Error ? error.message : 'تعذر تسجيل سداد السلفة';
        const status = message.includes('غير موجودة') ? 404 : message.includes('يتجاوز') || message.includes('مسددة') ? 409 : 400;
        return res.status(status).json({ error: message });
    }
});
router.get('/custody', async (_req, res) => {
    try {
        const records = await prisma_1.prisma.employeeCustody.findMany({
            include: {
                employee: { select: { id: true, name: true, code: true } },
                movements: { orderBy: { createdAt: 'desc' } },
            },
            orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        });
        return res.json(records);
    }
    catch (error) {
        console.error('Failed to load employee custody:', error);
        return res.status(500).json({ error: 'تعذر تحميل عهد الأدوات' });
    }
});
router.post('/custody', async (req, res) => {
    const employeeId = typeof req.body?.employeeId === 'string' ? req.body.employeeId.trim() : '';
    const itemName = typeof req.body?.itemName === 'string' ? req.body.itemName.trim() : '';
    const serialNumber = typeof req.body?.serialNumber === 'string' ? req.body.serialNumber.trim() : '';
    const quantity = Number(req.body?.quantity);
    const conditionAtIssue = typeof req.body?.condition === 'string' ? req.body.condition.trim() : '';
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';
    if (!employeeId || !itemName || itemName.length > 150
        || serialNumber.length > 100
        || !Number.isInteger(quantity) || quantity < 1 || quantity > 100_000
        || !conditionAtIssue || conditionAtIssue.length > 200
        || notes.length > 300) {
        return res.status(400).json({ error: 'بيانات عهدة الأداة غير صالحة' });
    }
    try {
        const custody = await prisma_1.prisma.$transaction(async (transaction) => {
            const employee = await transaction.employee.findFirst({
                where: { id: employeeId, active: true },
                select: { id: true },
            });
            if (!employee)
                throw new Error('الموظف غير موجود أو غير نشط');
            return transaction.employeeCustody.create({
                data: {
                    employeeId,
                    itemName,
                    serialNumber: serialNumber || null,
                    quantity,
                    conditionAtIssue,
                    notes: notes || null,
                    issuedById: req.user?.id,
                    movements: {
                        create: {
                            type: 'ISSUE',
                            quantity,
                            condition: conditionAtIssue,
                            notes: notes || null,
                            createdById: req.user?.id,
                        },
                    },
                },
                include: {
                    employee: { select: { id: true, name: true, code: true } },
                    movements: true,
                },
            });
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'CREATE',
            entity: 'EmployeeCustody',
            entityId: custody.id,
            details: `تسليم ${quantity} من ${itemName} إلى الموظف ${custody.employee.name}`,
            ipAddress: req.ip,
        });
        return res.status(201).json(custody);
    }
    catch (error) {
        const message = error instanceof Error ? error.message : 'تعذر تسجيل عهدة الأداة';
        return res.status(message.includes('الموظف غير موجود') ? 404 : 400).json({ error: message });
    }
});
router.post('/custody/:id/return', async (req, res) => {
    const quantity = Number(req.body?.quantity);
    const condition = typeof req.body?.condition === 'string' ? req.body.condition.trim() : '';
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100_000
        || condition.length > 200 || notes.length > 300) {
        return res.status(400).json({ error: 'بيانات إرجاع العهدة غير صالحة' });
    }
    try {
        const custody = await prisma_1.prisma.$transaction(async (transaction) => {
            const current = await transaction.employeeCustody.findUnique({
                where: { id: req.params.id },
                select: { id: true, quantity: true, returnedQuantity: true, status: true, itemName: true, employee: { select: { id: true, name: true } } },
            });
            if (!current)
                throw new Error('عهدة الأداة غير موجودة');
            const outstanding = current.quantity - current.returnedQuantity;
            if (current.status !== 'OPEN' || quantity > outstanding) {
                throw new Error('كمية الإرجاع تتجاوز العهدة المتبقية أو أن العهدة مغلقة');
            }
            const returnedQuantity = current.returnedQuantity + quantity;
            const updated = await transaction.employeeCustody.updateMany({
                where: { id: current.id, status: 'OPEN', returnedQuantity: current.returnedQuantity },
                data: {
                    returnedQuantity,
                    status: returnedQuantity === current.quantity ? 'RETURNED' : 'OPEN',
                },
            });
            if (updated.count !== 1)
                throw new Error('تغيرت حالة العهدة أثناء الإرجاع؛ أعد المحاولة');
            await transaction.employeeCustodyMovement.create({
                data: {
                    custodyId: current.id,
                    type: 'RETURN',
                    quantity,
                    condition: condition || null,
                    notes: notes || null,
                    createdById: req.user?.id,
                },
            });
            return transaction.employeeCustody.findUniqueOrThrow({
                where: { id: current.id },
                include: {
                    employee: { select: { id: true, name: true, code: true } },
                    movements: { orderBy: { createdAt: 'desc' } },
                },
            });
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'UPDATE',
            entity: 'EmployeeCustody',
            entityId: custody.id,
            details: `إرجاع ${quantity} من ${custody.itemName} من الموظف ${custody.employee.name}`,
            ipAddress: req.ip,
        });
        return res.json(custody);
    }
    catch (error) {
        const message = error instanceof Error ? error.message : 'تعذر تسجيل إرجاع العهدة';
        const status = message.includes('غير موجودة') ? 404 : message.includes('تتجاوز') || message.includes('مغلقة') ? 409 : 400;
        return res.status(status).json({ error: message });
    }
});
router.get('/payroll', async (req, res) => {
    try {
        const { month, year } = req.query;
        const whereClause = {};
        if (month)
            whereClause.month = parseInt(String(month), 10);
        if (year)
            whereClause.year = parseInt(String(year), 10);
        const payrolls = await prisma_1.prisma.payroll.findMany({
            where: whereClause,
            include: { employee: { include: { job: true } } },
            orderBy: { createdAt: 'desc' },
        });
        res.json(payrolls);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.post('/payroll/:id/pay', async (req, res) => {
    const paymentMethod = req.body?.paymentMethod;
    const cashboxId = typeof req.body?.cashboxId === 'string' ? req.body.cashboxId.trim() : '';
    const bankId = typeof req.body?.bankId === 'string' ? req.body.bankId.trim() : '';
    if (!['CASH', 'BANK'].includes(paymentMethod)
        || (paymentMethod === 'CASH' && !cashboxId)
        || (paymentMethod === 'BANK' && !bankId)) {
        return res.status(400).json({ error: 'اختر طريقة الصرف والحساب المطلوب' });
    }
    const requiredPermission = paymentMethod === 'CASH' ? 'manage_cashbox' : 'manage_banks';
    if (!hasFinancialPermission(req, requiredPermission)) {
        return res.status(403).json({ error: 'لا تملك صلاحية الصرف من هذا الحساب المالي' });
    }
    try {
        const paidPayroll = await prisma_1.prisma.$transaction(async (transaction) => {
            const payroll = await transaction.payroll.findUnique({
                where: { id: req.params.id },
                include: { employee: { select: { id: true, name: true } } },
            });
            if (!payroll)
                throw new Error('مسير الرواتب غير موجود');
            if (payroll.status !== 'DRAFT')
                throw new Error('تم صرف هذا المسير من قبل');
            const amount = roundMoney(payroll.netSalary);
            if (!Number.isFinite(amount) || amount <= 0)
                throw new Error('صافي المسير غير صالح للصرف');
            const sourceAccount = paymentMethod === 'CASH' ? '1000' : '1020';
            if (paymentMethod === 'CASH') {
                const cashbox = await transaction.cashbox.findFirst({
                    where: { id: cashboxId, active: true },
                    select: { id: true, balance: true },
                });
                if (!cashbox)
                    throw new Error('الخزينة غير موجودة أو غير نشطة');
                const updatedCashbox = await transaction.cashbox.updateMany({
                    where: { id: cashbox.id, active: true, balance: { gte: amount } },
                    data: { balance: { decrement: amount } },
                });
                if (updatedCashbox.count !== 1)
                    throw new Error('رصيد الخزينة لا يكفي أو تغير أثناء الصرف');
                await transaction.cashTransaction.create({
                    data: {
                        cashboxId: cashbox.id,
                        type: 'PAYMENT',
                        amount,
                        referenceType: 'PAYROLL',
                        referenceId: payroll.id,
                        partyType: 'EMPLOYEE',
                        partyName: payroll.employee.name,
                        description: `صرف مسير راتب ${payroll.month}/${payroll.year} للموظف ${payroll.employee.name}`,
                        createdById: req.user?.id,
                    },
                });
            }
            else {
                const bank = await transaction.bank.findFirst({
                    where: { id: bankId, active: true },
                    select: { id: true, currentBalance: true },
                });
                if (!bank)
                    throw new Error('الحساب البنكي غير موجود أو غير نشط');
                const updatedBank = await transaction.bank.updateMany({
                    where: { id: bank.id, active: true, currentBalance: { gte: amount } },
                    data: { currentBalance: { decrement: amount } },
                });
                if (updatedBank.count !== 1)
                    throw new Error('رصيد البنك لا يكفي أو تغير أثناء الصرف');
                await transaction.bankTransaction.create({
                    data: {
                        bankId: bank.id,
                        type: 'WITHDRAWAL',
                        amount,
                        referenceNumber: `PAYROLL-${payroll.year}-${payroll.month}-${payroll.id}`,
                        description: `صرف مسير راتب ${payroll.month}/${payroll.year} للموظف ${payroll.employee.name}`,
                        createdById: req.user?.id,
                    },
                });
            }
            const updatedPayroll = await transaction.payroll.updateMany({
                where: { id: payroll.id, status: 'DRAFT', netSalary: payroll.netSalary },
                data: { status: 'PAID', paidAt: new Date() },
            });
            if (updatedPayroll.count !== 1)
                throw new Error('تغيرت حالة المسير أثناء الصرف؛ أعد المحاولة');
            await (0, accounting_1.postJournalEntry)(transaction, {
                journalCode: paymentMethod === 'BANK' ? 'BNK' : 'CSH',
                memo: `صرف مسير راتب ${payroll.month}/${payroll.year} للموظف ${payroll.employee.name}`,
                referenceType: 'Payroll',
                referenceId: payroll.id,
                createdById: req.user?.id,
                lines: [
                    {
                        accountCode: '6000',
                        debit: amount,
                        label: 'مصروف رواتب وأجور',
                        partnerType: 'EMPLOYEE',
                        partnerId: payroll.employee.id,
                    },
                    {
                        accountCode: sourceAccount,
                        credit: amount,
                        label: paymentMethod === 'BANK' ? 'صرف من البنك' : 'صرف من الخزينة',
                    },
                ],
            });
            return transaction.payroll.findUniqueOrThrow({
                where: { id: payroll.id },
                include: { employee: { include: { job: true } } },
            });
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'UPDATE',
            entity: 'Payroll',
            entityId: paidPayroll.id,
            details: `صرف صافي راتب ${paidPayroll.netSalary} ج.م للموظف ${paidPayroll.employee.name} من ${paymentMethod === 'BANK' ? 'البنك' : 'الخزينة'}`,
            ipAddress: req.ip,
        });
        return res.json(paidPayroll);
    }
    catch (error) {
        const message = error instanceof Error ? error.message : 'تعذر صرف مسير الرواتب';
        const status = message.includes('غير موجود') ? 404 : message.includes('صلاحية') ? 403 : 400;
        return res.status(status).json({ error: message });
    }
});
router.post('/payroll/generate', async (req, res) => {
    try {
        const month = Number(req.body?.month);
        const year = Number(req.body?.year);
        if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2000 || year > 9999) {
            return res.status(400).json({ error: 'الشهر أو السنة غير صالحين' });
        }
        const result = await generatePayrollForMonth(month, year);
        await (0, audit_1.logAudit)({
            action: 'GENERATE_PAYROLL',
            entity: 'Payroll',
            details: `توليد مسير الرواتب لشهر ${month}/${year} لعدد ${result.generated.length} موظف؛ تعذر توليد ${result.failures.length}`,
        });
        return res.status(200).json(result);
    }
    catch (err) {
        return res.status(400).json({ error: err.message });
    }
});
let payrollSchedulerStarted = false;
const startHrPayrollScheduler = () => {
    if (payrollSchedulerStarted)
        return;
    payrollSchedulerStarted = true;
    let running = false;
    let lastCheckedDate = '';
    setInterval(async () => {
        if (running)
            return;
        running = true;
        try {
            const parts = new Intl.DateTimeFormat('en-CA', {
                timeZone: CAIRO_TIME_ZONE,
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
            }).formatToParts(new Date());
            const part = (type) => parts.find((value) => value.type === type)?.value || '';
            if (part('day') !== '01')
                return;
            const dateKey = `${part('year')}-${part('month')}-${part('day')}`;
            if (lastCheckedDate === dateKey)
                return;
            const year = Number(part('year'));
            const currentMonth = Number(part('month'));
            const targetMonth = currentMonth === 1 ? 12 : currentMonth - 1;
            const targetYear = currentMonth === 1 ? year - 1 : year;
            const result = await generatePayrollForMonth(targetMonth, targetYear);
            if (result.failures.length > 0) {
                console.error('Some monthly payrolls could not be generated:', result.failures);
            }
            lastCheckedDate = dateKey;
            await (0, audit_1.logAudit)({
                action: 'GENERATE_PAYROLL',
                entity: 'Payroll',
                details: `التوليد التلقائي لمسير شهر ${targetMonth}/${targetYear} بتوقيت القاهرة؛ تم توليد ${result.generated.length} وتعذر ${result.failures.length}`,
            });
        }
        catch (error) {
            console.error('HR monthly payroll scheduler failed:', error);
        }
        finally {
            running = false;
        }
    }, 30_000);
};
exports.startHrPayrollScheduler = startHrPayrollScheduler;
(0, exports.startHrPayrollScheduler)();
exports.default = router;
