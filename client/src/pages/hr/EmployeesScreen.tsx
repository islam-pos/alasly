import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { 
  Users, UserCheck, Award, FileSpreadsheet, Plus, 
  Clock, LogOut, CheckCircle2, DollarSign, Calendar, Search,
  Briefcase, Phone, Mail, ShieldAlert, Pencil, UserX, Camera
} from 'lucide-react';
import { api } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';

const payrollYears = Array.from({ length: 5 }, (_, index) => new Date().getFullYear() - 2 + index);

export const EmployeesScreen: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { showToast } = useToast();
  const { hasPermission } = useAuth();
  const canManageEmployees = hasPermission('manage_employees');
  const canManagePayroll = hasPermission('manage_payroll');
  const canManageCashbox = hasPermission('manage_cashbox');
  const canManageBanks = hasPermission('manage_banks');
  const canPayPayroll = canManageCashbox || canManageBanks;
  const [activeTab, setActiveTab] = useState<'employees' | 'attendance' | 'commissions' | 'payroll' | 'advances' | 'custody'>('employees');

  // Data
  const [employees, setEmployees] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [attendances, setAttendances] = useState<any[]>([]);
  const [commissions, setCommissions] = useState<any[]>([]);
  const [editingCommissionId, setEditingCommissionId] = useState<string | null>(null);
  const [commissionForm, setCommissionForm] = useState({ calculatedOn: '', rate: '', amount: '' });
  const [savingCommission, setSavingCommission] = useState(false);
  const [payrolls, setPayrolls] = useState<any[]>([]);
  const [payrollEmployees, setPayrollEmployees] = useState<any[]>([]);
  const [salaryAdjustments, setSalaryAdjustments] = useState<any[]>([]);
  const [employeeAdvances, setEmployeeAdvances] = useState<any[]>([]);
  const [custodyRecords, setCustodyRecords] = useState<any[]>([]);
  const [cashboxes, setCashboxes] = useState<any[]>([]);
  const [banks, setBanks] = useState<any[]>([]);
  const [standardMonthlyHours, setStandardMonthlyHours] = useState('208');
  const [savingHrSettings, setSavingHrSettings] = useState(false);
  const [savingSalaryAdjustment, setSavingSalaryAdjustment] = useState(false);
  const [isSalaryAdjustmentFormOpen, setIsSalaryAdjustmentFormOpen] = useState(false);
  const [payrollBeingPaid, setPayrollBeingPaid] = useState<any>(null);
  const [payrollPaymentMethod, setPayrollPaymentMethod] = useState<'CASH' | 'BANK'>('CASH');
  const [payrollPaymentAccountId, setPayrollPaymentAccountId] = useState('');
  const [payingPayroll, setPayingPayroll] = useState(false);
  const [savingAdvance, setSavingAdvance] = useState(false);
  const [savingRepayment, setSavingRepayment] = useState(false);
  const [savingCustody, setSavingCustody] = useState(false);
  const [selectedRepaymentAdvanceId, setSelectedRepaymentAdvanceId] = useState('');
  const [selectedReturnCustodyId, setSelectedReturnCustodyId] = useState('');
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedJob, setSelectedJob] = useState('');

  // Modals
  const [isEmployeeModalOpen, setIsEmployeeModalOpen] = useState(false);
  const [editingEmployeeId, setEditingEmployeeId] = useState<string | null>(null);
  const [isAddingJobTitle, setIsAddingJobTitle] = useState(false);
  const [newJobTitle, setNewJobTitle] = useState('');
  const [savingJobTitle, setSavingJobTitle] = useState(false);
  const [isCheckInModalOpen, setIsCheckInModalOpen] = useState(false);
  const [isCheckOutPickerOpen, setIsCheckOutPickerOpen] = useState(false);
  const [isGeneratePayrollModalOpen, setIsGeneratePayrollModalOpen] = useState(false);

  // Forms
  const [employeeForm, setEmployeeForm] = useState({
    name: '',
    phone: '',
    email: '',
    nationalId: '',
    jobId: '',
    branchId: '',
    salary: '',
    commissionRate: '0',
    hireDate: new Date().toISOString().split('T')[0],
    active: true,
  });

  const [checkInForm, setCheckInForm] = useState({
    employeeId: '',
    notes: ''
  });
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [capturedFace, setCapturedFace] = useState('');
  const [pendingCheckOutId, setPendingCheckOutId] = useState('');
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [payrollForm, setPayrollForm] = useState({
    month: new Date().getMonth() + 1,
    year: new Date().getFullYear()
  });
  const [salaryAdjustmentForm, setSalaryAdjustmentForm] = useState({
    employeeId: '',
    type: 'BONUS' as 'BONUS' | 'DEDUCTION',
    amount: '',
    reason: '',
  });
  const [advanceForm, setAdvanceForm] = useState({
    employeeId: '',
    amount: '',
    paymentMethod: 'CASH' as 'CASH' | 'BANK',
    cashboxId: '',
    bankId: '',
    notes: '',
  });
  const [repaymentForm, setRepaymentForm] = useState({
    amount: '',
    paymentMethod: 'CASH' as 'CASH' | 'BANK',
    cashboxId: '',
    bankId: '',
    notes: '',
  });
  const [custodyForm, setCustodyForm] = useState({
    employeeId: '',
    itemName: '',
    serialNumber: '',
    quantity: '1',
    condition: 'جديد',
    notes: '',
  });
  const [custodyReturnForm, setCustodyReturnForm] = useState({
    quantity: '1',
    condition: '',
    notes: '',
  });

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const empty = { data: [] };
      const [empRes, jobRes, brRes, attRes, comRes, payRes, payrollEmployeesRes, adjustmentsRes, hrSettingsRes, advancesRes, custodyRes, cashboxesRes, banksRes] = await Promise.all([
        canManageEmployees ? api.master.getEmployees() : Promise.resolve(empty),
        canManageEmployees ? api.master.getJobs() : Promise.resolve(empty),
        canManageEmployees ? api.master.getBranches() : Promise.resolve(empty),
        canManageEmployees ? api.hr.getAttendance() : Promise.resolve(empty),
        canManagePayroll ? api.hr.getCommissions() : Promise.resolve(empty),
        canManagePayroll ? api.hr.getPayroll({ month: payrollForm.month, year: payrollForm.year }) : Promise.resolve(empty),
        canManagePayroll ? api.hr.getPayrollEmployees() : Promise.resolve(empty),
        canManagePayroll ? api.hr.getSalaryAdjustments({ month: payrollForm.month, year: payrollForm.year }) : Promise.resolve(empty),
        canManagePayroll ? api.hr.getHrSettings() : Promise.resolve({ data: { standardMonthlyHours: 208 } }),
        canManagePayroll ? api.hr.getEmployeeAdvances() : Promise.resolve(empty),
        canManageEmployees ? api.hr.getEmployeeCustody() : Promise.resolve(empty),
        canManageCashbox ? api.financials.getCashboxes() : Promise.resolve(empty),
        canManageBanks ? api.financials.getBanks() : Promise.resolve(empty),
      ]);
      setEmployees(empRes.data);
      setJobs(jobRes.data);
      setBranches(brRes.data);
      setAttendances(attRes.data);
      setCommissions(comRes.data);
      setPayrolls(payRes.data);
      setPayrollEmployees(payrollEmployeesRes.data);
      setSalaryAdjustments(adjustmentsRes.data);
      setEmployeeAdvances(advancesRes.data);
      setCustodyRecords(custodyRes.data);
      setCashboxes(cashboxesRes.data);
      setBanks(banksRes.data);
      setStandardMonthlyHours(String(hrSettingsRes.data.standardMonthlyHours));
    } catch (err: any) {
      showToast(err.response?.data?.error || 'فشل تحميل بيانات الموارد البشرية', 'error');
    } finally {
      setLoading(false);
    }
  }, [canManageBanks, canManageCashbox, canManageEmployees, canManagePayroll, payrollForm.month, payrollForm.year, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const requestedTab = searchParams.get('tab');
    if (requestedTab === 'attendance' && canManageEmployees) setActiveTab('attendance');
    else if (requestedTab === 'employees' && canManageEmployees) setActiveTab('employees');
    else if (requestedTab === 'commissions' && canManagePayroll) setActiveTab('commissions');
    else if (requestedTab === 'payroll' && canManagePayroll) setActiveTab('payroll');
    else if (requestedTab === 'advances' && canManagePayroll) setActiveTab('advances');
    else if (requestedTab === 'custody' && canManageEmployees) setActiveTab('custody');
    else if (canManageEmployees) setActiveTab('employees');
    else if (canManagePayroll) setActiveTab('payroll');
  }, [searchParams, canManageEmployees, canManagePayroll]);

  const handleSaveCommission = async (commissionId: string) => {
    const calculatedOn = Number(commissionForm.calculatedOn);
    const rate = Number(commissionForm.rate);
    const amount = Number(commissionForm.amount);
    if (![calculatedOn, rate, amount].every(Number.isFinite)
      || calculatedOn < 0 || rate < 0 || rate > 100 || amount < 0) {
      showToast('تحقق من مبلغ المصنعية ونسبة العمولة ومبلغها', 'error');
      return;
    }

    setSavingCommission(true);
    try {
      await api.hr.updateCommission(commissionId, { calculatedOn, rate, amount });
      setEditingCommissionId(null);
      showToast('تم تعديل بيانات العمولة', 'success');
      await loadData();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'تعذر تعديل بيانات العمولة', 'error');
    } finally {
      setSavingCommission(false);
    }
  };

  const getJobTitleName = (job: any) => job?.nameAr || job?.name || '';

  // KPIs
  const totalEmployees = employees.filter((employee) => employee.active).length;
  const techniciansCount = employees.filter(e => e.active && (getJobTitleName(e.job).includes('فني') || getJobTitleName(e.job).includes('ميكانيك') || getJobTitleName(e.job).includes('كهربائي'))).length;
  const pendingCommissionsSum = commissions.filter(c => c.status === 'PENDING').reduce((sum, c) => sum + (c.amount || 0), 0);
  const currentMonthPayrollSum = payrolls.reduce((sum, p) => sum + (p.netSalary || 0), 0);
  const payrollPaymentAccounts = payrollPaymentMethod === 'CASH'
    ? cashboxes.filter((account) => account.active)
    : banks.filter((account) => account.active);

  // Handle Add Employee
  const resetEmployeeForm = () => setEmployeeForm({
    name: '', phone: '', email: '', nationalId: '',
    jobId: '', branchId: '', salary: '', commissionRate: '0',
    hireDate: new Date().toISOString().split('T')[0], active: true,
  });

  const openEmployeeModal = (employee?: any) => {
    setEditingEmployeeId(employee?.id || null);
    setIsAddingJobTitle(false);
    setNewJobTitle('');
    setEmployeeForm(employee ? {
      name: employee.name || '',
      phone: employee.phone || '',
      email: employee.email || '',
      nationalId: employee.nationalId || '',
      jobId: employee.jobId || '',
      branchId: employee.branchId || '',
      salary: String(employee.salary ?? ''),
      commissionRate: String(employee.commissionRate ?? 0),
      hireDate: employee.hireDate ? new Date(employee.hireDate).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10),
      active: employee.active !== false,
    } : {
      name: '', phone: '', email: '', nationalId: '',
      jobId: '', branchId: '', salary: '', commissionRate: '0',
      hireDate: new Date().toISOString().split('T')[0], active: true,
    });
    setIsEmployeeModalOpen(true);
  };

  const handleCreateJobTitle = async () => {
    const name = newJobTitle.trim();
    if (!name) {
      showToast('أدخل المسمى الوظيفي', 'error');
      return;
    }

    try {
      setSavingJobTitle(true);
      const response = await api.master.createJob({ name });
      setJobs((currentJobs) => [...currentJobs, response.data]);
      setEmployeeForm((currentForm) => ({ ...currentForm, jobId: response.data.id }));
      setIsAddingJobTitle(false);
      setNewJobTitle('');
      showToast('تمت إضافة المسمى الوظيفي', 'success');
    } catch (err: any) {
      showToast(err.response?.data?.error || 'تعذر إضافة المسمى الوظيفي', 'error');
    } finally {
      setSavingJobTitle(false);
    }
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const employeeData = {
        ...employeeForm,
        salary: parseFloat(employeeForm.salary) || 0,
        commissionRate: parseFloat(employeeForm.commissionRate) || 0,
        hireDate: new Date(employeeForm.hireDate),
      };
      if (editingEmployeeId) {
        await api.master.updateEmployee(editingEmployeeId, employeeData);
      } else {
        await api.master.createEmployee(employeeData);
      }
      showToast(editingEmployeeId ? 'تم تعديل بيانات الموظف' : 'تمت إضافة الموظف بنجاح', 'success');
      setIsEmployeeModalOpen(false);
      setEditingEmployeeId(null);
      resetEmployeeForm();
      loadData();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'تعذر حفظ بيانات الموظف', 'error');
    }
  };

  const handleDeleteEmployee = async (employee: any) => {
    if (!window.confirm(`هل تريد إيقاف الموظف ${employee.name}؟ ستظل سجلات الحضور والرواتب محفوظة.`)) return;
    try {
      await api.master.deleteEmployee(employee.id);
      showToast('تم إيقاف الموظف وتعطيل حسابه المرتبط إن وجد', 'success');
      loadData();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'تعذر إيقاف الموظف', 'error');
    }
  };

  const stopCamera = () => {
    cameraStream?.getTracks().forEach((track) => track.stop());
    setCameraStream(null);
  };

  const openCamera = async () => {
    setCameraError('');
    setCapturedFace('');
    setCameraOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      setCameraStream(stream);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch {
      setCameraError('تعذر فتح الكاميرا. اسمح بصلاحية الكاميرا ثم حاول مرة أخرى.');
    }
  };

  const captureFace = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setCameraError('الكاميرا لم تصبح جاهزة بعد');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d');
    if (!context) {
      setCameraError('تعذر تجهيز الصورة');
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const faceImage = canvas.toDataURL('image/jpeg', 0.72);
    setCapturedFace(faceImage);
  };

  // Handle Check-in
  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.hr.checkIn({
        ...checkInForm,
        ...(capturedFace ? { faceImage: capturedFace } : {}),
        deviceName: navigator.userAgent,
      });
      showToast('تم تسجيل حضور الموظف بنجاح', 'success');
      setIsCheckInModalOpen(false);
      setCheckInForm({ employeeId: '', notes: '' });
      stopCamera();
      setCapturedFace('');
      loadData();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'فشل تسجيل الحضور', 'error');
    }
  };

  // Handle Check-out
  const handleCheckOut = async (attendanceId: string) => {
    try {
      if (!capturedFace) {
        setCameraOpen(true);
        showToast('التقط صورة الوجه لإنهاء الوردية', 'error');
        return;
      }
      await api.hr.checkOut({
        attendanceId,
        faceImage: capturedFace,
        deviceName: navigator.userAgent,
      });
      showToast('تم تسجيل الانصراف وحساب ساعات العمل', 'success');
      setPendingCheckOutId('');
      setIsCheckInModalOpen(false);
      setCameraOpen(false);
      stopCamera();
      setCapturedFace('');
      loadData();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'فشل تسجيل الانصراف', 'error');
    }
  };

  const beginCheckOut = (attendanceId: string) => {
    setIsCheckOutPickerOpen(false);
    setPendingCheckOutId(attendanceId);
    setCapturedFace('');
    setCameraOpen(false);
    setIsCheckInModalOpen(true);
  };

  const openCheckOutPicker = () => {
    if (!attendances.some((attendance) => attendance.checkIn && !attendance.checkOut)) {
      showToast('لا توجد ورديات مفتوحة لتسجيل الانصراف', 'error');
      return;
    }
    setIsCheckOutPickerOpen(true);
  };

  // Handle Generate Payroll
  const handleGeneratePayroll = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const result = await api.hr.generatePayroll(payrollForm);
      const generatedCount = result.data?.generated?.length || 0;
      const failures = result.data?.failures || [];
      if (failures.length > 0) {
        const firstFailure = failures[0];
        showToast(
          `تم توليد ${generatedCount} مسير، وتعذر توليد ${failures.length}. ${firstFailure.employeeName}: ${firstFailure.error}`,
          'error',
        );
      } else {
        showToast(generatedCount ? 'تم توليد مسير الرواتب بنجاح' : 'المسير موجود مسبقاً؛ لم تتم إضافة سجلات مكررة', 'success');
      }
      setIsGeneratePayrollModalOpen(false);
      loadData();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'فشل توليد مسير الرواتب', 'error');
    }
  };

  const handleSaveSalaryAdjustment = async (event: React.FormEvent) => {
    event.preventDefault();
    const amount = Number(salaryAdjustmentForm.amount);
    if (!salaryAdjustmentForm.employeeId || !Number.isFinite(amount) || amount <= 0 || !salaryAdjustmentForm.reason.trim()) {
      showToast('اختر الموظف وأدخل مبلغًا وسببًا صحيحين', 'error');
      return;
    }

    try {
      setSavingSalaryAdjustment(true);
      const result = await api.hr.createSalaryAdjustment({
        ...salaryAdjustmentForm,
        amount,
        reason: salaryAdjustmentForm.reason.trim(),
        month: payrollForm.month,
        year: payrollForm.year,
      });
      showToast(
        result.data?.payrollId
          ? 'تم تطبيق التعديل وتحديث صافي مسير الشهر'
          : 'تم حفظ التعديل وسيُطبق عند توليد مسير الشهر',
        'success',
      );
      setSalaryAdjustmentForm({ employeeId: '', type: 'BONUS', amount: '', reason: '' });
      setIsSalaryAdjustmentFormOpen(false);
      await loadData();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'تعذر تسجيل الاستحقاق أو الخصم', 'error');
    } finally {
      setSavingSalaryAdjustment(false);
    }
  };

  const handleDeleteSalaryAdjustment = async (adjustment: any) => {
    if (adjustment.payrollId || !window.confirm('حذف هذا التعديل قبل توليد مسير الرواتب؟')) return;
    try {
      await api.hr.deleteSalaryAdjustment(adjustment.id);
      showToast('تم حذف التعديل قبل ترحيله للمسير', 'success');
      await loadData();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'تعذر حذف التعديل', 'error');
    }
  };

  const openPayrollPayment = (payroll: any) => {
    const hasActiveCashbox = canManageCashbox && cashboxes.some((account) => account.active);
    const hasActiveBank = canManageBanks && banks.some((account) => account.active);
    const method = hasActiveCashbox || !hasActiveBank ? 'CASH' : 'BANK';
    const accounts = method === 'CASH' ? cashboxes : banks;
    setPayrollPaymentMethod(method);
    setPayrollPaymentAccountId(accounts.find((account) => account.active)?.id || '');
    setPayrollBeingPaid(payroll);
  };

  const handlePayPayroll = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!payrollBeingPaid || !payrollPaymentAccountId) {
      showToast('اختر خزينة أو حسابًا بنكيًا نشطًا', 'error');
      return;
    }

    try {
      setPayingPayroll(true);
      await api.hr.payPayroll(payrollBeingPaid.id, {
        paymentMethod: payrollPaymentMethod,
        ...(payrollPaymentMethod === 'CASH'
          ? { cashboxId: payrollPaymentAccountId }
          : { bankId: payrollPaymentAccountId }),
      });
      showToast(`تم صرف راتب ${payrollBeingPaid.employee?.name || 'الموظف'} وتسجيل الحركة`, 'success');
      setPayrollBeingPaid(null);
      await loadData();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'تعذر صرف مسير الرواتب', 'error');
    } finally {
      setPayingPayroll(false);
    }
  };

  const handleSaveAdvance = async (event: React.FormEvent) => {
    event.preventDefault();
    const amount = Number(advanceForm.amount);
    if (
      !advanceForm.employeeId || !Number.isFinite(amount) || amount <= 0
      || (advanceForm.paymentMethod === 'CASH' && !advanceForm.cashboxId)
      || (advanceForm.paymentMethod === 'BANK' && !advanceForm.bankId)
    ) {
      showToast('اختر الموظف ومصدر الصرف وأدخل مبلغ السلفة بشكل صحيح', 'error');
      return;
    }
    try {
      setSavingAdvance(true);
      await api.hr.createEmployeeAdvance({
        employeeId: advanceForm.employeeId,
        amount,
        paymentMethod: advanceForm.paymentMethod,
        cashboxId: advanceForm.paymentMethod === 'CASH' ? advanceForm.cashboxId : undefined,
        bankId: advanceForm.paymentMethod === 'BANK' ? advanceForm.bankId : undefined,
        notes: advanceForm.notes.trim(),
      });
      showToast('تم صرف السلفة وتسجيلها محاسبيًا', 'success');
      setAdvanceForm({
        employeeId: '',
        amount: '',
        paymentMethod: 'CASH',
        cashboxId: '',
        bankId: '',
        notes: '',
      });
      await loadData();
    } catch (error: any) {
      showToast(error.response?.data?.error || 'تعذر صرف السلفة', 'error');
    } finally {
      setSavingAdvance(false);
    }
  };

  const handleSaveAdvanceRepayment = async (event: React.FormEvent) => {
    event.preventDefault();
    const amount = Number(repaymentForm.amount);
    if (
      !selectedRepaymentAdvanceId || !Number.isFinite(amount) || amount <= 0
      || (repaymentForm.paymentMethod === 'CASH' && !repaymentForm.cashboxId)
      || (repaymentForm.paymentMethod === 'BANK' && !repaymentForm.bankId)
    ) {
      showToast('اختر مصدر التحصيل وأدخل مبلغ سداد صحيحًا', 'error');
      return;
    }
    try {
      setSavingRepayment(true);
      await api.hr.repayEmployeeAdvance(selectedRepaymentAdvanceId, {
        amount,
        paymentMethod: repaymentForm.paymentMethod,
        cashboxId: repaymentForm.paymentMethod === 'CASH' ? repaymentForm.cashboxId : undefined,
        bankId: repaymentForm.paymentMethod === 'BANK' ? repaymentForm.bankId : undefined,
        notes: repaymentForm.notes.trim(),
      });
      showToast('تم تسجيل سداد السلفة وتحديث رصيدها', 'success');
      setSelectedRepaymentAdvanceId('');
      setRepaymentForm({ amount: '', paymentMethod: 'CASH', cashboxId: '', bankId: '', notes: '' });
      await loadData();
    } catch (error: any) {
      showToast(error.response?.data?.error || 'تعذر تسجيل سداد السلفة', 'error');
    } finally {
      setSavingRepayment(false);
    }
  };

  const handleIssueCustody = async (event: React.FormEvent) => {
    event.preventDefault();
    const quantity = Number(custodyForm.quantity);
    if (!custodyForm.employeeId || !custodyForm.itemName.trim() || !Number.isInteger(quantity) || quantity < 1 || !custodyForm.condition.trim()) {
      showToast('أدخل الموظف والأداة والكمية وحالتها عند التسليم', 'error');
      return;
    }
    try {
      setSavingCustody(true);
      await api.hr.issueEmployeeCustody({
        employeeId: custodyForm.employeeId,
        itemName: custodyForm.itemName.trim(),
        serialNumber: custodyForm.serialNumber.trim(),
        quantity,
        condition: custodyForm.condition.trim(),
        notes: custodyForm.notes.trim(),
      });
      showToast('تم تسليم الأداة وتسجيل حركة العهدة', 'success');
      setCustodyForm({ employeeId: '', itemName: '', serialNumber: '', quantity: '1', condition: 'جديد', notes: '' });
      await loadData();
    } catch (error: any) {
      showToast(error.response?.data?.error || 'تعذر تسجيل عهدة الأداة', 'error');
    } finally {
      setSavingCustody(false);
    }
  };

  const handleReturnCustody = async (event: React.FormEvent) => {
    event.preventDefault();
    const quantity = Number(custodyReturnForm.quantity);
    if (!selectedReturnCustodyId || !Number.isInteger(quantity) || quantity < 1) {
      showToast('أدخل كمية إرجاع صحيحة', 'error');
      return;
    }
    try {
      setSavingCustody(true);
      await api.hr.returnEmployeeCustody(selectedReturnCustodyId, {
        quantity,
        condition: custodyReturnForm.condition.trim(),
        notes: custodyReturnForm.notes.trim(),
      });
      showToast('تم تسجيل إرجاع الأداة وتحديث العهدة', 'success');
      setSelectedReturnCustodyId('');
      setCustodyReturnForm({ quantity: '1', condition: '', notes: '' });
      await loadData();
    } catch (error: any) {
      showToast(error.response?.data?.error || 'تعذر تسجيل إرجاع العهدة', 'error');
    } finally {
      setSavingCustody(false);
    }
  };

  const handleSaveHrSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const hours = Number(standardMonthlyHours);
    if (!Number.isFinite(hours) || hours < 1 || hours > 744) {
      showToast('يجب أن تكون ساعات العمل الشهرية بين 1 و744 ساعة', 'error');
      return;
    }
    try {
      setSavingHrSettings(true);
      const result = await api.hr.updateHrSettings({ standardMonthlyHours: hours });
      setStandardMonthlyHours(String(result.data.standardMonthlyHours));
      showToast('تم حفظ ساعات العمل الشهرية المعيارية', 'success');
    } catch (err: any) {
      showToast(err.response?.data?.error || 'فشل حفظ إعدادات الموارد البشرية', 'error');
    } finally {
      setSavingHrSettings(false);
    }
  };

  const formatWorkDuration = (minutes?: number | null, legacyHours?: number) => {
    const totalMinutes = typeof minutes === 'number' ? minutes : Math.round((legacyHours || 0) * 60);
    if (!totalMinutes) return '-';
    return `${Math.floor(totalMinutes / 60)} س ${totalMinutes % 60} د`;
  };

  // Filtered employees
  const filteredEmployees = employees.filter(emp => {
    const matchesSearch = !searchQuery || 
      emp.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      emp.phone?.includes(searchQuery) ||
      emp.code?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesJob = !selectedJob || emp.jobId === selectedJob;
    return matchesSearch && matchesJob;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
        <div>
          <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2">
            <Users className="w-7 h-7 text-blue-600" />
            شؤون الموظفين والفنيين (HR)
          </h1>
          <p className="text-slate-500 text-sm mt-1">
            إدارة الموظفين، الحضور والانصراف، عمولات الفنيين ومسير الرواتب الشهري
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {canManageEmployees && <button
            onClick={() => setIsCheckInModalOpen(true)}
            className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl font-bold text-sm shadow-sm transition"
          >
            <Clock className="w-4 h-4" />
            تسجيل حضور اليوم
          </button>}
          {canManageEmployees && <button
            type="button"
            onClick={openCheckOutPicker}
            className="flex items-center gap-2 bg-rose-600 hover:bg-rose-700 text-white px-4 py-2.5 rounded-xl font-bold text-sm shadow-sm transition"
          >
            <LogOut className="w-4 h-4" />
            تسجيل الانصراف
          </button>}
          {canManagePayroll && <button
            onClick={() => setIsGeneratePayrollModalOpen(true)}
            className="flex items-center gap-2 bg-slate-800 hover:bg-slate-900 text-white px-4 py-2.5 rounded-xl font-bold text-sm shadow-sm transition"
          >
            <FileSpreadsheet className="w-4 h-4" />
            توليد مسير الرواتب
          </button>}
          {canManageEmployees && <button
            onClick={() => openEmployeeModal()}
            className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 rounded-xl font-bold text-sm shadow-md transition"
          >
            <Plus className="w-4 h-4" />
            إضافة موظف
          </button>}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-500">إجمالي طاقم العمل</span>
            <div className="text-2xl font-black text-slate-900 mt-1">{totalEmployees} موظف</div>
            <span className="text-[11px] text-slate-400">في مختلف الفروع والتخصصات</span>
          </div>
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <Users className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-500">الفنيين والمهندسين</span>
            <div className="text-2xl font-black text-emerald-600 mt-1">{techniciansCount} فني</div>
            <span className="text-[11px] text-emerald-600 font-medium">ميكانيكا، كهرباء، فحص، تكييف</span>
          </div>
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <Briefcase className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-500">عمولات الفنيين المعلقة</span>
            <div className="text-2xl font-black text-amber-600 mt-1">{pendingCommissionsSum.toLocaleString()} ج.م</div>
            <span className="text-[11px] text-amber-600 font-medium">مستحقة عن أوامر الصيانة المنفذة</span>
          </div>
          <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <Award className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-500">صافي مسير رواتب الشهر</span>
            <div className="text-2xl font-black text-purple-700 mt-1">{currentMonthPayrollSum.toLocaleString()} ج.م</div>
            <span className="text-[11px] text-purple-600 font-medium">شامل الراتب الأساسي والبدلات والعمولة</span>
          </div>
          <div className="w-12 h-12 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
            <DollarSign className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 bg-white px-6 pt-2 rounded-t-2xl overflow-x-auto">
        {canManageEmployees && <button
          onClick={() => setActiveTab('employees')}
          className={`pb-4 px-4 font-bold text-sm border-b-2 flex items-center gap-2 whitespace-nowrap transition ${
            activeTab === 'employees' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Users className="w-4 h-4" />
          دليل الموظفين ({employees.length})
        </button>}
        {canManageEmployees && <button
          onClick={() => setActiveTab('attendance')}
          className={`pb-4 px-4 font-bold text-sm border-b-2 flex items-center gap-2 whitespace-nowrap transition ${
            activeTab === 'attendance' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Clock className="w-4 h-4" />
          سجل الحضور والانصراف ({attendances.length})
        </button>}
        {canManagePayroll && <button
          onClick={() => setActiveTab('commissions')}
          className={`pb-4 px-4 font-bold text-sm border-b-2 flex items-center gap-2 whitespace-nowrap transition ${
            activeTab === 'commissions' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Award className="w-4 h-4" />
          عمولات الفنيين ({commissions.length})
        </button>}
        {canManagePayroll && <button
          onClick={() => setActiveTab('payroll')}
          className={`pb-4 px-4 font-bold text-sm border-b-2 flex items-center gap-2 whitespace-nowrap transition ${
            activeTab === 'payroll' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          مسير الرواتب الشهرية ({payrolls.length})
        </button>}
        {canManagePayroll && <button
          onClick={() => setActiveTab('advances')}
          className={`pb-4 px-4 font-bold text-sm border-b-2 flex items-center gap-2 whitespace-nowrap transition ${
            activeTab === 'advances' ? 'border-amber-600 text-amber-700' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <DollarSign className="w-4 h-4" />
          السُلف ({employeeAdvances.filter((advance) => advance.status === 'ACTIVE').length})
        </button>}
        {canManageEmployees && <button
          onClick={() => setActiveTab('custody')}
          className={`pb-4 px-4 font-bold text-sm border-b-2 flex items-center gap-2 whitespace-nowrap transition ${
            activeTab === 'custody' ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Briefcase className="w-4 h-4" />
          عُهد الأدوات ({custodyRecords.filter((record) => record.status === 'OPEN').length})
        </button>}
      </div>

      {/* Tab 1: Employees List */}
      {activeTab === 'employees' && canManageEmployees && (
        <div className="bg-white rounded-b-2xl border border-slate-200 border-t-0 p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 absolute right-3 top-3 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث بالاسم، الكود، رقم الجوال..."
                className="w-full pr-9 pl-3 py-2 border rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>
            <select
              value={selectedJob}
              onChange={(e) => setSelectedJob(e.target.value)}
              className="border rounded-xl px-3 py-2 text-sm bg-white outline-none"
            >
              <option value="">جميع المسميات الوظيفية</option>
              {jobs.map(j => (
                <option key={j.id} value={j.id}>{getJobTitleName(j)}</option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto border rounded-xl">
            <table className="w-full text-right text-sm">
              <thead className="bg-slate-50 text-slate-700 font-bold border-b text-xs">
                <tr>
                  <th className="py-3 px-4">الكود / الاسم</th>
                  <th className="py-3 px-4">المسمى الوظيفي</th>
                  <th className="py-3 px-4">الفرع</th>
                  <th className="py-3 px-4">بيانات التواصل</th>
                  <th className="py-3 px-4 text-left">الراتب الأساسي</th>
                  <th className="py-3 px-4 text-center">نسبة العمولة</th>
                  <th className="py-3 px-4 text-center">أوامر الصيانة المنجزة</th>
                  <th className="py-3 px-4 text-center">الحالة</th>
                  <th className="py-3 px-4 text-center">إدارة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEmployees.map(emp => (
                  <tr key={emp.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{emp.name}</div>
                      <div className="text-xs font-mono text-slate-500">{emp.code}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span className="text-xs bg-blue-50 text-blue-800 font-semibold px-2 py-0.5 rounded">
                        {getJobTitleName(emp.job) || 'موظف'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold text-slate-700">{emp.branch?.name || 'المركز الرئيسي'}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      <div>{emp.phone || '-'}</div>
                      <div className="text-slate-400">{emp.email}</div>
                    </td>
                    <td className="py-3 px-4 text-left font-mono font-bold text-slate-800">
                      {emp.salary.toLocaleString()} ج.م
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-xs">
                      {emp.commissionRate > 0 ? (
                        <span className="text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded">
                          {emp.commissionRate}%
                        </span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-xs font-bold text-blue-600">
                      {emp._count?.assignedRepairs || 0}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-bold ${emp.active ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                        {emp.active ? 'على رأس العمل' : 'معطل'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <div className="flex justify-center gap-2">
                        <button type="button" onClick={() => openEmployeeModal(emp)} className="rounded-lg border border-blue-200 p-2 text-blue-700 hover:bg-blue-50" title="تعديل الموظف">
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button type="button" onClick={() => handleDeleteEmployee(emp)} disabled={!emp.active} className="rounded-lg border border-rose-200 p-2 text-rose-700 hover:bg-rose-50 disabled:opacity-40" title="إيقاف الموظف">
                          <UserX className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Attendance */}
      {activeTab === 'attendance' && canManageEmployees && (
        <div className="bg-white rounded-b-2xl border border-slate-200 border-t-0 p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
            <div>
              <h3 className="font-black text-emerald-900">وردية الموظف</h3>
              <p className="mt-1 text-xs text-emerald-700">يمكن بدء الوردية بدون صورة، أو التقاط صورة للوجه اختياريًا.</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setCheckInForm({ employeeId: checkInForm.employeeId, notes: '' });
                setCapturedFace('');
                setCameraOpen(false);
                setIsCheckInModalOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-black text-white shadow"
            >
              <Clock className="h-5 w-5" /> بدء وردية الموظف
            </button>
          </div>
          <div className="overflow-x-auto border rounded-xl">
            <table className="w-full text-right text-sm">
              <thead className="bg-slate-50 text-slate-700 font-bold border-b text-xs">
                <tr>
                  <th className="py-3 px-4">الموظف</th>
                  <th className="py-3 px-4">الوظيفة</th>
                  <th className="py-3 px-4">التاريخ</th>
                  <th className="py-3 px-4">وقت الحضور</th>
                  <th className="py-3 px-4">وقت الانصراف</th>
                  <th className="py-3 px-4 text-center">ساعات العمل</th>
                  <th className="py-3 px-4 text-center">الحالة / إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {attendances.map(att => (
                  <tr key={att.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-bold text-slate-900">{att.employee?.name}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">{getJobTitleName(att.employee?.job)}</td>
                    <td className="py-3 px-4 text-xs text-slate-500">{new Date(att.date).toLocaleDateString('ar-SA')}</td>
                    <td className="py-3 px-4 text-xs font-mono text-emerald-700 font-bold">
                      {att.checkIn ? new Date(att.checkIn).toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' }) : '-'}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono text-rose-700 font-bold">
                      {att.checkOut ? new Date(att.checkOut).toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' }) : '-'}
                    </td>
                    <td className="py-3 px-4 text-center font-mono font-bold text-slate-800">
                      {formatWorkDuration(att.workMinutes, att.workHours)}
                    </td>
                    <td className="py-3 px-4 text-center">
                      {!att.checkOut ? (
                        <button
                          onClick={() => beginCheckOut(att.id)}
                          className="bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold px-3 py-1 rounded-lg transition"
                        >
                          تسجيل انصراف
                        </button>
                      ) : (
                        <span className="bg-emerald-100 text-emerald-800 text-xs px-2.5 py-1 rounded-full font-bold">
                          حاضر ومنصرف
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Commissions */}
      {activeTab === 'commissions' && canManagePayroll && (
        <div className="bg-white rounded-b-2xl border border-slate-200 border-t-0 p-6">
          <div className="overflow-x-auto border rounded-xl">
            <table className="w-full text-right text-sm">
              <thead className="bg-slate-50 text-slate-700 font-bold border-b text-xs">
                <tr>
                  <th className="py-3 px-4">الفني المكرم</th>
                  <th className="py-3 px-4">أمر الإصلاح</th>
                  <th className="py-3 px-4">المركبة والعميل</th>
                  <th className="py-3 px-4 text-left">مبلغ شغل اليد الخاضع للعمولة</th>
                  <th className="py-3 px-4 text-center">نسبة العمولة</th>
                  <th className="py-3 px-4 text-left">مبلغ العمولة المستحق</th>
                  <th className="py-3 px-4 text-center">حالة الصرف</th>
                  <th className="py-3 px-4 text-center">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {commissions.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-center py-8 text-slate-400">لا توجد عمولات مسجلة حالياً</td>
                  </tr>
                ) : (
                  commissions.map(com => (
                    <tr key={com.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-bold text-slate-900">{com.employee?.name}</td>
                      <td className="py-3 px-4 font-mono font-bold text-blue-600">{com.repairOrder?.orderNumber}</td>
                      <td className="py-3 px-4 text-xs">
                        <div className="font-semibold text-slate-800">
                          {com.repairOrder?.vehicle?.make} {com.repairOrder?.vehicle?.model} ({com.repairOrder?.vehicle?.plateNumber})
                        </div>
                        <div className="text-slate-400">{com.repairOrder?.customer?.name}</div>
                      </td>
                      <td className="py-3 px-4 text-left font-mono">
                        {editingCommissionId === com.id ? (
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            aria-label={`مبلغ المصنعية ${com.employee?.name || ''}`}
                            value={commissionForm.calculatedOn}
                            onChange={(event) => setCommissionForm((current) => ({ ...current, calculatedOn: event.target.value }))}
                            className="w-28 rounded border p-1 text-left"
                          />
                        ) : `${com.calculatedOn?.toLocaleString()} ج.م`}
                      </td>
                      <td className="py-3 px-4 text-center font-mono font-bold text-xs">
                        {editingCommissionId === com.id ? (
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            aria-label={`نسبة العمولة ${com.employee?.name || ''}`}
                            value={commissionForm.rate}
                            onChange={(event) => setCommissionForm((current) => ({ ...current, rate: event.target.value }))}
                            className="w-20 rounded border p-1 text-center"
                          />
                        ) : `${com.rate}%`}
                      </td>
                      <td className="py-3 px-4 text-left font-mono font-black text-emerald-600">
                        {editingCommissionId === com.id ? (
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            aria-label={`مبلغ العمولة ${com.employee?.name || ''}`}
                            value={commissionForm.amount}
                            onChange={(event) => setCommissionForm((current) => ({ ...current, amount: event.target.value }))}
                            className="w-28 rounded border p-1 text-left"
                          />
                        ) : `${com.amount?.toLocaleString()} ج.م`}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className={`text-xs px-2.5 py-1 rounded-full font-bold ${
                          com.status === 'PAID' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                        }`}>
                          {com.status === 'PAID' ? 'تم الصرف' : 'معلقة بالمسير'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        {com.status === 'PENDING' && (editingCommissionId === com.id ? (
                          <div className="flex justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleSaveCommission(com.id)}
                              disabled={savingCommission}
                              className="rounded bg-brand-600 px-2 py-1 text-xs font-bold text-white disabled:opacity-50"
                            >
                              حفظ
                            </button>
                            <button type="button" onClick={() => setEditingCommissionId(null)} className="rounded border px-2 py-1 text-xs">
                              إلغاء
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCommissionId(com.id);
                              setCommissionForm({
                                calculatedOn: String(com.calculatedOn ?? 0),
                                rate: String(com.rate ?? 0),
                                amount: String(com.amount ?? 0),
                              });
                            }}
                            className="rounded border border-blue-200 p-2 text-blue-700 hover:bg-blue-50"
                            title="تعديل المصنعية والعمولة"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        ))}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: Payroll */}
      {activeTab === 'payroll' && canManagePayroll && (
        <div className="bg-white rounded-b-2xl border border-slate-200 border-t-0 p-6 space-y-4">
          <form onSubmit={handleSaveHrSettings} className="flex flex-wrap items-end gap-3 rounded-xl border border-blue-100 bg-blue-50/60 p-4">
            <div className="flex-1 min-w-52">
              <label className="block text-xs font-bold text-slate-700 mb-1">ساعات العمل المعيارية للشهر</label>
              <input
                type="number"
                min="1"
                max="744"
                step="0.01"
                required
                value={standardMonthlyHours}
                onChange={(e) => setStandardMonthlyHours(e.target.value)}
                className="w-full rounded-lg border bg-white px-3 py-2 text-sm font-mono"
              />
            </div>
            <p className="flex-1 min-w-60 text-xs leading-5 text-slate-600">
              أجر الساعة = الراتب الشهري ÷ هذه القيمة. الأجر الأساسي للمسير يساوي أجر الساعة × دقائق الحضور المكتملة؛ تُقرّب المبالغ فقط إلى منزلتين عشريتين.
            </p>
            <button type="submit" disabled={savingHrSettings} className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-60">
              {savingHrSettings ? 'جارٍ الحفظ...' : 'حفظ الإعداد'}
            </button>
          </form>
          <section className="space-y-3 rounded-xl border border-violet-100 bg-violet-50/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-800">المكافآت والخصومات الإضافية</h3>
                <p className="mt-1 text-xs text-slate-500">
                  تُضاف التعديلات للمسير عند توليده، أو تُطبق مباشرة إذا كان مسير الشهر موجودًا ولم يُصرف بعد.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsSalaryAdjustmentFormOpen((open) => !open)}
                className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-3 py-2 text-xs font-bold text-white"
              >
                <Plus className="h-4 w-4" />
                تسجيل مكافأة أو خصم
              </button>
            </div>
            {isSalaryAdjustmentFormOpen && (
              <form onSubmit={handleSaveSalaryAdjustment} className="grid gap-3 rounded-lg border bg-white p-3 md:grid-cols-2 xl:grid-cols-5">
                <label className="text-xs font-semibold text-slate-600">
                  الموظف
                  <select
                    required
                    value={salaryAdjustmentForm.employeeId}
                    onChange={(event) => setSalaryAdjustmentForm({ ...salaryAdjustmentForm, employeeId: event.target.value })}
                    className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                  >
                    <option value="">اختر الموظف</option>
                    {payrollEmployees.map((employee) => (
                      <option key={employee.id} value={employee.id}>{employee.name}</option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  التصنيف
                  <select
                    aria-label="تصنيف استحقاق الموظف"
                    value={salaryAdjustmentForm.type}
                    onChange={(event) => setSalaryAdjustmentForm((current) => ({
                      ...current,
                      type: event.target.value === 'DEDUCTION' ? 'DEDUCTION' : 'BONUS',
                    }))}
                    className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                  >
                    <option value="BONUS">مكافأة / إضافة</option>
                    <option value="DEDUCTION">خصم</option>
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  المبلغ بالجنيه
                  <input
                    required
                    type="number"
                    min="0.01"
                    max="1000000000"
                    step="0.01"
                    value={salaryAdjustmentForm.amount}
                    onChange={(event) => setSalaryAdjustmentForm({ ...salaryAdjustmentForm, amount: event.target.value })}
                    className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-sm"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600 xl:col-span-2">
                  السبب
                  <input
                    required
                    maxLength={300}
                    value={salaryAdjustmentForm.reason}
                    onChange={(event) => setSalaryAdjustmentForm({ ...salaryAdjustmentForm, reason: event.target.value })}
                    className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                  />
                </label>
                <div className="flex items-center justify-end gap-2 md:col-span-2 xl:col-span-5">
                  <button
                    type="button"
                    onClick={() => setIsSalaryAdjustmentFormOpen(false)}
                    className="rounded-lg border px-3 py-2 text-xs font-bold text-slate-600"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    disabled={savingSalaryAdjustment || payrollEmployees.length === 0}
                    className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                  >
                    {savingSalaryAdjustment ? 'جارٍ التسجيل...' : 'حفظ وتطبيق على الشهر المحدد'}
                  </button>
                </div>
              </form>
            )}
            <div className="overflow-x-auto rounded-lg border bg-white">
              <table className="w-full text-right text-xs">
                <thead className="border-b bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2">الموظف</th>
                    <th className="px-3 py-2">النوع والسبب</th>
                    <th className="px-3 py-2 text-left">المبلغ</th>
                    <th className="px-3 py-2 text-center">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {salaryAdjustments.length === 0 ? (
                    <tr><td colSpan={4} className="px-3 py-4 text-center text-slate-400">لا توجد مكافآت أو خصومات لهذا الشهر</td></tr>
                  ) : salaryAdjustments.map((adjustment) => (
                    <tr key={adjustment.id}>
                      <td className="px-3 py-2 font-semibold">{adjustment.employee.name}</td>
                      <td className="px-3 py-2">
                        <span className={adjustment.type === 'BONUS' ? 'font-bold text-emerald-700' : 'font-bold text-rose-700'}>
                          {adjustment.type === 'BONUS' ? 'مكافأة' : 'خصم'}
                        </span>
                        <span className="mr-2 text-slate-500">{adjustment.reason}</span>
                      </td>
                      <td className="px-3 py-2 text-left font-mono">{adjustment.amount.toLocaleString()} ج.م</td>
                      <td className="px-3 py-2 text-center">
                        {adjustment.payrollId ? (
                          'تم تطبيقه على المسير'
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleDeleteSalaryAdjustment(adjustment)}
                            className="font-semibold text-rose-600 hover:text-rose-800"
                          >
                            حذف قبل التوليد
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <div className="flex items-center gap-3 bg-slate-50 p-4 rounded-xl border">
            <span className="text-xs font-bold text-slate-700">تصفية حسب شهر المسير:</span>
            <select
              value={payrollForm.month}
              onChange={(e) => setPayrollForm({ ...payrollForm, month: parseInt(e.target.value) })}
              className="border rounded-lg px-3 py-1.5 text-xs bg-white font-bold outline-none"
            >
              {[1,2,3,4,5,6,7,8,9,10,11,12].map(m => (
                <option key={m} value={m}>شهر {m}</option>
              ))}
            </select>
            <select
              value={payrollForm.year}
              onChange={(e) => setPayrollForm({ ...payrollForm, year: parseInt(e.target.value) })}
              className="border rounded-lg px-3 py-1.5 text-xs bg-white font-bold outline-none"
            >
              {payrollYears.map(y => (
                <option key={y} value={y}>سنة {y}</option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto border rounded-xl">
            <table className="w-full text-right text-sm">
              <thead className="bg-slate-50 text-slate-700 font-bold border-b text-xs">
                <tr>
                  <th className="py-3 px-4">الموظف</th>
                  <th className="py-3 px-4">المسمى الوظيفي</th>
                  <th className="py-3 px-4 text-center">وقت الحضور الفعلي</th>
                  <th className="py-3 px-4 text-left">أجر الساعات</th>
                  <th className="py-3 px-4 text-left">المكافآت والإضافات</th>
                  <th className="py-3 px-4 text-left">العمولات المكتسبة</th>
                  <th className="py-3 px-4 text-left">الخصومات</th>
                  <th className="py-3 px-4 text-left">قسط السلفة</th>
                  <th className="py-3 px-4 text-left font-bold text-slate-900">صافي المستحق</th>
                  <th className="py-3 px-4 text-center">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payrolls.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="text-center py-8 text-slate-400">
                      لا يوجد مسير معتمد لهذا الشهر، اضغط "توليد مسير الرواتب" بالأعلى لحساب الاستحقاقات.
                    </td>
                  </tr>
                ) : (
                  payrolls.map(pay => (
                    <tr key={pay.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-bold text-slate-900">{pay.employee?.name}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">{getJobTitleName(pay.employee?.job)}</td>
                      <td className="py-3 px-4 text-center font-mono text-xs">{formatWorkDuration(pay.attendedMinutes)}</td>
                      <td className="py-3 px-4 text-left font-mono">{pay.basicSalary.toLocaleString()} ج.م</td>
                      <td className="py-3 px-4 text-left font-mono text-slate-600">{(pay.allowances || 0).toLocaleString()} ج.م</td>
                      <td className="py-3 px-4 text-left font-mono font-bold text-emerald-600">{(pay.commissions || 0).toLocaleString()} ج.م</td>
                      <td className="py-3 px-4 text-left font-mono text-rose-600">{(pay.deductions || 0).toLocaleString()} ج.م</td>
                      <td className="py-3 px-4 text-left font-mono text-amber-700">{(pay.advances || 0).toLocaleString()} ج.م</td>
                      <td className="py-3 px-4 text-left font-mono font-black text-blue-700 text-base">{pay.netSalary.toLocaleString()} ج.م</td>
                      <td className="py-3 px-4 text-center">
                        <div className="flex flex-col items-center gap-2">
                          <span className={`text-xs px-2.5 py-1 rounded-full font-bold ${
                            pay.status === 'PAID'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-blue-100 text-blue-800'
                          }`}>
                            {pay.status === 'PAID' ? 'تم الصرف' : 'معتمد للمراجعة'}
                          </span>
                          {pay.status !== 'PAID' && canPayPayroll && Number(pay.netSalary) > 0 && (
                            <button
                              type="button"
                              onClick={() => openPayrollPayment(pay)}
                              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                            >
                              صرف المسير
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'advances' && canManagePayroll && (
        <div className="bg-white rounded-b-2xl border border-slate-200 border-t-0 p-6 space-y-5">
          <div className="rounded-xl border border-amber-100 bg-amber-50 p-4 text-sm leading-6 text-amber-900">
            تُصرف السلفة من الخزينة أو البنك وتُسجل على حساب سلف الموظفين. يخصم المسير قسطًا شهريًا تلقائيًا دون تجاوز صافي الراتب؛ ويُرحّل أي جزء لم يسمح به الراتب للشهر التالي.
          </div>
          <section className="space-y-3 rounded-xl border p-4">
            <h3 className="font-bold text-slate-800">صرف سلفة جديدة</h3>
            {!canManageCashbox && !canManageBanks ? (
              <p className="text-sm text-amber-800">لديك صلاحية عرض الرواتب، لكن يلزم منح صلاحية إدارة الخزينة أو البنوك لصرف السلف واستلام السداد.</p>
            ) : (
              <form onSubmit={handleSaveAdvance} className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                <label className="text-xs font-semibold text-slate-600">
                  الموظف
                  <select required value={advanceForm.employeeId} onChange={(event) => setAdvanceForm({ ...advanceForm, employeeId: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm">
                    <option value="">اختر الموظف</option>
                    {payrollEmployees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  إجمالي السلفة (ج.م)
                  <input required type="number" min="0.01" step="0.01" value={advanceForm.amount} onChange={(event) => setAdvanceForm({ ...advanceForm, amount: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  طريقة الصرف
                  <select
                    value={advanceForm.paymentMethod}
                    onChange={(event) => setAdvanceForm({ ...advanceForm, paymentMethod: event.target.value as 'CASH' | 'BANK', cashboxId: '', bankId: '' })}
                    className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                  >
                    {canManageCashbox && <option value="CASH">الخزينة</option>}
                    {canManageBanks && <option value="BANK">البنك</option>}
                  </select>
                </label>
                {advanceForm.paymentMethod === 'CASH' ? (
                  <label className="text-xs font-semibold text-slate-600">
                    الخزينة
                    <select required value={advanceForm.cashboxId} onChange={(event) => setAdvanceForm({ ...advanceForm, cashboxId: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm">
                      <option value="">اختر خزينة نشطة</option>
                      {cashboxes.filter((cashbox) => cashbox.active).map((cashbox) => <option key={cashbox.id} value={cashbox.id}>{cashbox.name} — الرصيد {Number(cashbox.balance).toLocaleString()} ج.م</option>)}
                    </select>
                  </label>
                ) : (
                  <label className="text-xs font-semibold text-slate-600">
                    الحساب البنكي
                    <select required value={advanceForm.bankId} onChange={(event) => setAdvanceForm({ ...advanceForm, bankId: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm">
                      <option value="">اختر حسابًا بنكيًا نشطًا</option>
                      {banks.filter((bank) => bank.active).map((bank) => <option key={bank.id} value={bank.id}>{bank.bankName} — الرصيد {Number(bank.currentBalance).toLocaleString()} ج.م</option>)}
                    </select>
                  </label>
                )}
                <label className="text-xs font-semibold text-slate-600 xl:col-span-2">
                  ملاحظات
                  <input maxLength={300} value={advanceForm.notes} onChange={(event) => setAdvanceForm({ ...advanceForm, notes: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
                </label>
                <div className="flex items-end">
                  <button type="submit" disabled={savingAdvance || payrollEmployees.length === 0} className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">
                    <Plus className="h-4 w-4" />{savingAdvance ? 'جارٍ الصرف...' : 'صرف وتسجيل السلفة'}
                  </button>
                </div>
              </form>
            )}
          </section>

          {selectedRepaymentAdvanceId && (
            <form onSubmit={handleSaveAdvanceRepayment} className="grid gap-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 md:grid-cols-2 xl:grid-cols-5">
              <div className="self-center text-sm font-bold text-slate-800">
                سداد يدوي - الرصيد {Number(employeeAdvances.find((advance) => advance.id === selectedRepaymentAdvanceId)?.remainingAmount || 0).toLocaleString()} ج.م
              </div>
              <label className="text-xs font-semibold text-slate-600">
                المبلغ
                <input required type="number" min="0.01" step="0.01" value={repaymentForm.amount} onChange={(event) => setRepaymentForm({ ...repaymentForm, amount: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-sm" />
              </label>
              <label className="text-xs font-semibold text-slate-600">
                التحصيل عبر
                <select value={repaymentForm.paymentMethod} onChange={(event) => setRepaymentForm({ ...repaymentForm, paymentMethod: event.target.value as 'CASH' | 'BANK', cashboxId: '', bankId: '' })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm">
                  {canManageCashbox && <option value="CASH">الخزينة</option>}
                  {canManageBanks && <option value="BANK">البنك</option>}
                </select>
              </label>
              {repaymentForm.paymentMethod === 'CASH' ? (
                <label className="text-xs font-semibold text-slate-600">
                  الخزينة
                  <select required value={repaymentForm.cashboxId} onChange={(event) => setRepaymentForm({ ...repaymentForm, cashboxId: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm">
                    <option value="">اختر خزينة</option>
                    {cashboxes.filter((cashbox) => cashbox.active).map((cashbox) => <option key={cashbox.id} value={cashbox.id}>{cashbox.name}</option>)}
                  </select>
                </label>
              ) : (
                <label className="text-xs font-semibold text-slate-600">
                  الحساب البنكي
                  <select required value={repaymentForm.bankId} onChange={(event) => setRepaymentForm({ ...repaymentForm, bankId: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm">
                    <option value="">اختر حسابًا بنكيًا</option>
                    {banks.filter((bank) => bank.active).map((bank) => <option key={bank.id} value={bank.id}>{bank.bankName}</option>)}
                  </select>
                </label>
              )}
              <div className="flex items-end gap-2">
                <button type="submit" disabled={savingRepayment} className="rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{savingRepayment ? 'جارٍ التسجيل...' : 'تسجيل السداد'}</button>
                <button type="button" onClick={() => setSelectedRepaymentAdvanceId('')} className="rounded-lg border px-3 py-2.5 text-sm font-semibold">إلغاء</button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-right text-sm">
              <thead className="border-b bg-slate-50 text-xs text-slate-600">
                <tr>
                  <th className="px-3 py-3">الموظف</th><th className="px-3 py-3">تاريخ الصرف</th>
                  <th className="px-3 py-3 text-left">أصل السلفة</th><th className="px-3 py-3 text-left">القسط الشهري</th>
                  <th className="px-3 py-3 text-left">المتبقي</th><th className="px-3 py-3 text-center">الحالة</th>
                  <th className="px-3 py-3 text-center">الإجراء / السجل</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {employeeAdvances.length === 0 ? (
                  <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-400">لا توجد سلف مسجلة</td></tr>
                ) : employeeAdvances.map((advance) => (
                  <tr key={advance.id} className="align-top">
                    <td className="px-3 py-3 font-semibold">{advance.employee.name}</td>
                    <td className="px-3 py-3 text-xs">{new Date(advance.createdAt).toLocaleDateString('ar-EG')}</td>
                    <td className="px-3 py-3 text-left font-mono">{Number(advance.totalAmount).toLocaleString()} ج.م</td>
                    <td className="px-3 py-3 text-left font-mono">{Number(advance.installmentAmount).toLocaleString()} ج.م</td>
                    <td className="px-3 py-3 text-left font-mono font-bold">{Number(advance.remainingAmount).toLocaleString()} ج.م</td>
                    <td className="px-3 py-3 text-center">{advance.status === 'SETTLED' ? 'مسددة' : 'نشطة'}</td>
                    <td className="px-3 py-3 text-center">
                      {advance.status === 'ACTIVE' && (canManageCashbox || canManageBanks) && (
                        <button type="button" onClick={() => {
                          setSelectedRepaymentAdvanceId(advance.id);
                          setRepaymentForm({ amount: '', paymentMethod: canManageCashbox ? 'CASH' : 'BANK', cashboxId: '', bankId: '', notes: '' });
                        }} className="rounded-md bg-emerald-50 px-2 py-1 text-xs font-bold text-emerald-700">سداد يدوي</button>
                      )}
                      <details className="mt-2 text-xs">
                        <summary className="cursor-pointer text-blue-700">حركات السداد ({advance.repayments.length})</summary>
                        <div className="mt-1 space-y-1 text-right text-slate-600">
                          {advance.repayments.map((repayment: any) => (
                            <div key={repayment.id}>{Number(repayment.amount).toLocaleString()} ج.م — {repayment.method === 'PAYROLL' ? `مسير ${repayment.payroll?.month}/${repayment.payroll?.year}` : 'سداد يدوي'} — {new Date(repayment.createdAt).toLocaleDateString('ar-EG')}</div>
                          ))}
                        </div>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'custody' && canManageEmployees && (
        <div className="bg-white rounded-b-2xl border border-slate-200 border-t-0 p-6 space-y-5">
          <div className="rounded-xl border border-indigo-100 bg-indigo-50 p-4 text-sm leading-6 text-indigo-900">
            يسجل النظام الأدوات والأصول المسلّمة لكل موظف، وحالتها عند التسليم، والإرجاع الكلي أو الجزئي مع سجل زمني لكل حركة. لا يحذف سجل العهدة بعد إغلاقه.
          </div>
          <section className="space-y-3 rounded-xl border p-4">
            <h3 className="font-bold text-slate-800">تسليم عهدة جديدة</h3>
            <form onSubmit={handleIssueCustody} className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              <label className="text-xs font-semibold text-slate-600">
                الموظف
                <select required value={custodyForm.employeeId} onChange={(event) => setCustodyForm({ ...custodyForm, employeeId: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm">
                  <option value="">اختر الموظف</option>
                  {employees.filter((employee) => employee.active).map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-600">
                اسم الأداة / الأصل
                <input required maxLength={150} value={custodyForm.itemName} onChange={(event) => setCustodyForm({ ...custodyForm, itemName: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
              </label>
              <label className="text-xs font-semibold text-slate-600">
                الرقم التسلسلي (اختياري)
                <input maxLength={100} value={custodyForm.serialNumber} onChange={(event) => setCustodyForm({ ...custodyForm, serialNumber: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
              </label>
              <label className="text-xs font-semibold text-slate-600">
                الكمية
                <input required type="number" min="1" step="1" value={custodyForm.quantity} onChange={(event) => setCustodyForm({ ...custodyForm, quantity: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-sm" />
              </label>
              <label className="text-xs font-semibold text-slate-600">
                الحالة عند التسليم
                <input required maxLength={200} value={custodyForm.condition} onChange={(event) => setCustodyForm({ ...custodyForm, condition: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
              </label>
              <label className="text-xs font-semibold text-slate-600 xl:col-span-2">
                ملاحظات
                <input maxLength={300} value={custodyForm.notes} onChange={(event) => setCustodyForm({ ...custodyForm, notes: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
              </label>
              <div className="flex items-end">
                <button type="submit" disabled={savingCustody || employees.filter((employee) => employee.active).length === 0} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">
                  <Plus className="h-4 w-4" />{savingCustody ? 'جارٍ التسجيل...' : 'تسليم وتسجيل العهدة'}
                </button>
              </div>
            </form>
          </section>

          {selectedReturnCustodyId && (
            <form onSubmit={handleReturnCustody} className="grid gap-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 md:grid-cols-2 xl:grid-cols-4">
              <div className="self-center text-sm font-bold">تسجيل إرجاع العهدة</div>
              <label className="text-xs font-semibold text-slate-600">
                كمية الإرجاع
                <input required type="number" min="1" step="1" value={custodyReturnForm.quantity} onChange={(event) => setCustodyReturnForm({ ...custodyReturnForm, quantity: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-sm" />
              </label>
              <label className="text-xs font-semibold text-slate-600">
                الحالة عند الإرجاع
                <input maxLength={200} value={custodyReturnForm.condition} onChange={(event) => setCustodyReturnForm({ ...custodyReturnForm, condition: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
              </label>
              <div className="flex items-end gap-2">
                <button type="submit" disabled={savingCustody} className="rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{savingCustody ? 'جارٍ التسجيل...' : 'تأكيد الإرجاع'}</button>
                <button type="button" onClick={() => setSelectedReturnCustodyId('')} className="rounded-lg border px-3 py-2.5 text-sm font-semibold">إلغاء</button>
              </div>
              <label className="text-xs font-semibold text-slate-600 md:col-span-2 xl:col-span-4">
                ملاحظات الإرجاع
                <input maxLength={300} value={custodyReturnForm.notes} onChange={(event) => setCustodyReturnForm({ ...custodyReturnForm, notes: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
              </label>
            </form>
          )}

          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-right text-sm">
              <thead className="border-b bg-slate-50 text-xs text-slate-600">
                <tr>
                  <th className="px-3 py-3">الموظف</th><th className="px-3 py-3">الأداة / الرقم التسلسلي</th>
                  <th className="px-3 py-3 text-center">المسلّم</th><th className="px-3 py-3 text-center">المتبقي</th>
                  <th className="px-3 py-3">الحالة</th><th className="px-3 py-3 text-center">الإجراء / الحركات</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {custodyRecords.length === 0 ? (
                  <tr><td colSpan={6} className="px-3 py-8 text-center text-slate-400">لا توجد عهد أدوات مسجلة</td></tr>
                ) : custodyRecords.map((record) => (
                  <tr key={record.id} className="align-top">
                    <td className="px-3 py-3 font-semibold">{record.employee.name}</td>
                    <td className="px-3 py-3">{record.itemName}<div className="text-xs text-slate-500">{record.serialNumber || 'بدون رقم تسلسلي'} — {record.conditionAtIssue}</div></td>
                    <td className="px-3 py-3 text-center font-mono">{record.quantity}</td>
                    <td className="px-3 py-3 text-center font-mono font-bold">{record.quantity - record.returnedQuantity}</td>
                    <td className="px-3 py-3">{record.status === 'RETURNED' ? 'مغلقة / مُعادة' : 'بعهدة الموظف'}</td>
                    <td className="px-3 py-3 text-center">
                      {record.status === 'OPEN' && (
                        <button type="button" onClick={() => {
                          setSelectedReturnCustodyId(record.id);
                          setCustodyReturnForm({ quantity: String(record.quantity - record.returnedQuantity), condition: '', notes: '' });
                        }} className="rounded-md bg-emerald-50 px-2 py-1 text-xs font-bold text-emerald-700">تسجيل إرجاع</button>
                      )}
                      <details className="mt-2 text-xs">
                        <summary className="cursor-pointer text-blue-700">سجل الحركات ({record.movements.length})</summary>
                        <div className="mt-1 space-y-1 text-right text-slate-600">
                          {record.movements.map((movement: any) => (
                            <div key={movement.id}>{movement.type === 'ISSUE' ? 'تسليم' : 'إرجاع'} {movement.quantity} — {movement.condition || '-'} — {new Date(movement.createdAt).toLocaleDateString('ar-EG')}</div>
                          ))}
                        </div>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Employee Modal */}
      {isEmployeeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
              <Users className="w-5 h-5 text-blue-600" />
              {editingEmployeeId ? 'تعديل بيانات الموظف' : 'إضافة موظف / فني جديد'}
            </h3>
            <form onSubmit={handleSaveEmployee} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">الاسم الكامل:</label>
                  <input
                    type="text"
                    required
                    value={employeeForm.name}
                    onChange={(e) => setEmployeeForm({ ...employeeForm, name: e.target.value })}
                    placeholder="اسم الموظف..."
                    className="w-full border rounded-xl px-3 py-2 text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">رقم الهوية / الإقامة:</label>
                  <input
                    type="text"
                    required
                    value={employeeForm.nationalId}
                    onChange={(e) => setEmployeeForm({ ...employeeForm, nationalId: e.target.value })}
                    placeholder="10 أو 2XXXXXXXXX"
                    className="w-full border rounded-xl px-3 py-2 text-sm outline-none font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">المسمى الوظيفي:</label>
                  <select
                    required
                    value={employeeForm.jobId}
                    onChange={(e) => setEmployeeForm({ ...employeeForm, jobId: e.target.value })}
                    className="w-full border rounded-xl px-3 py-2 text-sm bg-white outline-none"
                  >
                    <option value="">اختر الوظيفة</option>
                    {jobs.map(j => (
                      <option key={j.id} value={j.id}>{getJobTitleName(j)}</option>
                    ))}
                  </select>
                  {!editingEmployeeId && (
                    <div className="mt-2">
                      {!isAddingJobTitle ? (
                        <button
                          type="button"
                          onClick={() => setIsAddingJobTitle(true)}
                          className="text-xs font-semibold text-blue-700 hover:text-blue-800"
                        >
                          + إضافة مسمى وظيفي جديد
                        </button>
                      ) : (
                        <div className="space-y-2">
                          <input
                            type="text"
                            maxLength={100}
                            autoFocus
                            value={newJobTitle}
                            onChange={(e) => setNewJobTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleCreateJobTitle();
                              }
                            }}
                            placeholder="اكتب المسمى الوظيفي"
                            className="w-full border rounded-xl px-3 py-2 text-sm outline-none"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={savingJobTitle || !newJobTitle.trim()}
                              onClick={() => void handleCreateJobTitle()}
                              className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {savingJobTitle ? 'جارٍ الإضافة...' : 'حفظ المسمى'}
                            </button>
                            <button
                              type="button"
                              disabled={savingJobTitle}
                              onClick={() => {
                                setIsAddingJobTitle(false);
                                setNewJobTitle('');
                              }}
                              className="rounded-lg border px-3 py-1.5 text-xs font-semibold text-slate-600 disabled:opacity-50"
                            >
                              إلغاء
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">الفرع المخصص:</label>
                  <select
                    required
                    value={employeeForm.branchId}
                    onChange={(e) => setEmployeeForm({ ...employeeForm, branchId: e.target.value })}
                    className="w-full border rounded-xl px-3 py-2 text-sm bg-white outline-none"
                  >
                    <option value="">اختر الفرع</option>
                    {branches.map(b => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">رقم الجوال:</label>
                  <input
                    type="text"
                    required
                    value={employeeForm.phone}
                    onChange={(e) => setEmployeeForm({ ...employeeForm, phone: e.target.value })}
                    placeholder="05XXXXXXXX"
                    className="w-full border rounded-xl px-3 py-2 text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">البريد الإلكتروني:</label>
                  <input
                    type="email"
                    value={employeeForm.email}
                    onChange={(e) => setEmployeeForm({ ...employeeForm, email: e.target.value })}
                    placeholder="name@example.com"
                    className="w-full border rounded-xl px-3 py-2 text-sm outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">الراتب الشهري الأساسي (قابل للتعديل) (ج.م):</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={employeeForm.salary}
                    onChange={(e) => setEmployeeForm({ ...employeeForm, salary: e.target.value })}
                    placeholder="0.00"
                    className="w-full border rounded-xl px-3 py-2 text-sm outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">نسبة العمولة على شغل اليد (%):</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={employeeForm.commissionRate}
                    onChange={(e) => setEmployeeForm({ ...employeeForm, commissionRate: e.target.value })}
                    placeholder="0"
                    className="w-full border rounded-xl px-3 py-2 text-sm outline-none font-mono"
                  />
                </div>
              </div>

              {editingEmployeeId && (
                <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={employeeForm.active}
                    onChange={(e) => setEmployeeForm({ ...employeeForm, active: e.target.checked })}
                  />
                  الموظف على رأس العمل
                </label>
              )}

              <div className="flex justify-end gap-2 pt-4 border-t">
                <button
                  type="button"
                  onClick={() => {
                    setIsEmployeeModalOpen(false);
                    setEditingEmployeeId(null);
                  }}
                  className="px-4 py-2 border rounded-xl text-sm font-semibold hover:bg-slate-100"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-bold shadow-md"
                >
                  {editingEmployeeId ? 'حفظ التعديلات' : 'حفظ وتعيين الموظف'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isCheckOutPickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="mb-2 flex items-center gap-2 text-lg font-bold text-slate-900">
              <LogOut className="h-5 w-5 text-rose-600" />
              اختر الموظف لتسجيل الانصراف
            </h3>
            <p className="mb-4 text-xs text-slate-500">تظهر هنا الورديات المفتوحة فقط.</p>
            <div className="max-h-72 space-y-2 overflow-y-auto">
              {attendances.filter((attendance) => attendance.checkIn && !attendance.checkOut).map((attendance) => (
                <button
                  key={attendance.id}
                  type="button"
                  onClick={() => beginCheckOut(attendance.id)}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-right hover:border-rose-300 hover:bg-rose-50"
                >
                  <span>
                    <span className="block font-bold text-slate-800">{attendance.employee?.name}</span>
                    <span className="mt-1 block text-xs text-slate-500">
                      الحضور {new Date(attendance.checkIn).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </span>
                  <span className="text-sm font-bold text-rose-700">تسجيل الانصراف</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setIsCheckOutPickerOpen(false)}
              className="mt-4 w-full rounded-xl border px-4 py-2 text-sm font-semibold hover:bg-slate-50"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}

      {/* Check In Modal */}
      {isCheckInModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 border border-slate-200">
            <h3 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
              {pendingCheckOutId
                ? <LogOut className="w-5 h-5 text-rose-600" />
                : <Clock className="w-5 h-5 text-emerald-600" />}
              {pendingCheckOutId ? 'تسجيل انصراف الموظف' : 'تسجيل حضور موظف اليوم'}
            </h3>
            <form
              onSubmit={pendingCheckOutId
                ? (event) => {
                  event.preventDefault();
                  void handleCheckOut(pendingCheckOutId);
                }
                : handleCheckIn}
              className="space-y-4"
            >
              {pendingCheckOutId ? (
                <div className="rounded-xl border border-rose-100 bg-rose-50 p-3 text-sm">
                  <div className="font-bold text-slate-800">
                    {attendances.find((attendance) => attendance.id === pendingCheckOutId)?.employee?.name || 'الموظف'}
                  </div>
                  <div className="mt-1 text-xs text-slate-600">التقط صورة الوجه لتسجيل الانصراف وحساب ساعات العمل.</div>
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">اختر الموظف:</label>
                    <select
                      required
                      value={checkInForm.employeeId}
                      onChange={(e) => setCheckInForm({ ...checkInForm, employeeId: e.target.value })}
                      className="w-full border rounded-xl px-3 py-2 text-sm bg-white outline-none"
                    >
                      <option value="">اختر من القائمة</option>
                      {employees.filter((employee) => employee.active).map(e => (
                        <option key={e.id} value={e.id}>{e.name} - ({getJobTitleName(e.job)})</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">ملاحظات (اختياري):</label>
                    <input
                      type="text"
                      value={checkInForm.notes}
                      onChange={(e) => setCheckInForm({ ...checkInForm, notes: e.target.value })}
                      placeholder="ملاحظات الحضور..."
                      className="w-full border rounded-xl px-3 py-2 text-sm outline-none"
                    />
                  </div>
                </>
              )}

              <div className="rounded-xl border border-slate-200 p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">
                    صورة الوجه {pendingCheckOutId ? 'لإنهاء الوردية (مطلوبة)' : 'لبدء الوردية (اختياري)'}
                  </span>
                  <button type="button" onClick={openCamera} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white">
                    <Camera className="h-4 w-4" /> فتح الكاميرا
                  </button>
                </div>
                {cameraOpen && (
                  <div className="space-y-2">
                    <video ref={videoRef} muted playsInline className="aspect-video w-full rounded-xl bg-slate-900 object-cover" />
                    {cameraError && <p className="text-xs font-bold text-rose-600">{cameraError}</p>}
                    <button type="button" onClick={captureFace} className="w-full rounded-xl bg-brand-600 py-2 text-xs font-bold text-white">التقاط صورة الوجه</button>
                  </div>
                )}
                {capturedFace && (
                  <div className="flex items-center gap-3">
                    <img src={capturedFace} alt={pendingCheckOutId ? 'صورة انصراف الوردية' : 'صورة حضور الوردية'} className="h-16 w-16 rounded-xl object-cover" />
                    <span className="text-xs font-bold text-emerald-700">تم الالتقاط وجاهز للتسجيل</span>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t">
                <button
                  type="button"
                  onClick={() => {
                    setIsCheckInModalOpen(false);
                    setCameraOpen(false);
                    setCapturedFace('');
                    setPendingCheckOutId('');
                    stopCamera();
                  }}
                  className="px-4 py-2 border rounded-xl text-sm font-semibold hover:bg-slate-100"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className={`px-5 py-2 ${pendingCheckOutId ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'} text-white rounded-xl text-sm font-bold shadow-md`}
                >
                  {pendingCheckOutId ? 'تسجيل الانصراف' : 'تأكيد الحضور'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Generate Payroll Modal */}
      {isGeneratePayrollModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 border border-slate-200">
            <h3 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-blue-600" />
              توليد مسير رواتب وعمولات الشهر
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              يحتسب النظام أجر الساعات الفعلية وفق الراتب الشهري وساعات العمل المعيارية، ويضيف العمولات المعلقة دون بدل تجريبي.
            </p>
            <form onSubmit={handleGeneratePayroll} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">الشهر:</label>
                  <select
                    value={payrollForm.month}
                    onChange={(e) => setPayrollForm({ ...payrollForm, month: parseInt(e.target.value) })}
                    className="w-full border rounded-xl px-3 py-2 text-sm bg-white outline-none"
                  >
                    {[1,2,3,4,5,6,7,8,9,10,11,12].map(m => (
                      <option key={m} value={m}>شهر {m}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">السنة:</label>
                  <select
                    value={payrollForm.year}
                    onChange={(e) => setPayrollForm({ ...payrollForm, year: parseInt(e.target.value) })}
                    className="w-full border rounded-xl px-3 py-2 text-sm bg-white outline-none"
                  >
                    {payrollYears.map(y => (
                      <option key={y} value={y}>سنة {y}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t">
                <button
                  type="button"
                  onClick={() => setIsGeneratePayrollModalOpen(false)}
                  className="px-4 py-2 border rounded-xl text-sm font-semibold hover:bg-slate-100"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-bold shadow-md"
                >
                  بدء التوليد التلقائي
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {payrollBeingPaid && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="mb-2 flex items-center gap-2 text-lg font-bold text-slate-900">
              <DollarSign className="h-5 w-5 text-emerald-600" />
              صرف مسير الراتب
            </h3>
            <p className="mb-4 text-sm text-slate-600">
              سيتم صرف كامل صافي راتب {payrollBeingPaid.employee?.name} بمبلغ{' '}
              <strong className="font-mono text-slate-900">
                {Number(payrollBeingPaid.netSalary).toLocaleString()} ج.م
              </strong>
              {' '}وتسجيل حركة مالية وقيد محاسبي.
            </p>
            <form onSubmit={handlePayPayroll} className="space-y-4">
              <label className="block text-xs font-semibold text-slate-600">
                طريقة الصرف
                <select
                  required
                  value={payrollPaymentMethod}
                  onChange={(event) => {
                    const method = event.target.value as 'CASH' | 'BANK';
                    const accounts = method === 'CASH' ? cashboxes : banks;
                    setPayrollPaymentMethod(method);
                    setPayrollPaymentAccountId(accounts.find((account) => account.active)?.id || '');
                  }}
                  className="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                >
                  {canManageCashbox && <option value="CASH">الخزينة</option>}
                  {canManageBanks && <option value="BANK">حساب بنكي</option>}
                </select>
              </label>
              <label className="block text-xs font-semibold text-slate-600">
                {payrollPaymentMethod === 'CASH' ? 'الخزينة' : 'الحساب البنكي'}
                <select
                  required
                  value={payrollPaymentAccountId}
                  onChange={(event) => setPayrollPaymentAccountId(event.target.value)}
                  className="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                >
                  <option value="">اختر {payrollPaymentMethod === 'CASH' ? 'خزينة' : 'حسابًا بنكيًا'}</option>
                  {payrollPaymentAccounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {payrollPaymentMethod === 'CASH' ? account.name : account.bankName}
                      {' — الرصيد '}
                      {Number(payrollPaymentMethod === 'CASH' ? account.balance : account.currentBalance).toLocaleString()} ج.م
                    </option>
                  ))}
                </select>
                {payrollPaymentAccounts.length === 0 && (
                  <span className="mt-1 block text-amber-700">لا يوجد حساب نشط متاح بهذه الطريقة.</span>
                )}
              </label>
              <div className="flex justify-end gap-2 border-t pt-4">
                <button
                  type="button"
                  onClick={() => setPayrollBeingPaid(null)}
                  disabled={payingPayroll}
                  className="rounded-xl border px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={payingPayroll || !payrollPaymentAccountId}
                  className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-bold text-white shadow hover:bg-emerald-700 disabled:opacity-50"
                >
                  {payingPayroll ? 'جارٍ الصرف...' : 'تأكيد الصرف'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
