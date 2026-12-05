# Data Architecture & Persistence Layer

The application persists its operational data in one SQLite database accessed through Prisma, with a separate browser-side IndexedDB store for offline response caching and queued edits. The Prisma schema currently defines more than 80 entities; the diagram below focuses on core relationships across inventory, purchasing, sales, workshop, HR, and finance.

## Database Configuration

| Service / Module | DB Type | Profile | Driver | Connection | Migration Tool |
|---|---|---|---|---|---|
| Backend application | SQLite | Local and production | Prisma Client SQLite engine | File-backed database selected from the server environment; production uses a persistent data volume | Startup migration code in `server/src/migrate.ts`; Prisma schema; Prisma `db push` for initial database creation |
| Browser offline cache | IndexedDB | Browser / installed PWA | Browser IndexedDB API | Origin-local database scoped by a hash of the authenticated token | Versioned object-store upgrade logic in `client/src/services/offlineCache.ts` |

The backend modules share one database file; there are no separate database profiles or server-side cache providers. The app uses explicit Prisma transactions for multi-record mutations. Database backups and restore are handled by server utilities rather than a managed database service.

## Data Ownership per Service

| Service / Module | Tables Owned | ORM Framework | Caching | Notes |
|---|---|---|---|---|
| Identity and access | User, Role, Branch, PasswordResetRequest, AuditLog | Prisma Client | None | User-to-employee link is optional and unique |
| Inventory | Item, ItemCategory, Unit, Warehouse, WarehouseLocation, StockBalance, StockTransaction, InventoryCount, InventoryCountItem, InventoryAdjustment, WarehouseTransfer | Prisma Client | Browser response cache for eligible reads | Stock transactions are the audit ledger for quantity changes |
| Procurement | Supplier, PurchaseRequest, PurchaseRequestItem, PurchaseInvoice, PurchaseInvoiceItem, PurchaseReturn, PurchaseReturnItem, SupplierPriceComparison | Prisma Client | None | Supplier price comparisons are stored snapshots; invoice items provide purchase-price history |
| Customers and workshop | Customer, Vehicle, RepairOrder, RepairInspection, RepairEstimate, RepairPart, RepairLabor, RepairTask, RepairSublet, RepairWarrantyClaim, RepairAttachment | Prisma Client | Browser response cache for eligible reads | Customer and supplier records remain separate entities; a supplier may link to one customer record |
| Sales | SalesInvoice, SalesInvoiceItem, InvoicePayment, SalesReturn, SalesReturnItem, PosHeldInvoice, TrialIssue, TrialIssueItem | Prisma Client | Browser response cache for eligible reads | Sales and maintenance invoices share the sales invoice model |
| Human resources | Employee, JobTitle, Attendance, Commission, Payroll, SalaryAdjustment, HrSetting | Prisma Client | None | User accounts are optional for employees; unapplied monthly adjustments are linked when a payroll is generated |
| Finance and accounting | Account, AccountingJournal, JournalEntry, JournalEntryLine, CustomerSupplierClearing, Cashbox, CashTransaction, Bank, BankTransaction, Cheque, Expense, Revenue | Prisma Client | None | Posted accounting entries use balanced journal lines; customer-supplier clearing has its own record and journal link |
| Integrations and operations | NotificationIntegration, NotificationDelivery, EtaDocument, BankReconciliation, BankStatementLine, OfflineMutationReceipt | Prisma Client | IndexedDB queue on the client | ETA records/configuration exist, but real tax submission requires external enrollment and credentials |

## Entity Model

The authoritative, complete entity definitions and constraints are in `server/prisma/schema.prisma`. The diagram aggregates the core entities; smaller join, settings, notification, and reporting models are omitted for readability.

<!-- mermaid-checked: every attribute is `<type> <name> [<key>] ["<description>"]` with at most one of PK/FK/UK, no \n in descriptions, no {} in descriptions, every relationship label is double-quoted -->
```mermaid
erDiagram
    Role ||--o{ User : "grants"
    Branch o|--o{ User : "assigns"
    Branch o|--o{ Employee : "employs"
    Employee o|--o| User : "may link"
    JobTitle ||--o{ Employee : "classifies"
    Employee ||--o{ Attendance : "records"
    Employee ||--o{ Payroll : "receives"
    Employee ||--o{ SalaryAdjustment : "earns or incurs"
    Payroll o|--o{ SalaryAdjustment : "applies"
    Customer ||--o{ Vehicle : "owns"
    Customer ||--o{ RepairOrder : "requests"
    Customer ||--o{ CustomerSupplierClearing : "clears"
    Supplier ||--o{ CustomerSupplierClearing : "clears"
    Vehicle ||--o{ RepairOrder : "is serviced"
    Branch o|--o{ RepairOrder : "handles"
    RepairOrder ||--o| SalesInvoice : "billed by"
    ItemCategory ||--o{ Item : "groups"
    Unit ||--o{ Item : "measures"
    Item ||--o{ StockBalance : "has stock"
    Warehouse ||--o{ StockBalance : "stores"
    Item ||--o{ StockTransaction : "moves"
    Warehouse ||--o{ StockTransaction : "records"
    Supplier ||--o{ PurchaseInvoice : "sells to"
    Warehouse ||--o{ PurchaseInvoice : "receives"
    Branch o|--o{ PurchaseInvoice : "records"
    PurchaseInvoice ||--o{ PurchaseInvoiceItem : "contains"
    Item ||--o{ PurchaseInvoiceItem : "purchased as"
    Customer o|--o{ SalesInvoice : "buys"
    Branch o|--o{ SalesInvoice : "records"
    SalesInvoice ||--o{ SalesInvoiceItem : "contains"
    Item o|--o{ SalesInvoiceItem : "sold as"
    AccountingJournal ||--o{ JournalEntry : "groups"
    JournalEntry ||--o{ JournalEntryLine : "contains"
    JournalEntry ||--o| CustomerSupplierClearing : "records"
    Account ||--o{ JournalEntryLine : "posts to"
    Cashbox ||--o{ CashTransaction : "records"
    Role {
        string id PK
        string name UK
        string permissions
    }
    User {
        string id PK
        string roleId FK
        string branchId FK
        string employeeId UK
        string passwordHash
    }
    Branch {
        string id PK
        string code UK
        string name
    }
    Employee {
        string id PK
        string jobId FK
        string branchId FK
        string nationalId UK
        decimal salary
    }
    JobTitle {
        string id PK
        string name UK
    }
    Attendance {
        string id PK
        string employeeId FK
        datetime date
        int workMinutes
    }
    Payroll {
        string id PK
        string employeeId FK
        int month
        int year
        decimal netSalary
    }
    SalaryAdjustment {
        string id PK
        string employeeId FK
        string payrollId FK
        int month
        int year
        string type
        decimal amount
    }
    Customer {
        string id PK
        string code UK
        string name
        string phone
    }
    CustomerSupplierClearing {
        string id PK
        string referenceNumber UK
        string customerId FK
        string supplierId FK
        decimal amount
        string journalEntryId FK
        datetime createdAt
    }
    Vehicle {
        string id PK
        string customerId FK
        string plateNumber UK
        string vin UK
    }
    RepairOrder {
        string id PK
        string customerId FK
        string vehicleId FK
        string branchId FK
        string status
    }
    ItemCategory {
        string id PK
        string name UK
    }
    Unit {
        string id PK
        string name UK
    }
    Item {
        string id PK
        string sku UK
        string barcode UK
        string categoryId FK
        string unitId FK
        decimal sellPrice
        decimal wholesaleSellPrice
        decimal workshopSellPrice
    }
    Warehouse {
        string id PK
        string branchId FK
        string name
    }
    StockBalance {
        string id PK
        string itemId FK
        string warehouseId FK
        int quantity
        int reservedQty
    }
    StockTransaction {
        string id PK
        string itemId FK
        string warehouseId FK
        int quantity
        decimal unitCost
    }
    Supplier {
        string id PK
        string code UK
        string customerId UK
        string name
    }
    PurchaseInvoice {
        string id PK
        string supplierId FK
        string warehouseId FK
        string branchId FK
        decimal grandTotal
    }
    PurchaseInvoiceItem {
        string id PK
        string invoiceId FK
        string itemId FK
        int quantity
        decimal unitPrice
    }
    SalesInvoice {
        string id PK
        string customerId FK
        string repairOrderId UK
        string branchId FK
        decimal remainingAmount
    }
    SalesInvoiceItem {
        string id PK
        string invoiceId FK
        string itemId FK
        int quantity
        decimal unitPrice
    }
    AccountingJournal {
        string id PK
        string code UK
        string nameAr
    }
    JournalEntry {
        string id PK
        string number UK
        string journalId FK
        string referenceId
    }
    JournalEntryLine {
        string id PK
        string entryId FK
        string accountId FK
        decimal debit
        decimal credit
    }
    Account {
        string id PK
        string code UK
        string nameAr
    }
    Cashbox {
        string id PK
        string name UK
        decimal balance
    }
    CashTransaction {
        string id PK
        string cashboxId FK
        decimal amount
        string referenceId
    }
```

## Key Repository Methods

There are no dedicated repository interfaces; Express route and service modules call Prisma Client directly.

| Service / Module | Repository / Source | Notable Methods | Purpose |
|---|---|---|---|
| Inventory | `server/src/routes/items.ts` | `findMany`, `findItemDuplicate`, `create`, `update`, `$transaction` | Catalog search, duplicate checks, import, and atomic stock initialization |
| Procurement | `server/src/routes/purchases.ts` | `supplierPriceComparison.findMany/create`, `purchaseInvoiceItem.findMany` | Persist comparison snapshots and query purchase-price history |
| Workshop | `server/src/routes/workshop.ts` | `repairOrder.findUnique/updateMany`, `$transaction`, `postJournalEntry` | Read repair state and persist linked invoice, payment, stock/accounting effects |
| HR | `server/src/routes/hr.ts` | `generatePayrollForMonth`, `salaryAdjustment.findMany/updateMany`, `payroll.create` | Calculate monthly payroll and link bonuses or deductions atomically |
| Offline idempotency | `server/src/middleware/idempotency.ts` | receipt `findByKey/create/update` | Prevent duplicate processing and replay completed responses |
| Browser offline cache | `client/src/services/offlineCache.ts` | `saveCachedResponse`, `getCachedResponse`, `saveQueuedMutation`, `getQueuedMutations` | Persist eligible JSON reads and pending edits in IndexedDB |

## Caching Strategy

The backend does not use a shared in-memory, Redis, or ORM query cache. The PWA stores eligible JSON responses and offline mutations in IndexedDB; cache entries are scoped by a SHA-256 digest of the login token, limited to 300 responses per scope, and expire after 30 days. Financial and other non-basic edits remain queued for explicit review; only selected basic-record creates are automatically replayed. Server-side idempotency receipts persist the request hash and completed response so a retried offline request cannot silently create a duplicate.

## Data Ownership Boundaries

All backend contexts share one SQLite database and Prisma client. There are logical module boundaries in route and service files, but no database-per-service or REST/event boundary between modules; cross-context relationships are ordinary foreign keys and direct Prisma queries. Multi-row writes use Prisma transactions where atomicity is required. Branch-scoped reads are applied through shared query helpers in relevant modules, but the database itself is not partitioned by branch.

### Data Classification & Sensitivity

| Entity | Sensitive Fields | Classification | Controls in Place |
|---|---|---|---|
| User | fullName, email, phone, passwordHash, mfaSecret | PII and authentication secrets | Passwords are stored as hashes; MFA secrets use authenticated encryption; role permissions and login throttling are present. The SQLite file itself is not encrypted by the application. |
| Customer | name, phone, mobile, email, address, taxNumber | PII | Access is permission-controlled at the application layer; no field-level encryption or masking is evident in the schema. |
| Supplier | name, phone, mobile, email, address, taxNumber | PII | Access is permission-controlled at the application layer; no field-level encryption or masking is evident in the schema. |
| Employee | name, phone, email, nationalId, salary | PII and employment data | HR and price/cost permissions are enforced in the application; database-level encryption and masking are not configured here. |
| Vehicle | plateNumber, vin, engineNumber, customerId | Identifiable vehicle and customer-linked data | Access is permission-controlled; no field-level encryption or masking is evident in the schema. |
| SalesInvoice and InvoicePayment | payment method and amounts; no PAN or CVV fields | Financial data; no PCI cardholder data stored | Card details are not modeled; payment amounts and methods are stored. |
| RepairInspection | inspection results and vehicle diagnostic details | Vehicle service data; no PHI model identified | Access is permission-controlled; no dedicated PHI or medical-record subsystem is present. |
| AuditLog | ipAddress, details, userId | Operational and potentially identifying data | Audit history is recorded; access and retention depend on application controls and backup policy. |
