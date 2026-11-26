import { getExchangeRates, syncTransactions, getDailyTips, FinancialTip } from '../api/expenseApi';
import { getApiBaseUrl } from '../api/client';
import { Transaction } from '../types';

export const ApiService = {
  checkHealth: async (): Promise<boolean> => {
    try {
      const rootUrl = getApiBaseUrl().replace(/\/api\/v1\/?$/, '');
      const isTunnel = rootUrl.includes('ngrok') || rootUrl.includes('.exp.direct');
      const response = await fetch(`${rootUrl}/health`, {
        method: 'GET',
        headers: isTunnel ? { 'ngrok-skip-browser-warning': 'true' } : undefined,
      });
      return response.ok;
    } catch {
      return false;
    }
  },
  fetchExchangeRates: async () => {
    return await getExchangeRates();
  },
  syncLocalToCloud: async (txs: Transaction[]) => {
    return await syncTransactions(txs);
  },
  getTips: async (): Promise<FinancialTip[]> => {
    return await getDailyTips();
  },
};
