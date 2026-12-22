import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  Wrench,
  Car,
  User,
  Clock,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Package,
  DollarSign,
  Printer,
  History,
  Check,
  X,
  ChevronRight,
  ShieldAlert,
  CreditCard,
  Plus,
  ArrowRight,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { exportToExcel, exportToPdf } from '../../utils/exports';
import { SearchableSelect } from '../../components/common/SearchableSelect';
import { getWorkshopEmployeesForRole, toWorkshopEmployeeOption } from '../../utils/workshopEmployees';
import { getPrintableLogoUrl } from '../../utils/printLogo';
import { WhatsappDocumentSendButton } from '../../components/common/WhatsappDocumentSendButton';

const bodyPanels = [
  { id: 'frontBumper', label: 'الإكصدام الأمامي', x: 98, y: 22, width: 104, height: 28 },
  { id: 'hood', label: 'الكبوت', x: 98, y: 52, width: 104, height: 82 },
  { id: 'leftFrontFender', label: 'الرفرف الأمامي الأيسر', x: 65, y: 55, width: 31, height: 82 },
  { id: 'rightFrontFender', label: 'الرفرف الأمامي الأيمن', x: 204, y: 55, width: 31, height: 82 },
  { id: 'leftFrontDoor', label: 'الباب الأمامي الأيسر', x: 65, y: 140, width: 31, height: 84 },
  { id: 'rightFrontDoor', label: 'الباب الأمامي الأيمن', x: 204, y: 140, width: 31, height: 84 },
  { id: 'roof', label: 'السقف', x: 98, y: 138, width: 104, height: 126 },
  { id: 'leftRearDoor', label: 'الباب الخلفي الأيسر', x: 65, y: 227, width: 31, height: 78 },
  { id: 'rightRearDoor', label: 'الباب الخلفي الأيمن', x: 204, y: 227, width: 31, height: 78 },
  { id: 'trunk', label: 'الشنطة', x: 98, y: 268, width: 104, height: 68 },
  { id: 'leftRearFender', label: 'الرفرف الخلفي الأيسر', x: 65, y: 308, width: 31, height: 62 },
  { id: 'rightRearFender', label: 'الرفرف الخلفي الأيمن', x: 204, y: 308, width: 31, height: 62 },
  { id: 'rearBumper', label: 'الإكصدام الخلفي', x: 98, y: 338, width: 104, height: 28 },
] as const;

const bodyConditions = [
  { value: 'GOOD', label: 'سليم', color: '#a7f3d0' },
  { value: 'SCRATCH', label: 'خدش', color: '#fde68a' },
  { value: 'DENT', label: 'خبطة', color: '#fdba74' },
  { value: 'PAINT', label: 'رش / دهان', color: '#c4b5fd' },
  { value: 'BROKEN', label: 'كسر', color: '#fda4af' },
] as const;

type BodyCondition = typeof bodyConditions[number]['value'];
type BodyPanelState = { condition: BodyCondition; notes: string };
type BodyDamageState = Record<typeof bodyPanels[number]['id'], BodyPanelState>;

const escapePrintHtml = (value: unknown) =>
  String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;',
  })[character] || character);

const openWorkshopPrintWindow = (title: string, bodyHtml: string) => {
  const printWindow = window.open('', '_blank');
  if (!printWindow) return false;
  printWindow.document.open();
  printWindow.document.write(`<!doctype html>
    <html lang="ar" dir="rtl">
      <head>
        <meta charset="utf-8">
        <title>${escapePrintHtml(title)}</title>
        <style>
          @page { size: A4; margin: 12mm; }
          body { font-family: Arial, sans-serif; color: #111827; margin: 0; font-size: 12px; }
          .document { max-width: 210mm; margin: 0 auto; }
          .document-header { display: flex; align-items: flex-start; justify-content: space-between; border-bottom: 2px solid #111827; padding-bottom: 10px; margin-bottom: 14px; }
          .company-name { font-size: 20px; font-weight: 900; margin: 0 0 4px; }
          .muted { color: #4b5563; }
          .document-title { background: #111827; color: #fff; border-radius: 6px; padding: 6px 10px; font-weight: bold; text-align: left; }
          .meta-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 12px; }
          .meta { border: 1px solid #d1d5db; border-radius: 8px; padding: 8px; min-height: 38px; }
          .meta strong { display: block; margin-bottom: 4px; }
          table { width: 100%; border-collapse: collapse; margin-top: 10px; }
          th, td { border: 1px solid #d1d5db; padding: 7px; text-align: right; }
          th { background: #f3f4f6; }
          .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-top: 32px; }
          .signature { border-top: 1px solid #374151; text-align: center; padding-top: 8px; }
          .no-break { break-inside: avoid; }
          @media print { body { background: #fff; } }
        </style>
      </head>
      <body>
        <main class="document">${bodyHtml}</main>
        <script>window.addEventListener('load', () => setTimeout(() => window.print(), 200));</script>
      </body>
    </html>`);
  printWindow.document.close();
  return true;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const parseInspectionResults = (value: unknown): Record<string, unknown> => {
  if (typeof value !== 'string') return isRecord(value) ? value : {};
  try {
    const parsed: unknown = JSON.parse(value);
    return isRecord(parsed) ? parsed : {};
  } catch (parseError) {
    console.error('Failed to parse stored vehicle inspection results:', parseError);
    return {};
  }
};

const parseBodyDamage = (value: unknown): BodyDamageState => {
  const saved = parseInspectionResults(value).bodyDamage;
  const savedPanels = isRecord(saved) ? saved : {};
  return Object.fromEntries(bodyPanels.map((panel) => {
    const entry = savedPanels[panel.id];
    const condition = isRecord(entry) && bodyConditions.some((item) => item.value === entry.condition)
      ? entry.condition as BodyCondition
      : 'GOOD';
    const notes = isRecord(entry) && typeof entry.notes === 'string' ? entry.notes : '';
    return [panel.id, { condition, notes }];
  })) as BodyDamageState;
};

const defaultBodyDamage = (): BodyDamageState =>
  Object.fromEntries(bodyPanels.map((panel) => [panel.id, { condition: 'GOOD', notes: '' }])) as BodyDamageState;

const SignaturePad: React.FC<{ onChange: (value: string) => void }> = ({ onChange }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const [hasSignature, setHasSignature] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = window.devicePixelRatio || 1;
    const bounds = canvas.getBoundingClientRect();
    canvas.width = bounds.width * ratio;
    canvas.height = 160 * ratio;
    const context = canvas.getContext('2d');
    if (context) {
      context.scale(ratio, ratio);
      context.lineWidth = 2;
      context.lineCap = 'round';
      context.strokeStyle = '#0f172a';
    }
  }, []);

  const point = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  };
  const start = (event: React.PointerEvent<HTMLCanvasElement>) => {
    drawingRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    const context = event.currentTarget.getContext('2d');
    const current = point(event);
    context?.beginPath();
    context?.moveTo(current.x, current.y);
  };
  const draw = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const context = event.currentTarget.getContext('2d');
    const current = point(event);
    context?.lineTo(current.x, current.y);
    context?.stroke();
    setHasSignature(true);
  };
  const finish = (event: React.PointerEvent<HTMLCanvasElement>) => {
    drawingRef.current = false;
    if (hasSignature) onChange(event.currentTarget.toDataURL('image/png'));
  };
  const clear = () => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    setHasSignature(false);
    onChange('');
  };

  return (
    <div className="space-y-2">
      <canvas
        ref={canvasRef}
        onPointerDown={start}
        onPointerMove={draw}
        onPointerUp={finish}
        onPointerCancel={finish}
        className="w-full h-40 rounded-xl border border-dashed border-slate-400 bg-white touch-none"
        aria-label="لوحة توقيع مستلم السيارة"
      />
      <div className="flex items-center justify-between text-xs">
        <span className={hasSignature ? 'text-emerald-700' : 'text-rose-700'}>
          {hasSignature ? 'تم تسجيل التوقيع' : 'توقيع مستلم السيارة مطلوب'}
        </span>
        <button type="button" onClick={clear} className="text-slate-600 underline">مسح التوقيع</button>
      </div>
    </div>
  );
};

export const JobCardDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<any>(null);
  const [company, setCompany] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<number>(1);
  const [availableItems, setAvailableItems] = useState<any[]>([]);
  const [availableCategories, setAvailableCategories] = useState<any[]>([]);
  const [availableUnits, setAvailableUnits] = useState<any[]>([]);
  const [availableWarehouses, setAvailableWarehouses] = useState<any[]>([]);
  const [availableLaborServices, setAvailableLaborServices] = useState<{ name: string; rate: number }[]>([]);
  const [availableSuppliers, setAvailableSuppliers] = useState<any[]>([]);
  const [availableEmployees, setAvailableEmployees] = useState<any[]>([]);
  const [servicePackages, setServicePackages] = useState<any[]>([]);
  const [packageForm, setPackageForm] = useState({ name: '', description: '', standardHours: '1', rate: '0' });
  const [taskForm, setTaskForm] = useState({ title: '', stage: 'DIAGNOSIS', technicianId: '', estimatedHours: '0' });
  const [subletForm, setSubletForm] = useState({
    workType: 'OTHER',
    supplierId: '',
    supplierName: '',
    technicianId: '',
    technicianCommissionRate: '0',
    description: '',
    cost: '0',
    charge: '0',
    expectedReturnAt: '',
  });
  const [warrantyIssue, setWarrantyIssue] = useState('');
  const [warrantyResolutions, setWarrantyResolutions] = useState<Record<string, string>>({});
  const [assignedTechnicianValue, setAssignedTechnicianValue] = useState('');
  const [additionalTechnicianIds, setAdditionalTechnicianIds] = useState<string[]>([]);
  const [assignedAdvisorValue, setAssignedAdvisorValue] = useState('');
  const [savingAssignees, setSavingAssignees] = useState(false);
  const [requestingItemId, setRequestingItemId] = useState('');
  const [freePartDescription, setFreePartDescription] = useState('');
  const [requestedPartQuantity, setRequestedPartQuantity] = useState(1);
  const [partRequestDraft, setPartRequestDraft] = useState<{ itemId: string | null; description: string; quantity: number }[]>([]);
  const [submittingPartRequest, setSubmittingPartRequest] = useState(false);
  const [partWarehouseIds, setPartWarehouseIds] = useState<Record<string, string>>({});
  const [stockItemPart, setStockItemPart] = useState<any>(null);
  const [stockItemForm, setStockItemForm] = useState({ nameAr: '', categoryId: '', unitId: '', purchasePrice: '0', sellPrice: '0' });
  const [savingStockItem, setSavingStockItem] = useState(false);

  // Modals
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [cashPaid, setCashPaid] = useState<number>(0);
  const [cardPaid, setCardPaid] = useState<number>(0);
  const [finalDiscount, setFinalDiscount] = useState<number>(0);
  const [submittingInvoice, setSubmittingInvoice] = useState(false);
  const [approvalLinks, setApprovalLinks] = useState<Record<string, string>>({});
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethodForReceipt, setPaymentMethodForReceipt] = useState<'CASH' | 'CARD'>('CASH');
  const [savingPayment, setSavingPayment] = useState(false);
  const [partActionQuantities, setPartActionQuantities] = useState<Record<string, number>>({});
  const [deletingPartId, setDeletingPartId] = useState<string | null>(null);
  const [editingPartPriceId, setEditingPartPriceId] = useState<string | null>(null);
  const [partPriceDraft, setPartPriceDraft] = useState('');
  const [savingPartPrice, setSavingPartPrice] = useState(false);
  const [editingLaborId, setEditingLaborId] = useState<string | null>(null);
  const [laborValuesDraft, setLaborValuesDraft] = useState({ total: '', commissionRate: '', commissionAmount: '' });
  const [savingLaborValues, setSavingLaborValues] = useState(false);
  const [uploadingAttachments, setUploadingAttachments] = useState(false);
  const [attachmentPreviews, setAttachmentPreviews] = useState<Record<string, string>>({});
  const [handoverCustomerName, setHandoverCustomerName] = useState('');
  const [handoverOdometer, setHandoverOdometer] = useState(0);
  const [handoverChecklist, setHandoverChecklist] = useState({
    keysReturned: false,
    vehicleInspected: false,
    documentsReturned: false,
    customerReceived: false,
  });
  const [handoverSignature, setHandoverSignature] = useState('');
  const [warrantyMonths, setWarrantyMonths] = useState(1);
  const [warrantyTerms, setWarrantyTerms] = useState('');
  const [submittingHandover, setSubmittingHandover] = useState(false);
  const [clockNow, setClockNow] = useState(Date.now());
  const attachmentInputRef = useRef<HTMLInputElement>(null);

  // Estimate Form State
  const [estimateItems, setEstimateItems] = useState<any[]>([
    { type: 'PART', description: '', quantity: 1, unitPrice: 0, itemId: '' },
    { type: 'LABOR', description: '', quantity: 1, unitPrice: 0 },
  ]);
  const [estimateDiscount, setEstimateDiscount] = useState<number>(0);
  const [savingEstimate, setSavingEstimate] = useState(false);
  const [editingEstimateId, setEditingEstimateId] = useState<string | null>(null);
  const [editingEstimateItems, setEditingEstimateItems] = useState<any[]>([]);
  const [editingEstimateDiscount, setEditingEstimateDiscount] = useState<number>(0);
  const [savingEditedEstimate, setSavingEditedEstimate] = useState(false);

  // Inspection state
  const [inspectionData, setInspectionData] = useState<any>({
    engineCheck: 'GOOD',
    oilsCheck: 'GOOD',
    brakesCheck: 'GOOD',
    tiresCheck: 'GOOD',
    batteryCheck: 'GOOD',
    electricalCheck: 'GOOD',
    acCheck: 'GOOD',
    suspensionCheck: 'GOOD',
    coolingCheck: 'GOOD',
    computerScanCheck: 'GOOD',
    inspectorNotes: '',
  });
  const [bodyDamage, setBodyDamage] = useState<BodyDamageState>(defaultBodyDamage);
  const [selectedBodyPanel, setSelectedBodyPanel] = useState<typeof bodyPanels[number]['id']>('hood');
  const [savingInspection, setSavingInspection] = useState(false);

  const { success, error } = useToast();
  const { hasPermission, user } = useAuth();
  const canIssueParts = hasPermission('issue_parts') || hasPermission('manage_inventory');
  const canManageWorkshop = hasPermission('manage_workshop') || hasPermission('manage_jobcards');
  const canManageItems = hasPermission('manage_items');

  const loadDetails = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getJobCardById(id!);
      setData(res);
      try {
        const companyResult = await api.master.getCompany();
        setCompany(companyResult.data || companyResult);
      } catch (companyError) {
        console.error('Could not load company details for printing:', companyError);
      }
      if (res.jobCard.inspections && res.jobCard.inspections.length > 0) {
        const latestInspection = res.jobCard.inspections[0];
        setInspectionData({
          ...latestInspection,
          inspectionResults: parseInspectionResults(latestInspection.inspectionResults),
        });
        setBodyDamage(parseBodyDamage(latestInspection.inspectionResults));
      } else {
        setBodyDamage(defaultBodyDamage());
      }
    } catch (err: any) {
      error(err.message || 'فشل تحميل بيانات أمر الإصلاح');
    } finally {
      setLoading(false);
    }
  }, [error, id]);

  useEffect(() => {
    if (id) {
      void loadDetails();
      api.getItems().then((res) => setAvailableItems(res.data)).catch(console.error);
      if (canManageItems) {
        api.getCategories().then((res) => setAvailableCategories(res.data || [])).catch((err) => error(err.message || 'تعذر تحميل تصنيفات الأصناف'));
        api.getUnits().then((res) => setAvailableUnits(res.data || [])).catch((err) => error(err.message || 'تعذر تحميل وحدات القياس'));
      }
      if (canIssueParts) {
        api.getWarehouses()
          .then((res) => {
            const warehouses = res.data || [];
            setAvailableWarehouses(user?.allowedWarehouseId
              ? warehouses.filter((warehouse: any) => warehouse.id === user.allowedWarehouseId)
              : warehouses);
          })
          .catch((err) => error(err.message || 'تعذر تحميل المستودعات'));
      }
      api.getLaborServices()
        .then((res) => setAvailableLaborServices(res.services))
        .catch((err) => error(err.message || 'تعذر تحميل خدمات وأجور الورشة'));
      api.getWorkshopServicePackages()
        .then(setServicePackages)
        .catch((err) => error(err.message || 'تعذر تحميل باقات الخدمات'));
      api.getSuppliers()
        .then((res) => setAvailableSuppliers(res.data || []))
        .catch((err) => error(err.message || 'تعذر تحميل الموردين'));
      api.getWorkshopEmployees()
        .then((res) => setAvailableEmployees(res.data || []))
        .catch((err) => error(err.message || 'تعذر تحميل الفنيين'));
    }
  }, [id, user?.allowedWarehouseId, canIssueParts, canManageItems, error, loadDetails]);

  useEffect(() => {
    const interval = window.setInterval(() => setClockNow(Date.now()), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!data?.jobCard) return;
    setHandoverCustomerName(data.jobCard.customer?.name || '');
    setHandoverOdometer(data.jobCard.currentOdometer || 0);
    setWarrantyMonths(data.jobCard.warrantyMonths ?? 1);
    setWarrantyTerms(data.jobCard.warrantyTerms || '');
  }, [data?.jobCard]);

  useEffect(() => {
    const jobCard = data?.jobCard;
    if (!jobCard) return;
    setAssignedTechnicianValue(jobCard.technicianId || jobCard.technicianName || '');
    setAssignedAdvisorValue(jobCard.serviceAdvisorId || jobCard.serviceAdvisorName || '');
    const assignedIds = (jobCard.assignedTechnicians || [])
      .map((assignment: any) => assignment.employee?.id)
      .filter((employeeId: unknown): employeeId is string => typeof employeeId === 'string');
    setAdditionalTechnicianIds(assignedIds.filter((employeeId: string) => employeeId !== jobCard.technicianId));
  }, [data?.jobCard]);

  useEffect(() => {
    const attachments = data?.jobCard?.attachments || [];
    let active = true;
    const urls: string[] = [];
    setAttachmentPreviews({});
    Promise.all(attachments.map(async (attachment: any) => {
      try {
        const blob = await api.getRepairAttachment(data.jobCard.id, attachment.id);
        const url = URL.createObjectURL(blob);
        urls.push(url);
        if (active) setAttachmentPreviews((current) => ({ ...current, [attachment.id]: url }));
      } catch (attachmentError) {
        console.error('Failed to load repair attachment:', attachmentError);
      }
    }));
    return () => {
      active = false;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [data?.jobCard]);

  const printJobCardDocument = (includePrices: boolean) => {
    const jobCard = data?.jobCard;
    if (!jobCard) return;
    const companyName = company?.name || 'مركز الأصلي لصيانة السيارات وقطع الغيار';
    const logoUrl = getPrintableLogoUrl(company?.logoUrl);
    const parts = Array.isArray(jobCard.parts) ? jobCard.parts : [];
    const labors = Array.isArray(jobCard.labors) ? jobCard.labors : [];
    const assignedTechnicians = (jobCard.assignedTechnicians || [])
      .map((assignment: any) => assignment.employee?.name)
      .filter(Boolean);
    const technicianNames = [...new Set([
      jobCard.technician?.name || jobCard.technicianName,
      ...assignedTechnicians,
    ].filter(Boolean))].join('، ') || '-';
    const bodyHtml = `
      <header class="document-header">
        <div>
          ${logoUrl ? `<img src="${escapePrintHtml(logoUrl)}" alt="شعار المنشأة" style="max-width:90px;max-height:70px;object-fit:contain;margin-bottom:6px">` : ''}
          <h1 class="company-name">${escapePrintHtml(companyName)}</h1>
          <div class="muted">${escapePrintHtml(company?.address || '')}</div>
          ${company?.phone ? `<div class="muted">هاتف: ${escapePrintHtml(company.phone)}</div>` : ''}
          ${company?.taxNumber ? `<div class="muted">الرقم الضريبي: ${escapePrintHtml(company.taxNumber)}</div>` : ''}
        </div>
        <div>
          <div class="document-title">أمر إصلاح</div>
          <div style="margin-top:8px;text-align:left;font-weight:bold">${escapePrintHtml(jobCard.orderNumber)}</div>
          <div class="muted" style="text-align:left;margin-top:4px">${escapePrintHtml(jobCard.createdAt ? new Date(jobCard.createdAt).toLocaleString('ar-EG') : '')}</div>
        </div>
      </header>
      <section class="meta-grid">
        <div class="meta"><strong>العميل</strong>${escapePrintHtml(jobCard.customer?.name || '-')}<div class="muted">${escapePrintHtml(jobCard.customer?.phone || '')}</div></div>
        <div class="meta"><strong>السيارة</strong>${escapePrintHtml([jobCard.vehicle?.make, jobCard.vehicle?.model].filter(Boolean).join(' '))}<div class="muted">${escapePrintHtml(jobCard.vehicle?.plateNumber || '')}</div></div>
        <div class="meta"><strong>رقم الشاسيه / VIN</strong>${escapePrintHtml(jobCard.vehicle?.vin || '-')}<div class="muted">العداد: ${escapePrintHtml(jobCard.currentOdometer ?? '-')} كم</div></div>
      </section>
      <section class="meta-grid">
        <div class="meta"><strong>استقبال العميل</strong>${escapePrintHtml(jobCard.serviceAdvisor?.name || jobCard.serviceAdvisorName || '-')}</div>
        <div class="meta"><strong>الفنيون</strong>${escapePrintHtml(technicianNames)}</div>
        <div class="meta"><strong>حالة الأمر</strong>${escapePrintHtml(jobCard.status || '-')}</div>
      </section>
      <section class="no-break">
        <strong>شكوى العميل</strong>
        <p style="border:1px solid #d1d5db;border-radius:8px;padding:8px;min-height:38px">${escapePrintHtml(jobCard.customerComplaint || '-')}</p>
      </section>
      ${parts.length ? `
        <table>
          <thead><tr><th>م</th><th>القطعة / الصنف</th><th>الكمية</th>${includePrices ? '<th>السعر</th>' : ''}</tr></thead>
          <tbody>${parts.map((part: any, index: number) =>
            `<tr><td>${index + 1}</td><td>${escapePrintHtml(part.item?.nameAr || part.description || part.itemName || '-')}</td><td>${escapePrintHtml(part.quantity ?? part.requestedQty ?? '-')}</td>${includePrices ? `<td>${escapePrintHtml(part.unitPrice ?? '-')}</td>` : ''}</tr>`
          ).join('')}</tbody>
        </table>` : ''}
      ${labors.length ? `
        <table>
          <thead><tr><th>م</th><th>الخدمة / أجور اليد</th><th>الفني</th>${includePrices ? '<th>السعر</th>' : ''}</tr></thead>
          <tbody>${labors.map((labor: any, index: number) =>
            `<tr><td>${index + 1}</td><td>${escapePrintHtml(labor.serviceName || labor.description || labor.name || '-')}</td><td>${escapePrintHtml(labor.technician?.name || labor.technicianName || '-')}</td>${includePrices ? `<td>${escapePrintHtml(labor.total ?? labor.cost ?? '-')}</td>` : ''}</tr>`
          ).join('')}</tbody>
        </table>` : ''}
      <div class="signatures">
        <div class="signature">توقيع مسؤول الاستلام</div>
        <div class="signature">توقيع العميل</div>
      </div>
    `;
    openWorkshopPrintWindow(`أمر إصلاح ${jobCard.orderNumber}${includePrices ? ' بالسعر' : ' بدون سعر'}`, bodyHtml);
  };

  const printHandoverDocument = () => {
    const jobCard = data?.jobCard;
    if (!jobCard) return;
    const companyName = company?.name || 'مركز الأصلي لصيانة السيارات وقطع الغيار';
    const logoUrl = getPrintableLogoUrl(company?.logoUrl);
    const bodyHtml = `
      <header class="document-header">
        <div>
          ${logoUrl ? `<img src="${escapePrintHtml(logoUrl)}" alt="شعار المنشأة" style="max-width:90px;max-height:70px;object-fit:contain;margin-bottom:6px">` : ''}
          <h1 class="company-name">${escapePrintHtml(companyName)}</h1>
          <div class="muted">${escapePrintHtml(company?.address || '')}</div>
          ${company?.phone ? `<div class="muted">هاتف: ${escapePrintHtml(company.phone)}</div>` : ''}
        </div>
        <div>
          <div class="document-title">محضر تسليم سيارة</div>
          <div style="margin-top:8px;text-align:left;font-weight:bold">${escapePrintHtml(jobCard.orderNumber)}</div>
        </div>
      </header>
      <section class="meta-grid">
        <div class="meta"><strong>العميل</strong>${escapePrintHtml(jobCard.customer?.name || jobCard.handoverCustomerName || '-')}</div>
        <div class="meta"><strong>السيارة</strong>${escapePrintHtml([jobCard.vehicle?.make, jobCard.vehicle?.model].filter(Boolean).join(' '))}<div class="muted">${escapePrintHtml(jobCard.vehicle?.plateNumber || '')}</div></div>
        <div class="meta"><strong>تاريخ التسليم</strong>${escapePrintHtml(jobCard.deliveredAt ? new Date(jobCard.deliveredAt).toLocaleString('ar-EG') : '-')}<div class="muted">العداد: ${escapePrintHtml(jobCard.deliveryOdometer ?? '-')} كم</div></div>
      </section>
      <section class="no-break">
        <strong>قائمة التسليم / الملاحظات</strong>
        <p style="border:1px solid #d1d5db;border-radius:8px;padding:10px;min-height:80px">${escapePrintHtml(jobCard.handoverChecklist || 'تم تسليم السيارة بحالة موثقة.')}</p>
      </section>
      ${jobCard.handoverSignatureData ? `<div style="margin-top:16px"><strong>توقيع المستلم:</strong><br><img src="${escapePrintHtml(jobCard.handoverSignatureData)}" style="max-width:280px;height:120px;border:1px solid #d1d5db;margin-top:6px"></div>` : ''}
      <section class="meta-grid" style="margin-top:18px">
        <div class="meta"><strong>الضمان</strong>${escapePrintHtml(jobCard.warrantyMonths ?? '-')} شهر</div>
        <div class="meta"><strong>شروط الضمان</strong>${escapePrintHtml(jobCard.warrantyTerms || '-')}</div>
        <div class="meta"><strong>استلمها</strong>${escapePrintHtml(jobCard.handoverCustomerName || '-')}</div>
      </section>
      <div class="signatures">
        <div class="signature">توقيع المستلم</div>
        <div class="signature">توقيع مسؤول التسليم</div>
      </div>
    `;
    openWorkshopPrintWindow(`محضر تسليم ${jobCard.orderNumber}`, bodyHtml);
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-slate-400">
        <div className="w-10 h-10 border-4 border-brand-500 border-t-transparent rounded-full animate-spin mb-4"></div>
        <div className="text-sm font-medium">جاري تحميل تفاصيل أمر الإصلاح والملفات المرفقة...</div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
        <p className="text-sm font-medium text-slate-600">تعذر تحميل أمر الإصلاح. قد يكون غير موجود أو حدث خطأ في الاتصال.</p>
        <Link to="/workshop/job-cards" className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-bold text-white">
          العودة إلى أوامر الإصلاح
        </Link>
      </div>
    );
  }

  const { jobCard, auditLogs } = data;
  const technicianRoster = getWorkshopEmployeesForRole(availableEmployees, 'technician').employees;
  const advisorRoster = getWorkshopEmployeesForRole(availableEmployees, 'serviceAdvisor').employees;
  const invoicePartsTotal = (jobCard.parts || []).reduce(
    (total: number, part: any) => total + Number(part.unitPrice || 0) * Number(part.usedQty || 0),
    0,
  );
  const invoiceLaborTotal = (jobCard.labors || []).reduce((total: number, labor: any) => total + Number(labor.total || 0), 0);
  const invoiceSubtotal = invoicePartsTotal + invoiceLaborTotal;
  const latheCosts = (jobCard.subletWorks || []).filter((work: any) => work.workType === 'LATHE' && work.status !== 'CANCELLED');
  const latheCostTotal = latheCosts.reduce((total: number, work: any) => total + Number(work.cost || 0), 0);
  const latheChargeTotal = latheCosts.reduce((total: number, work: any) => total + Number(work.charge || 0), 0);

  // Workflow progress steps (Section 23)
  const steps = [
    { key: 'NEW', label: 'استقبال' },
    { key: 'PENDING_INSPECTION', label: 'فحص' },
    { key: 'PENDING_APPROVAL', label: 'موافقة العميل' },
    { key: 'IN_PROGRESS', label: 'قيد الإصلاح' },
    { key: 'READY_FOR_DELIVERY', label: 'جاهز للتسليم' },
    { key: 'CLOSED', label: 'مغلق ومفوتر' },
  ];

  const getStepIndex = (status: string) => {
    switch (status) {
      case 'NEW': return 0;
      case 'PENDING_INSPECTION': return 1;
      case 'PENDING_APPROVAL': return 2;
      case 'APPROVED':
      case 'IN_PROGRESS':
      case 'WAITING_PARTS': return 3;
      case 'COMPLETED':
      case 'READY_FOR_DELIVERY': return 4;
      case 'CLOSED': return 5;
      default: return 0;
    }
  };

  const currentStepIdx = getStepIndex(jobCard.status);
  const activeBodyPanel = bodyPanels.find((panel) => panel.id === selectedBodyPanel) || bodyPanels[0];
  const activeBodyCondition = bodyConditions.find((condition) => condition.value === bodyDamage[activeBodyPanel.id].condition)
    || bodyConditions[0];

  const exportEstimate = (estimate: any, format: 'excel' | 'pdf') => {
    const headers = ['النوع', 'البيان', 'الكمية', 'سعر الوحدة', 'الإجمالي'];
    const rows = (estimate.items || []).map((item: any) => [
      item.type === 'PART' ? 'قطعة غيار' : 'أجور يد',
      item.description,
      item.quantity,
      item.unitPrice,
      item.total,
    ]);
    if (format === 'excel') {
      exportToExcel(`عرض-سعر-${estimate.estimateNumber}`, rows.map((row: unknown[]) => Object.fromEntries(headers.map((header, index) => [header, row[index] ?? '']))));
    } else {
      exportToPdf(`عرض السعر ${estimate.estimateNumber} - ${jobCard.customer?.name || ''}`, headers, rows);
    }
  };

  // Status transition handler
  const handleUpdateStatus = async (newStatus: string) => {
    try {
      await api.updateJobCardStatus(jobCard.id, newStatus);
      success(`تم تحديث حالة أمر الإصلاح إلى: ${newStatus}`);
      loadDetails();
    } catch (err: any) {
      error(err.message || 'فشل تحديث الحالة');
    }
  };

  const handleSaveAssignees = async () => {
    const technician = technicianRoster.find((employee: any) => employee.id === assignedTechnicianValue);
    const advisor = advisorRoster.find((employee: any) => employee.id === assignedAdvisorValue);
    setSavingAssignees(true);
    try {
      await api.updateJobCardAssignees(jobCard.id, {
        technicianId: technician?.id || null,
        technicianName: technician ? null : assignedTechnicianValue.trim() || null,
        technicianIds: additionalTechnicianIds.filter((employeeId) => employeeId !== technician?.id),
        serviceAdvisorId: advisor?.id || null,
        serviceAdvisorName: advisor ? null : assignedAdvisorValue.trim() || null,
      });
      success('تم تحديث الفنيين ومهندس الاستقبال');
      await loadDetails();
    } catch (err: any) {
      error(err.message || 'تعذر تحديث الفنيين ومهندس الاستقبال');
    } finally {
      setSavingAssignees(false);
    }
  };

  const handleAddPartRequestLine = () => {
    const description = freePartDescription.trim();
    if (requestingItemId && description) {
      error('اختر صنفًا مخزنيًا أو اكتب وصف بند حر، وليس الاثنين معًا');
      return;
    }
    const selectedItem = requestingItemId
      ? availableItems.find((item) => item.id === requestingItemId)
      : null;
    if (requestingItemId && !selectedItem) {
      error('الصنف المحدد غير موجود؛ أعد اختياره');
      return;
    }
    if (!selectedItem && !description) {
      error('اختر صنفًا أو اكتب وصف البند الحر');
      return;
    }
    const nextLine = {
      itemId: selectedItem?.id || null,
      description: selectedItem ? '' : description,
      quantity: requestedPartQuantity,
    };
    setPartRequestDraft((current) => {
      const existing = current.find((line) => selectedItem
        ? line.itemId === selectedItem.id
        : !line.itemId && line.description.toLocaleLowerCase() === description.toLocaleLowerCase());
      return existing
        ? current.map((line) => line === existing ? { ...line, quantity: line.quantity + nextLine.quantity } : line)
        : [...current, nextLine];
    });
    setRequestingItemId('');
    setFreePartDescription('');
    setRequestedPartQuantity(1);
  };

  const handleSubmitPartRequest = async () => {
    if (!partRequestDraft.length) {
      error('أضف صنفًا أو بندًا حرًا واحدًا على الأقل');
      return;
    }
    setSubmittingPartRequest(true);
    try {
      await api.createWorkshopPartRequest({
        repairOrderId: jobCard.id,
        items: partRequestDraft.map((line) => ({
          itemId: line.itemId,
          description: line.itemId ? undefined : line.description,
          quantity: line.quantity,
        })),
      });
      success('تم إضافة قطع الغيار المطلوبة إلى أمر الإصلاح');
      setPartRequestDraft([]);
      await loadDetails();
    } catch (err: any) {
      error(err.message || 'تعذر إضافة قطع الغيار المطلوبة');
    } finally {
      setSubmittingPartRequest(false);
    }
  };

  const openStockItemForm = (part: any) => {
    setStockItemPart(part);
    setStockItemForm({
      nameAr: part.description || '',
      categoryId: availableCategories[0]?.id || '',
      unitId: availableUnits[0]?.id || '',
      purchasePrice: '0',
      sellPrice: '0',
    });
  };

  const handleCreateStockItemFromPart = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!stockItemPart || !canManageItems) return;
    const purchasePrice = Number(stockItemForm.purchasePrice);
    const sellPrice = Number(stockItemForm.sellPrice);
    if (!stockItemForm.nameAr.trim() || !stockItemForm.categoryId || !stockItemForm.unitId
      || !Number.isFinite(purchasePrice) || purchasePrice < 0
      || !Number.isFinite(sellPrice) || sellPrice < 0) {
      error('أكمل اسم الصنف والتصنيف والوحدة والأسعار الصحيحة');
      return;
    }

    setSavingStockItem(true);
    let createdItemName = '';
    try {
      const createResult = await api.createItem({
        nameAr: stockItemForm.nameAr.trim(),
        categoryId: stockItemForm.categoryId,
        unitId: stockItemForm.unitId,
        purchasePrice,
        sellPrice,
        currency: 'EGP',
      });
      const createdItem = createResult?.item || createResult?.data?.item || createResult?.data || createResult;
      if (!createdItem?.id) throw new Error('تم إنشاء الصنف لكن لم يُرجع النظام معرّفه؛ تحقق من قائمة الأصناف');
      createdItemName = createdItem.nameAr || stockItemForm.nameAr.trim();
      await api.linkWorkshopPartToItem(jobCard.id, stockItemPart.id, createdItem.id);
      const itemsResult = await api.getItems();
      setAvailableItems(itemsResult.data || []);
      setStockItemPart(null);
      success('تم إنشاء الصنف المخزني وربطه ببند أمر الإصلاح');
      await loadDetails();
    } catch (err: any) {
      const message = err.message || 'تعذر إنشاء الصنف المخزني أو ربطه';
      error(createdItemName ? `تم إنشاء الصنف "${createdItemName}" لكن تعذر ربطه بالبند: ${message}` : message);
    } finally {
      setSavingStockItem(false);
    }
  };

  // Save Inspection
  const handleSaveInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingInspection(true);
    try {
      await api.saveInspection(jobCard.id, {
        ...inspectionData,
        inspectionResults: {
          ...parseInspectionResults(inspectionData.inspectionResults),
          bodyDamage,
        },
      });
      success('تم حفظ وتحديث تقرير الفحص الفني بنجاح');
      loadDetails();
    } catch (err: any) {
      error(err.message || 'فشل حفظ الفحص');
    } finally {
      setSavingInspection(false);
    }
  };

  // Save Estimate
  const handleSaveEstimate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEstimate(true);
    try {
      await api.createEstimate(jobCard.id, {
        items: estimateItems.filter((i) => i.description.trim()),
        discount: estimateDiscount,
      });
      success('تم إنشاء عرض السعر (Estimate) بنجاح');
      loadDetails();
    } catch (err: any) {
      error(err.message || 'فشل إنشاء عرض السعر');
    } finally {
      setSavingEstimate(false);
    }
  };

  const startEditingEstimate = (estimate: any) => {
    setEditingEstimateId(estimate.id);
    setEditingEstimateItems((estimate.items || []).map((item: any) => ({
      type: item.type,
      itemId: item.itemId || '',
      description: item.description,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
    })));
    setEditingEstimateDiscount(Number(estimate.discount || 0));
  };

  const cancelEditingEstimate = () => {
    setEditingEstimateId(null);
    setEditingEstimateItems([]);
    setEditingEstimateDiscount(0);
  };

  const handleSaveEditedEstimate = async () => {
    if (!editingEstimateId) return;
    const validItems = editingEstimateItems.filter((item) => String(item.description || '').trim());
    if (validItems.length === 0) {
      error('يجب إضافة بند واحد على الأقل');
      return;
    }
    setSavingEditedEstimate(true);
    try {
      await api.updateEstimate(jobCard.id, editingEstimateId, {
        items: validItems,
        discount: editingEstimateDiscount,
      });
      success('تم تعديل عرض السعر وإعادة حساب الإجماليات');
      cancelEditingEstimate();
      loadDetails();
    } catch (err: any) {
      error(err.message || 'فشل تعديل عرض السعر');
    } finally {
      setSavingEditedEstimate(false);
    }
  };

  // Approve Estimate (Customer Approval Action)
  const handleApproveEstimate = async (estimateId: string, approved: boolean) => {
    try {
      await api.approveEstimate(jobCard.id, estimateId, approved);
      success(approved ? 'تم تسجيل موافقة العميل واعتماد العمل!' : 'تم تسجيل رفض العميل');
      loadDetails();
    } catch (err: any) {
      error(err.message || 'فشل تسجيل موافقة العميل');
    }
  };

  // Issue Part to workshop
  const handleIssuePart = async (partId: string, quantity: number, warehouseId: string) => {
    if (!warehouseId) {
      error('اختر مستودع الصرف قبل صرف القطعة');
      return;
    }
    try {
      await api.issuePartToWorkshop(jobCard.id, { partId, quantity, warehouseId });
      success('تم صرف القطعة للورشة بنجاح وخصمها من المخزون');
      await loadDetails();
    } catch (err: any) {
      error(err.message || 'فشل صرف القطعة');
    }
  };

  const getPartWarehouseId = (part: any) =>
    partWarehouseIds[part.id]
    || (availableWarehouses.some((warehouse) => warehouse.id === part.warehouseId) ? part.warehouseId || '' : '');

  const handlePartAction = async (partId: string, action: 'use' | 'return', quantity: number) => {
    try {
      if (action === 'use') await api.useWorkshopPart(jobCard.id, partId, quantity);
      else await api.returnWorkshopPart(jobCard.id, partId, quantity);
      success(action === 'use' ? 'تم تسجيل استخدام القطع' : 'تم إرجاع القطع غير المستخدمة إلى المخزن');
      await loadDetails();
    } catch (err: any) {
      error(err.message || 'تعذر تحديث حركة القطعة');
    }
  };

  const handleDeletePart = async (part: any) => {
    const partName = part.item?.nameAr || part.description || 'قطعة غيار';
    if (!window.confirm(`هل تريد حذف "${partName}" من أمر الإصلاح؟`)) return;

    setDeletingPartId(part.id);
    try {
      await api.deleteWorkshopPart(jobCard.id, part.id);
      success('تم حذف القطعة من أمر الإصلاح');
      await loadDetails();
    } catch (err: any) {
      error(err.message || 'تعذر حذف القطعة من أمر الإصلاح');
    } finally {
      setDeletingPartId(null);
    }
  };

  const handleSavePartPrice = async (partId: string) => {
    const unitPrice = Number(partPriceDraft);
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      error('أدخل سعرًا صحيحًا غير سالب');
      return;
    }
    setSavingPartPrice(true);
    try {
      await api.updateWorkshopPartPrice(jobCard.id, partId, unitPrice);
      setEditingPartPriceId(null);
      success('تم تعديل سعر القطعة في أمر الإصلاح');
      await loadDetails();
    } catch (err: any) {
      error(err.message || 'تعذر تعديل سعر القطعة');
    } finally {
      setSavingPartPrice(false);
    }
  };

  const handleSaveLaborValues = async (laborId: string) => {
    const total = Number(laborValuesDraft.total);
    const commissionRate = Number(laborValuesDraft.commissionRate);
    const commissionAmount = Number(laborValuesDraft.commissionAmount);
    if (![total, commissionRate, commissionAmount].every(Number.isFinite)
      || total < 0 || commissionRate < 0 || commissionRate > 100 || commissionAmount < 0) {
      error('تحقق من قيمة المصنعية ونسبة العمولة ومبلغها');
      return;
    }
    setSavingLaborValues(true);
    try {
      await api.updateWorkshopLaborValues(jobCard.id, laborId, { total, commissionRate, commissionAmount });
      setEditingLaborId(null);
      success('تم تعديل المصنعية وبيانات العمولة');
      await loadDetails();
    } catch (err: any) {
      error(err.message || 'تعذر تعديل المصنعية والعمولة');
    } finally {
      setSavingLaborValues(false);
    }
  };

  const handleLaborTimer = async (laborId: string, action: 'START' | 'PAUSE' | 'COMPLETE') => {
    try {
      await api.updateWorkshopLaborTimer(jobCard.id, laborId, action);
      success(action === 'START' ? 'بدأ تسجيل وقت الخدمة' : action === 'PAUSE' ? 'تم إيقاف المؤقت' : 'تم إنهاء تسجيل الوقت');
      await loadDetails();
    } catch (err: any) {
      error(err.message || 'تعذر تحديث مؤقت الخدمة');
    }
  };

  const handleCreateApprovalLink = async (estimateId: string) => {
    try {
      const result = await api.createEstimateApprovalLink(jobCard.id, estimateId);
      const url = `${window.location.origin}${result.path}`;
      setApprovalLinks((current) => ({ ...current, [estimateId]: url }));
      await navigator.clipboard.writeText(url);
      success('تم إنشاء رابط موافقة صالح لمدة 48 ساعة ونسخه');
    } catch (err: any) {
      error(err.message || 'تعذر إنشاء رابط موافقة العميل');
    }
  };

  const handleUploadAttachments = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;
    if ((jobCard.attachments?.length || 0) + files.length > 20) {
      error('الحد الأقصى 20 صورة لأمر الإصلاح');
      return;
    }
    setUploadingAttachments(true);
    let uploaded = 0;
    try {
      for (const file of files) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 3 * 1024 * 1024) {
          throw new Error('استخدم صور JPG أو PNG أو WebP لا يتجاوز حجم كل منها 3 ميجابايت');
        }
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(new Error(`تعذرت قراءة الملف ${file.name}`));
          reader.onload = () => typeof reader.result === 'string'
            ? resolve(reader.result)
            : reject(new Error(`تعذر تجهيز الملف ${file.name}`));
          reader.readAsDataURL(file);
        });
        await api.uploadRepairAttachment(jobCard.id, { fileName: file.name, dataUrl });
        uploaded += 1;
      }
      success(`تم رفع ${uploaded} صورة بنجاح`);
      await loadDetails();
    } catch (err: any) {
      error(uploaded ? `تم رفع ${uploaded} صورة، وتعذر إكمال الباقي: ${err.message}` : err.message || 'تعذر رفع الصور');
      if (uploaded) await loadDetails();
    } finally {
      setUploadingAttachments(false);
    }
  };

  const handleRecordPayment = async (event: React.FormEvent) => {
    event.preventDefault();
    const amount = Number(paymentAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      error('أدخل مبلغًا صحيحًا أكبر من صفر');
      return;
    }
    setSavingPayment(true);
    try {
      await api.recordRepairPayment(jobCard.id, { amount, paymentMethod: paymentMethodForReceipt });
      success('تم تسجيل الدفعة وتحديث رصيد الفاتورة');
      setPaymentAmount('');
      await loadDetails();
    } catch (err: any) {
      error(err.message || 'تعذر تسجيل الدفعة');
    } finally {
      setSavingPayment(false);
    }
  };

  const handleRecordHandover = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmittingHandover(true);
    try {
      await api.recordRepairHandover(jobCard.id, {
        customerName: handoverCustomerName,
        deliveryOdometer: handoverOdometer,
        checklist: handoverChecklist,
        signatureData: handoverSignature,
        warrantyMonths,
        warrantyTerms,
      });
      success('تم حفظ محضر التسليم والتوقيع وإغلاق أمر الإصلاح');
      await loadDetails();
    } catch (err: any) {
      error(err.message || 'تعذر حفظ محضر التسليم');
    } finally {
      setSubmittingHandover(false);
    }
  };

  // Generate Final Invoice
  const handleGenerateInvoice = async () => {
    setSubmittingInvoice(true);
    try {
      const res = await api.generateJobCardInvoice(jobCard.id, {
        paymentMethod,
        cashPaid,
        cardPaid,
        discount: finalDiscount,
      });
      success(`تم إصدار فاتورة الصيانة النهائية ${res.invoiceNumber} وإغلاق أمر الإصلاح!`);
      setInvoiceModalOpen(false);
      loadDetails();
    } catch (err: any) {
      error(err.message || 'فشل إصدار الفاتورة النهائية');
    } finally {
      setSubmittingInvoice(false);
    }
  };

  const runWorkshopAction = async (action: () => Promise<unknown>, message: string) => {
    try {
      await action();
      success(message);
      await loadDetails();
      return true;
    } catch (err: any) {
      error(err.message || 'تعذر حفظ بيانات الورشة');
      return false;
    }
  };

  const handleCreatePackage = async (event: React.FormEvent) => {
    event.preventDefault();
    const created = await runWorkshopAction(
      async () => {
        const servicePackage = await api.createWorkshopServicePackage({
          ...packageForm,
          standardHours: Number(packageForm.standardHours),
          rate: Number(packageForm.rate),
        });
        setServicePackages((current) => [...current, servicePackage].sort((a, b) => a.name.localeCompare(b.name, 'ar')));
      },
      'تم حفظ باقة الخدمة',
    );
    if (created) setPackageForm({ name: '', description: '', standardHours: '1', rate: '0' });
  };

  const handleCreateRepairTask = async (event: React.FormEvent) => {
    event.preventDefault();
    const created = await runWorkshopAction(
      () => api.createRepairTask(jobCard.id, {
        ...taskForm,
        estimatedHours: Number(taskForm.estimatedHours),
      }),
      'تمت إضافة مهمة العمل',
    );
    if (created) setTaskForm({ title: '', stage: 'DIAGNOSIS', technicianId: '', estimatedHours: '0' });
  };

  const handleCreateSublet = async (event: React.FormEvent) => {
    event.preventDefault();
    const created = await runWorkshopAction(
      () => api.createRepairSublet(jobCard.id, {
        ...subletForm,
        supplierId: subletForm.supplierId || null,
        technicianId: subletForm.technicianId || null,
        cost: Number(subletForm.cost),
        charge: Number(subletForm.charge),
        technicianCommissionRate: Number(subletForm.technicianCommissionRate),
        expectedReturnAt: subletForm.expectedReturnAt || null,
      }),
      'تم تسجيل العمل الخارجي',
    );
    if (created) setSubletForm({
      workType: 'OTHER',
      supplierId: '',
      supplierName: '',
      technicianId: '',
      technicianCommissionRate: '0',
      description: '',
      cost: '0',
      charge: '0',
      expectedReturnAt: '',
    });
  };

  const handleCreateWarrantyClaim = async (event: React.FormEvent) => {
    event.preventDefault();
    const created = await runWorkshopAction(
      () => api.createRepairWarrantyClaim(jobCard.id, warrantyIssue),
      'تم تسجيل مطالبة الضمان',
    );
    if (created) setWarrantyIssue('');
  };

  const tabs = [
    { id: 1, label: 'بيانات الاستقبال' },
    { id: 2, label: 'شكوى العميل' },
    { id: 3, label: 'الفحص الفني (10 نقاط)' },
    { id: 4, label: 'عرض السعر (Estimate)' },
    { id: 5, label: 'طلبات قطع الغيار' },
    { id: 6, label: 'أجور اليد والخدمات' },
    { id: 7, label: 'القطع المصروفة' },
    { id: 8, label: 'الصور والمرفقات' },
    { id: 9, label: 'المدفوعات والفوترة' },
    { id: 10, label: 'سجل العمليات (Audit)' },
    { id: 11, label: 'مهام الورشة والضمان' },
  ];
  const repairStages = [
    ['INSPECTION', 'الفحص'],
    ['DIAGNOSIS', 'التشخيص'],
    ['APPROVAL', 'اعتماد العميل'],
    ['WAITING_PARTS', 'انتظار قطع الغيار'],
    ['REPAIR', 'الإصلاح'],
    ['QUALITY_CHECK', 'فحص الجودة'],
    ['DELIVERY', 'التسليم'],
  ];

  return (
    <div className="space-y-6 pb-12">
      {/* 1. Header Banner with Key Data (Section 23) */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-brand-50 border border-brand-200 flex items-center justify-center text-brand-600 font-black">
              <Wrench className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-black text-slate-900 font-mono tracking-tight">
                  {jobCard.orderNumber}
                </h1>
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-brand-100 text-brand-800">
                  {jobCard.status}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                تاريخ الدخول: {new Date(jobCard.createdAt).toLocaleString('ar-SA')}
              </p>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <WhatsappDocumentSendButton type="repairOrder" documentId={jobCard.id} title="أمر الإصلاح" />
            {jobCard.status !== 'CLOSED' && jobCard.status !== 'CANCELLED' && (
              <>
                {jobCard.status === 'NEW' && (
                  <button
                    onClick={() => handleUpdateStatus('PENDING_INSPECTION')}
                    className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-md shadow-purple-600/20"
                  >
                    بدء الفحص الفني
                  </button>
                )}
                {jobCard.status === 'APPROVED' && (
                  <button
                    onClick={() => handleUpdateStatus('IN_PROGRESS')}
                    className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-xl text-xs font-bold shadow-md shadow-orange-600/20"
                  >
                    بدء العمل والإصلاح
                  </button>
                )}
                {jobCard.status === 'IN_PROGRESS' && (
                  <button
                    onClick={() => handleUpdateStatus('READY_FOR_DELIVERY')}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-md shadow-emerald-600/20"
                  >
                    اكتمال الإصلاح وجاهزة للتسليم
                  </button>
                )}
                {jobCard.status === 'READY_FOR_DELIVERY' && !jobCard.salesInvoice && (
                  <button
                    onClick={() => {
                      setFinalDiscount(jobCard.discount || 0);
                      setInvoiceModalOpen(true);
                    }}
                    className="px-4 py-2 bg-slate-900 hover:bg-black text-white rounded-xl text-xs font-bold shadow-md shadow-slate-900/20 flex items-center gap-1.5"
                  >
                    <FileText className="w-4 h-4 text-emerald-400" />
                    <span>إصدار فاتورة الصيانة النهائية</span>
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={() => printJobCardDocument(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              title="طباعة أمر الإصلاح مع الأسعار"
            >
              <Printer className="h-4 w-4" />
              بالسعر
            </button>
            <button
              type="button"
              onClick={() => printJobCardDocument(false)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              title="طباعة أمر الإصلاح بدون أسعار"
            >
              <Printer className="h-4 w-4" />
              بدون سعر
            </button>
          </div>
        </div>

        {/* Vehicle & Customer Summary Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs bg-slate-50 p-4 rounded-2xl border border-slate-100">
          <div>
            <span className="text-slate-400 block font-medium">العميل:</span>
            <span className="font-bold text-slate-900 text-sm">{jobCard.customer?.name}</span>
            <span className="text-[10px] text-slate-400 font-mono block">{jobCard.customer?.phone}</span>
          </div>

          <div>
            <span className="text-slate-400 block font-medium">السيارة:</span>
            <span className="font-bold text-slate-900 text-sm">
              {jobCard.vehicle?.make} {jobCard.vehicle?.model}
            </span>
            <span className="text-[10px] text-slate-400 block font-mono">موديل {jobCard.vehicle?.year}</span>
          </div>

          <div>
            <span className="text-slate-400 block font-medium">رقم اللوحة:</span>
            <span className="bg-slate-900 text-white text-xs px-2 py-0.5 rounded font-mono font-bold inline-block mt-0.5">
              {jobCard.vehicle?.plateNumber}
            </span>
          </div>

          <div>
            <span className="text-slate-400 block font-medium">قراءة العداد (كم):</span>
            <span className="font-bold text-slate-900 text-sm font-mono">
              {jobCard.currentOdometer.toLocaleString()}
            </span>
          </div>

          <div>
            <span className="text-slate-400 block font-medium">الفنيون:</span>
            <span className="font-bold text-slate-900 text-sm">
              {[jobCard.technician?.name || jobCard.technicianName, ...(jobCard.assignedTechnicians || []).map((assignment: any) => assignment.employee?.name)]
                .filter((name: string | null | undefined, index: number, names: (string | null | undefined)[]) => Boolean(name) && names.indexOf(name) === index)
                .join('، ') || 'غير محدد'}
            </span>
          </div>

          <div>
            <span className="text-slate-400 block font-medium">مهندس الاستقبال:</span>
            <span className="font-bold text-slate-900 text-sm">
              {jobCard.serviceAdvisor?.name || jobCard.serviceAdvisorName || 'غير محدد'}
            </span>
          </div>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">إسناد الفنيين ومهندس الاستقبال</h3>
              <p className="mt-1 text-[11px] text-slate-500">يمكن تعديل فريق العمل في أي مرحلة من مراحل أمر الإصلاح.</p>
            </div>
            {['CLOSED', 'CANCELLED'].includes(jobCard.status) && (
              <span className="text-[11px] font-semibold text-slate-500">الأمر مغلق؛ التعديل غير متاح.</span>
            )}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="text-xs font-bold text-slate-700">
              الفني المسؤول
              <SearchableSelect
                options={technicianRoster.map((employee: any) => toWorkshopEmployeeOption(employee))}
                value={assignedTechnicianValue}
                onChange={setAssignedTechnicianValue}
                placeholder="اختر فنيًا أو اكتب اسمًا"
                allowClear
                allowCustom
                disabled={['CLOSED', 'CANCELLED'].includes(jobCard.status)}
              />
            </label>
            <label className="text-xs font-bold text-slate-700">
              مهندس الاستقبال
              <SearchableSelect
                options={advisorRoster.map((employee: any) => toWorkshopEmployeeOption(employee))}
                value={assignedAdvisorValue}
                onChange={setAssignedAdvisorValue}
                placeholder="اختر مهندس استقبال أو اكتب اسمًا"
                allowClear
                allowCustom
                disabled={['CLOSED', 'CANCELLED'].includes(jobCard.status)}
              />
            </label>
          </div>
          <div className="mt-3">
            <div className="mb-2 text-xs font-bold text-slate-700">فنيون إضافيون</div>
            <div className="flex flex-wrap gap-2">
              {technicianRoster
                .filter((employee: any) => employee.id !== assignedTechnicianValue)
                .map((employee: any) => (
                  <label key={employee.id} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={additionalTechnicianIds.includes(employee.id)}
                      disabled={['CLOSED', 'CANCELLED'].includes(jobCard.status)}
                      onChange={(event) => setAdditionalTechnicianIds((current) => event.target.checked
                        ? [...new Set([...current, employee.id])]
                        : current.filter((employeeId) => employeeId !== employee.id))}
                    />
                    {employee.name}
                  </label>
                ))}
              {!technicianRoster.length && <span className="text-xs text-slate-500">لا يوجد فنيون نشطون للاختيار.</span>}
            </div>
          </div>
          <button
            type="button"
            onClick={handleSaveAssignees}
            disabled={savingAssignees || ['CLOSED', 'CANCELLED'].includes(jobCard.status)}
            className="mt-3 rounded-xl bg-brand-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
          >
            {savingAssignees ? 'جارٍ حفظ الإسناد...' : 'حفظ فريق العمل'}
          </button>
        </section>

        {/* Visual Progress Bar (Section 23) */}
        <div>
          <div className="text-xs font-bold text-slate-500 mb-2">مسار تقدم الصيانة في المركز:</div>
          <div className="grid grid-cols-6 gap-1 sm:gap-2">
            {steps.map((st, idx) => {
              const isPast = idx < currentStepIdx;
              const isCurrent = idx === currentStepIdx;

              return (
                <div key={st.key} className="text-center">
                  <div
                    className={`h-2.5 rounded-full mb-1.5 transition-all ${
                      isPast
                        ? 'bg-emerald-500'
                        : isCurrent
                        ? 'bg-brand-600 animate-pulse ring-2 ring-brand-300'
                        : 'bg-slate-200'
                    }`}
                  ></div>
                  <span
                    className={`text-[11px] font-bold block truncate ${
                      isCurrent ? 'text-brand-700' : isPast ? 'text-emerald-700' : 'text-slate-400'
                    }`}
                  >
                    {st.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 2. Multi-Tab Navigation (Section 23: 10 Tabs) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="flex items-center overflow-x-auto border-b border-slate-200 bg-slate-50/50 px-2">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-3.5 text-xs font-bold border-b-2 whitespace-nowrap transition-all flex items-center gap-1.5 ${
                activeTab === tab.id
                  ? 'border-brand-600 text-brand-700 bg-white shadow-2xs'
                  : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100/50'
              }`}
            >
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Tab Contents Area */}
        <div className="p-6">
          {/* Tab 1: بيانات الاستقبال */}
          {activeTab === 1 && (
            <div className="space-y-4 max-w-2xl text-xs">
              <h3 className="text-sm font-bold text-slate-900 mb-3">تفاصيل تسجيل الدخول والاستقبال</h3>
              <div className="grid grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div>
                  <span className="text-slate-400 block font-medium">مستوى الوقود عند الدخول:</span>
                  <span className="font-bold text-slate-800 text-sm mt-0.5 block">{jobCard.fuelLevel || '50%'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block font-medium">الفرع:</span>
                  <span className="font-bold text-slate-800 text-sm mt-0.5 block">
                    {jobCard.branch?.name || 'الفرع الرئيسي'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block font-medium">رقم الهيكل VIN:</span>
                  <span className="font-bold font-mono text-slate-800 text-sm mt-0.5 block">
                    {jobCard.vehicle?.vin || 'غير مسجل'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block font-medium">تاريخ التسليم المتوقع:</span>
                  <span className="font-bold text-slate-800 text-sm mt-0.5 block">
                    {jobCard.estimatedCompletion
                      ? new Date(jobCard.estimatedCompletion).toLocaleDateString('ar-SA')
                      : 'خلال 24 ساعة'}
                  </span>
                </div>
              </div>

              <div>
                <h4 className="font-bold text-slate-800 mb-1">ملاحظات الاستقبال وحالة الهيكل:</h4>
                <div className="p-3 bg-amber-50/60 border border-amber-200 rounded-xl text-slate-700 leading-relaxed">
                  {jobCard.intakeNotes || 'لا توجد ملاحظات إضافية مسجلة عند الاستلام.'}
                </div>
              </div>
              <div>
                <h4 className="mb-1 font-bold text-slate-800">أمانات العميل داخل السيارة:</h4>
                <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3 leading-relaxed text-slate-700">
                  {jobCard.customerBelongings || 'لا توجد أمانات مسجلة.'}
                </div>
              </div>
            </div>
          )}

          {/* Tab 2: شكوى العميل */}
          {activeTab === 2 && (
            <div className="space-y-4 max-w-2xl text-xs">
              <h3 className="text-sm font-bold text-slate-900 mb-3">شكوى العميل والأعطال المذكورة</h3>
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl">
                <div className="text-sm font-bold text-slate-800 leading-relaxed">
                  {jobCard.customerComplaint}
                </div>
              </div>
              <p className="text-slate-400 text-[11px]">
                تم تسجيل هذه الشكوى بمعرفة مهندس الاستقبال بناءً على إفادة العميل المباشرة.
              </p>
            </div>
          )}

          {/* Tab 3: الفحص الفني (10-Point Technical Inspection Checklist) */}
          {activeTab === 3 && (
            <form onSubmit={handleSaveInspection} className="space-y-6 text-xs max-w-3xl">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">تقرير الفحص الفني الشامل (10 نقاط فحص)</h3>
                  <p className="text-slate-500 text-[11px] mt-0.5">
                    قم بفحص كافة أجزاء السيارة وتحديد حالتها (سليم، يحتاج صيانة، تالف)
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={savingInspection}
                  className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-brand-500/20"
                >
                  <Check className="w-4 h-4" />
                  <span>{savingInspection ? 'جاري الحفظ...' : 'حفظ الفحص'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { key: 'engineCheck', label: '1. فحص المحرك وسير المكينة' },
                  { key: 'oilsCheck', label: '2. فحص الزيوت ومستوى السوائل' },
                  { key: 'brakesCheck', label: '3. فحص منظومة الفرامل والهوبات' },
                  { key: 'tiresCheck', label: '4. فحص الإطارات وضغط الهواء' },
                  { key: 'batteryCheck', label: '5. فحص جهد البطارية والشحن' },
                  { key: 'electricalCheck', label: '6. فحص الكهرباء والأنوار والحساسات' },
                  { key: 'acCheck', label: '7. فحص نظام التكييف والفريون' },
                  { key: 'suspensionCheck', label: '8. فحص نظام التعليق والمساعدات' },
                  { key: 'coolingCheck', label: '9. فحص دورة التبريد والرديتر' },
                  { key: 'computerScanCheck', label: '10. فحص وتشخيص الكمبيوتر (OBD)' },
                ].map((item) => (
                  <div
                    key={item.key}
                    className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between"
                  >
                    <span className="font-bold text-slate-800">{item.label}</span>
                    <select
                      value={inspectionData[item.key] || 'GOOD'}
                      onChange={(e) =>
                        setInspectionData({ ...inspectionData, [item.key]: e.target.value })
                      }
                      className={`font-bold px-2 py-1 rounded-lg border text-xs outline-none ${
                        inspectionData[item.key] === 'GOOD'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                          : inspectionData[item.key] === 'FAIR'
                          ? 'bg-amber-50 text-amber-800 border-amber-300'
                          : 'bg-rose-50 text-rose-800 border-rose-300'
                      }`}
                    >
                      <option value="GOOD">سليم (Good)</option>
                      <option value="FAIR">يحتاج متابعة (Fair)</option>
                      <option value="BAD">تالف يحتاج تغيير (Bad)</option>
                    </select>
                  </div>
                ))}
              </div>

              <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
                <div>
                  <h4 className="font-bold text-slate-900">فحص صاج وهيكل السيارة</h4>
                  <p className="mt-1 text-slate-500">اختر الجزء من الرسم وسجّل حالته وملاحظته، ثم أرفق صور الضرر من الكاميرا.</p>
                  <div className="mt-3 flex flex-wrap gap-3">
                    {bodyConditions.map((condition) => (
                      <span key={condition.value} className="flex items-center gap-1.5 text-[11px] text-slate-600">
                        <span className="h-3 w-3 rounded-sm border border-slate-400" style={{ backgroundColor: condition.color }} />
                        {condition.label}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_260px]">
                  <div className="flex justify-center rounded-xl bg-slate-50 p-3">
                    <svg viewBox="0 0 300 400" className="h-[390px] max-w-full" role="img" aria-label="رسم تخطيطي لأجزاء هيكل السيارة">
                      <path
                        d="M105 8 Q150 -1 195 8 Q228 20 238 65 L238 345 Q232 385 150 392 Q68 385 62 345 L62 65 Q72 20 105 8Z"
                        fill="#e2e8f0"
                        stroke="#64748b"
                        strokeWidth="2"
                      />
                      <text x="150" y="17" textAnchor="middle" fontSize="8" fill="#334155">الأمام</text>
                      <text x="150" y="399" textAnchor="middle" fontSize="8" fill="#334155">الخلف</text>
                      {bodyPanels.map((panel, index) => {
                        const condition = bodyConditions.find((item) => item.value === bodyDamage[panel.id].condition)
                          || bodyConditions[0];
                        const selected = panel.id === selectedBodyPanel;
                        return (
                          <g
                            key={panel.id}
                            role="button"
                            tabIndex={0}
                            aria-label={`${panel.label}: ${condition.label}`}
                            aria-pressed={selected}
                            onClick={() => setSelectedBodyPanel(panel.id)}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault();
                                setSelectedBodyPanel(panel.id);
                              }
                            }}
                            className="cursor-pointer outline-none"
                          >
                            <title>{panel.label}: {condition.label}</title>
                            <rect
                              x={panel.x}
                              y={panel.y}
                              width={panel.width}
                              height={panel.height}
                              rx="5"
                              fill={condition.color}
                              stroke={selected ? '#0f172a' : '#64748b'}
                              strokeWidth={selected ? '3' : '1'}
                            />
                            <text
                              x={panel.x + panel.width / 2}
                              y={panel.y + panel.height / 2 + 3}
                              textAnchor="middle"
                              fontSize="10"
                              fontWeight="bold"
                              fill="#1e293b"
                              pointerEvents="none"
                            >
                              {index + 1}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>

                  <div className="space-y-3">
                    <label className="block font-bold text-slate-700">
                      الجزء المحدد
                      <select
                        value={selectedBodyPanel}
                        onChange={(event) => setSelectedBodyPanel(event.target.value as typeof selectedBodyPanel)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal"
                      >
                        {bodyPanels.map((panel) => <option key={panel.id} value={panel.id}>{panel.label}</option>)}
                      </select>
                    </label>
                    <label className="block font-bold text-slate-700">
                      الحالة
                      <select
                        value={bodyDamage[activeBodyPanel.id].condition}
                        onChange={(event) => setBodyDamage((current) => ({
                          ...current,
                          [activeBodyPanel.id]: { ...current[activeBodyPanel.id], condition: event.target.value as BodyCondition },
                        }))}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal"
                        style={{ backgroundColor: activeBodyCondition.color }}
                      >
                        {bodyConditions.map((condition) => <option key={condition.value} value={condition.value}>{condition.label}</option>)}
                      </select>
                    </label>
                    <label className="block font-bold text-slate-700">
                      ملاحظة الجزء
                      <textarea
                        rows={3}
                        maxLength={500}
                        value={bodyDamage[activeBodyPanel.id].notes}
                        onChange={(event) => setBodyDamage((current) => ({
                          ...current,
                          [activeBodyPanel.id]: { ...current[activeBodyPanel.id], notes: event.target.value },
                        }))}
                        placeholder="مثال: خدش بجانب الباب أو أثر إصلاح سابق"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal"
                      />
                    </label>
                    <input
                      ref={attachmentInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      capture="environment"
                      multiple
                      onChange={handleUploadAttachments}
                      className="hidden"
                      aria-label="إرفاق صور فحص الصاج"
                    />
                    <button
                      type="button"
                      onClick={() => attachmentInputRef.current?.click()}
                      disabled={uploadingAttachments || (jobCard.attachments?.length || 0) >= 20}
                      className="w-full rounded-xl bg-slate-800 px-3 py-2 font-bold text-white disabled:opacity-50"
                    >
                      {uploadingAttachments ? 'جارٍ رفع الصور...' : 'التقاط / إرفاق صورة للضرر'}
                    </button>
                    <p className="text-[11px] text-slate-500">
                      {(jobCard.attachments?.length || 0)} / 20 صورة مرفقة بأمر الإصلاح
                    </p>
                  </div>
                </div>
                {jobCard.attachments?.length ? (
                  <div className="flex gap-2 overflow-x-auto">
                    {jobCard.attachments.slice(0, 6).map((attachment: any) => (
                      <button
                        type="button"
                        key={attachment.id}
                        onClick={() => setActiveTab(8)}
                        className="h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100"
                        title={`عرض الصور: ${attachment.fileName}`}
                      >
                        {attachmentPreviews[attachment.id]
                          ? <img src={attachmentPreviews[attachment.id]} alt={attachment.fileName} className="h-full w-full object-cover" />
                          : <span className="flex h-full items-center justify-center text-[10px] text-slate-500">تحميل</span>}
                      </button>
                    ))}
                  </div>
                ) : null}
              </section>

              <div>
                <label className="block font-bold text-slate-700 mb-1">ملاحظات وتقرير الفني الفاحص:</label>
                <textarea
                  rows={3}
                  value={inspectionData.inspectorNotes || ''}
                  onChange={(e) =>
                    setInspectionData({ ...inspectionData, inspectorNotes: e.target.value })
                  }
                  placeholder="سجل أية أكواد أعطال ظهرت في فحص الكمبيوتر، أو تسريبات تحتاج تدخل..."
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl font-medium"
                />
              </div>
            </form>
          )}

          {/* Tab 4: عرض السعر (Estimate & Customer Approval) */}
          {activeTab === 4 && (
            <div className="space-y-6 text-xs max-w-4xl">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">عروض الأسعار والتسعير المبدئي (Estimates)</h3>
                  <p className="text-slate-500 text-[11px] mt-0.5">
                    حسب قاعدة العمل: لا يمكن اعتماد أمر الإصلاح ونقله لـ "معتمد" إلا بعد تسجيل موافقة العميل الرسمية!
                  </p>
                </div>
              </div>

              {/* Existing Estimates */}
              {jobCard.estimates && jobCard.estimates.length > 0 ? (
                jobCard.estimates.map((est: any) => (
                  <div key={est.id} className="p-5 bg-slate-50 rounded-2xl border border-slate-200 space-y-4">
                    <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                      <div>
                        <span className="font-mono font-bold text-brand-700 text-sm ml-2">
                          {est.estimateNumber}
                        </span>
                        <span
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                            est.isApprovedByCustomer
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {est.isApprovedByCustomer ? 'معتمد بموافقة العميل' : 'بانتظار موافقة العميل'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button onClick={() => exportEstimate(est, 'excel')} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white">
                          تنزيل Excel
                        </button>
                        <button onClick={() => exportEstimate(est, 'pdf')} className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold text-white">
                          تنزيل PDF
                        </button>
                        {(est.status === 'PENDING'
                          || (est.status === 'APPROVED' && est.isApprovedByCustomer
                            && jobCard.status === 'APPROVED' && !jobCard.salesInvoice))
                          && editingEstimateId !== est.id && (
                          <button
                            onClick={() => startEditingEstimate(est)}
                            className="rounded-lg border border-brand-200 bg-brand-50 px-3 py-1.5 text-xs font-bold text-brand-700"
                          >
                            {est.status === 'APPROVED' ? 'تعديل السعر وإعادة طلب الموافقة' : 'تعديل عرض السعر'}
                          </button>
                        )}
                      {/* Approval Actions */}
                      {est.status === 'PENDING' && (
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleCreateApprovalLink(est.id)}
                            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs"
                          >
                            إنشاء رابط موافقة للعميل
                          </button>
                          <button
                            onClick={() => handleApproveEstimate(est.id, true)}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center gap-1 shadow-sm"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>تسجيل موافقة العميل</span>
                          </button>
                          <button
                            onClick={() => handleApproveEstimate(est.id, false)}
                            className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded-xl text-xs"
                          >
                            رفض
                          </button>
                        </div>
                      )}
                      </div>
                    </div>
                    {approvalLinks[est.id] && (
                      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3">
                        <a href={approvalLinks[est.id]} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-blue-800 underline">
                          {approvalLinks[est.id]}
                        </a>
                        <button
                          onClick={() => navigator.clipboard.writeText(approvalLinks[est.id]).then(
                            () => success('تم نسخ رابط الموافقة'),
                            () => error('تعذر نسخ الرابط؛ استخدم الرابط الظاهر'),
                          )}
                          className="rounded-lg bg-white px-3 py-1.5 font-bold text-blue-700"
                        >
                          نسخ الرابط
                        </button>
                        {jobCard.customer?.phone && (
                          <a
                            href={`https://wa.me/${String(jobCard.customer.phone).replace(/\D/g, '')}?text=${encodeURIComponent(`يرجى مراجعة عرض السعر ${est.estimateNumber} والرد من الرابط: ${approvalLinks[est.id]}`)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white"
                          >
                            إرسال عبر WhatsApp
                          </a>
                        )}
                      </div>
                    )}

                    {/* Estimate Items Table */}
                    <div className="overflow-x-auto">
                      <table className="w-full text-right text-xs">
                        <thead className="text-slate-400 font-bold border-b border-slate-200">
                          <tr>
                            <th className="pb-2">النوع</th>
                            <th className="pb-2">البيان / الصنف / الخدمة</th>
                            <th className="pb-2">الكمية</th>
                            <th className="pb-2">السعر</th>
                            <th className="pb-2">الإجمالي</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/60 font-medium">
                          {editingEstimateId === est.id ? (
                            editingEstimateItems.map((item, index) => (
                              <tr key={index}>
                                <td className="py-2">
                                  <select
                                    value={item.type}
                                    disabled={est.status === 'APPROVED' || est.items?.some((row: any) => row.repairPart || row.repairLabor)}
                                    onChange={(event) => setEditingEstimateItems((current) =>
                                      current.map((row, rowIndex) => rowIndex === index
                                        ? { ...row, type: event.target.value }
                                        : row))}
                                    className="rounded-lg border border-slate-200 bg-white p-2"
                                  >
                                    <option value="PART">قطعة غيار</option>
                                    <option value="LABOR">أجور يد / خدمة</option>
                                  </select>
                                </td>
                                <td className="py-2">
                                  <input
                                    value={item.description}
                                    disabled={est.status === 'APPROVED' || est.items?.some((row: any) => row.repairPart || row.repairLabor)}
                                    onChange={(event) => setEditingEstimateItems((current) =>
                                      current.map((row, rowIndex) => rowIndex === index
                                        ? { ...row, description: event.target.value }
                                        : row))}
                                    className="w-56 rounded-lg border border-slate-200 bg-white p-2"
                                  />
                                </td>
                                <td className="py-2">
                                  <input
                                    type="number"
                                    min="1"
                                    value={item.quantity}
                                    disabled={est.status === 'APPROVED' || est.items?.some((row: any) => row.repairPart || row.repairLabor)}
                                    onChange={(event) => setEditingEstimateItems((current) =>
                                      current.map((row, rowIndex) => rowIndex === index
                                        ? { ...row, quantity: parseInt(event.target.value) || 1 }
                                        : row))}
                                    className="w-16 rounded-lg border border-slate-200 bg-white p-2 text-center"
                                  />
                                </td>
                                <td className="py-2">
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={item.unitPrice}
                                    onChange={(event) => setEditingEstimateItems((current) =>
                                      current.map((row, rowIndex) => rowIndex === index
                                        ? { ...row, unitPrice: parseFloat(event.target.value) || 0 }
                                        : row))}
                                    className="w-24 rounded-lg border border-slate-200 bg-white p-2 text-center"
                                  />
                                </td>
                                <td className="py-2">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold">{(Number(item.quantity) * Number(item.unitPrice)).toFixed(2)} ج.م</span>
                                    {est.status !== 'APPROVED' && !est.items?.some((row: any) => row.repairPart || row.repairLabor) && (
                                      <button
                                        type="button"
                                        onClick={() => setEditingEstimateItems((current) => current.filter((_, rowIndex) => rowIndex !== index))}
                                        className="text-rose-500"
                                        aria-label="حذف البند"
                                      >
                                        <X className="h-4 w-4" />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            ))
                          ) : (
                            est.items?.map((it: any) => (
                              <tr key={it.id}>
                                <td className="py-2 text-slate-500">
                                  {it.type === 'PART' ? 'قطعة غيار' : 'أجور يد'}
                                </td>
                                <td className="py-2 font-bold text-slate-800">{it.description}</td>
                                <td className="py-2 font-mono">{it.quantity}</td>
                                <td className="py-2 font-mono">{it.unitPrice} ج.م</td>
                                <td className="py-2 font-bold text-slate-900">{it.total} ج.م</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>

                    {editingEstimateId === est.id && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50 p-3">
                        {(est.status === 'APPROVED' || est.items?.some((row: any) => row.repairPart || row.repairLabor)) && (
                          <p className="w-full text-[11px] text-amber-800">
                            يمكن تعديل الأسعار والخصم فقط؛ بعد الحفظ يجب أن يوافق العميل على العرض المحدّث.
                          </p>
                        )}
                        <div className="flex items-center gap-2">
                          {est.status !== 'APPROVED' && !est.items?.some((row: any) => row.repairPart || row.repairLabor) && <button
                            type="button"
                            onClick={() => setEditingEstimateItems((current) => [
                              ...current,
                              { type: 'PART', itemId: '', description: '', quantity: 1, unitPrice: 0 },
                            ])}
                            className="rounded-lg bg-white px-3 py-2 font-bold text-brand-700"
                          >
                            <Plus className="ml-1 inline h-4 w-4" /> إضافة قطعة أو خدمة
                          </button>}
                          <label className="text-slate-600">
                            الخصم
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={editingEstimateDiscount}
                              onChange={(event) => setEditingEstimateDiscount(parseFloat(event.target.value) || 0)}
                              className="mr-2 w-24 rounded-lg border border-slate-200 bg-white p-2 text-center"
                            />
                          </label>
                        </div>
                        <div className="flex items-center gap-2">
                          <button type="button" onClick={cancelEditingEstimate} className="rounded-lg px-3 py-2 font-bold text-slate-600">
                            إلغاء
                          </button>
                          <button
                            type="button"
                            onClick={handleSaveEditedEstimate}
                            disabled={savingEditedEstimate}
                            className="rounded-lg bg-brand-600 px-4 py-2 font-bold text-white"
                          >
                            {savingEditedEstimate ? 'جاري الحفظ...' : est.status === 'APPROVED' ? 'حفظ وإعادة طلب الموافقة' : 'حفظ تعديل عرض السعر'}
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="pt-3 border-t border-slate-200 flex justify-end gap-6 text-xs font-bold">
                      <div>
                        <span className="text-slate-400">إجمالي القطع: </span>
                        <span>{est.subtotalParts} ج.م</span>
                      </div>
                      <div>
                        <span className="text-slate-400">إجمالي اليد: </span>
                        <span>{est.subtotalLabor} ج.م</span>
                      </div>
                      <div>
                        <span className="text-slate-400">الضريبة: </span>
                        <span>{est.taxAmount.toFixed(2)} ج.م</span>
                      </div>
                      <div className="text-brand-700 text-sm">
                        <span>الإجمالي الكلي: </span>
                        <span>{est.grandTotal.toFixed(2)} ج.م</span>
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                /* Form to create an Estimate */
                <form onSubmit={handleSaveEstimate} className="p-5 bg-slate-50 rounded-2xl border border-slate-200 space-y-4">
                  <div className="font-bold text-slate-800">إنشاء عرض سعر جديد للسيارة:</div>

                  {estimateItems.map((item, idx) => (
                    <div key={idx} className="flex flex-col sm:flex-row items-center gap-2">
                      <select
                        value={item.type}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEstimateItems((prev) =>
                            prev.map((it, i) => (i === idx ? { ...it, type: val } : it))
                          );
                        }}
                        className="p-2 bg-white border border-slate-200 rounded-lg font-bold text-xs"
                      >
                        <option value="PART">قطعة غيار</option>
                        <option value="LABOR">أجور يد / خدمة</option>
                      </select>

                      {item.type === 'PART' ? (
                        <>
                          <input
                            type="text"
                            list={`estimate-part-options-${idx}`}
                            value={item.description}
                            onChange={(event) => {
                              const description = event.target.value;
                              const normalizedDescription = description.trim().toLocaleLowerCase();
                              const found = availableItems.find((availableItem) =>
                                [availableItem.nameAr, availableItem.sku, availableItem.barcode]
                                  .some((value) => typeof value === 'string'
                                    && value.trim().toLocaleLowerCase() === normalizedDescription),
                              );
                              setEstimateItems((prev) =>
                                prev.map((it, i) =>
                                  i === idx
                                    ? {
                                        ...it,
                                        itemId: found?.id || '',
                                        description: found?.nameAr || description,
                                        ...(found
                                          ? { unitPrice: found.sellPrice }
                                          : it.itemId ? { unitPrice: 0 } : {}),
                                      }
                                    : it
                                )
                              );
                            }}
                            placeholder="ابحث أو اكتب اسم قطعة الغيار..."
                            aria-label="اسم قطعة الغيار"
                            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white p-2 text-xs"
                          />
                          <datalist id={`estimate-part-options-${idx}`}>
                            {availableItems.map((availableItem) => (
                              <option
                                key={availableItem.id}
                                value={availableItem.nameAr}
                                label={`${availableItem.sku || 'بدون SKU'} • ${availableItem.sellPrice} ج.م`}
                              />
                            ))}
                          </datalist>
                        </>
                      ) : (
                        <>
                          <input
                            type="text"
                            list={`estimate-labor-services-${idx}`}
                            value={item.description}
                            onChange={(e) => {
                              const desc = e.target.value;
                              const selectedService = availableLaborServices.find(
                                (service) => service.name.trim().toLocaleLowerCase() === desc.trim().toLocaleLowerCase(),
                              );
                              setEstimateItems((prev) =>
                                prev.map((it, i) => (i === idx
                                  ? {
                                      ...it,
                                      description: desc,
                                      ...(selectedService ? { unitPrice: selectedService.rate } : {}),
                                    }
                                  : it))
                              );
                            }}
                            placeholder="ابحث أو اكتب اسم خدمة / أجور..."
                            aria-label="البحث عن خدمة أو أجور"
                            className="flex-1 rounded-lg border border-slate-200 bg-white p-2 text-xs"
                          />
                          <datalist id={`estimate-labor-services-${idx}`}>
                            {availableLaborServices.map((service) => (
                              <option key={service.name} value={service.name} label={`${service.rate} ج.م`} />
                            ))}
                          </datalist>
                        </>
                      )}

                      <input
                        type="number"
                        min="1"
                        value={item.quantity}
                        onChange={(e) => {
                          const q = parseInt(e.target.value) || 1;
                          setEstimateItems((prev) =>
                            prev.map((it, i) => (i === idx ? { ...it, quantity: q } : it))
                          );
                        }}
                        placeholder="الكمية"
                        className="w-16 p-2 bg-white border border-slate-200 rounded-lg text-xs text-center font-bold"
                      />

                      <input
                        type="number"
                        value={item.unitPrice}
                        onChange={(e) => {
                          const p = parseFloat(e.target.value) || 0;
                          setEstimateItems((prev) =>
                            prev.map((it, i) => (i === idx ? { ...it, unitPrice: p } : it))
                          );
                        }}
                        placeholder="السعر"
                        className="w-24 p-2 bg-white border border-slate-200 rounded-lg text-xs font-bold text-center"
                      />

                      <div className="w-28 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-2 text-center">
                        <span className="block text-[10px] text-emerald-700">إجمالي الصنف</span>
                        <span className="font-black text-emerald-800">
                          {(Number(item.quantity) * Number(item.unitPrice)).toLocaleString('ar-EG')} ج.م
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setEstimateItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-2 text-rose-500 hover:bg-rose-50 rounded-lg"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}

                  <div className="flex items-center justify-end border-t border-slate-200 pt-3">
                    <div className="min-w-52 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-left">
                      <span className="ml-2 text-xs font-bold text-slate-600">إجمالي السعر الشامل للعرض:</span>
                      <span className="text-base font-black text-brand-700">
                        {estimateItems.reduce(
                          (total, item) => total + (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0),
                          0,
                        ).toLocaleString('ar-EG')} ج.م
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2">
                    <button
                      type="button"
                      onClick={() =>
                        setEstimateItems((prev) => [
                          ...prev,
                          { type: 'PART', description: '', quantity: 1, unitPrice: 0, itemId: '' },
                        ])
                      }
                      className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-lg text-xs flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      إضافة سطر جديد
                    </button>

                    <button
                      type="submit"
                      disabled={savingEstimate}
                      className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl text-xs shadow-md shadow-brand-500/20"
                    >
                      {savingEstimate ? 'جاري الإنشاء...' : 'حفظ وإرسال عرض السعر'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* Tab 5: طلبات قطع الغيار */}
          {activeTab === 5 && (
            <div className="space-y-4 text-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">قطع الغيار المطلوبة لأمر الإصلاح</h3>
                  <p className="text-slate-500 text-[11px] mt-0.5">
                    أضف صنفًا مخزنيًا أو بندًا حرًا، وتابع الصرف والاستخدام الفعلي لكل قطعة
                  </p>
                </div>
              </div>

              {!['CLOSED', 'CANCELLED'].includes(jobCard.status) && (
                <section className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <h4 className="font-bold text-slate-800">إضافة قطع مطلوبة</h4>
                  <div className="grid gap-3 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_100px_auto]">
                    <div>
                      <label className="mb-1 block font-semibold text-slate-600">صنف مخزني (اختياري)</label>
                      <SearchableSelect
                        options={availableItems.map((item) => ({
                          value: item.id,
                          label: `${item.nameAr} (${item.sku || 'بدون SKU'})`,
                          searchText: `${item.barcode || ''} ${item.nameEn || ''}`,
                        }))}
                        value={requestingItemId}
                        onChange={setRequestingItemId}
                        placeholder="ابحث واختر صنفًا"
                        allowClear
                      />
                    </div>
                    <label className="font-semibold text-slate-600">
                      بند حر (اختياري)
                      <input
                        value={freePartDescription}
                        onChange={(event) => setFreePartDescription(event.target.value)}
                        maxLength={250}
                        placeholder="مثال: مشبك بلاستيك خاص"
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-2.5"
                      />
                    </label>
                    <label className="font-semibold text-slate-600">
                      الكمية
                      <input
                        type="number"
                        min="1"
                        max="10000"
                        step="1"
                        value={requestedPartQuantity}
                        onChange={(event) => setRequestedPartQuantity(Math.max(1, Number(event.target.value) || 1))}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-2.5 text-center"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={handleAddPartRequestLine}
                      className="self-end rounded-xl bg-slate-800 px-4 py-2.5 font-bold text-white"
                    >
                      إضافة للسلة
                    </button>
                  </div>
                  {partRequestDraft.length > 0 && (
                    <div className="space-y-2 border-t border-slate-200 pt-3">
                      {partRequestDraft.map((line, index) => {
                        const item = availableItems.find((candidate) => candidate.id === line.itemId);
                        const label = item?.nameAr || line.description;
                        return (
                          <div key={`${line.itemId || line.description}-${index}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-2.5">
                            <span className="font-semibold text-slate-800">
                              {label} {line.itemId ? <small className="text-slate-400">({item?.sku})</small> : <small className="text-amber-700">بند حر</small>}
                            </span>
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                min="1"
                                max="10000"
                                value={line.quantity}
                                aria-label={`كمية ${label}`}
                                onChange={(event) => setPartRequestDraft((current) => current.map((entry, entryIndex) =>
                                  entryIndex === index
                                    ? { ...entry, quantity: Math.max(1, Number(event.target.value) || 1) }
                                    : entry,
                                ))}
                                className="w-20 rounded-lg border p-2 text-center"
                              />
                              <button
                                type="button"
                                onClick={() => setPartRequestDraft((current) => current.filter((_, entryIndex) => entryIndex !== index))}
                                aria-label={`حذف ${label}`}
                                className="rounded-lg p-2 text-rose-700 hover:bg-rose-50"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                      <button
                        type="button"
                        onClick={handleSubmitPartRequest}
                        disabled={submittingPartRequest}
                        className="rounded-xl bg-brand-600 px-4 py-2.5 font-bold text-white disabled:opacity-50"
                      >
                        {submittingPartRequest ? 'جارٍ حفظ القطع...' : 'حفظ القطع في أمر الإصلاح'}
                      </button>
                    </div>
                  )}
                  <p className="text-[10px] text-slate-500">البند الحر لا يخصم من المخزون. يمكنك تحويله إلى صنف مخزني لاحقًا.</p>
                </section>
              )}

              <div className="bg-slate-50 rounded-2xl border border-slate-200 overflow-hidden">
                <table className="w-full text-right text-xs">
                  <thead className="border-b border-slate-200 font-bold text-slate-500">
                    <tr>
                      <th className="p-3">الصنف</th>
                      <th className="p-3">المطلوب</th>
                      <th className="p-3">المصروف</th>
                      <th className="p-3">المستخدم</th>
                      <th className="p-3">المرتجع</th>
                      <th className="p-3">سعر البيع</th>
                      <th className="p-3">الحالة</th>
                      <th className="p-3 text-center">الحركة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 font-medium">
                    {jobCard.parts && jobCard.parts.length > 0 ? (
                      jobCard.parts.map((p: any) => (
                        <tr key={p.id}>
                          <td className="p-3 font-bold text-slate-800">
                            <div>{p.item?.nameAr || p.description || 'بند حر'}</div>
                            <div className="text-[10px] text-slate-400 font-mono">
                              {p.item?.sku ? `SKU: ${p.item.sku}` : 'غير مرتبط بصنف مخزني'}
                            </div>
                          </td>
                          <td className="p-3 font-bold">{p.requestedQty}</td>
                          <td className="p-3 text-brand-700 font-bold">{p.issuedQty}</td>
                          <td className="p-3 text-emerald-700 font-bold">{p.usedQty}</td>
                          <td className="p-3 text-amber-700 font-bold">{p.returnedQty}</td>
                          <td className="p-3 font-bold">
                            {editingPartPriceId === p.id ? (
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  aria-label={`سعر ${p.item?.nameAr || p.description || 'القطعة'}`}
                                  value={partPriceDraft}
                                  onChange={(event) => setPartPriceDraft(event.target.value)}
                                  className="w-24 rounded border p-1 text-center"
                                />
                                <button
                                  type="button"
                                  onClick={() => void handleSavePartPrice(p.id)}
                                  disabled={savingPartPrice}
                                  className="rounded bg-brand-600 px-2 py-1 text-white disabled:opacity-50"
                                >
                                  حفظ
                                </button>
                                <button type="button" onClick={() => setEditingPartPriceId(null)} className="rounded border px-2 py-1">إلغاء</button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2">
                                <span>{p.unitPrice} ج.م</span>
                                {canManageWorkshop && !p.estimateItemId && !['CLOSED', 'CANCELLED'].includes(jobCard.status) && !jobCard.salesInvoice && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingPartPriceId(p.id);
                                      setPartPriceDraft(String(p.unitPrice));
                                    }}
                                    className="rounded border border-blue-200 px-2 py-1 text-[10px] font-bold text-blue-700"
                                  >
                                    تعديل
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="p-3">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                p.status === 'USED'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : p.status === 'ISSUED'
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {p.status}
                            </span>
                          </td>
                          <td className="p-3 text-center">
                            <div className="flex min-w-52 flex-wrap justify-center gap-1.5">
                              {!p.itemId ? (
                                <>
                                  {canManageItems && (
                                    <button
                                      type="button"
                                      onClick={() => openStockItemForm(p)}
                                      className="rounded-lg bg-blue-700 px-2 py-1 font-bold text-white"
                                    >
                                      إضافة كصنف مخزني
                                    </button>
                                  )}
                                  <span className="w-full text-[10px] text-slate-500">لا يمكن صرف البند الحر حتى ربطه بصنف مخزني.</span>
                                </>
                              ) : (
                                <>
                                  {canIssueParts && (
                                    <select
                                      value={getPartWarehouseId(p)}
                                      onChange={(event) => setPartWarehouseIds((current) => ({ ...current, [p.id]: event.target.value }))}
                                      aria-label={`مستودع صرف ${p.item?.nameAr || p.description || 'القطعة'}`}
                                      className="min-w-36 rounded-lg border px-2 py-1"
                                    >
                                      <option value="">اختر مستودع الصرف</option>
                                      {availableWarehouses.map((warehouse) => (
                                        <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>
                                      ))}
                                    </select>
                                  )}
                                  <input
                                    type="number"
                                    min="1"
                                    max={Math.max(p.requestedQty - p.issuedQty, p.issuedQty - p.usedQty - p.returnedQty)}
                                    value={partActionQuantities[p.id] ?? 1}
                                    onChange={(event) => setPartActionQuantities((current) => ({
                                      ...current,
                                      [p.id]: Number(event.target.value) || 0,
                                    }))}
                                    className="w-16 rounded-lg border px-2 py-1 text-center"
                                    aria-label={`كمية حركة ${p.item?.nameAr || p.description || 'القطعة'}`}
                                  />
                                  {canIssueParts && p.issuedQty < p.requestedQty && !['CLOSED', 'CANCELLED'].includes(jobCard.status) && (
                                    <button
                                      type="button"
                                      onClick={() => handleIssuePart(
                                        p.id,
                                        partActionQuantities[p.id] ?? 1,
                                        getPartWarehouseId(p),
                                      )}
                                      disabled={!getPartWarehouseId(p)}
                                      className="rounded-lg bg-brand-600 px-2 py-1 font-bold text-white disabled:opacity-50"
                                    >
                                      صرف
                                    </button>
                                  )}
                                  {!canIssueParts && p.issuedQty < p.requestedQty && (
                                    <span className="text-[10px] text-slate-500">تحتاج صلاحية صرف القطع لتنفيذ الصرف.</span>
                                  )}
                                  {p.issuedQty - p.usedQty - p.returnedQty > 0 && !['CLOSED', 'CANCELLED'].includes(jobCard.status) && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handlePartAction(p.id, 'use', partActionQuantities[p.id] ?? 1)}
                                        className="rounded-lg bg-emerald-600 px-2 py-1 font-bold text-white"
                                      >
                                        تسجيل استخدام
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handlePartAction(p.id, 'return', partActionQuantities[p.id] ?? 1)}
                                        className="rounded-lg bg-amber-600 px-2 py-1 font-bold text-white"
                                      >
                                        إرجاع للمخزن
                                      </button>
                                    </>
                                  )}
                                </>
                              )}
                              {canManageWorkshop
                                && !['CLOSED', 'CANCELLED'].includes(jobCard.status)
                                && p.issuedQty === 0
                                && p.usedQty === 0
                                && p.returnedQty === 0 && (
                                  <button
                                    type="button"
                                    onClick={() => void handleDeletePart(p)}
                                    disabled={deletingPartId === p.id}
                                    aria-label={`حذف ${p.item?.nameAr || p.description || 'القطعة'} من أمر الإصلاح`}
                                    className="rounded-lg bg-rose-50 px-2 py-1 font-bold text-rose-700 disabled:opacity-50"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                )}
                            </div>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={8} className="p-6 text-center text-slate-400">
                          لم يتم طلب قطع غيار بعد. اعتمد عرض السعر أولاً.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Tab 6: أجور اليد والخدمات */}
          {activeTab === 6 && (
            <div className="space-y-4 text-xs">
              <h3 className="text-sm font-bold text-slate-900">الخدمات وأجور اليد وعمولات الفنيين</h3>
              <div className="bg-slate-50 rounded-2xl border border-slate-200 overflow-hidden">
                <table className="w-full text-right text-xs">
                  <thead className="border-b border-slate-200 font-bold text-slate-500">
                    <tr>
                      <th className="p-3">اسم الخدمة</th>
                      <th className="p-3">الفني المسؤول</th>
                      <th className="p-3">الساعات</th>
                      <th className="p-3">الوقت الفعلي المسجل</th>
                      <th className="p-3">القيمة</th>
                      <th className="p-3">نسبة العمولة</th>
                      <th className="p-3">مبلغ العمولة</th>
                      <th className="p-3">الحالة</th>
                      <th className="p-3">المؤقت</th>
                      <th className="p-3">إجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 font-medium">
                    {jobCard.labors && jobCard.labors.length > 0 ? (
                      jobCard.labors.map((l: any) => (
                        <tr key={l.id}>
                          <td className="p-3 font-bold text-slate-800">{l.serviceName}</td>
                          <td className="p-3 font-semibold text-slate-700">
                            {l.technician ? l.technician.name : 'فني الورشة'}
                          </td>
                          <td className="p-3 font-mono">{l.hours} ساعة</td>
                          <td className="p-3 font-mono">
                            {Math.floor((l.trackedMinutes + (l.timerStartedAt ? Math.max(0, Math.ceil((clockNow - new Date(l.timerStartedAt).getTime()) / 60000)) : 0)) / 60)} س
                            {' '}
                            {(l.trackedMinutes + (l.timerStartedAt ? Math.max(0, Math.ceil((clockNow - new Date(l.timerStartedAt).getTime()) / 60000)) : 0)) % 60} د
                          </td>
                          <td className="p-3 font-bold text-slate-900">
                            {editingLaborId === l.id ? (
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                aria-label={`قيمة المصنعية ${l.serviceName}`}
                                value={laborValuesDraft.total}
                                disabled={Boolean(l.estimateItemId) || l.status !== 'PENDING' || l.trackedMinutes > 0 || Boolean(l.timerStartedAt)}
                                onChange={(event) => setLaborValuesDraft((current) => ({ ...current, total: event.target.value }))}
                                className="w-24 rounded border p-1 text-center disabled:bg-slate-100"
                              />
                            ) : `${l.total} ج.م`}
                          </td>
                          <td className="p-3 font-mono">
                            {editingLaborId === l.id ? (
                              <input
                                type="number"
                                min="0"
                                max="100"
                                step="0.01"
                                aria-label={`نسبة العمولة ${l.serviceName}`}
                                value={laborValuesDraft.commissionRate}
                                onChange={(event) => setLaborValuesDraft((current) => ({ ...current, commissionRate: event.target.value }))}
                                className="w-20 rounded border p-1 text-center"
                              />
                            ) : `${l.commissionRate}%`}
                          </td>
                          <td className="p-3 font-bold text-emerald-600">
                            {editingLaborId === l.id ? (
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                aria-label={`مبلغ العمولة ${l.serviceName}`}
                                value={laborValuesDraft.commissionAmount}
                                onChange={(event) => setLaborValuesDraft((current) => ({ ...current, commissionAmount: event.target.value }))}
                                className="w-24 rounded border p-1 text-center"
                              />
                            ) : `${l.commissionAmount} ج.م`}
                          </td>
                          <td className="p-3">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-200 text-slate-700">
                              {l.status}
                            </span>
                          </td>
                          <td className="p-3">
                            {l.timerStartedAt ? (
                              <div className="flex gap-1">
                                <button onClick={() => handleLaborTimer(l.id, 'PAUSE')} className="rounded bg-amber-100 px-2 py-1 font-bold text-amber-800">إيقاف مؤقت</button>
                                <button onClick={() => handleLaborTimer(l.id, 'COMPLETE')} className="rounded bg-emerald-100 px-2 py-1 font-bold text-emerald-800">إنهاء</button>
                              </div>
                            ) : l.status !== 'COMPLETED' && jobCard.status !== 'CLOSED' ? (
                              <button onClick={() => handleLaborTimer(l.id, 'START')} className="rounded bg-blue-100 px-2 py-1 font-bold text-blue-800">
                                {l.trackedMinutes > 0 ? 'استئناف المؤقت' : 'بدء المؤقت'}
                              </button>
                            ) : '—'}
                          </td>
                          <td className="p-3">
                            {canManageWorkshop && !['CLOSED', 'CANCELLED'].includes(jobCard.status) && !jobCard.salesInvoice && (
                              editingLaborId === l.id ? (
                                <div className="flex gap-1">
                                  <button
                                    type="button"
                                    onClick={() => void handleSaveLaborValues(l.id)}
                                    disabled={savingLaborValues}
                                    className="rounded bg-brand-600 px-2 py-1 font-bold text-white disabled:opacity-50"
                                  >
                                    حفظ
                                  </button>
                                  <button type="button" onClick={() => setEditingLaborId(null)} className="rounded border px-2 py-1">إلغاء</button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingLaborId(l.id);
                                    setLaborValuesDraft({
                                      total: String(l.total),
                                      commissionRate: String(l.commissionRate),
                                      commissionAmount: String(l.commissionAmount),
                                    });
                                  }}
                                  className="rounded border border-blue-200 px-2 py-1 font-bold text-blue-700"
                                >
                                  تعديل القيم
                                </button>
                              )
                            )}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={10} className="p-6 text-center text-slate-400">
                          لا توجد خدمات مضافة حتى الآن.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Tab 7: القطع المصروفة */}
          {activeTab === 7 && (
            <div className="space-y-4 text-xs">
              <h3 className="text-sm font-bold text-slate-900">سجل القطع المصروفة فعلياً من المخزن لصالة الورشة</h3>
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl">
                {jobCard.parts?.filter((p: any) => p.issuedQty > 0).length > 0 ? (
                  <div className="space-y-2">
                    {jobCard.parts
                      .filter((p: any) => p.issuedQty > 0)
                      .map((p: any) => (
                        <div
                          key={p.id}
                          className="p-3 bg-white rounded-xl border border-slate-200 flex items-center justify-between"
                        >
                          <div>
                            <div className="font-bold text-slate-800">{p.item?.nameAr}</div>
                            <div className="text-[11px] text-slate-400">
                              تم صرف {p.issuedQty} قطعة • تاريخ الصرف:{' '}
                              {p.issuedAt ? new Date(p.issuedAt).toLocaleString('ar-SA') : 'اليوم'}
                            </div>
                          </div>
                          <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 font-bold rounded-lg text-xs">
                            تم الصرف والخصم
                          </span>
                        </div>
                      ))}
                  </div>
                ) : (
                  <div className="text-center py-6 text-slate-400">
                    لم يتم صرف أي قطع للمخزن بعد في هذا الأمر.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Tab 8: صور ومرفقات */}
          {activeTab === 8 && (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">صور ومرفقات السيارة</h3>
                  <p className="mt-1 text-slate-500">الحد الأقصى 20 صورة، JPG أو PNG أو WebP، حتى 3 ميجابايت للصورة.</p>
                </div>
                <input
                  ref={attachmentInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  multiple
                  onChange={handleUploadAttachments}
                  className="hidden"
                  aria-label="رفع صور السيارة"
                />
                <button
                  onClick={() => attachmentInputRef.current?.click()}
                  disabled={uploadingAttachments || (jobCard.attachments?.length || 0) >= 20}
                  className="rounded-xl bg-brand-600 px-4 py-2 font-bold text-white disabled:opacity-50"
                >
                  {uploadingAttachments ? 'جارٍ رفع الصور...' : 'إضافة صور من الجهاز أو الكاميرا'}
                </button>
              </div>
              {jobCard.attachments?.length ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {jobCard.attachments.map((attachment: any) => (
                    <figure key={attachment.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                      {attachmentPreviews[attachment.id] ? (
                        <a href={attachmentPreviews[attachment.id]} target="_blank" rel="noreferrer">
                          <img src={attachmentPreviews[attachment.id]} alt={attachment.fileName} className="h-40 w-full object-cover" />
                        </a>
                      ) : (
                        <div className="flex h-40 items-center justify-center text-slate-400">تحميل الصورة…</div>
                      )}
                      <figcaption className="truncate p-2 text-slate-600" title={attachment.fileName}>
                        {attachment.fileName} · {(attachment.byteSize / 1024).toFixed(0)} ك.ب
                      </figcaption>
                    </figure>
                  ))}
                </div>
              ) : (
                <div className="rounded-2xl border-2 border-dashed border-slate-300 py-10 text-center text-slate-400">
                  لم تُرفق صور لهذه السيارة بعد.
                </div>
              )}
              <p className="text-[11px] text-slate-500">تُحفظ الصور على وحدة التخزين الدائمة الخاصة بالنظام، والوصول إليها يتطلب تسجيل الدخول.</p>
              <Car className="hidden" />
              <div className="sr-only">{jobCard.vehicle?.plateNumber}</div>
              </div>
          )}

          {/* Tab 9: المدفوعات والفوترة */}
          {activeTab === 9 && (
            <div className="space-y-5 text-xs max-w-3xl">
              <h3 className="text-sm font-bold text-slate-900">الفوترة وسداد الحساب</h3>
              {jobCard.salesInvoice ? (
                <>
                  <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-emerald-900 text-sm">فاتورة الصيانة النهائية</span>
                      <span className="rounded border border-emerald-300 bg-white px-2 py-1 font-mono font-bold text-emerald-800">
                        {jobCard.salesInvoice.invoiceNumber}
                      </span>
                    </div>
                    <div className="space-y-1 text-slate-700">
                      <div className="flex justify-between"><span>إجمالي الفاتورة:</span><b>{jobCard.salesInvoice.grandTotal.toLocaleString()} ج.م</b></div>
                      <div className="flex justify-between"><span>المسدد:</span><b>{jobCard.salesInvoice.paidAmount.toLocaleString()} ج.م</b></div>
                      <div className="flex justify-between"><span>المتبقي:</span><b className="text-rose-700">{jobCard.salesInvoice.remainingAmount.toLocaleString()} ج.م</b></div>
                      <div className="flex justify-between"><span>الحالة المالية:</span><b>{jobCard.salesInvoice.status}</b></div>
                    </div>
                    <Link to="/sales?type=MAINTENANCE" className="block rounded-xl bg-emerald-600 py-2.5 text-center font-bold text-white">
                      معاينة الفاتورة في المبيعات
                    </Link>
                  </div>

                  <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
                    <h4 className="font-bold text-slate-900">سجل دفعات الفاتورة</h4>
                    {jobCard.salesInvoice.payments?.length ? (
                      <div className="divide-y rounded-xl border">
                        {jobCard.salesInvoice.payments.map((payment: any) => (
                          <div key={payment.id} className="flex justify-between gap-3 p-3">
                            <span>
                              {new Date(payment.createdAt).toLocaleString('ar-EG')} · {
                                payment.paymentMethod === 'CASH' ? 'نقدي'
                                  : payment.paymentMethod === 'CHEQUE' ? 'شيك'
                                    : payment.paymentMethod === 'BANK' ? 'تحويل بنكي' : 'بطاقة'
                              }
                              {payment.status === 'REVERSED' && <b className="mr-2 text-rose-700">مرتجع</b>}
                            </span>
                            <b className={payment.status === 'REVERSED' ? 'text-rose-700 line-through' : ''}>{payment.amount.toLocaleString()} ج.م</b>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-slate-500">لا توجد تفاصيل دفعات محفوظة لهذه الفاتورة.</p>
                    )}
                    {jobCard.salesInvoice.remainingAmount > 0 && (
                      <form onSubmit={handleRecordPayment} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
                        <label className="font-bold text-slate-700">
                          مبلغ التحصيل
                          <input
                            type="number"
                            min="0.01"
                            max={jobCard.salesInvoice.remainingAmount}
                            step="0.01"
                            required
                            value={paymentAmount}
                            onChange={(event) => setPaymentAmount(event.target.value)}
                            className="mt-1 w-full rounded-xl border px-3 py-2 font-normal"
                          />
                        </label>
                        <label className="font-bold text-slate-700">
                          طريقة الدفع
                          <select
                            value={paymentMethodForReceipt}
                            onChange={(event) => setPaymentMethodForReceipt(event.target.value as 'CASH' | 'CARD')}
                            className="mt-1 w-full rounded-xl border px-3 py-2 font-normal"
                          >
                            <option value="CASH">نقدي</option>
                            <option value="CARD">بطاقة</option>
                          </select>
                        </label>
                        <button disabled={savingPayment} className="rounded-xl bg-blue-600 px-4 py-2 font-bold text-white disabled:opacity-50">
                          {savingPayment ? 'جارٍ التسجيل…' : 'تسجيل دفعة'}
                        </button>
                      </form>
                    )}
                  </section>

                  {jobCard.status === 'READY_FOR_DELIVERY' && (
                    <form onSubmit={handleRecordHandover} className="space-y-4 rounded-2xl border border-blue-200 bg-blue-50/40 p-5">
                      <div>
                        <h4 className="font-bold text-slate-900">محضر تسليم السيارة</h4>
                        <p className="mt-1 text-slate-500">إغلاق أمر الإصلاح يتطلب تأكيد الاستلام وتوقيع العميل.</p>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <label className="font-bold text-slate-700">
                          اسم مستلم السيارة
                          <input required maxLength={120} value={handoverCustomerName} onChange={(event) => setHandoverCustomerName(event.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2 font-normal" />
                        </label>
                        <label className="font-bold text-slate-700">
                          قراءة العداد عند التسليم
                          <input type="number" min={jobCard.currentOdometer} step="1" required value={handoverOdometer} onChange={(event) => setHandoverOdometer(Number(event.target.value))} className="mt-1 w-full rounded-xl border px-3 py-2 font-normal" />
                        </label>
                        <label className="font-bold text-slate-700">
                          مدة ضمان الصيانة (بالأشهر)
                          <input type="number" min="0" max="36" step="1" required value={warrantyMonths} onChange={(event) => setWarrantyMonths(Number(event.target.value))} className="mt-1 w-full rounded-xl border px-3 py-2 font-normal" />
                        </label>
                        <label className="font-bold text-slate-700">
                          شروط الضمان
                          <input maxLength={1200} value={warrantyTerms} onChange={(event) => setWarrantyTerms(event.target.value)} placeholder="مثال: ضمان على أجور العمل فقط" className="mt-1 w-full rounded-xl border px-3 py-2 font-normal" />
                        </label>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {[
                          ['keysReturned', 'تم تسليم المفاتيح'],
                          ['vehicleInspected', 'تم فحص السيارة مع العميل'],
                          ['documentsReturned', 'تم إعادة مستندات ومقتنيات العميل'],
                          ['customerReceived', 'أكد العميل استلام السيارة'],
                        ].map(([key, label]) => (
                          <label key={key} className="flex items-center gap-2 rounded-xl border bg-white p-3">
                            <input
                              type="checkbox"
                              checked={handoverChecklist[key as keyof typeof handoverChecklist]}
                              onChange={(event) => setHandoverChecklist((current) => ({ ...current, [key]: event.target.checked }))}
                            />
                            {label}
                          </label>
                        ))}
                      </div>
                      <div>
                        <p className="mb-2 font-bold text-slate-700">توقيع مستلم السيارة</p>
                        <SignaturePad onChange={setHandoverSignature} />
                      </div>
                      <button
                        type="submit"
                        disabled={submittingHandover || !handoverSignature || !Object.values(handoverChecklist).every(Boolean)}
                        className="w-full rounded-xl bg-blue-700 px-4 py-3 font-bold text-white disabled:opacity-50"
                      >
                        {submittingHandover ? 'جارٍ حفظ محضر التسليم…' : 'تأكيد التسليم والتوقيع وإغلاق الأمر'}
                      </button>
                    </form>
                  )}

                  {jobCard.status === 'CLOSED' && (
                    <section className="space-y-3 rounded-2xl border border-emerald-200 bg-white p-5">
                      <div className="flex flex-wrap justify-between gap-2">
                        <h4 className="font-bold text-emerald-800">تم تسليم السيارة وإغلاق الأمر</h4>
                        <span>{jobCard.deliveredAt ? new Date(jobCard.deliveredAt).toLocaleString('ar-EG') : ''}</span>
                      </div>
                      <p>استلمها: <b>{jobCard.handoverCustomerName || '—'}</b> · العداد: <b>{jobCard.deliveryOdometer ?? '—'} كم</b></p>
                      <p>الضمان: <b>{jobCard.warrantyMonths} شهر</b> {jobCard.warrantyTerms || ''}</p>
                      {jobCard.handoverSignatureData && <img src={jobCard.handoverSignatureData} alt="توقيع مستلم السيارة" className="h-28 max-w-sm rounded-xl border bg-white object-contain p-2" />}
                      <button onClick={printHandoverDocument} className="rounded-xl border px-4 py-2 font-bold">طباعة محضر التسليم</button>
                    </section>
                  )}
                </>
              ) : (
                <div className="p-6 bg-slate-50 border border-slate-200 rounded-2xl text-center space-y-3">
                  <p className="text-slate-600 font-medium">لم يتم إصدار فاتورة نهائية لهذا الأمر بعد.</p>
                  <button
                    onClick={() => {
                      setFinalDiscount(jobCard.discount || 0);
                      setInvoiceModalOpen(true);
                    }}
                    className="px-6 py-2.5 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl text-xs shadow-md shadow-brand-500/20"
                  >
                    إصدار فاتورة الصيانة النهائية الآن
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Tab 10: سجل العمليات (Audit Log) */}
          {activeTab === 10 && (
            <div className="space-y-3 text-xs">
              <h3 className="text-sm font-bold text-slate-900">سجل التتبع والرقابة (Audit Trail) لأمر الإصلاح</h3>
              <div className="space-y-2">
                {auditLogs && auditLogs.length > 0 ? (
                  auditLogs.map((log: any) => (
                    <div
                      key={log.id}
                      className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between"
                    >
                      <div>
                        <div className="font-bold text-slate-800">{log.details || log.action}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          بواسطة: {log.user?.fullName || 'النظام'} •{' '}
                          {new Date(log.createdAt).toLocaleString('ar-SA')}
                        </div>
                      </div>
                      <span className="font-mono text-[10px] bg-slate-200 px-2 py-0.5 rounded text-slate-600 font-bold">
                        {log.action}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="p-4 text-center text-slate-400">لا توجد سجلات تتبع إضافية.</div>
                )}
              </div>
            </div>
          )}

          {activeTab === 11 && (
            <div className="space-y-8 text-xs">
              <section className="space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">باقات الخدمات والساعات القياسية</h3>
                  <p className="mt-1 text-slate-500">تُضاف الباقة إلى أجور اليد مع ساعاتها القياسية وسعرها المحفوظ.</p>
                </div>
                <div className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 md:grid-cols-[1fr_auto]">
                  <label className="font-bold text-slate-700">
                    باقة الخدمة
                    <select id="workshop-service-package" className="mt-1 w-full rounded-xl border bg-white px-3 py-2 font-normal">
                      <option value="">اختر باقة</option>
                      {servicePackages.map((servicePackage) => (
                        <option key={servicePackage.id} value={servicePackage.id}>
                          {servicePackage.name} · {servicePackage.standardHours} ساعة · {Number(servicePackage.rate).toLocaleString()} ج.م
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    disabled={['CLOSED', 'CANCELLED'].includes(jobCard.status) || !servicePackages.length}
                    onClick={() => {
                      const input = document.getElementById('workshop-service-package') as HTMLSelectElement | null;
                      if (input?.value) void runWorkshopAction(
                        () => api.applyWorkshopServicePackage(jobCard.id, input.value),
                        'تمت إضافة الباقة إلى أجور اليد',
                      );
                    }}
                    className="self-end rounded-xl bg-brand-600 px-4 py-2.5 font-bold text-white disabled:opacity-50"
                  >إضافة للأمر</button>
                </div>
                <form onSubmit={handleCreatePackage} className="grid gap-2 rounded-2xl border border-slate-200 p-4 md:grid-cols-5">
                  <input required maxLength={120} value={packageForm.name} onChange={(event) => setPackageForm((current) => ({ ...current, name: event.target.value }))} placeholder="اسم الباقة الجديدة" className="rounded-xl border px-3 py-2" />
                  <input maxLength={1000} value={packageForm.description} onChange={(event) => setPackageForm((current) => ({ ...current, description: event.target.value }))} placeholder="وصف مختصر (اختياري)" className="rounded-xl border px-3 py-2" />
                  <label className="text-slate-600">الساعات القياسية<input required type="number" min="0.1" max="1000" step="0.1" value={packageForm.standardHours} onChange={(event) => setPackageForm((current) => ({ ...current, standardHours: event.target.value }))} className="mt-1 w-full rounded-xl border px-3 py-2 text-slate-900" /></label>
                  <label className="text-slate-600">السعر (ج.م)<input required type="number" min="0" step="0.01" value={packageForm.rate} onChange={(event) => setPackageForm((current) => ({ ...current, rate: event.target.value }))} className="mt-1 w-full rounded-xl border px-3 py-2 text-slate-900" /></label>
                  <button className="rounded-xl bg-slate-900 px-4 py-2 font-bold text-white">حفظ الباقة</button>
                </form>
              </section>

              <section className="space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">مهام العمل ومسار الإنجاز (WIP)</h3>
                  <p className="mt-1 text-slate-500">تابع المرحلة والفني والساعات المخططة والفعلية لكل مهمة.</p>
                </div>
                {!['CLOSED', 'CANCELLED'].includes(jobCard.status) && (
                  <form onSubmit={handleCreateRepairTask} className="grid gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 md:grid-cols-5">
                    <input required maxLength={160} value={taskForm.title} onChange={(event) => setTaskForm((current) => ({ ...current, title: event.target.value }))} placeholder="وصف المهمة" className="rounded-xl border px-3 py-2" />
                    <select value={taskForm.stage} onChange={(event) => setTaskForm((current) => ({ ...current, stage: event.target.value }))} className="rounded-xl border bg-white px-3 py-2">
                      {repairStages.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                    <select value={taskForm.technicianId} onChange={(event) => setTaskForm((current) => ({ ...current, technicianId: event.target.value }))} className="rounded-xl border bg-white px-3 py-2">
                      <option value="">الفني المسؤول افتراضيًا</option>
                      {technicianRoster.map((employee: any) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
                    </select>
                    <label className="text-slate-600">الساعات المتوقعة<input type="number" min="0" max="1000" step="0.1" value={taskForm.estimatedHours} onChange={(event) => setTaskForm((current) => ({ ...current, estimatedHours: event.target.value }))} className="mt-1 w-full rounded-xl border px-3 py-2 text-slate-900" /></label>
                    <button className="rounded-xl bg-brand-600 px-4 py-2 font-bold text-white">إضافة مهمة</button>
                  </form>
                )}
                <div className="space-y-2">
                  {(jobCard.tasks || []).length ? jobCard.tasks.map((task: any) => (
                    <div key={task.id} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-3 md:grid-cols-[1fr_180px_150px_130px_150px] md:items-center">
                      <div>
                        <div className="font-bold text-slate-900">{task.title}</div>
                        {task.description && <div className="mt-1 text-slate-500">{task.description}</div>}
                        <div className="mt-1 text-slate-500">الفني: {task.technician?.name || 'غير محدد'} · متوقع {task.estimatedHours} س · فعلي {task.actualHours} س</div>
                      </div>
                      <select disabled={['CLOSED', 'CANCELLED'].includes(jobCard.status)} value={task.technicianId || ''} onChange={(event) => void runWorkshopAction(() => api.updateRepairTask(jobCard.id, task.id, { technicianId: event.target.value || null }), 'تم تحديث فني المهمة')} className="rounded-lg border bg-white px-2 py-2">
                        <option value="">غير مسند لفني</option>
                        {technicianRoster.map((employee: any) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
                      </select>
                      <select disabled={['CLOSED', 'CANCELLED'].includes(jobCard.status)} value={task.stage} onChange={(event) => void runWorkshopAction(() => api.updateRepairTask(jobCard.id, task.id, { stage: event.target.value }), 'تم تحديث مرحلة المهمة')} className="rounded-lg border px-2 py-2">
                        {repairStages.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </select>
                      <select disabled={['CLOSED', 'CANCELLED'].includes(jobCard.status)} value={task.status} onChange={(event) => void runWorkshopAction(() => api.updateRepairTask(jobCard.id, task.id, { status: event.target.value }), 'تم تحديث حالة المهمة')} className="rounded-lg border px-2 py-2">
                        <option value="PENDING">بانتظار البدء</option><option value="IN_PROGRESS">قيد التنفيذ</option><option value="BLOCKED">متوقفة</option><option value="COMPLETED">مكتملة</option>
                      </select>
                      <label className="text-slate-500">الساعات الفعلية<input type="number" min="0" max="1000" step="0.1" defaultValue={task.actualHours} disabled={['CLOSED', 'CANCELLED'].includes(jobCard.status)} onBlur={(event) => {
                        const actualHours = Number(event.currentTarget.value);
                        if (actualHours !== Number(task.actualHours)) void runWorkshopAction(() => api.updateRepairTask(jobCard.id, task.id, { actualHours }), 'تم حفظ الساعات الفعلية');
                      }} className="mt-1 w-full rounded-lg border px-2 py-1 text-slate-900" /></label>
                    </div>
                  )) : <p className="rounded-xl bg-slate-50 p-4 text-center text-slate-500">لم تُسجل مهام عمل لهذا الأمر بعد.</p>}
                </div>
              </section>

              <section className="space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">أعمال المخرطة والخدمات الخارجية</h3>
                  <p className="mt-1 text-slate-500">ميّز تكلفة المخرطة عن باقي الأعمال الخارجية وتابع ما يُحمّل على العميل.</p>
                </div>
                {latheCosts.length > 0 && (
                  <div className="grid gap-2 rounded-xl bg-amber-50 p-3 text-xs sm:grid-cols-3">
                    <span>عمليات المخرطة: <b>{latheCosts.length}</b></span>
                    <span>إجمالي التكلفة: <b>{latheCostTotal.toLocaleString('ar-EG')} ج.م</b></span>
                    <span>المحمّل على العميل: <b>{latheChargeTotal.toLocaleString('ar-EG')} ج.م</b></span>
                  </div>
                )}
                {!['CLOSED', 'CANCELLED'].includes(jobCard.status) && (
                  <form onSubmit={handleCreateSublet} className="grid gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 md:grid-cols-3">
                    <select value={subletForm.workType} onChange={(event) => setSubletForm((current) => ({ ...current, workType: event.target.value }))} className="rounded-xl border bg-white px-3 py-2">
                      <option value="OTHER">عمل خارجي عام</option>
                      <option value="LATHE">مخرطة</option>
                    </select>
                    <select
                      value={subletForm.supplierId}
                      onChange={(event) => {
                        const supplier = availableSuppliers.find((item) => item.id === event.target.value);
                        setSubletForm((current) => ({
                          ...current,
                          supplierId: event.target.value,
                          supplierName: supplier?.name || (event.target.value ? current.supplierName : ''),
                        }));
                      }}
                      className="rounded-xl border bg-white px-3 py-2"
                    >
                      <option value="">جهة خارجية غير مسجلة</option>
                      {availableSuppliers.map((supplier) => (
                        <option key={supplier.id} value={supplier.id}>{supplier.name}</option>
                      ))}
                    </select>
                    <input required maxLength={160} value={subletForm.supplierName} onChange={(event) => setSubletForm((current) => ({ ...current, supplierName: event.target.value }))} placeholder="اسم الورشة / الفني / الجهة يدوياً" className="rounded-xl border px-3 py-2" />
                    <input required maxLength={500} value={subletForm.description} onChange={(event) => setSubletForm((current) => ({ ...current, description: event.target.value }))} placeholder="وصف العمل الخارجي" className="rounded-xl border px-3 py-2" />
                    <select
                      value={subletForm.technicianId}
                      onChange={(event) => {
                        const technician = availableEmployees.find((item) => item.id === event.target.value);
                        setSubletForm((current) => ({
                          ...current,
                          technicianId: event.target.value,
                          technicianCommissionRate: technician ? String(technician.commissionRate || 0) : current.technicianCommissionRate,
                        }));
                      }}
                      className="rounded-xl border bg-white px-3 py-2"
                    >
                      <option value="">بدون فني حساب مسجل</option>
                      {availableEmployees.map((employee) => (
                        <option key={employee.id} value={employee.id}>{employee.name}</option>
                      ))}
                    </select>
                    <input type="date" value={subletForm.expectedReturnAt} onChange={(event) => setSubletForm((current) => ({ ...current, expectedReturnAt: event.target.value }))} aria-label="موعد الإرجاع المتوقع" className="rounded-xl border px-3 py-2" />
                    <label className="text-slate-600">التكلفة<input type="number" min="0" step="0.01" value={subletForm.cost} onChange={(event) => setSubletForm((current) => ({ ...current, cost: event.target.value }))} className="mt-1 w-full rounded-xl border px-3 py-2 text-slate-900" /></label>
                    <label className="text-slate-600">المبلغ على العميل<input type="number" min="0" step="0.01" value={subletForm.charge} onChange={(event) => setSubletForm((current) => ({ ...current, charge: event.target.value }))} className="mt-1 w-full rounded-xl border px-3 py-2 text-slate-900" /></label>
                    <label className="text-slate-600">نسبة الفني %<input type="number" min="0" max="100" step="0.01" value={subletForm.technicianCommissionRate} onChange={(event) => setSubletForm((current) => ({ ...current, technicianCommissionRate: event.target.value }))} className="mt-1 w-full rounded-xl border px-3 py-2 text-slate-900" /></label>
                    <button className="rounded-xl bg-brand-600 px-4 py-2 font-bold text-white">تسجيل عمل خارجي</button>
                  </form>
                )}
                {(jobCard.subletWorks || []).length ? (
                  <div className="space-y-2">
                    {jobCard.subletWorks.map((sublet: any) => (
                      <div key={sublet.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
                        <div>
                          <b>{sublet.workType === 'LATHE' ? 'مخرطة · ' : ''}{sublet.description}</b>
                          <div className="mt-1 text-slate-500">
                            {sublet.supplierName} · تكلفة {Number(sublet.cost).toLocaleString()} ج.م · العميل {Number(sublet.charge).toLocaleString()} ج.م
                            {sublet.technician?.name && (
                              <> · الفني المسجل {sublet.technician.name}</>
                            )}
                            {sublet.technicianCommissionAmount > 0 && (
                              <> · عمولة الفني {Number(sublet.technicianCommissionAmount).toLocaleString()} ج.م ({sublet.technicianCommissionRate}%)</>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-slate-600">{sublet.expectedReturnAt ? new Date(sublet.expectedReturnAt).toLocaleDateString('ar-EG') : 'بدون موعد محدد'}</span>
                          <select disabled={['CLOSED', 'CANCELLED'].includes(jobCard.status)} value={sublet.status} onChange={(event) => void runWorkshopAction(() => api.updateRepairSublet(jobCard.id, sublet.id, { status: event.target.value }), 'تم تحديث حالة العمل الخارجي')} className="rounded-lg border px-2 py-2">
                            <option value="SENT">أُرسل للمورد</option><option value="IN_PROGRESS">قيد التنفيذ</option><option value="RETURNED">عاد للورشة</option><option value="CANCELLED">ملغى</option>
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : <p className="rounded-xl bg-slate-50 p-4 text-center text-slate-500">لا توجد أعمال خارجية مسجلة.</p>}
              </section>

              <section className="space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">مطالبات الضمان</h3>
                  <p className="mt-1 text-slate-500">
                    ضمان هذا الإصلاح: {jobCard.warrantyMonths} شهر · {jobCard.deliveredAt ? `تم التسليم ${new Date(jobCard.deliveredAt).toLocaleDateString('ar-EG')}` : 'لم يسجل التسليم بعد'}
                    {jobCard.warrantyTerms ? ` · ${jobCard.warrantyTerms}` : ''}
                  </p>
                </div>
                <form onSubmit={handleCreateWarrantyClaim} className="flex flex-col gap-2 sm:flex-row">
                  <textarea required maxLength={1500} value={warrantyIssue} onChange={(event) => setWarrantyIssue(event.target.value)} placeholder="وصف العطل أو سبب المطالبة" className="min-h-12 flex-1 rounded-xl border px-3 py-2" />
                  <button className="rounded-xl bg-brand-600 px-4 py-2 font-bold text-white">تسجيل مطالبة</button>
                </form>
                {(jobCard.warrantyClaims || []).length ? (
                  <div className="space-y-3">
                    {jobCard.warrantyClaims.map((claim: any) => (
                      <div key={claim.id} className="space-y-2 rounded-xl border border-slate-200 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div><b className="font-mono">{claim.claimNumber}</b><span className="mx-2 text-slate-400">·</span><span>{claim.issue}</span><div className="mt-1 text-slate-500">تاريخ المطالبة: {new Date(claim.claimedAt).toLocaleDateString('ar-EG')}</div></div>
                          <select value={claim.status} onChange={(event) => void runWorkshopAction(() => api.updateRepairWarrantyClaim(jobCard.id, claim.id, { status: event.target.value }), 'تم تحديث حالة مطالبة الضمان')} className="rounded-lg border px-2 py-2">
                            <option value="OPEN">مفتوحة</option><option value="UNDER_REVIEW">قيد المراجعة</option><option value="APPROVED">معتمدة</option><option value="REJECTED">مرفوضة</option><option value="COMPLETED">مكتملة</option>
                          </select>
                        </div>
                        <div className="flex gap-2">
                          <input value={warrantyResolutions[claim.id] ?? claim.resolution ?? ''} onChange={(event) => setWarrantyResolutions((current) => ({ ...current, [claim.id]: event.target.value }))} maxLength={1500} placeholder="الإجراء أو القرار" className="min-w-0 flex-1 rounded-lg border px-3 py-2" />
                          <button type="button" onClick={() => void runWorkshopAction(() => api.updateRepairWarrantyClaim(jobCard.id, claim.id, { resolution: warrantyResolutions[claim.id] ?? claim.resolution ?? '' }), 'تم حفظ قرار المطالبة')} className="rounded-lg bg-slate-800 px-3 py-2 font-bold text-white">حفظ القرار</button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : <p className="rounded-xl bg-slate-50 p-4 text-center text-slate-500">لا توجد مطالبات ضمان مسجلة لهذا الإصلاح.</p>}
              </section>
            </div>
          )}
        </div>
      </div>

      {stockItemPart && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <form onSubmit={handleCreateStockItemFromPart} className="w-full max-w-xl space-y-4 rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="font-bold text-slate-900">إضافة البند إلى الأصناف المخزنية</h3>
                <p className="mt-1 text-[11px] text-slate-500">سيُنشأ الصنف دون رصيد افتتاحي، ثم يُربط بطلب القطعة.</p>
              </div>
              <button type="button" onClick={() => setStockItemPart(null)} aria-label="إغلاق" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <label className="block text-xs font-bold text-slate-700">
              اسم الصنف
              <input
                value={stockItemForm.nameAr}
                onChange={(event) => setStockItemForm((current) => ({ ...current, nameAr: event.target.value }))}
                maxLength={200}
                className="mt-1 w-full rounded-xl border border-slate-200 p-2.5"
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-bold text-slate-700">
                التصنيف *
                <select
                  required
                  value={stockItemForm.categoryId}
                  onChange={(event) => setStockItemForm((current) => ({ ...current, categoryId: event.target.value }))}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-2.5"
                >
                  <option value="">اختر تصنيفًا</option>
                  {availableCategories.map((category) => <option key={category.id} value={category.id}>{category.nameAr || category.name}</option>)}
                </select>
              </label>
              <label className="text-xs font-bold text-slate-700">
                وحدة القياس *
                <select
                  required
                  value={stockItemForm.unitId}
                  onChange={(event) => setStockItemForm((current) => ({ ...current, unitId: event.target.value }))}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-2.5"
                >
                  <option value="">اختر وحدة</option>
                  {availableUnits.map((unit) => <option key={unit.id} value={unit.id}>{unit.nameAr || unit.name}</option>)}
                </select>
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-bold text-slate-700">
                تكلفة الشراء
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={stockItemForm.purchasePrice}
                  onChange={(event) => setStockItemForm((current) => ({ ...current, purchasePrice: event.target.value }))}
                  className="mt-1 w-full rounded-xl border border-slate-200 p-2.5"
                />
              </label>
              <label className="text-xs font-bold text-slate-700">
                سعر البيع
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={stockItemForm.sellPrice}
                  onChange={(event) => setStockItemForm((current) => ({ ...current, sellPrice: event.target.value }))}
                  className="mt-1 w-full rounded-xl border border-slate-200 p-2.5"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t pt-3">
              <button type="button" onClick={() => setStockItemPart(null)} className="rounded-xl border px-4 py-2 text-xs font-bold text-slate-700">إلغاء</button>
              <button
                type="submit"
                disabled={savingStockItem || !availableCategories.length || !availableUnits.length}
                className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                {savingStockItem ? 'جارٍ الإنشاء والربط...' : 'إنشاء الصنف وربطه'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Final Invoice Modal (Section 7) */}
      {invoiceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base">إصدار فاتورة الصيانة النهائية</h3>
              <button onClick={() => setInvoiceModalOpen(false)} className="p-1 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-2">
              <div className="flex justify-between">
                <span>قيمة القطع المستخدمة:</span>
                <span className="font-bold">{invoicePartsTotal.toLocaleString()} ج.م</span>
              </div>
              <div className="flex justify-between">
                <span>إجمالي أجور اليد:</span>
                <span className="font-bold">{invoiceLaborTotal.toLocaleString()} ج.م</span>
              </div>
              <div className="flex justify-between text-brand-700 font-black text-sm pt-2 border-t border-slate-200">
                <span>الإجمالي قبل الخصم والضريبة:</span>
                <span>{invoiceSubtotal.toLocaleString()} ج.م</span>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <label className="block font-bold text-slate-700">
                الخصم على الفاتورة
                <input
                  type="number"
                  min="0"
                  max={invoiceSubtotal}
                  step="0.01"
                  value={finalDiscount}
                  onChange={(event) => setFinalDiscount(Number(event.target.value) || 0)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 font-normal"
                />
              </label>
              <div>
                <label className="block font-bold text-slate-700 mb-1">طريقة السداد:</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                >
                  <option value="CASH">نقداً (كاش)</option>
                  <option value="CARD">بطاقة شبكة / مدى</option>
                  <option value="SPLIT">تقسيم (كاش + شبكة)</option>
                  <option value="CREDIT">آجل (على حساب العميل)</option>
                </select>
              </div>

              {paymentMethod === 'SPLIT' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">المبلغ نقداً:</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={cashPaid}
                      onChange={(e) => setCashPaid(Number(e.target.value) || 0)}
                      className="w-full p-2 border border-slate-200 rounded-lg font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">المبلغ شبكة:</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={cardPaid}
                      onChange={(e) => setCardPaid(Number(e.target.value) || 0)}
                      className="w-full p-2 border border-slate-200 rounded-lg font-bold"
                    />
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={handleGenerateInvoice}
              disabled={submittingInvoice}
              className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/25 mt-2"
            >
              {submittingInvoice ? (
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>اعتماد وإصدار الفاتورة وإغلاق أمر الإصلاح</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
