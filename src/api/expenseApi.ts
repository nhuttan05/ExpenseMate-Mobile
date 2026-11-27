import { apiClient } from './client';
import { JarCode, Transaction } from '../types';

const inferJarCodeFromCategory = (categoryId?: string | null): JarCode | undefined => {
  switch (categoryId) {
    case 'cat_food':
    case 'cat_utilities':
    case 'cat_bills':
    case 'cat_transport':
    case 'cat_health':
      return 'NEC';
    case 'cat_cafe':
    case 'cat_shopping':
    case 'cat_entertainment':
      return 'PLAY';
    case 'cat_education':
      return 'EDU';
    case 'cat_investment':
      return 'FFA';
    case 'cat_give':
      return 'GIVE';
    default:
      return undefined;
  }
};

export interface ExchangeRateResponse {
  base: string;
  rates: Record<string, number>;
  date: string;
}

export interface FinancialTip {
  id: string;
  title: string;
  content: string;
  category: string;
}

/**
 * Fetch latest exchange rates via Axios (with fallback for offline/real device)
 */
export const getExchangeRates = async (): Promise<Record<string, number>> => {
  try {
    // Attempting real public rates (base USD -> normalize to VND per 1 unit)
    const response = await apiClient.get<ExchangeRateResponse>('https://open.er-api.com/v6/latest/USD');
    const raw = response.data?.rates;
    if (raw && raw.VND) {
      const vndPerUsd = raw.VND;
      return {
        USD: Math.round(vndPerUsd),
        EUR: raw.EUR ? Math.round(vndPerUsd / raw.EUR) : 27100,
        JPY: raw.JPY ? Math.round(vndPerUsd / raw.JPY) : 165,
        VND: 1,
      };
    }
  } catch {
    console.log('[API] Using local fallback exchange rates');
  }

  // Reliable fallback values (VND per 1 unit)
  return {
    USD: 25450,
    EUR: 27100,
    JPY: 165,
    VND: 1,
  };
};

export const fetchRemoteTransactions = async (): Promise<Transaction[]> => {
  const response = await apiClient.get<{ data: any[] }>('/transactions?limit=100');
  const rows = response.data?.data || [];
  return rows.map((row) => ({
    id: row.clientId || row.id,
    title: row.title,
    amount: Number(row.amount),
    type: row.type,
    category: row.category || {
      id: row.categoryId || 'cat_other',
      name: row.type === 'INCOME' ? 'Thu nhập' : 'Khác',
      icon: 'receipt-long',
      color: '#64748B',
      backgroundColor: '#F1F5F9',
      type: row.type === 'INCOME' ? 'INCOME' : 'EXPENSE',
    },
    date: typeof row.date === 'string' ? row.date.slice(0, 10) : new Date().toISOString().slice(0, 10),
    formattedTime: row.formattedTime || (typeof row.date === 'string' ? row.date.slice(0, 10) : undefined),
    paymentMethod: row.paymentMethod || 'Tiền mặt',
    walletId: row.walletId || undefined,
    targetWalletId: row.targetWalletId || undefined,
    note: row.note || undefined,
    attachments: Array.isArray(row.attachments) ? row.attachments : undefined,
    jarCode: row.jarCode || inferJarCodeFromCategory(row.categoryId || row.category?.id),
  }));
};

/**
 * Sync local transactions with cloud server via Axios
 */
export const syncTransactions = async (transactions: Transaction[]): Promise<{ success: boolean; count: number }> => {
  const response = await apiClient.post<{ success: boolean; count: number }>('/sync/transactions', { transactions });
  return response.data;
};

/**
 * Fetch daily AI financial tips via Axios
 */
export const getDailyTips = async (): Promise<FinancialTip[]> => {
  return [
    {
      id: 'tip_1',
      title: 'Quy tắc 50/30/20',
      content: '50% cho nhu cầu thiết yếu, 30% cho sở thích linh hoạt và 20% cho quỹ tiết kiệm / đầu tư.',
      category: 'Tài chính cá nhân',
    },
    {
      id: 'tip_2',
      title: 'Quỹ khẩn cấp',
      content: 'Nên duy trì quỹ dự phòng tương đương 3-6 tháng chi phí sinh hoạt tối thiểu.',
      category: 'Tiết kiệm',
    },
  ];
};
