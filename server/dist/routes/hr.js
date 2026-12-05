"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.startHrPayrollScheduler = void 0;
const express_1 = require("express");
const prisma_client_1 = require("../lib/prisma-client");
const prisma_1 = require("../lib/prisma");
const audit_1 = require("../middleware/audit");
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
                const [attendance, pendingCommissions, pendingAdjustments] = await Promise.all([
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
                const totals = (0, payrollCalculations_1.calculatePayrollTotals)({
                    basicSalary: regularPay,
                    commissions,
                    bonuses: pendingAdjustments
                        .filter((adjustment) => adjustment.type === 'BONUS')
                        .reduce((sum, adjustment) => sum + adjustment.amount, 0),
                    deductions: pendingAdjustments
                        .filter((adjustment) => adjustment.type === 'DEDUCTION')
                        .reduce((sum, adjustment) => sum + adjustment.amount, 0),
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
        if (!faceImage || !faceImage.startsWith('data:image/')) {
            return res.status(400).json({ error: 'يجب فتح الكاميرا والتقاط صورة الوجه لبدء الوردية' });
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
        const checkInPhotoUrl = saveAttendanceFaceImage(employeeId, 'check-in', faceImage);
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
                select: { id: true },
            });
            if (existingPayroll)
                throw new Error('تم توليد مسير هذا الموظف للشهر؛ لا يمكن إضافة تعديل جديد');
            return transaction.salaryAdjustment.create({
                data: {
                    employeeId,
                    month,
                    year,
                    type,
                    amount: Math.round(amount * 100) / 100,
                    reason,
                    createdById: req.user?.id,
                },
                include: { employee: { select: { id: true, name: true } } },
            });
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'CREATE',
            entity: 'SalaryAdjustment',
            entityId: adjustment.id,
            details: `تسجيل ${type === 'BONUS' ? 'مكافأة' : 'خصم'} للموظف ${adjustment.employee.name} بمبلغ ${adjustment.amount} ج.م لشهر ${month}/${year}`,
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
