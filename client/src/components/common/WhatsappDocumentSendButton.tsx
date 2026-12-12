import React, { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { api } from '../../services/api';
import { useToast } from '../../context/ToastContext';

type DocumentType =
  | 'salesInvoice'
  | 'quotation'
  | 'repairOrder'
  | 'purchaseRequest'
  | 'purchaseInvoice'
  | 'purchaseReturn';

type Props = {
  type: DocumentType;
  documentId: string;
  title: string;
};

export const WhatsappDocumentSendButton: React.FC<Props> = ({ type, documentId, title }) => {
  const { success, error } = useToast();
  const [format, setFormat] = useState<'PDF' | 'PNG' | 'JPEG'>('PDF');
  const [sending, setSending] = useState(false);

  const send = async () => {
    setSending(true);
    try {
      await api.sendWhatsappDocument(type, documentId, format);
      success('تمت إضافة المستند إلى قائمة إرسال WhatsApp');
    } catch (sendError: any) {
      error(sendError.message || 'تعذر إرسال المستند عبر WhatsApp');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="inline-flex items-center gap-1.5">
      <select
        aria-label={`صيغة ${title}`}
        value={format}
        onChange={(event) => setFormat(event.target.value as typeof format)}
        className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
      >
        <option value="PDF">PDF</option>
        <option value="PNG">PNG</option>
        <option value="JPEG">JPG</option>
      </select>
      <button
        type="button"
        onClick={() => void send()}
        disabled={sending}
        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
        title={`إرسال ${title} عبر WhatsApp`}
      >
        <MessageCircle className="h-4 w-4" />
        {sending ? 'جارٍ الإرسال...' : 'WhatsApp'}
      </button>
    </div>
  );
};
