export type NotificationOptions = {
  userActivity: boolean;
  sales: boolean;
  profits: boolean;
  invoices: boolean;
  shortages: boolean;
  updates: boolean;
  shiftSummary: boolean;
};

export type WhatsappDocumentType =
  | 'salesInvoice'
  | 'quotation'
  | 'repairOrder'
  | 'purchaseRequest'
  | 'purchaseInvoice'
  | 'purchaseReturn';

export type WhatsappDocumentFormat = 'PDF' | 'PNG' | 'JPEG';

export type WhatsappDocumentSettings = Record<WhatsappDocumentType, {
  enabled: boolean;
  format: WhatsappDocumentFormat;
}>;

export type WhatsappDocumentDeliveryRecord = {
  id: string;
  documentType: WhatsappDocumentType;
  documentId: string;
  recipient: string;
  format: WhatsappDocumentFormat;
  status: 'PENDING' | 'SENDING' | 'SENT' | 'FAILED';
  attemptCount: number;
  lastError: string | null;
  sentAt: string | null;
  createdAt: string;
};

export type NotificationIntegrationStatus = {
  whatsapp: NotificationQrStatus;
  telegram: NotificationTelegramQrStatus;
  options: NotificationOptions;
  documents: WhatsappDocumentSettings;
  shiftEndTime: string;
  timeZone: string;
};

export type NotificationIntegrationInput = {
  whatsappPhone: string;
  options: NotificationOptions;
  documents: WhatsappDocumentSettings;
  shiftEndTime: string;
  timeZone: 'Africa/Cairo';
};

export type NotificationConnectionInput = {
  phoneNumber?: string;
};

export type NotificationConnectionTest = { success: boolean; account?: string };

export type NotificationQrStatus = {
  connected: boolean;
  connecting: boolean;
  phoneNumber: string;
  recipientPhone: string;
  qrCode: string | null;
  error: string | null;
};

export type NotificationTelegramQrStatus = {
  connected: boolean;
  connecting: boolean;
  account: string;
  qrCode: string | null;
  passwordRequired: boolean;
  passwordHint: string;
  error: string | null;
  configured: boolean;
  setupHint: string;
};
