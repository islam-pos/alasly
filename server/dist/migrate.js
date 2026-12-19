"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const prisma_1 = require("./lib/prisma");
const egyptianLocationDefaults_1 = require("./migrations/egyptianLocationDefaults");
const ensureColumn = async (table, column, definition) => {
    const columns = await prisma_1.prisma.$queryRawUnsafe(`PRAGMA table_info("${table}")`);
    if (!columns.some((existing) => existing.name === column)) {
        await prisma_1.prisma.$executeRawUnsafe(`ALTER TABLE "${table}" ADD COLUMN "${column}" ${definition}`);
    }
};
const migrateLegacySchema = async () => {
    await prisma_1.prisma.$executeRaw `CREATE TABLE IF NOT EXISTS "NumberSequence" ("key" TEXT NOT NULL PRIMARY KEY, "lastValue" INTEGER NOT NULL DEFAULT 0)`;
    await prisma_1.prisma.$executeRaw `CREATE TABLE IF NOT EXISTS "Account" ("id" TEXT NOT NULL PRIMARY KEY, "code" TEXT NOT NULL, "nameAr" TEXT NOT NULL, "nameEn" TEXT, "type" TEXT NOT NULL, "active" BOOLEAN NOT NULL DEFAULT true, "isSystem" BOOLEAN NOT NULL DEFAULT false, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`;
    await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "Account_code_key" ON "Account"("code")`;
    await prisma_1.prisma.$executeRaw `CREATE TABLE IF NOT EXISTS "AccountingJournal" ("id" TEXT NOT NULL PRIMARY KEY, "code" TEXT NOT NULL, "nameAr" TEXT NOT NULL, "type" TEXT NOT NULL, "active" BOOLEAN NOT NULL DEFAULT true, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`;
    await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "AccountingJournal_code_key" ON "AccountingJournal"("code")`;
    await prisma_1.prisma.$executeRaw `CREATE TABLE IF NOT EXISTS "JournalEntry" ("id" TEXT NOT NULL PRIMARY KEY, "number" TEXT NOT NULL, "journalId" TEXT NOT NULL, "date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "memo" TEXT NOT NULL, "referenceType" TEXT, "referenceId" TEXT, "status" TEXT NOT NULL DEFAULT 'POSTED', "branchId" TEXT, "createdById" TEXT, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "JournalEntry_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "AccountingJournal"("id") ON DELETE RESTRICT ON UPDATE CASCADE)`;
    await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "JournalEntry_number_key" ON "JournalEntry"("number")`;
    await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "JournalEntry_referenceType_referenceId_key" ON "JournalEntry"("referenceType", "referenceId")`;
    await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "JournalEntry_date_idx" ON "JournalEntry"("date")`;
    await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "JournalEntry_branchId_date_idx" ON "JournalEntry"("branchId", "date")`;
    await prisma_1.prisma.$executeRaw `CREATE TABLE IF NOT EXISTS "JournalEntryLine" ("id" TEXT NOT NULL PRIMARY KEY, "entryId" TEXT NOT NULL, "accountId" TEXT NOT NULL, "label" TEXT, "debit" REAL NOT NULL DEFAULT 0, "credit" REAL NOT NULL DEFAULT 0, "partnerType" TEXT, "partnerId" TEXT, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "JournalEntryLine_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "JournalEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE, CONSTRAINT "JournalEntryLine_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE)`;
    await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "JournalEntryLine_accountId_createdAt_idx" ON "JournalEntryLine"("accountId", "createdAt")`;
    const defaultAccounts = [
        ['acc-1000', '1000', 'الصندوق النقدي', 'Cash on Hand', 'ASSET'],
        ['acc-1010', '1010', 'متحصلات البطاقات', 'Card Clearing', 'ASSET'],
        ['acc-1020', '1020', 'الحسابات البنكية', 'Bank Accounts', 'ASSET'],
        ['acc-1100', '1100', 'العملاء المدينون', 'Accounts Receivable', 'ASSET'],
        ['acc-1200', '1200', 'المخزون', 'Inventory', 'ASSET'],
        ['acc-1300', '1300', 'ضريبة القيمة المضافة - مدخلات', 'Input VAT', 'ASSET'],
        ['acc-2000', '2000', 'الموردون الدائنون', 'Accounts Payable', 'LIABILITY'],
        ['acc-2100', '2100', 'ضريبة القيمة المضافة - مخرجات', 'Output VAT', 'LIABILITY'],
        ['acc-2990', '2990', 'حساب تسوية مؤقت', 'Suspense', 'LIABILITY'],
        ['acc-3000', '3000', 'رأس المال والأرصدة الافتتاحية', 'Equity and Opening Balances', 'EQUITY'],
        ['acc-4000', '4000', 'إيرادات بيع قطع الغيار', 'Parts Sales', 'INCOME'],
        ['acc-4100', '4100', 'إيرادات خدمات الصيانة', 'Maintenance Revenue', 'INCOME'],
        ['acc-4900', '4900', 'إيرادات أخرى', 'Other Income', 'INCOME'],
        ['acc-5000', '5000', 'تكلفة البضاعة المباعة', 'Cost of Goods Sold', 'EXPENSE'],
        ['acc-6000', '6000', 'مصروفات تشغيلية', 'Operating Expenses', 'EXPENSE'],
    ];
    for (const [id, code, nameAr, nameEn, type] of defaultAccounts) {
        await prisma_1.prisma.$executeRaw `
      INSERT OR IGNORE INTO "Account" ("id", "code", "nameAr", "nameEn", "type", "isSystem", "createdAt", "updatedAt")
      VALUES (${id}, ${code}, ${nameAr}, ${nameEn}, ${type}, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    `;
    }
    const defaultJournals = [
        ['journal-general', 'GEN', 'القيود العامة', 'GENERAL'],
        ['journal-sales', 'SAL', 'المبيعات', 'SALES'],
        ['journal-purchases', 'PUR', 'المشتريات', 'PURCHASES'],
        ['journal-cash', 'CSH', 'الخزينة', 'CASH'],
        ['journal-bank', 'BNK', 'البنوك', 'BANK'],
    ];
    for (const [id, code, nameAr, type] of defaultJournals) {
        await prisma_1.prisma.$executeRaw `
      INSERT OR IGNORE INTO "AccountingJournal" ("id", "code", "nameAr", "type")
      VALUES (${id}, ${code}, ${nameAr}, ${type})
    `;
    }
    await prisma_1.prisma.$executeRaw `CREATE TABLE IF NOT EXISTS "NotificationIntegration" ("id" INTEGER NOT NULL PRIMARY KEY, "whatsapp" TEXT, "whatsappPhone" TEXT, "telegram" TEXT, "options" TEXT NOT NULL DEFAULT '{}', "shiftEndTime" TEXT NOT NULL DEFAULT '23:00', "timeZone" TEXT NOT NULL DEFAULT 'Africa/Cairo', "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`;
    await prisma_1.prisma.$executeRaw `CREATE TABLE IF NOT EXISTS "WhatsappAuthData" ("key" TEXT NOT NULL PRIMARY KEY, "encryptedValue" TEXT NOT NULL)`;
    await prisma_1.prisma.$executeRaw `CREATE TABLE IF NOT EXISTS "TelegramAuthSession" ("id" INTEGER NOT NULL PRIMARY KEY, "encryptedSession" TEXT)`;
    await prisma_1.prisma.$executeRaw `UPDATE "NotificationIntegration" SET "telegram" = NULL WHERE "telegram" IS NOT NULL`;
    await prisma_1.prisma.$executeRaw `CREATE TABLE IF NOT EXISTS "NotificationDelivery" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "channel" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "message" TEXT,
    "recipient" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SENT',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" TEXT,
    "sentAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`;
    await ensureColumn('NotificationDelivery', 'message', 'TEXT');
    await ensureColumn('NotificationDelivery', 'recipient', 'TEXT');
    await ensureColumn('NotificationDelivery', 'status', "TEXT NOT NULL DEFAULT 'SENT'");
    await ensureColumn('NotificationDelivery', 'attemptCount', 'INTEGER NOT NULL DEFAULT 0');
    await ensureColumn('NotificationDelivery', 'nextAttemptAt', "DATETIME NOT NULL DEFAULT '1970-01-01 00:00:00'");
    await ensureColumn('NotificationDelivery', 'lastError', 'TEXT');
    await ensureColumn('NotificationDelivery', 'updatedAt', "DATETIME NOT NULL DEFAULT '1970-01-01 00:00:00'");
    await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "NotificationDelivery_channel_eventKey_key" ON "NotificationDelivery"("channel", "eventKey")`;
    await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "NotificationDelivery_status_nextAttemptAt_idx" ON "NotificationDelivery"("status", "nextAttemptAt")`;
    await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "NotificationDelivery_status_updatedAt_idx" ON "NotificationDelivery"("status", "updatedAt")`;
    await prisma_1.prisma.$executeRaw `CREATE TABLE IF NOT EXISTS "WhatsappDocumentDelivery" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventKey" TEXT NOT NULL,
    "documentType" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "recipient" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" TEXT,
    "createdById" TEXT,
    "sentAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`;
    await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "WhatsappDocumentDelivery_eventKey_key" ON "WhatsappDocumentDelivery"("eventKey")`;
    await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "WhatsappDocumentDelivery_status_nextAttemptAt_idx" ON "WhatsappDocumentDelivery"("status", "nextAttemptAt")`;
    await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "WhatsappDocumentDelivery_documentType_documentId_createdAt_idx" ON "WhatsappDocumentDelivery"("documentType", "documentId", "createdAt")`;
    await prisma_1.prisma.$executeRaw `CREATE TABLE IF NOT EXISTS "MaintenanceReminder" ("id" TEXT NOT NULL PRIMARY KEY, "vehicleId" TEXT NOT NULL, "serviceName" TEXT NOT NULL, "dueDate" DATETIME, "dueOdometer" INTEGER, "status" TEXT NOT NULL DEFAULT 'PENDING', "notes" TEXT, "sentAt" DATETIME, "lastAttemptAt" DATETIME, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "MaintenanceReminder_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE)`;
    await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "MaintenanceReminder_status_dueDate_idx" ON "MaintenanceReminder"("status", "dueDate")`;
    await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "MaintenanceReminder_vehicleId_status_idx" ON "MaintenanceReminder"("vehicleId", "status")`;
    await ensureColumn('CompanySetting', 'nameEn', 'TEXT');
    await ensureColumn('SalesReturn', 'discount', 'REAL NOT NULL DEFAULT 0');
    await ensureColumn('SalesReturn', 'profitBasis', "TEXT NOT NULL DEFAULT 'LEGACY_ESTIMATE'");
    await ensureColumn('SalesReturnItem', 'costPrice', 'REAL NOT NULL DEFAULT 0');
    await ensureColumn('SalesReturnItem', 'costPriceIsEstimated', 'BOOLEAN NOT NULL DEFAULT true');
    await prisma_1.prisma.$executeRaw `
    UPDATE "SalesReturnItem"
    SET "costPrice" = COALESCE((
      SELECT "StockTransaction"."unitCost"
      FROM "StockTransaction"
      WHERE "StockTransaction"."referenceType" = 'SalesReturn'
        AND "StockTransaction"."referenceId" = "SalesReturnItem"."returnId"
        AND "StockTransaction"."itemId" = "SalesReturnItem"."itemId"
      ORDER BY "StockTransaction"."createdAt" ASC
      LIMIT 1
    ), 0)
    WHERE "costPriceIsEstimated" = true
  `;
    await prisma_1.prisma.$executeRaw `UPDATE "CompanySetting" SET "taxRate" = 0 WHERE "taxRate" <> 0`;
    await prisma_1.prisma.$executeRaw `UPDATE "CompanySetting" SET "currency" = 'EGP', "currencySymbol" = 'ج.م'`;
    await ensureColumn('CompanySetting', 'supportTitle', "TEXT NOT NULL DEFAULT 'الدعم الفني والخدمات'");
    await ensureColumn('CompanySetting', 'supportDescription', "TEXT NOT NULL DEFAULT 'مركز صيانة متكامل 24/7 مع نظام فحص إلكتروني دقيق.'");
    await ensureColumn('CompanySetting', 'supportPhoneLabel', "TEXT NOT NULL DEFAULT 'الرقم الموحد'");
    await ensureColumn('CompanySetting', 'supportPhone', "TEXT NOT NULL DEFAULT '920000000'");
    await ensureColumn('Supplier', 'whatsappNumber', 'TEXT');
    await ensureColumn('Supplier', 'whatsappOptIn', 'BOOLEAN NOT NULL DEFAULT false');
    await ensureColumn('Customer', 'whatsappNumber', 'TEXT');
    await ensureColumn('Customer', 'whatsappOptIn', 'BOOLEAN NOT NULL DEFAULT false');
    await ensureColumn('PurchaseRequest', 'publicTokenHash', 'TEXT');
    await ensureColumn('PurchaseRequest', 'publicTokenExpiresAt', 'DATETIME');
    await ensureColumn('PurchaseRequest', 'supplierResponse', 'TEXT');
    await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "PurchaseRequest_publicTokenHash_key" ON "PurchaseRequest"("publicTokenHash")`;
    await ensureColumn('CompanySetting', 'printSettings', "TEXT NOT NULL DEFAULT '{}'");
    await prisma_1.prisma.$executeRaw `UPDATE "CompanySetting" SET "currency" = 'EGP', "currencySymbol" = 'ج.م'`;
    await prisma_1.prisma.$executeRaw `UPDATE "Bank" SET "currency" = 'EGP'`;
    await ensureColumn('User', 'permissionOverrides', 'TEXT');
    await ensureColumn('SalesInvoice', 'quotationId', 'TEXT');
    await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "SalesInvoice_quotationId_key" ON "SalesInvoice"("quotationId")`;
    await ensureColumn('Employee', 'nationalId', 'TEXT');
    await ensureColumn('Item', 'fitment', 'TEXT');
    await ensureColumn('Item', 'leadTimeDays', 'INTEGER NOT NULL DEFAULT 7');
    await ensureColumn('Item', 'wholesaleSellPrice', 'REAL NOT NULL DEFAULT 0');
    await ensureColumn('Item', 'workshopSellPrice', 'REAL NOT NULL DEFAULT 0');
    await ensureColumn('RepairEstimate', 'approvalMethod', 'TEXT');
    await ensureColumn('RepairEstimate', 'approvalRequestedAt', 'DATETIME');
    await ensureColumn('RepairEstimate', 'approvalTokenHash', 'TEXT');
    await ensureColumn('RepairEstimate', 'approvalTokenExpiresAt', 'DATETIME');
    await ensureColumn('RepairEstimate', 'decisionByUserId', 'TEXT');
    await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "RepairEstimate_approvalTokenHash_key" ON "RepairEstimate"("approvalTokenHash")`;
    await prisma_1.prisma.$executeRaw `UPDATE "Item" SET "taxRate" = 0 WHERE "taxRate" <> 0`;
    await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "Employee_nationalId_key" ON "Employee"("nationalId")`;
    await ensureColumn('NotificationIntegration', 'whatsappPhone', 'TEXT');
    await ensureColumn('Supplier', 'customerId', 'TEXT REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE');
    await ensureColumn('CashTransaction', 'customerId', 'TEXT REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE');
    await ensureColumn('CashTransaction', 'supplierId', 'TEXT REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE');
    await prisma_1.prisma.$executeRaw `CREATE TABLE IF NOT EXISTS "HrSetting" ("id" INTEGER NOT NULL PRIMARY KEY DEFAULT 1, "standardMonthlyHours" REAL NOT NULL DEFAULT 208, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`;
    await ensureColumn('Attendance', 'workMinutes', 'INTEGER');
    await ensureColumn('Payroll', 'standardMonthlyHours', 'REAL');
    await ensureColumn('Payroll', 'attendedMinutes', 'INTEGER');
    await ensureColumn('RepairOrder', 'deliveryOdometer', 'INTEGER');
    await ensureColumn('RepairOrder', 'deliveredAt', 'DATETIME');
    await ensureColumn('RepairOrder', 'handoverCustomerName', 'TEXT');
    await ensureColumn('RepairOrder', 'handoverSignatureData', 'TEXT');
    await ensureColumn('RepairOrder', 'handoverChecklist', 'TEXT');
    await ensureColumn('RepairOrder', 'warrantyMonths', 'INTEGER NOT NULL DEFAULT 1');
    await ensureColumn('RepairOrder', 'warrantyTerms', 'TEXT');
    await ensureColumn('RepairLabor', 'trackedMinutes', 'INTEGER NOT NULL DEFAULT 0');
    await ensureColumn('RepairLabor', 'timerStartedAt', 'DATETIME');
    await ensureColumn('RepairPart', 'requestedById', 'TEXT');
    await ensureColumn('BankTransaction', 'reconciledAt', 'DATETIME');
    await ensureColumn('BankTransaction', 'reconciledById', 'TEXT');
    await ensureColumn('BankTransaction', 'statementReference', 'TEXT');
    await prisma_1.prisma.$executeRaw `CREATE TABLE IF NOT EXISTS "BankReconciliation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "bankId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "statementStart" DATETIME NOT NULL,
    "statementEnd" DATETIME NOT NULL,
    "importedById" TEXT,
    "completedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BankReconciliation_bankId_fkey" FOREIGN KEY ("bankId") REFERENCES "Bank"("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`;
    await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "BankReconciliation_bankId_contentHash_key" ON "BankReconciliation"("bankId", "contentHash")`;
    await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "BankReconciliation_bankId_createdAt_idx" ON "BankReconciliation"("bankId", "createdAt")`;
    await prisma_1.prisma.$executeRaw `CREATE TABLE IF NOT EXISTS "BankStatementLine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "reconciliationId" TEXT NOT NULL,
    "transactionDate" DATETIME NOT NULL,
    "amount" REAL NOT NULL,
    "direction" TEXT NOT NULL,
    "referenceNumber" TEXT,
    "description" TEXT,
    "matchedTransactionId" TEXT,
    "matchedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BankStatementLine_reconciliationId_fkey" FOREIGN KEY ("reconciliationId") REFERENCES "BankReconciliation"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BankStatementLine_matchedTransactionId_fkey" FOREIGN KEY ("matchedTransactionId") REFERENCES "BankTransaction"("id") ON DELETE SET NULL ON UPDATE CASCADE
  )`;
    await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "BankStatementLine_matchedTransactionId_key" ON "BankStatementLine"("matchedTransactionId")`;
    await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "BankStatementLine_reconciliationId_transactionDate_idx" ON "BankStatementLine"("reconciliationId", "transactionDate")`;
    await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "BankTransaction_bankId_reconciledAt_date_idx" ON "BankTransaction"("bankId", "reconciledAt", "date")`;
    await prisma_1.prisma.$executeRaw `CREATE TABLE IF NOT EXISTS "RepairAttachment" ("id" TEXT NOT NULL PRIMARY KEY, "repairOrderId" TEXT NOT NULL, "storageName" TEXT NOT NULL UNIQUE, "fileName" TEXT NOT NULL, "mimeType" TEXT NOT NULL, "byteSize" INTEGER NOT NULL, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY ("repairOrderId") REFERENCES "RepairOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE)`;
    await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "RepairAttachment_repairOrderId_createdAt_idx" ON "RepairAttachment"("repairOrderId", "createdAt")`;
    await prisma_1.prisma.$executeRaw `CREATE TABLE IF NOT EXISTS "InvoicePayment" ("id" TEXT NOT NULL PRIMARY KEY, "invoiceId" TEXT NOT NULL, "amount" REAL NOT NULL, "paymentMethod" TEXT NOT NULL, "cashboxId" TEXT, "notes" TEXT, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY ("invoiceId") REFERENCES "SalesInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE, FOREIGN KEY ("cashboxId") REFERENCES "Cashbox"("id") ON DELETE SET NULL ON UPDATE CASCADE)`;
    await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "InvoicePayment_invoiceId_createdAt_idx" ON "InvoicePayment"("invoiceId", "createdAt")`;
    const payrollDuplicates = await prisma_1.prisma.$queryRaw `
    SELECT COUNT(*) AS duplicateCount FROM (
      SELECT "employeeId", "year", "month" FROM "Payroll"
      GROUP BY "employeeId", "year", "month" HAVING COUNT(*) > 1
    )
  `;
    if (Number(payrollDuplicates[0]?.duplicateCount || 0) === 0) {
        await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "Payroll_employeeId_year_month_key" ON "Payroll"("employeeId", "year", "month")`;
    }
    else {
        console.warn('HR migration: existing duplicate payrolls were preserved; unique payroll index was not created.');
    }
    const openShiftDuplicates = await prisma_1.prisma.$queryRaw `
    SELECT COUNT(*) AS duplicateCount FROM (
      SELECT "employeeId" FROM "Attendance"
      WHERE "checkIn" IS NOT NULL AND "checkOut" IS NULL
      GROUP BY "employeeId" HAVING COUNT(*) > 1
    )
  `;
    if (Number(openShiftDuplicates[0]?.duplicateCount || 0) === 0) {
        await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "Attendance_one_open_shift_per_employee" ON "Attendance"("employeeId") WHERE "checkIn" IS NOT NULL AND "checkOut" IS NULL`;
    }
    else {
        console.warn('HR migration: existing duplicate open shifts were preserved; open-shift unique index was not created.');
    }
    await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "Supplier_customerId_key" ON "Supplier"("customerId")`;
    await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "CashTransaction_customerId_idx" ON "CashTransaction"("customerId")`;
    await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "CashTransaction_supplierId_idx" ON "CashTransaction"("supplierId")`;
    await ensureColumn('User', 'failedLoginAttempts', 'INTEGER NOT NULL DEFAULT 0');
    await ensureColumn('User', 'loginLockedUntil', 'DATETIME');
    await ensureColumn('User', 'mfaSecret', 'TEXT');
    await ensureColumn('User', 'mfaEnabled', 'BOOLEAN NOT NULL DEFAULT false');
    await ensureColumn('User', 'mustChangePassword', 'BOOLEAN NOT NULL DEFAULT false');
    await ensureColumn('PurchaseInvoice', 'approvedById', 'TEXT');
    await ensureColumn('PurchaseInvoice', 'approvedAt', 'DATETIME');
    await ensureColumn('InventoryCount', 'reviewedById', 'TEXT');
    await ensureColumn('InventoryCount', 'reviewedAt', 'DATETIME');
    await ensureColumn('InventoryCount', 'rejectionReason', 'TEXT');
    await ensureColumn('InvoicePayment', 'cashTransactionId', 'TEXT');
    await ensureColumn('Attendance', 'checkInPhotoUrl', 'TEXT');
    await ensureColumn('Attendance', 'checkOutPhotoUrl', 'TEXT');
    await ensureColumn('Attendance', 'checkInDevice', 'TEXT');
    await ensureColumn('Attendance', 'checkOutDevice', 'TEXT');
    await ensureColumn('PurchaseRequest', 'requestType', "TEXT NOT NULL DEFAULT 'SHORTAGE'");
    await prisma_1.prisma.$executeRaw `CREATE TABLE IF NOT EXISTS "Appointment" ("id" TEXT NOT NULL PRIMARY KEY, "appointmentNumber" TEXT NOT NULL UNIQUE, "customerId" TEXT NOT NULL, "vehicleId" TEXT NOT NULL, "branchId" TEXT, "startsAt" DATETIME NOT NULL, "endsAt" DATETIME NOT NULL, "serviceName" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'SCHEDULED', "notes" TEXT, "repairOrderId" TEXT, "reminderSentAt" DATETIME, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE, FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE, FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE)`;
    await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "Appointment_startsAt_status_idx" ON "Appointment"("startsAt", "status")`;
    await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "Appointment_customerId_startsAt_idx" ON "Appointment"("customerId", "startsAt")`;
    await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "Appointment_vehicleId_startsAt_idx" ON "Appointment"("vehicleId", "startsAt")`;
    await prisma_1.prisma.$executeRaw `CREATE TABLE IF NOT EXISTS "Lead" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "phone" TEXT NOT NULL, "source" TEXT NOT NULL DEFAULT 'MANUAL', "status" TEXT NOT NULL DEFAULT 'NEW', "interest" TEXT, "notes" TEXT, "assignedToId" TEXT, "nextFollowUp" DATETIME, "convertedCustomerId" TEXT, "convertedVehicleId" TEXT, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`;
    await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "Lead_status_nextFollowUp_idx" ON "Lead"("status", "nextFollowUp")`;
    await prisma_1.prisma.$executeRaw `CREATE TABLE IF NOT EXISTS "Campaign" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "channel" TEXT NOT NULL DEFAULT 'WHATSAPP', "segment" TEXT NOT NULL DEFAULT 'ALL', "message" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'DRAFT', "scheduledAt" DATETIME, "sentCount" INTEGER NOT NULL DEFAULT 0, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`;
    await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "Campaign_status_scheduledAt_idx" ON "Campaign"("status", "scheduledAt")`;
    await prisma_1.prisma.$executeRaw `CREATE TABLE IF NOT EXISTS "FixedAsset" ("id" TEXT NOT NULL PRIMARY KEY, "assetCode" TEXT NOT NULL UNIQUE, "name" TEXT NOT NULL, "category" TEXT NOT NULL, "purchaseDate" DATETIME NOT NULL, "purchaseCost" REAL NOT NULL, "salvageValue" REAL NOT NULL DEFAULT 0, "usefulLifeMonths" INTEGER NOT NULL, "location" TEXT, "serialNumber" TEXT, "status" TEXT NOT NULL DEFAULT 'ACTIVE', "accumulatedDepreciation" REAL NOT NULL DEFAULT 0, "lastDepreciationAt" DATETIME, "notes" TEXT, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`;
    await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "FixedAsset_status_category_idx" ON "FixedAsset"("status", "category")`;
    await prisma_1.prisma.$executeRaw `CREATE TABLE IF NOT EXISTS "TaxSetting" ("id" INTEGER NOT NULL PRIMARY KEY DEFAULT 1, "enabled" BOOLEAN NOT NULL DEFAULT false, "provider" TEXT NOT NULL DEFAULT 'ETA', "environment" TEXT NOT NULL DEFAULT 'SANDBOX', "taxpayerRin" TEXT, "activityCode" TEXT, "branchId" TEXT, "clientId" TEXT, "clientSecret" TEXT, "certificate" TEXT, "privateKey" TEXT, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`;
    await prisma_1.prisma.$executeRaw `CREATE TABLE IF NOT EXISTS "EtaDocument" ("id" TEXT NOT NULL PRIMARY KEY, "documentType" TEXT NOT NULL, "documentId" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'PENDING', "submissionUuid" TEXT, "responseStatus" TEXT, "responsePayload" TEXT, "errorMessage" TEXT, "submittedAt" DATETIME, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`;
    await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "EtaDocument_documentType_documentId_idx" ON "EtaDocument"("documentType", "documentId")`;
    await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "EtaDocument_status_createdAt_idx" ON "EtaDocument"("status", "createdAt")`;
    await prisma_1.prisma.$executeRaw `CREATE TABLE IF NOT EXISTS "CustomerPortalLink" ("id" TEXT NOT NULL PRIMARY KEY, "customerId" TEXT NOT NULL, "tokenHash" TEXT NOT NULL UNIQUE, "expiresAt" DATETIME NOT NULL, "lastUsedAt" DATETIME, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE)`;
    await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "CustomerPortalLink_customerId_expiresAt_idx" ON "CustomerPortalLink"("customerId", "expiresAt")`;
};
const migrations = [
    { id: '0001-legacy-schema-sync', apply: migrateLegacySchema },
    { id: '0002-egyptian-location-defaults', apply: egyptianLocationDefaults_1.migrateEgyptianLocationDefaults },
    {
        id: '0003-temporary-admin-password',
        apply: async () => {
            await ensureColumn('User', 'mustChangePassword', 'BOOLEAN NOT NULL DEFAULT false');
        },
    },
    {
        id: '0004-offline-mutation-receipts',
        apply: async () => {
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "OfflineMutationReceipt" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "userId" TEXT NOT NULL,
          "key" TEXT NOT NULL,
          "requestHash" TEXT NOT NULL,
          "status" TEXT NOT NULL DEFAULT 'PROCESSING',
          "responseStatus" INTEGER,
          "responseBody" TEXT,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE UNIQUE INDEX IF NOT EXISTS "OfflineMutationReceipt_userId_key_key"
        ON "OfflineMutationReceipt"("userId", "key")
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE INDEX IF NOT EXISTS "OfflineMutationReceipt_createdAt_idx"
        ON "OfflineMutationReceipt"("createdAt")
      `;
        },
    },
    {
        id: '0005-password-reset-approval',
        apply: async () => {
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "PasswordResetRequest" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "userId" TEXT NOT NULL,
          "status" TEXT NOT NULL DEFAULT 'PENDING',
          "approvalTokenHash" TEXT,
          "resetTokenHash" TEXT,
          "expiresAt" DATETIME NOT NULL,
          "resetExpiresAt" DATETIME,
          "approvedAt" DATETIME,
          "usedAt" DATETIME,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "PasswordResetRequest_userId_fkey"
            FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "PasswordResetRequest_approvalTokenHash_key" ON "PasswordResetRequest"("approvalTokenHash")`;
            await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "PasswordResetRequest_resetTokenHash_key" ON "PasswordResetRequest"("resetTokenHash")`;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "PasswordResetRequest_userId_status_idx" ON "PasswordResetRequest"("userId", "status")`;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "PasswordResetRequest_status_expiresAt_idx" ON "PasswordResetRequest"("status", "expiresAt")`;
        },
    },
    {
        id: '0006-pos-held-invoices',
        apply: async () => {
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "PosHeldInvoice" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "branchId" TEXT,
          "createdById" TEXT,
          "payload" TEXT NOT NULL,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE INDEX IF NOT EXISTS "PosHeldInvoice_branchId_updatedAt_idx"
        ON "PosHeldInvoice"("branchId", "updatedAt")
      `;
        },
    },
    {
        id: '0007-workshop-operations',
        apply: async () => {
            await ensureColumn('RepairLabor', 'servicePackageId', 'TEXT');
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "WorkshopServicePackage" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "name" TEXT NOT NULL,
          "description" TEXT,
          "standardHours" REAL NOT NULL DEFAULT 1,
          "rate" REAL NOT NULL DEFAULT 0,
          "active" BOOLEAN NOT NULL DEFAULT true,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `;
            await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "WorkshopServicePackage_name_key" ON "WorkshopServicePackage"("name")`;
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "RepairTask" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "repairOrderId" TEXT NOT NULL,
          "title" TEXT NOT NULL,
          "description" TEXT,
          "stage" TEXT NOT NULL DEFAULT 'DIAGNOSIS',
          "status" TEXT NOT NULL DEFAULT 'PENDING',
          "technicianId" TEXT,
          "estimatedHours" REAL NOT NULL DEFAULT 0,
          "actualHours" REAL NOT NULL DEFAULT 0,
          "startedAt" DATETIME,
          "completedAt" DATETIME,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "RepairTask_repairOrderId_fkey" FOREIGN KEY ("repairOrderId") REFERENCES "RepairOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE,
          CONSTRAINT "RepairTask_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "RepairTask_repairOrderId_stage_status_idx" ON "RepairTask"("repairOrderId", "stage", "status")`;
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "RepairSublet" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "repairOrderId" TEXT NOT NULL,
          "supplierName" TEXT NOT NULL,
          "description" TEXT NOT NULL,
          "cost" REAL NOT NULL DEFAULT 0,
          "charge" REAL NOT NULL DEFAULT 0,
          "status" TEXT NOT NULL DEFAULT 'SENT',
          "expectedReturnAt" DATETIME,
          "returnedAt" DATETIME,
          "notes" TEXT,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "RepairSublet_repairOrderId_fkey" FOREIGN KEY ("repairOrderId") REFERENCES "RepairOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "RepairSublet_repairOrderId_status_idx" ON "RepairSublet"("repairOrderId", "status")`;
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "RepairWarrantyClaim" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "claimNumber" TEXT NOT NULL,
          "repairOrderId" TEXT NOT NULL,
          "issue" TEXT NOT NULL,
          "status" TEXT NOT NULL DEFAULT 'OPEN',
          "resolution" TEXT,
          "claimedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "resolvedAt" DATETIME,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "RepairWarrantyClaim_repairOrderId_fkey" FOREIGN KEY ("repairOrderId") REFERENCES "RepairOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "RepairWarrantyClaim_claimNumber_key" ON "RepairWarrantyClaim"("claimNumber")`;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "RepairWarrantyClaim_repairOrderId_status_idx" ON "RepairWarrantyClaim"("repairOrderId", "status")`;
        },
    },
    {
        id: '0008-supplier-price-comparisons',
        apply: async () => {
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "SupplierPriceComparison" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "title" TEXT NOT NULL,
          "sourceFiles" TEXT NOT NULL,
          "offerCount" INTEGER NOT NULL,
          "offers" TEXT NOT NULL,
          "comparison" TEXT NOT NULL,
          "createdById" TEXT,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE INDEX IF NOT EXISTS "SupplierPriceComparison_createdAt_idx"
        ON "SupplierPriceComparison"("createdAt")
      `;
        },
    },
    {
        id: '0009-item-cross-reference-specifications',
        apply: async () => {
            await ensureColumn('Item', 'oemPartNumber', 'TEXT');
            await ensureColumn('Item', 'qualityGrade', 'TEXT');
            await ensureColumn('Item', 'sizeSpec', 'TEXT');
            await ensureColumn('Item', 'amperage', 'REAL');
            await ensureColumn('Item', 'viscosity', 'TEXT');
            await ensureColumn('Item', 'pinCount', 'INTEGER');
        },
    },
    {
        id: '0010-mechanic-trial-issues',
        apply: async () => {
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "TrialIssue" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "issueNumber" TEXT NOT NULL,
          "mechanicName" TEXT NOT NULL,
          "customerId" TEXT,
          "vehicleId" TEXT,
          "warehouseId" TEXT NOT NULL,
          "branchId" TEXT,
          "status" TEXT NOT NULL DEFAULT 'OPEN',
          "notes" TEXT,
          "createdById" TEXT,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "completedAt" DATETIME,
          "salesInvoiceId" TEXT,
          CONSTRAINT "TrialIssue_warehouseId_fkey"
            FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
          CONSTRAINT "TrialIssue_salesInvoiceId_fkey"
            FOREIGN KEY ("salesInvoiceId") REFERENCES "SalesInvoice"("id") ON DELETE SET NULL ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "TrialIssue_issueNumber_key" ON "TrialIssue"("issueNumber")`;
            await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "TrialIssue_salesInvoiceId_key" ON "TrialIssue"("salesInvoiceId")`;
            await prisma_1.prisma.$executeRaw `
        CREATE INDEX IF NOT EXISTS "TrialIssue_branchId_status_createdAt_idx"
        ON "TrialIssue"("branchId", "status", "createdAt")
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "TrialIssueItem" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "trialIssueId" TEXT NOT NULL,
          "itemId" TEXT NOT NULL,
          "quantity" INTEGER NOT NULL,
          "returnedQty" INTEGER NOT NULL DEFAULT 0,
          "unitPrice" REAL NOT NULL,
          CONSTRAINT "TrialIssueItem_trialIssueId_fkey"
            FOREIGN KEY ("trialIssueId") REFERENCES "TrialIssue"("id") ON DELETE CASCADE ON UPDATE CASCADE,
          CONSTRAINT "TrialIssueItem_itemId_fkey"
            FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE UNIQUE INDEX IF NOT EXISTS "TrialIssueItem_trialIssueId_itemId_key"
        ON "TrialIssueItem"("trialIssueId", "itemId")
      `;
        },
    },
    {
        id: '0011-customer-shortage-requests',
        apply: async () => {
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "CustomerShortageRequest" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "customerId" TEXT,
          "customerName" TEXT NOT NULL,
          "customerPhone" TEXT,
          "itemId" TEXT,
          "itemName" TEXT NOT NULL,
          "partNumber" TEXT,
          "requestedQuantity" INTEGER NOT NULL DEFAULT 1,
          "warehouseId" TEXT,
          "branchId" TEXT,
          "status" TEXT NOT NULL DEFAULT 'OPEN',
          "readyAt" DATETIME,
          "contactedAt" DATETIME,
          "contactedById" TEXT,
          "stockArrivalInvoiceId" TEXT,
          "notes" TEXT,
          "createdById" TEXT,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "CustomerShortageRequest_customerId_fkey"
            FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE,
          CONSTRAINT "CustomerShortageRequest_itemId_fkey"
            FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE SET NULL ON UPDATE CASCADE,
          CONSTRAINT "CustomerShortageRequest_warehouseId_fkey"
            FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE INDEX IF NOT EXISTS "CustomerShortageRequest_branchId_status_createdAt_idx"
        ON "CustomerShortageRequest"("branchId", "status", "createdAt")
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE INDEX IF NOT EXISTS "CustomerShortageRequest_warehouseId_status_idx"
        ON "CustomerShortageRequest"("warehouseId", "status")
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE INDEX IF NOT EXISTS "CustomerShortageRequest_itemId_status_idx"
        ON "CustomerShortageRequest"("itemId", "status")
      `;
        },
    },
    {
        id: '0012-pos-instapay-payments',
        apply: async () => {
            await ensureColumn('SalesInvoice', 'bankPaid', 'REAL NOT NULL DEFAULT 0');
            await ensureColumn('InvoicePayment', 'bankTransactionId', 'TEXT REFERENCES "BankTransaction"("id") ON DELETE SET NULL ON UPDATE CASCADE');
        },
    },
    {
        id: '0013-cheque-register',
        apply: async () => {
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "Cheque" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "chequeNumber" TEXT NOT NULL,
          "type" TEXT NOT NULL,
          "amount" REAL NOT NULL,
          "dueDate" DATETIME NOT NULL,
          "bankId" TEXT NOT NULL,
          "invoiceType" TEXT NOT NULL,
          "invoiceId" TEXT NOT NULL,
          "invoiceNumber" TEXT NOT NULL,
          "partyName" TEXT NOT NULL,
          "status" TEXT NOT NULL DEFAULT 'PENDING',
          "notes" TEXT,
          "bounceReason" TEXT,
          "createdById" TEXT,
          "clearedAt" DATETIME,
          "bouncedAt" DATETIME,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "Cheque_bankId_fkey"
            FOREIGN KEY ("bankId") REFERENCES "Bank"("id") ON DELETE RESTRICT ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE UNIQUE INDEX IF NOT EXISTS "Cheque_bankId_chequeNumber_key"
        ON "Cheque"("bankId", "chequeNumber")
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE INDEX IF NOT EXISTS "Cheque_status_dueDate_idx"
        ON "Cheque"("status", "dueDate")
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE INDEX IF NOT EXISTS "Cheque_invoiceType_invoiceId_idx"
        ON "Cheque"("invoiceType", "invoiceId")
      `;
            await ensureColumn('BankTransaction', 'chequeId', 'TEXT REFERENCES "Cheque"("id") ON DELETE SET NULL ON UPDATE CASCADE');
            await ensureColumn('InvoicePayment', 'chequeId', 'TEXT REFERENCES "Cheque"("id") ON DELETE SET NULL ON UPDATE CASCADE');
            await ensureColumn('InvoicePayment', 'status', "TEXT NOT NULL DEFAULT 'POSTED'");
        },
    },
    {
        id: '0014-zakat-snapshots',
        apply: async () => {
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "ZakatSnapshot" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "asOfDate" DATETIME NOT NULL,
          "cashAmount" REAL NOT NULL,
          "bankAmount" REAL NOT NULL,
          "inventoryAmount" REAL NOT NULL,
          "receivablesAmount" REAL NOT NULL,
          "liabilitiesAmount" REAL NOT NULL,
          "goldPricePerGram" REAL NOT NULL,
          "grossAssets" REAL NOT NULL,
          "netAssets" REAL NOT NULL,
          "nisabAmount" REAL NOT NULL,
          "zakatRate" REAL NOT NULL DEFAULT 0.025,
          "zakatAmount" REAL NOT NULL,
          "notes" TEXT,
          "createdById" TEXT,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE INDEX IF NOT EXISTS "ZakatSnapshot_asOfDate_idx"
        ON "ZakatSnapshot"("asOfDate")
      `;
        },
    },
    {
        id: '0015-partner-accounts',
        apply: async () => {
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "Partner" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "name" TEXT NOT NULL,
          "sharePercent" REAL NOT NULL DEFAULT 0,
          "active" BOOLEAN NOT NULL DEFAULT true,
          "notes" TEXT,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE INDEX IF NOT EXISTS "Partner_active_name_idx" ON "Partner"("active", "name")
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "PartnerProfitDistribution" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "periodStart" DATETIME NOT NULL,
          "periodEnd" DATETIME NOT NULL,
          "profitAmount" REAL NOT NULL,
          "status" TEXT NOT NULL DEFAULT 'DRAFT',
          "notes" TEXT,
          "createdById" TEXT,
          "approvedById" TEXT,
          "approvedAt" DATETIME,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE UNIQUE INDEX IF NOT EXISTS "PartnerProfitDistribution_periodStart_periodEnd_key"
        ON "PartnerProfitDistribution"("periodStart", "periodEnd")
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE INDEX IF NOT EXISTS "PartnerProfitDistribution_status_periodStart_idx"
        ON "PartnerProfitDistribution"("status", "periodStart")
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "PartnerProfitDistributionLine" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "distributionId" TEXT NOT NULL,
          "partnerId" TEXT NOT NULL,
          "sharePercent" REAL NOT NULL,
          "amount" REAL NOT NULL,
          "paidAmount" REAL NOT NULL DEFAULT 0,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "PartnerProfitDistributionLine_distributionId_fkey"
            FOREIGN KEY ("distributionId") REFERENCES "PartnerProfitDistribution"("id") ON DELETE CASCADE ON UPDATE CASCADE,
          CONSTRAINT "PartnerProfitDistributionLine_partnerId_fkey"
            FOREIGN KEY ("partnerId") REFERENCES "Partner"("id") ON DELETE RESTRICT ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE UNIQUE INDEX IF NOT EXISTS "PartnerProfitDistributionLine_distributionId_partnerId_key"
        ON "PartnerProfitDistributionLine"("distributionId", "partnerId")
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE INDEX IF NOT EXISTS "PartnerProfitDistributionLine_partnerId_createdAt_idx"
        ON "PartnerProfitDistributionLine"("partnerId", "createdAt")
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "PartnerMovement" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "partnerId" TEXT NOT NULL,
          "type" TEXT NOT NULL,
          "amount" REAL NOT NULL,
          "paymentMethod" TEXT NOT NULL,
          "cashboxId" TEXT,
          "bankId" TEXT,
          "cashTransactionId" TEXT,
          "bankTransactionId" TEXT,
          "distributionLineId" TEXT,
          "date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "description" TEXT,
          "createdById" TEXT,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "PartnerMovement_partnerId_fkey"
            FOREIGN KEY ("partnerId") REFERENCES "Partner"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
          CONSTRAINT "PartnerMovement_cashboxId_fkey"
            FOREIGN KEY ("cashboxId") REFERENCES "Cashbox"("id") ON DELETE SET NULL ON UPDATE CASCADE,
          CONSTRAINT "PartnerMovement_bankId_fkey"
            FOREIGN KEY ("bankId") REFERENCES "Bank"("id") ON DELETE SET NULL ON UPDATE CASCADE,
          CONSTRAINT "PartnerMovement_cashTransactionId_fkey"
            FOREIGN KEY ("cashTransactionId") REFERENCES "CashTransaction"("id") ON DELETE SET NULL ON UPDATE CASCADE,
          CONSTRAINT "PartnerMovement_bankTransactionId_fkey"
            FOREIGN KEY ("bankTransactionId") REFERENCES "BankTransaction"("id") ON DELETE SET NULL ON UPDATE CASCADE,
          CONSTRAINT "PartnerMovement_distributionLineId_fkey"
            FOREIGN KEY ("distributionLineId") REFERENCES "PartnerProfitDistributionLine"("id") ON DELETE SET NULL ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE UNIQUE INDEX IF NOT EXISTS "PartnerMovement_cashTransactionId_key"
        ON "PartnerMovement"("cashTransactionId")
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE UNIQUE INDEX IF NOT EXISTS "PartnerMovement_bankTransactionId_key"
        ON "PartnerMovement"("bankTransactionId")
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE INDEX IF NOT EXISTS "PartnerMovement_partnerId_date_idx"
        ON "PartnerMovement"("partnerId", "date")
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE INDEX IF NOT EXISTS "PartnerMovement_type_date_idx"
        ON "PartnerMovement"("type", "date")
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE INDEX IF NOT EXISTS "PartnerMovement_distributionLineId_idx"
        ON "PartnerMovement"("distributionLineId")
      `;
            const partnerAccounts = [
                ['acc-1250', '1250', 'قروض للشركاء', 'Partner Loans Receivable', 'ASSET'],
                ['acc-2010', '2010', 'مستحقات وقروض الشركاء', 'Partner Loans and Distributions Payable', 'LIABILITY'],
                ['acc-3010', '3010', 'رأس مال الشركاء', 'Partner Capital', 'EQUITY'],
                ['acc-3020', '3020', 'أرباح محتجزة للتوزيع', 'Retained Earnings for Distribution', 'EQUITY'],
            ];
            for (const [id, code, nameAr, nameEn, type] of partnerAccounts) {
                await prisma_1.prisma.$executeRaw `
          INSERT OR IGNORE INTO "Account" ("id", "code", "nameAr", "nameEn", "type", "isSystem", "createdAt", "updatedAt")
          VALUES (${id}, ${code}, ${nameAr}, ${nameEn}, ${type}, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        `;
            }
        },
    },
    {
        id: '0016-lathe-work-type',
        apply: async () => {
            await ensureColumn('RepairSublet', 'workType', "TEXT NOT NULL DEFAULT 'OTHER'");
        },
    },
    {
        id: '0017-attendance-photo-columns',
        apply: async () => {
            await ensureColumn('Attendance', 'checkInPhotoUrl', 'TEXT');
            await ensureColumn('Attendance', 'checkOutPhotoUrl', 'TEXT');
            await ensureColumn('Attendance', 'checkInDevice', 'TEXT');
            await ensureColumn('Attendance', 'checkOutDevice', 'TEXT');
        },
    },
    {
        id: '0018-repair-order-assignee-names',
        apply: async () => {
            await ensureColumn('RepairOrder', 'technicianName', 'TEXT');
            await ensureColumn('RepairOrder', 'serviceAdvisorName', 'TEXT');
        },
    },
    {
        id: '0019-purchase-request-type',
        apply: async () => {
            await ensureColumn('PurchaseRequest', 'requestType', "TEXT NOT NULL DEFAULT 'SHORTAGE'");
        },
    },
    {
        id: '0020-customer-supplier-clearings',
        apply: async () => {
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "CustomerSupplierClearing" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "referenceNumber" TEXT NOT NULL,
          "customerId" TEXT NOT NULL,
          "supplierId" TEXT NOT NULL,
          "amount" REAL NOT NULL,
          "notes" TEXT,
          "journalEntryId" TEXT NOT NULL,
          "branchId" TEXT,
          "createdById" TEXT,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "CustomerSupplierClearing_customerId_fkey"
            FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
          CONSTRAINT "CustomerSupplierClearing_supplierId_fkey"
            FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
          CONSTRAINT "CustomerSupplierClearing_journalEntryId_fkey"
            FOREIGN KEY ("journalEntryId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "CustomerSupplierClearing_referenceNumber_key" ON "CustomerSupplierClearing"("referenceNumber")`;
            await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "CustomerSupplierClearing_journalEntryId_key" ON "CustomerSupplierClearing"("journalEntryId")`;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "CustomerSupplierClearing_customerId_createdAt_idx" ON "CustomerSupplierClearing"("customerId", "createdAt")`;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "CustomerSupplierClearing_supplierId_createdAt_idx" ON "CustomerSupplierClearing"("supplierId", "createdAt")`;
        },
    },
    {
        id: '0021-salary-adjustments',
        apply: async () => {
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "SalaryAdjustment" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "employeeId" TEXT NOT NULL,
          "payrollId" TEXT,
          "month" INTEGER NOT NULL,
          "year" INTEGER NOT NULL,
          "type" TEXT NOT NULL,
          "amount" REAL NOT NULL,
          "reason" TEXT NOT NULL,
          "createdById" TEXT,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "SalaryAdjustment_employeeId_fkey"
            FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
          CONSTRAINT "SalaryAdjustment_payrollId_fkey"
            FOREIGN KEY ("payrollId") REFERENCES "Payroll"("id") ON DELETE RESTRICT ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "SalaryAdjustment_employeeId_year_month_payrollId_idx" ON "SalaryAdjustment"("employeeId", "year", "month", "payrollId")`;
        },
    },
    {
        id: '0022-inventory-expiry-lots',
        apply: async () => {
            await ensureColumn('PurchaseInvoiceItem', 'expiresAt', 'DATETIME');
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "InventoryLot" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "itemId" TEXT NOT NULL,
          "warehouseId" TEXT NOT NULL,
          "sourceStockTransactionId" TEXT,
          "parentLotId" TEXT,
          "receivedQuantity" INTEGER NOT NULL,
          "remainingQuantity" INTEGER NOT NULL,
          "unitCost" REAL NOT NULL DEFAULT 0,
          "expiresAt" DATETIME,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "InventoryLot_itemId_fkey"
            FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
          CONSTRAINT "InventoryLot_warehouseId_fkey"
            FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
          CONSTRAINT "InventoryLot_sourceStockTransactionId_fkey"
            FOREIGN KEY ("sourceStockTransactionId") REFERENCES "StockTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
          CONSTRAINT "InventoryLot_parentLotId_fkey"
            FOREIGN KEY ("parentLotId") REFERENCES "InventoryLot"("id") ON DELETE RESTRICT ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "InventoryLotAllocation" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "lotId" TEXT NOT NULL,
          "stockTransactionId" TEXT NOT NULL,
          "quantity" INTEGER NOT NULL,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "InventoryLotAllocation_lotId_fkey"
            FOREIGN KEY ("lotId") REFERENCES "InventoryLot"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
          CONSTRAINT "InventoryLotAllocation_stockTransactionId_fkey"
            FOREIGN KEY ("stockTransactionId") REFERENCES "StockTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "InventoryLot_itemId_warehouseId_remainingQuantity_idx" ON "InventoryLot"("itemId", "warehouseId", "remainingQuantity")`;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "InventoryLot_expiresAt_remainingQuantity_idx" ON "InventoryLot"("expiresAt", "remainingQuantity")`;
            await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "InventoryLotAllocation_lotId_stockTransactionId_key" ON "InventoryLotAllocation"("lotId", "stockTransactionId")`;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "InventoryLotAllocation_stockTransactionId_idx" ON "InventoryLotAllocation"("stockTransactionId")`;
            await prisma_1.prisma.$executeRaw `
        INSERT OR IGNORE INTO "InventoryLot"
          ("id", "itemId", "warehouseId", "receivedQuantity", "remainingQuantity", "unitCost", "expiresAt", "createdAt")
        SELECT
          'legacy-opening-' || "StockBalance"."id",
          "StockBalance"."itemId",
          "StockBalance"."warehouseId",
          "StockBalance"."quantity",
          "StockBalance"."quantity",
          "Item"."avgCost",
          NULL,
          CURRENT_TIMESTAMP
        FROM "StockBalance"
        JOIN "Item" ON "Item"."id" = "StockBalance"."itemId"
        WHERE "StockBalance"."quantity" > 0
      `;
        },
    },
    {
        id: '0023-workshop-service-bays',
        apply: async () => {
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "WorkshopServiceBay" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "name" TEXT NOT NULL,
          "branchId" TEXT,
          "currentRepairOrderId" TEXT,
          "active" BOOLEAN NOT NULL DEFAULT true,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "WorkshopServiceBay_branchId_fkey"
            FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE,
          CONSTRAINT "WorkshopServiceBay_currentRepairOrderId_fkey"
            FOREIGN KEY ("currentRepairOrderId") REFERENCES "RepairOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "WorkshopServiceBay_branchId_name_key" ON "WorkshopServiceBay"("branchId", "name")`;
            await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "WorkshopServiceBay_global_name_key" ON "WorkshopServiceBay"("name") WHERE "branchId" IS NULL`;
            await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "WorkshopServiceBay_currentRepairOrderId_key" ON "WorkshopServiceBay"("currentRepairOrderId")`;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "WorkshopServiceBay_branchId_active_idx" ON "WorkshopServiceBay"("branchId", "active")`;
        },
    },
    {
        id: '0024-repair-customer-feedback',
        apply: async () => {
            await ensureColumn('RepairOrder', 'customerBelongings', 'TEXT');
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "RepairFeedback" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "repairOrderId" TEXT NOT NULL UNIQUE,
          "rating" INTEGER NOT NULL,
          "comment" TEXT,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "RepairFeedback_repairOrderId_fkey"
            FOREIGN KEY ("repairOrderId") REFERENCES "RepairOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE
        )
      `;
        },
    },
    {
        id: '0025-inventory-dismantling',
        apply: async () => {
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "Dismantling" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "sourceDescription" TEXT NOT NULL,
          "supplierId" TEXT NOT NULL,
          "warehouseId" TEXT NOT NULL,
          "purchaseCost" REAL NOT NULL,
          "branchId" TEXT,
          "createdById" TEXT,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "Dismantling_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
          CONSTRAINT "Dismantling_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "DismantlingItem" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "dismantlingId" TEXT NOT NULL,
          "itemId" TEXT NOT NULL,
          "quantity" INTEGER NOT NULL,
          "allocatedCost" REAL NOT NULL,
          "unitCost" REAL NOT NULL,
          CONSTRAINT "DismantlingItem_dismantlingId_fkey" FOREIGN KEY ("dismantlingId") REFERENCES "Dismantling"("id") ON DELETE CASCADE ON UPDATE CASCADE,
          CONSTRAINT "DismantlingItem_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "DismantlingItem_dismantlingId_itemId_key" ON "DismantlingItem"("dismantlingId", "itemId")`;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "Dismantling_supplierId_createdAt_idx" ON "Dismantling"("supplierId", "createdAt")`;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "Dismantling_warehouseId_createdAt_idx" ON "Dismantling"("warehouseId", "createdAt")`;
        },
    },
    {
        id: '0026-supplier-return-resolution',
        apply: async () => {
            await ensureColumn('PurchaseReturn', 'supplierResolutionStatus', "TEXT NOT NULL DEFAULT 'PENDING'");
            await ensureColumn('PurchaseReturn', 'expectedResolutionDate', 'DATETIME');
            await ensureColumn('PurchaseReturn', 'supplierCreditNoteNumber', 'TEXT');
            await ensureColumn('PurchaseReturn', 'supplierResolvedAt', 'DATETIME');
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "PurchaseReturn_supplierResolutionStatus_expectedResolutionDate_idx" ON "PurchaseReturn"("supplierResolutionStatus", "expectedResolutionDate")`;
        },
    },
    {
        id: '0027-employee-advances-and-custody',
        apply: async () => {
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "EmployeeAdvance" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "employeeId" TEXT NOT NULL,
          "totalAmount" REAL NOT NULL,
          "remainingAmount" REAL NOT NULL,
          "installmentAmount" REAL NOT NULL,
          "status" TEXT NOT NULL DEFAULT 'ACTIVE',
          "notes" TEXT,
          "cashTransactionId" TEXT,
          "createdById" TEXT,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "EmployeeAdvance_employeeId_fkey"
            FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
          CONSTRAINT "EmployeeAdvance_cashTransactionId_fkey"
            FOREIGN KEY ("cashTransactionId") REFERENCES "CashTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "EmployeeAdvanceRepayment" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "advanceId" TEXT NOT NULL,
          "payrollId" TEXT,
          "cashTransactionId" TEXT,
          "amount" REAL NOT NULL,
          "method" TEXT NOT NULL,
          "notes" TEXT,
          "createdById" TEXT,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "EmployeeAdvanceRepayment_advanceId_fkey"
            FOREIGN KEY ("advanceId") REFERENCES "EmployeeAdvance"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
          CONSTRAINT "EmployeeAdvanceRepayment_payrollId_fkey"
            FOREIGN KEY ("payrollId") REFERENCES "Payroll"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
          CONSTRAINT "EmployeeAdvanceRepayment_cashTransactionId_fkey"
            FOREIGN KEY ("cashTransactionId") REFERENCES "CashTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "EmployeeCustody" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "employeeId" TEXT NOT NULL,
          "itemName" TEXT NOT NULL,
          "serialNumber" TEXT,
          "quantity" INTEGER NOT NULL,
          "returnedQuantity" INTEGER NOT NULL DEFAULT 0,
          "conditionAtIssue" TEXT NOT NULL,
          "status" TEXT NOT NULL DEFAULT 'OPEN',
          "notes" TEXT,
          "issuedById" TEXT,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "EmployeeCustody_employeeId_fkey"
            FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "EmployeeCustodyMovement" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "custodyId" TEXT NOT NULL,
          "type" TEXT NOT NULL,
          "quantity" INTEGER NOT NULL,
          "condition" TEXT,
          "notes" TEXT,
          "createdById" TEXT,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "EmployeeCustodyMovement_custodyId_fkey"
            FOREIGN KEY ("custodyId") REFERENCES "EmployeeCustody"("id") ON DELETE RESTRICT ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "EmployeeAdvance_cashTransactionId_key" ON "EmployeeAdvance"("cashTransactionId")`;
            await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "EmployeeAdvanceRepayment_cashTransactionId_key" ON "EmployeeAdvanceRepayment"("cashTransactionId")`;
            await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "EmployeeAdvanceRepayment_advanceId_payrollId_key" ON "EmployeeAdvanceRepayment"("advanceId", "payrollId")`;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "EmployeeAdvance_employeeId_status_createdAt_idx" ON "EmployeeAdvance"("employeeId", "status", "createdAt")`;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "EmployeeAdvanceRepayment_advanceId_createdAt_idx" ON "EmployeeAdvanceRepayment"("advanceId", "createdAt")`;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "EmployeeCustody_employeeId_status_createdAt_idx" ON "EmployeeCustody"("employeeId", "status", "createdAt")`;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "EmployeeCustodyMovement_custodyId_createdAt_idx" ON "EmployeeCustodyMovement"("custodyId", "createdAt")`;
            await prisma_1.prisma.$executeRaw `
        INSERT OR IGNORE INTO "Account" ("id", "code", "nameAr", "nameEn", "type", "isSystem", "createdAt", "updatedAt")
        VALUES ('acc-1260', '1260', 'سلف الموظفين', 'Employee Advances Receivable', 'ASSET', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      `;
        },
    },
    {
        id: '0028-fx-item-pricing-and-kits',
        apply: async () => {
            await ensureColumn('Item', 'currency', "TEXT NOT NULL DEFAULT 'EGP'");
            await ensureColumn('Item', 'foreignPrice', 'REAL NOT NULL DEFAULT 0');
            await ensureColumn('Item', 'profitMarginPct', 'REAL NOT NULL DEFAULT 25');
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "ExchangeRate" (
          "currencyCode" TEXT NOT NULL PRIMARY KEY,
          "globalRate" REAL NOT NULL,
          "addedMargin" REAL NOT NULL DEFAULT 0,
          "roundTo" REAL NOT NULL DEFAULT 5,
          "source" TEXT NOT NULL DEFAULT 'MANUAL',
          "updatedAt" DATETIME NOT NULL
        )
      `;
            await prisma_1.prisma.$executeRaw `
        INSERT OR IGNORE INTO "ExchangeRate" ("currencyCode", "globalRate", "addedMargin", "roundTo", "source", "updatedAt")
        VALUES ('EGP', 1, 0, 0, 'SYSTEM', CURRENT_TIMESTAMP)
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "PartKit" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "code" TEXT NOT NULL,
          "name" TEXT NOT NULL,
          "description" TEXT,
          "discountPercent" REAL NOT NULL DEFAULT 0,
          "active" BOOLEAN NOT NULL DEFAULT true,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `;
            await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "PartKit_code_key" ON "PartKit"("code")`;
            await ensureColumn('SalesInvoiceItem', 'kitId', 'TEXT REFERENCES "PartKit"("id") ON DELETE SET NULL ON UPDATE CASCADE');
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "PartKitComponent" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "kitId" TEXT NOT NULL,
          "itemId" TEXT,
          "childKitId" TEXT,
          "quantity" INTEGER NOT NULL,
          CONSTRAINT "PartKitComponent_kitId_fkey"
            FOREIGN KEY ("kitId") REFERENCES "PartKit"("id") ON DELETE CASCADE ON UPDATE CASCADE,
          CONSTRAINT "PartKitComponent_itemId_fkey"
            FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
          CONSTRAINT "PartKitComponent_childKitId_fkey"
            FOREIGN KEY ("childKitId") REFERENCES "PartKit"("id") ON DELETE RESTRICT ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "ItemAlternative" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "itemId" TEXT NOT NULL,
          "alternativeItemId" TEXT NOT NULL,
          CONSTRAINT "ItemAlternative_itemId_fkey"
            FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE CASCADE ON UPDATE CASCADE,
          CONSTRAINT "ItemAlternative_alternativeItemId_fkey"
            FOREIGN KEY ("alternativeItemId") REFERENCES "Item"("id") ON DELETE CASCADE ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "ItemAlternative_itemId_alternativeItemId_key" ON "ItemAlternative"("itemId", "alternativeItemId")`;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "ItemAlternative_alternativeItemId_idx" ON "ItemAlternative"("alternativeItemId")`;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "PartKitComponent_kitId_idx" ON "PartKitComponent"("kitId")`;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "PartKitComponent_itemId_idx" ON "PartKitComponent"("itemId")`;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "PartKitComponent_childKitId_idx" ON "PartKitComponent"("childKitId")`;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "SalesInvoiceItem_kitId_idx" ON "SalesInvoiceItem"("kitId")`;
        },
    },
    {
        id: '0029-item-price-tier-columns',
        apply: async () => {
            await ensureColumn('Item', 'wholesaleSellPrice', 'REAL NOT NULL DEFAULT 0');
            await ensureColumn('Item', 'workshopSellPrice', 'REAL NOT NULL DEFAULT 0');
        },
    },
    {
        id: '0030-manual-appointment-customer-vehicle',
        apply: async () => {
            await prisma_1.prisma.$transaction(async (transaction) => {
                await transaction.$executeRaw `
          CREATE TABLE IF NOT EXISTS "Appointment" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "appointmentNumber" TEXT NOT NULL UNIQUE,
            "customerId" TEXT,
            "customerName" TEXT,
            "vehicleId" TEXT,
            "vehicleName" TEXT,
            "branchId" TEXT,
            "startsAt" DATETIME NOT NULL,
            "endsAt" DATETIME NOT NULL,
            "serviceName" TEXT NOT NULL,
            "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
            "notes" TEXT,
            "repairOrderId" TEXT,
            "reminderSentAt" DATETIME,
            "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
          )
        `;
                await transaction.$executeRaw `DROP TABLE IF EXISTS "Appointment_manual_0030"`;
                await transaction.$executeRaw `
          CREATE TABLE "Appointment_manual_0030" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "appointmentNumber" TEXT NOT NULL UNIQUE,
            "customerId" TEXT,
            "customerName" TEXT,
            "vehicleId" TEXT,
            "vehicleName" TEXT,
            "branchId" TEXT,
            "startsAt" DATETIME NOT NULL,
            "endsAt" DATETIME NOT NULL,
            "serviceName" TEXT NOT NULL,
            "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
            "notes" TEXT,
            "repairOrderId" TEXT,
            "reminderSentAt" DATETIME,
            "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT "Appointment_manual_0030_customerId_fkey"
              FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE,
            CONSTRAINT "Appointment_manual_0030_vehicleId_fkey"
              FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE,
            CONSTRAINT "Appointment_manual_0030_branchId_fkey"
              FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE
          )
        `;
                await transaction.$executeRaw `
          INSERT INTO "Appointment_manual_0030" (
            "id", "appointmentNumber", "customerId", "vehicleId", "branchId",
            "startsAt", "endsAt", "serviceName", "status", "notes", "repairOrderId",
            "reminderSentAt", "createdAt", "updatedAt"
          )
          SELECT
            "id", "appointmentNumber", "customerId", "vehicleId", "branchId",
            "startsAt", "endsAt", "serviceName", "status", "notes", "repairOrderId",
            "reminderSentAt", "createdAt", "updatedAt"
          FROM "Appointment"
        `;
                await transaction.$executeRaw `DROP TABLE "Appointment"`;
                await transaction.$executeRaw `ALTER TABLE "Appointment_manual_0030" RENAME TO "Appointment"`;
                await transaction.$executeRaw `CREATE INDEX IF NOT EXISTS "Appointment_startsAt_status_idx" ON "Appointment"("startsAt", "status")`;
                await transaction.$executeRaw `CREATE INDEX IF NOT EXISTS "Appointment_customerId_startsAt_idx" ON "Appointment"("customerId", "startsAt")`;
                await transaction.$executeRaw `CREATE INDEX IF NOT EXISTS "Appointment_vehicleId_startsAt_idx" ON "Appointment"("vehicleId", "startsAt")`;
            });
        },
    },
    {
        id: '0031-repair-sublet-parties',
        apply: async () => {
            await ensureColumn('RepairSublet', 'supplierId', 'TEXT');
            await ensureColumn('RepairSublet', 'technicianId', 'TEXT');
            await ensureColumn('RepairSublet', 'technicianCommissionRate', 'REAL NOT NULL DEFAULT 0');
            await ensureColumn('RepairSublet', 'technicianCommissionAmount', 'REAL NOT NULL DEFAULT 0');
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "RepairSublet_supplierId_idx" ON "RepairSublet"("supplierId")`;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "RepairSublet_technicianId_idx" ON "RepairSublet"("technicianId")`;
        },
    },
    {
        id: '0032-repair-sublet-parties-repair',
        apply: async () => {
            await ensureColumn('RepairSublet', 'supplierId', 'TEXT');
            await ensureColumn('RepairSublet', 'technicianId', 'TEXT');
            await ensureColumn('RepairSublet', 'technicianCommissionRate', 'REAL NOT NULL DEFAULT 0');
            await ensureColumn('RepairSublet', 'technicianCommissionAmount', 'REAL NOT NULL DEFAULT 0');
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "RepairSublet_supplierId_idx" ON "RepairSublet"("supplierId")`;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "RepairSublet_technicianId_idx" ON "RepairSublet"("technicianId")`;
        },
    },
    {
        id: '0033-workshop-teams-and-free-parts',
        apply: async () => {
            await prisma_1.prisma.$transaction(async (transaction) => {
                await transaction.$executeRaw `
          CREATE TABLE IF NOT EXISTS "RepairOrderTechnician" (
            "repairOrderId" TEXT NOT NULL,
            "employeeId" TEXT NOT NULL,
            "assignedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY ("repairOrderId", "employeeId"),
            CONSTRAINT "RepairOrderTechnician_repairOrderId_fkey"
              FOREIGN KEY ("repairOrderId") REFERENCES "RepairOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE,
            CONSTRAINT "RepairOrderTechnician_employeeId_fkey"
              FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE
          )
        `;
                await transaction.$executeRaw `
          INSERT OR IGNORE INTO "RepairOrderTechnician" ("repairOrderId", "employeeId")
          SELECT "id", "technicianId" FROM "RepairOrder" WHERE "technicianId" IS NOT NULL
        `;
                await transaction.$executeRaw `
          CREATE TABLE "RepairPart_new" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "repairOrderId" TEXT NOT NULL,
            "itemId" TEXT,
            "description" TEXT,
            "warehouseId" TEXT,
            "requestedQty" INTEGER NOT NULL DEFAULT 1,
            "issuedQty" INTEGER NOT NULL DEFAULT 0,
            "usedQty" INTEGER NOT NULL DEFAULT 0,
            "returnedQty" INTEGER NOT NULL DEFAULT 0,
            "unitPrice" REAL NOT NULL DEFAULT 0,
            "costPrice" REAL NOT NULL DEFAULT 0,
            "total" REAL NOT NULL DEFAULT 0,
            "status" TEXT NOT NULL DEFAULT 'REQUESTED',
            "requestedById" TEXT,
            "issuedAt" DATETIME,
            "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT "RepairPart_repairOrderId_fkey"
              FOREIGN KEY ("repairOrderId") REFERENCES "RepairOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE,
            CONSTRAINT "RepairPart_itemId_fkey"
              FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE SET NULL ON UPDATE CASCADE,
            CONSTRAINT "RepairPart_warehouseId_fkey"
              FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE
          )
        `;
                await transaction.$executeRaw `
          INSERT INTO "RepairPart_new" (
            "id", "repairOrderId", "itemId", "warehouseId", "requestedQty",
            "issuedQty", "usedQty", "returnedQty", "unitPrice", "costPrice",
            "total", "status", "requestedById", "issuedAt", "createdAt"
          )
          SELECT
            "id", "repairOrderId", "itemId", "warehouseId", "requestedQty",
            "issuedQty", "usedQty", "returnedQty", "unitPrice", "costPrice",
            "total", "status", "requestedById", "issuedAt", "createdAt"
          FROM "RepairPart"
        `;
                await transaction.$executeRaw `DROP TABLE "RepairPart"`;
                await transaction.$executeRaw `ALTER TABLE "RepairPart_new" RENAME TO "RepairPart"`;
            });
        },
    },
    {
        id: '0034-sales-return-source-warehouse',
        apply: async () => {
            await ensureColumn('SalesInvoiceItem', 'warehouseId', 'TEXT REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE');
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "SalesInvoiceItem_warehouseId_idx" ON "SalesInvoiceItem"("warehouseId")`;
            await prisma_1.prisma.$executeRaw `
        UPDATE "SalesInvoiceItem"
        SET "warehouseId" = (
          SELECT MIN("RepairPart"."warehouseId")
          FROM "RepairPart"
          INNER JOIN "SalesInvoice" ON "SalesInvoice"."repairOrderId" = "RepairPart"."repairOrderId"
          WHERE "SalesInvoice"."id" = "SalesInvoiceItem"."invoiceId"
            AND "RepairPart"."itemId" = "SalesInvoiceItem"."itemId"
            AND "RepairPart"."usedQty" = "SalesInvoiceItem"."quantity"
            AND "RepairPart"."unitPrice" = "SalesInvoiceItem"."unitPrice"
            AND "RepairPart"."costPrice" = "SalesInvoiceItem"."costPrice"
            AND "RepairPart"."warehouseId" IS NOT NULL
          GROUP BY "RepairPart"."repairOrderId"
          HAVING COUNT(DISTINCT "RepairPart"."warehouseId") = 1
        )
        WHERE "SalesInvoiceItem"."warehouseId" IS NULL
          AND "SalesInvoiceItem"."itemType" = 'PART'
          AND "SalesInvoiceItem"."itemId" IS NOT NULL
      `;
        },
    },
    {
        id: '0035-branch-warehouse-staff',
        apply: async () => {
            await ensureColumn('Branch', 'city', 'TEXT');
            await ensureColumn('Branch', 'managerUserId', 'TEXT REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE');
            await ensureColumn('Warehouse', 'managerUserId', 'TEXT REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE');
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "Branch_managerUserId_idx" ON "Branch"("managerUserId")`;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "Warehouse_managerUserId_idx" ON "Warehouse"("managerUserId")`;
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "BranchEmployee" (
          "branchId" TEXT NOT NULL,
          "employeeId" TEXT NOT NULL,
          "assignedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY ("branchId", "employeeId"),
          CONSTRAINT "BranchEmployee_branchId_fkey"
            FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE CASCADE ON UPDATE CASCADE,
          CONSTRAINT "BranchEmployee_employeeId_fkey"
            FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "WarehouseEmployee" (
          "warehouseId" TEXT NOT NULL,
          "employeeId" TEXT NOT NULL,
          "assignedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY ("warehouseId", "employeeId"),
          CONSTRAINT "WarehouseEmployee_warehouseId_fkey"
            FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE CASCADE ON UPDATE CASCADE,
          CONSTRAINT "WarehouseEmployee_employeeId_fkey"
            FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "BranchEmployee_employeeId_idx" ON "BranchEmployee"("employeeId")`;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "WarehouseEmployee_employeeId_idx" ON "WarehouseEmployee"("employeeId")`;
            await prisma_1.prisma.$executeRaw `
        INSERT OR IGNORE INTO "BranchEmployee" ("branchId", "employeeId")
        SELECT "Employee"."branchId", "Employee"."id"
        FROM "Employee"
        INNER JOIN "Branch" ON "Branch"."id" = "Employee"."branchId"
        WHERE "Employee"."branchId" IS NOT NULL
      `;
        },
    },
    {
        id: '0036-repair-estimate-item-links',
        apply: async () => {
            await ensureColumn('RepairLabor', 'estimateItemId', 'TEXT REFERENCES "RepairEstimateItem"("id") ON DELETE SET NULL ON UPDATE CASCADE');
            await ensureColumn('RepairPart', 'estimateItemId', 'TEXT REFERENCES "RepairEstimateItem"("id") ON DELETE SET NULL ON UPDATE CASCADE');
            await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "RepairLabor_estimateItemId_key" ON "RepairLabor"("estimateItemId")`;
            await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "RepairPart_estimateItemId_key" ON "RepairPart"("estimateItemId")`;
            await prisma_1.prisma.$executeRaw `
        UPDATE "RepairPart"
        SET "estimateItemId" = (
          SELECT estimateItem."id"
          FROM "RepairEstimateItem" estimateItem
          INNER JOIN "RepairEstimate" estimate ON estimate."id" = estimateItem."estimateId"
          WHERE estimate."repairOrderId" = "RepairPart"."repairOrderId"
            AND estimateItem."type" = 'PART'
            AND estimateItem."itemId" = "RepairPart"."itemId"
            AND estimateItem."quantity" = "RepairPart"."requestedQty"
            AND estimateItem."unitPrice" = "RepairPart"."unitPrice"
          LIMIT 1
        )
        WHERE "RepairPart"."estimateItemId" IS NULL
          AND "RepairPart"."itemId" IS NOT NULL
          AND (
            SELECT COUNT(*)
            FROM "RepairEstimateItem" estimateItem
            INNER JOIN "RepairEstimate" estimate ON estimate."id" = estimateItem."estimateId"
            WHERE estimate."repairOrderId" = "RepairPart"."repairOrderId"
              AND estimateItem."type" = 'PART'
              AND estimateItem."itemId" = "RepairPart"."itemId"
              AND estimateItem."quantity" = "RepairPart"."requestedQty"
              AND estimateItem."unitPrice" = "RepairPart"."unitPrice"
          ) = 1
          AND (
            SELECT COUNT(*)
            FROM "RepairPart" candidate
            WHERE candidate."repairOrderId" = "RepairPart"."repairOrderId"
              AND candidate."itemId" = "RepairPart"."itemId"
              AND candidate."requestedQty" = "RepairPart"."requestedQty"
              AND candidate."unitPrice" = "RepairPart"."unitPrice"
          ) = 1
      `;
            await prisma_1.prisma.$executeRaw `
        UPDATE "RepairLabor"
        SET "estimateItemId" = (
          SELECT estimateItem."id"
          FROM "RepairEstimateItem" estimateItem
          INNER JOIN "RepairEstimate" estimate ON estimate."id" = estimateItem."estimateId"
          WHERE estimate."repairOrderId" = "RepairLabor"."repairOrderId"
            AND estimateItem."type" = 'LABOR'
            AND estimateItem."description" = "RepairLabor"."serviceName"
            AND estimateItem."unitPrice" = "RepairLabor"."rate"
            AND estimateItem."total" = "RepairLabor"."total"
          LIMIT 1
        )
        WHERE "RepairLabor"."estimateItemId" IS NULL
          AND (
            SELECT COUNT(*)
            FROM "RepairEstimateItem" estimateItem
            INNER JOIN "RepairEstimate" estimate ON estimate."id" = estimateItem."estimateId"
            WHERE estimate."repairOrderId" = "RepairLabor"."repairOrderId"
              AND estimateItem."type" = 'LABOR'
              AND estimateItem."description" = "RepairLabor"."serviceName"
              AND estimateItem."unitPrice" = "RepairLabor"."rate"
              AND estimateItem."total" = "RepairLabor"."total"
          ) = 1
          AND (
            SELECT COUNT(*)
            FROM "RepairLabor" candidate
            WHERE candidate."repairOrderId" = "RepairLabor"."repairOrderId"
              AND candidate."serviceName" = "RepairLabor"."serviceName"
              AND candidate."rate" = "RepairLabor"."rate"
              AND candidate."total" = "RepairLabor"."total"
          ) = 1
      `;
        },
    },
    {
        id: '0032-pos-units-loyalty-delivery-fields',
        apply: async () => {
            await ensureColumn('Item', 'listPrice', 'REAL NOT NULL DEFAULT 0');
            await ensureColumn('Customer', 'isTechnician', 'BOOLEAN NOT NULL DEFAULT false');
            await ensureColumn('Customer', 'loyaltyPoints', 'REAL NOT NULL DEFAULT 0');
            await ensureColumn('SalesInvoice', 'isQuotation', 'BOOLEAN NOT NULL DEFAULT false');
            await ensureColumn('SalesInvoice', 'technicianId', 'TEXT');
            await ensureColumn('SalesInvoice', 'vehiclePlate', 'TEXT');
            await ensureColumn('SalesInvoiceItem', 'unitId', 'TEXT');
            await ensureColumn('SalesInvoiceItem', 'isFree', 'BOOLEAN NOT NULL DEFAULT false');
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "ItemUnit" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "itemId" TEXT NOT NULL,
          "unitName" TEXT NOT NULL,
          "conversionFactor" REAL NOT NULL DEFAULT 1,
          "barcode" TEXT,
          "retailPrice" REAL NOT NULL DEFAULT 0,
          "wholesalePrice" REAL NOT NULL DEFAULT 0,
          "fleetPrice" REAL NOT NULL DEFAULT 0,
          CONSTRAINT "ItemUnit_itemId_fkey"
            FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE CASCADE ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `CREATE UNIQUE INDEX IF NOT EXISTS "ItemUnit_itemId_unitName_key" ON "ItemUnit"("itemId", "unitName")`;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "ItemUnit_barcode_idx" ON "ItemUnit"("barcode")`;
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "LoyaltyPointsLog" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "technicianId" TEXT NOT NULL,
          "invoiceId" TEXT,
          "points" REAL NOT NULL,
          "notes" TEXT,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "LoyaltyPointsLog_technicianId_fkey"
            FOREIGN KEY ("technicianId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
          CONSTRAINT "LoyaltyPointsLog_invoiceId_fkey"
            FOREIGN KEY ("invoiceId") REFERENCES "SalesInvoice"("id") ON DELETE SET NULL ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "LoyaltyPointsLog_technicianId_createdAt_idx" ON "LoyaltyPointsLog"("technicianId", "createdAt")`;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "LoyaltyPointsLog_invoiceId_idx" ON "LoyaltyPointsLog"("invoiceId")`;
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "DeliveryNote" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "invoiceId" TEXT NOT NULL,
          "deliveryDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "notes" TEXT,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "DeliveryNote_invoiceId_fkey"
            FOREIGN KEY ("invoiceId") REFERENCES "SalesInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE
        )
      `;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "DeliveryNote_invoiceId_deliveryDate_idx" ON "DeliveryNote"("invoiceId", "deliveryDate")`;
            await prisma_1.prisma.$executeRaw `CREATE INDEX IF NOT EXISTS "SalesInvoiceItem_unitId_idx" ON "SalesInvoiceItem"("unitId")`;
        },
    },
    {
        id: '0033-ai-settings',
        apply: async () => {
            await prisma_1.prisma.$executeRaw `
        CREATE TABLE IF NOT EXISTS "AiSetting" (
          "id" INTEGER NOT NULL PRIMARY KEY DEFAULT 1,
          "encryptedKey" TEXT,
          "model" TEXT NOT NULL DEFAULT 'gemini-3.5-flash-lite',
          "enableSearch" BOOLEAN NOT NULL DEFAULT false,
          "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `;
            await prisma_1.prisma.$executeRaw `
        INSERT OR IGNORE INTO "AiSetting" ("id", "model", "enableSearch", "updatedAt")
        VALUES (1, 'gemini-3.5-flash-lite', false, CURRENT_TIMESTAMP)
      `;
        },
    },
    {
        id: '0034-gemini-default-model',
        apply: async () => {
            await ensureColumn('AiSetting', 'model', "TEXT NOT NULL DEFAULT 'gemini-3.5-flash-lite'");
            await prisma_1.prisma.$executeRaw `
        UPDATE "AiSetting"
        SET "model" = 'gemini-3.5-flash-lite',
            "updatedAt" = CURRENT_TIMESTAMP
        WHERE "id" = 1
          AND (TRIM(COALESCE("model", '')) = ''
            OR "model" IN ('gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-2.5-flash-lite', 'gemini-4-hydrogen'))
      `;
            await prisma_1.prisma.$executeRaw `
        INSERT OR IGNORE INTO "AiSetting" ("id", "model", "enableSearch", "updatedAt")
        VALUES (1, 'gemini-3.5-flash-lite', false, CURRENT_TIMESTAMP)
      `;
        },
    },
];
const runMigrations = async () => {
    await prisma_1.prisma.$executeRaw `
    CREATE TABLE IF NOT EXISTS "_AppMigration" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "appliedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `;
    for (const migration of migrations) {
        const applied = await prisma_1.prisma.$queryRaw `
      SELECT "id" FROM "_AppMigration" WHERE "id" = ${migration.id} LIMIT 1
    `;
        if (applied.length > 0)
            continue;
        console.log(`Applying database migration ${migration.id}`);
        await migration.apply();
        await prisma_1.prisma.$executeRaw `
      INSERT INTO "_AppMigration" ("id", "appliedAt") VALUES (${migration.id}, CURRENT_TIMESTAMP)
    `;
    }
};
runMigrations()
    .catch((error) => {
    console.error('Database migration failed:', error);
    process.exitCode = 1;
})
    .finally(() => prisma_1.prisma.$disconnect());
