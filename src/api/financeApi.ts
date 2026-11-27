import { apiClient } from './client';
import {
  Budget,
  DebtLoanItem,
  FinancialChallenge,
  JarEnvelope,
  RecurringTransaction,
  Wallet,
  WhatIfScenario,
} from '../types';

interface ApiResponse<T> {
  data: T;
}

const unwrap = <T>(response: { data: ApiResponse<T> }) => response.data.data;

export const FinanceApi = {
  async listWallets(): Promise<Wallet[]> {
    return unwrap(await apiClient.get<ApiResponse<Wallet[]>>('/wallets'));
  },

  async createWallet(wallet: Wallet): Promise<Wallet> {
    return unwrap(await apiClient.post<ApiResponse<Wallet>>('/wallets', wallet));
  },

  async transferWallet(
    fromWalletId: string,
    payload: { toWalletId: string; amount: number; fee: number; note?: string }
  ): Promise<Wallet[]> {
    const result = unwrap(
      await apiClient.post<ApiResponse<{ wallets: Wallet[] }>>(`/wallets/${fromWalletId}/transfer`, payload)
    );
    return result.wallets;
  },

  async listJars(): Promise<JarEnvelope[]> {
    return unwrap(await apiClient.get<ApiResponse<JarEnvelope[]>>('/wallets/jars'));
  },

  async updateJar(code: string, percentage: number, allocatedAmount: number) {
    return unwrap(
      await apiClient.patch<ApiResponse<{ code: string; percentage: number; allocatedAmount: number }>>(
        `/wallets/jars/${code}`,
        { percentage, allocatedAmount }
      )
    );
  },

  async listRecurring(): Promise<RecurringTransaction[]> {
    return unwrap(await apiClient.get<ApiResponse<RecurringTransaction[]>>('/recurring'));
  },

  async createRecurring(item: RecurringTransaction): Promise<RecurringTransaction> {
    return unwrap(await apiClient.post<ApiResponse<RecurringTransaction>>('/recurring', item));
  },

  async toggleRecurring(id: string): Promise<RecurringTransaction> {
    return unwrap(await apiClient.post<ApiResponse<RecurringTransaction>>(`/recurring/${id}/toggle`));
  },

  async listDebts(): Promise<DebtLoanItem[]> {
    return unwrap(await apiClient.get<ApiResponse<DebtLoanItem[]>>('/debts'));
  },

  async createDebt(item: DebtLoanItem): Promise<DebtLoanItem> {
    return unwrap(await apiClient.post<ApiResponse<DebtLoanItem>>('/debts', item));
  },

  async settleDebt(id: string): Promise<DebtLoanItem> {
    return unwrap(await apiClient.post<ApiResponse<DebtLoanItem>>(`/debts/${id}/settle`));
  },

  async listScenarios(): Promise<WhatIfScenario[]> {
    return unwrap(await apiClient.get<ApiResponse<WhatIfScenario[]>>('/scenarios'));
  },

  async simulateScenario(payload: {
    id?: string;
    title: string;
    targetAmount: number;
    durationMonths: number;
    income: number;
    expense: number;
    balance: number;
    category?: string;
  }): Promise<WhatIfScenario> {
    return unwrap(await apiClient.post<ApiResponse<WhatIfScenario>>('/scenarios/simulate', payload));
  },

  async listChallenges(): Promise<FinancialChallenge[]> {
    return unwrap(await apiClient.get<ApiResponse<FinancialChallenge[]>>('/challenges'));
  },

  async createChallenge(payload: {
    id?: string;
    title: string;
    description: string;
    targetDays: number;
    potentialSavings: number;
    icon?: string;
    badgeName?: string;
  }): Promise<FinancialChallenge> {
    return unwrap(await apiClient.post<ApiResponse<FinancialChallenge>>('/challenges', payload));
  },

  async checkInChallenge(id: string): Promise<FinancialChallenge> {
    return unwrap(await apiClient.post<ApiResponse<FinancialChallenge>>(`/challenges/${id}/check-in`));
  },

  async setWalletBalance(
    walletId: string,
    payload: { newBalance: number; note?: string; recordAdjustment?: boolean }
  ): Promise<Wallet> {
    return unwrap(await apiClient.patch<ApiResponse<Wallet>>(`/wallets/${walletId}/balance`, payload));
  },

  async getSyncState(): Promise<{ syncVersion: number; serverTime: string }> {
    return unwrap(await apiClient.get<ApiResponse<{ syncVersion: number; serverTime: string }>>('/sync/state'));
  },

  async listNotifications(): Promise<
    Array<{ id: string; title: string; message: string; type: string; createdAt: string; isRead: boolean }>
  > {
    return unwrap(await apiClient.get<ApiResponse<any[]>>('/notifications'));
  },

  async markNotificationRead(id: string): Promise<void> {
    await apiClient.patch(`/notifications/${id}/read`);
  },

  async markAllNotificationsRead(): Promise<void> {
    await apiClient.post('/notifications/read-all');
  },

  async resetAccountData(): Promise<void> {
    await apiClient.post('/sync/reset');
  },

  async listBudgets(): Promise<Budget[]> {
    return unwrap(await apiClient.get<ApiResponse<Budget[]>>('/budgets'));
  },

  async upsertBudget(payload: {
    categoryId: string;
    categoryName?: string;
    month: string;
    allocatedAmount: number;
    color: string;
  }): Promise<Budget> {
    return unwrap(await apiClient.post<ApiResponse<Budget>>('/budgets', payload));
  },

  async deleteBudget(id: string): Promise<void> {
    await apiClient.delete(`/budgets/${id}`);
  },
};
