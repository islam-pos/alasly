# Core Business Workflows

The application supports an automotive parts retailer and repair workshop, covering customer vehicles, repair estimates, parts and labor, supplier purchasing, employee payroll, and financial records. The workflow below reflects current code behavior, including the new requirement that a repair invoice be fully settled before vehicle handover.

## Domain Entities

| Entity | Service / Bounded Context | Description | Key Relationships |
|---|---|---|---|
| Customer | Customer management | Person or company receiving parts or repair services | Owns vehicles; has sales invoices and repair orders |
| Supplier | Procurement | Vendor supplying stocked items | Has purchase invoices and returns; may link to a customer record |
| CustomerSupplierClearing | Finance and accounting | Auditable offset between linked customer receivable and supplier payable | Links one customer, one supplier, and one balanced journal entry |
| Item | Inventory | Catalog identity, prices, unit, and part compatibility details | Has stock balances and inventory transactions |
| Warehouse | Inventory | Physical stock location within a branch | Owns stock balances and receipts |
| PurchaseInvoice | Procurement | Posted supplier receipt and payable record | Contains item lines and updates supplier and inventory data |
| SupplierPriceComparison | Procurement | Saved normalized supplier-offer comparison | Stores source files, offers, and calculated comparison snapshot |
| Vehicle | Workshop | Customer-owned vehicle and current odometer | Belongs to a customer and has repair orders |
| RepairOrder | Workshop | Work lifecycle for one vehicle visit | Has inspections, estimate, parts, labor, tasks, and optional invoice |
| RepairEstimate | Workshop | Proposed repair work and customer decision | Belongs to a repair order; can be approved through a single-use token |
| SalesInvoice | Sales and finance | Customer charge for parts or maintenance | Has invoice items, payments, and optional repair-order link |
| Employee | HR and workshop | Employee or technician profile | Has attendance, payroll, commissions, and repair assignments |
| Payroll | HR | Monthly draft pay calculation | Belongs to one employee and is unique by month and year |
| SalaryAdjustment | HR | One-time bonus or deduction assigned to a payroll month | Belongs to one employee and is linked to its payroll when generated |
| Partner | Ownership accounting | Business owner for capital, loans, or profit distribution | Has partner movements and profit-distribution lines; not the customer/supplier account entity |

## Service-to-Domain Mapping

| Service | Domain Context | Owned Entities | External Dependencies |
|---|---|---|---|
| Backend inventory routes | Catalog and stock | Item, ItemCategory, Unit, Warehouse, StockBalance, StockTransaction, InventoryCount | Shared SQLite database through Prisma |
| Backend procurement routes | Supplier purchasing | Supplier, PurchaseInvoice, PurchaseReturn, PurchaseRequest, SupplierPriceComparison | Spreadsheet import/export and optional messaging |
| Backend workshop routes | Repair operations | Customer, Vehicle, RepairOrder, RepairEstimate, RepairPart, RepairLabor, RepairTask, RepairSublet | Shared inventory, invoice, customer, and accounting records |
| Backend sales and finance routes | Sales and settlement | SalesInvoice, SalesReturn, InvoicePayment, CashTransaction, BankTransaction | Cashbox/bank records in the same database |
| Backend HR routes | Workforce and payroll | Employee, Attendance, Commission, Payroll, HrSetting | Shared workshop commission records |
| Backend accounting routes | General ledger and ownership | Account, JournalEntry, JournalEntryLine, CustomerSupplierClearing, Partner, PartnerMovement | Shared customer and supplier balances, sales, purchases, cash, and bank records |
| Client PWA | User workflows and offline handling | No server-owned domain entities | API calls plus browser IndexedDB cache and mutation queue |

All server contexts are modules of one application and share the same database. Cross-context data exchange is through direct Prisma queries and foreign keys, not separate services or message brokers.

## Primary Workflows

### Workflow 1: Repair order, invoice, payment, and vehicle handover

1. Staff select or register a customer and vehicle, record intake odometer and complaint, then create inspection details and attachments.
2. The workshop prepares an estimate. A customer decision can be captured through the temporary estimate-approval link.
3. Staff request and issue parts, record technician labor and tasks, and move the repair through its defined lifecycle.
4. Once the order is ready for delivery, the server creates a maintenance invoice inside a transaction. The invoice contains used parts and labor, payment records, customer balance changes, commission rows, and a balanced journal entry.
5. Cash collection requires an available cashbox; card amounts are recorded as invoice payments. Remaining credit increases the customer balance.
6. Handover requires a final invoice, zero balance to the nearest piastre, a complete checklist, recipient name, valid signature image, and an odometer not lower than intake. The server then closes the order and records an audit event.

### Workflow 2: Supplier offer comparison

1. A user imports supplier offers and their source-file names.
2. The comparison service validates each offer, normalizes OEM/part identifiers and Arabic item names, and calculates net unit cost after discount and package quantity.
3. Offers are grouped by normalized part/name; the lowest offer and savings versus the highest offer are calculated. The purchase screen also shows the last 50 approved invoice lines and aggregate minimum, maximum, average, last price, price spread, count, last supplier's current credit term, and recent price trend.
4. The resulting offers and comparison are stored as a JSON snapshot with an audit record. Purchase invoice items separately provide a recent purchase-price history.

Current limitation: comparison does not automatically create a purchase order from the cheapest offer, nor does the saved comparison itself create a supplier liability or stock movement.

### Workflow 3: Monthly payroll generation

1. A manager requests a month and year, or the scheduler runs on the first day of the month in Cairo time for the prior month.
2. The generator selects active employees and processes each employee in a transaction.
3. If that employee/month/year payroll already exists, it is skipped. Otherwise, completed attendance minutes and pending commissions created in the month are aggregated.
4. Basic pay is calculated from salary and standard monthly hours. Unapplied monthly bonuses and deductions are included; a deduction greater than gross pay prevents that employee's payroll from being generated.
5. In the same transaction, the payroll is saved as `DRAFT` and its monthly adjustments are linked to it. Adjustments cannot be added after payroll exists, and unapplied adjustments can be deleted before generation.

Current limitation: payroll generation does not process employee loans or advances, overtime, treasury expenses, or payment status. Failed employee payrolls are returned individually while other employees can still be processed.

### Workflow 4: Blind inventory count and approval

1. The counter selects a warehouse and enters an explicit non-negative whole-number physical quantity for every listed active item; the form does not reveal system balances or variances.
2. On submission, the server reads current warehouse balances and item costs, stores the count and calculated variances, then leaves stock unchanged in `PENDING_APPROVAL`.
3. A different inventory-authorized user reviews the count and approves or rejects it. Approval is transactional, rejects stale book balances, and writes stock adjustments and audit records.

### Workflow 5: Manual customer-supplier clearing

Customer invoices/payments and supplier invoices/payments remain in separate subledgers. For a supplier explicitly linked to a customer, an accounting-authorized user can manually clear an amount no greater than the smaller positive balance. One transaction reduces both balances, creates a permanent clearing record, posts a balanced general-journal entry between accounts payable and receivable, and writes an audit event; it does not move cash. `Partner` and `PartnerMovement` remain reserved for ownership, capital, and loans.

## Cross-Service Data Flows

- Workshop invoices read repair parts and labor, then write sales invoice lines, invoice payments, cashbox/cash transactions when applicable, customer balance changes, commissions, and journal entries in a database transaction.
- Purchase receipts link suppliers, warehouses, items, invoice lines, inventory balances, and stock transactions. Supplier price history is queried from posted purchase invoice items.
- Customer-supplier clearings use only the explicit supplier-to-customer link, reduce both partner balances atomically, and post a general journal entry without a cash transaction.
- Payroll aggregates attendance, pending commissions, and month-specific salary adjustments from HR and workshop records, then stores a monthly payroll row and links consumed adjustments in the same transaction.
- Client offline reads use a browser-local response cache. Queued financial mutations require review rather than automatic replay; server idempotency receipts protect retried requests.
- There are no independent backend services, event bus, or cross-service network calls in these flows.

## Business Workflow Sequence

<!-- mermaid-checked: every participant uses `participant Id as "Label"`, no \n in aliases/messages/notes, every alt/opt/loop closed by end, no `:` inside any alias -->
```mermaid
sequenceDiagram
    participant Advisor as "Service Advisor"
    participant Workshop as "Workshop Module"
    participant Customer as "Customer"
    participant Inventory as "Inventory Module"
    participant Sales as "Sales and Finance"
    participant Ledger as "Accounting Ledger"
    participant Database as "SQLite Database"

    Advisor->>Workshop: Prepare estimate and repair work
    Workshop->>Database: Read vehicle and repair order
    Database-->>Workshop: Current repair state
    Workshop->>Customer: Request estimate decision
    Customer-->>Workshop: Approve estimate
    Workshop->>Inventory: Issue parts and record labor
    Inventory->>Database: Update stock balances and movements
    Workshop->>Sales: Create final maintenance invoice
    Sales->>Database: Begin atomic invoice transaction
    Sales->>Database: Store invoice lines and payments
    Sales->>Database: Update customer balance and commissions
    Sales->>Ledger: Post balanced journal entry
    Ledger->>Database: Store journal and lines
    Sales->>Database: Commit invoice transaction
    Sales-->>Advisor: Invoice and current outstanding balance
    alt Invoice has an outstanding balance
        Advisor->>Sales: Record final customer payment
        Sales->>Database: Update invoice and payment records
        Sales-->>Advisor: Recalculate remaining balance
    else Invoice is settled
        Advisor->>Workshop: Submit signed handover checklist
        Workshop->>Database: Verify invoice settlement and repair state
        Database-->>Workshop: Handover preconditions
        Workshop->>Database: Close repair order and store handover
        Workshop-->>Advisor: Vehicle released
    end
```

## Business Rules & Decision Logic

- **Item pricing:** Retail, wholesale, workshop, and the legacy special price are stored separately. In this implementation phase, wholesale and workshop prices are catalog values; checkout selection was intentionally excluded.
- **Repair lifecycle:** Repair orders move through defined stages; cancelled or closed orders reject new service work. The order cannot be handed over without a final invoice and a settled invoice balance.
- **Handover integrity:** The delivered odometer cannot be below intake. Checklist flags, recipient name, signature data, and valid warranty duration are required before closure.
- **Supplier comparisons:** OEM/part number normalization takes precedence over normalized item names. Discount and package quantity are applied before determining the lowest net unit offer.
- **Blind inventory counts:** The count form requires a physical count for every listed item without showing book quantities. Submission captures server-side book quantities; approval requires a different user and refuses to apply adjustments if a balance changed after submission.
- **Payroll idempotency:** One payroll per employee/month/year is enforced by a unique constraint. Existing payroll rows are not regenerated. Monthly bonuses and deductions are included once and linked to the generated payroll; deductions may not exceed gross pay. Advances, employee loans, overtime, treasury posting, and payment status remain unimplemented.
- **Customer-supplier clearing:** Only explicitly linked records can be cleared; the amount must be positive, have at most two decimal places, and not exceed either positive outstanding balance. Conditional balance updates and the clearing record plus balanced journal entry are committed in one transaction.
- **Partner accounting boundary:** Partner capital/loan/profit movements are distinct from customer and supplier account balances.
- **Transactions and audit:** Multi-record repair invoicing and inventory mutations use Prisma transactions; idempotency receipts protect retried requests. Auditable actions are written to `AuditLog`.
- **Authorization:** Route-level middleware checks user permissions and branch scope where configured. Price/cost fields are removed from responses for users without the related permissions.
