// shared by the inbox and the conversation page
export const CHANNEL_LABELS: Record<string, string> = { web: 'الموقع', whatsapp: 'واتساب', assistant: 'مساعد المدير' };
export const CHAT_STATUS: Record<string, { label: string; cls: string }> = {
  needs_human: { label: 'بانتظارك', cls: 'bg-red-50 text-red-700' },
  open: { label: 'مفتوحة', cls: 'bg-green-50 text-green-700' },
  closed: { label: 'مغلقة', cls: 'bg-gray-100 text-gray-500' },
};
