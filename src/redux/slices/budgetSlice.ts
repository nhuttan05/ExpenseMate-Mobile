import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { Budget } from '../../types';
import { fetchAllBudgets, upsertLocalBudget, deleteLocalBudget } from '../../services/database';
import { FinanceApi } from '../../api/financeApi';
import { getApiAccessToken } from '../../api/client';

interface BudgetState {
  budgets: Budget[];
  totalAllocated: number;
  loading: boolean;
}

const initialState: BudgetState = {
  budgets: [],
  totalAllocated: 0,
  loading: false,
};

export const loadBudgets = createAsyncThunk('budget/loadBudgets', async () => {
  const localBudgets = await fetchAllBudgets();
  if (!getApiAccessToken()) return localBudgets;

  try {
    const remoteBudgets = await FinanceApi.listBudgets();
    if (remoteBudgets.length > 0) {
      const remoteCats = new Set(remoteBudgets.map((b) => b.categoryId));
      return [...remoteBudgets, ...localBudgets.filter((lb) => !remoteCats.has(lb.categoryId))];
    }
    return localBudgets;
  } catch {
    return localBudgets;
  }
});

export const upsertBudgetAsync = createAsyncThunk(
  'budget/upsertBudget',
  async (payload: {
    categoryId: string;
    categoryName: string;
    allocatedAmount: number;
    color: string;
  }) => {
    const now = new Date();
    const monthIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const localBudget: Budget = {
      id: `bdg_${payload.categoryId}_${monthIso}`,
      categoryId: payload.categoryId,
      categoryName: payload.categoryName,
      allocatedAmount: payload.allocatedAmount,
      spentAmount: 0,
      month: monthIso,
      color: payload.color,
    };

    await upsertLocalBudget(localBudget);
    if (getApiAccessToken()) {
      try {
        return await FinanceApi.upsertBudget({
          categoryId: payload.categoryId,
          categoryName: payload.categoryName,
          month: monthIso,
          allocatedAmount: payload.allocatedAmount,
          color: payload.color,
        });
      } catch {
        /* Local-first offline fallback. */
      }
    }
    return localBudget;
  }
);

export const deleteBudgetAsync = createAsyncThunk(
  'budget/deleteBudget',
  async (id: string) => {
    await deleteLocalBudget(id);
    if (getApiAccessToken()) {
      try {
        await FinanceApi.deleteBudget(id);
      } catch {
        /* Local-first offline fallback. */
      }
    }
    return id;
  }
);

export const budgetSlice = createSlice({
  name: 'budget',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(loadBudgets.pending, (state) => {
        state.loading = true;
      })
      .addCase(loadBudgets.fulfilled, (state, action) => {
        state.loading = false;
        state.budgets = action.payload;
        state.totalAllocated = action.payload.reduce((sum, b) => sum + b.allocatedAmount, 0);
      })
      .addCase(upsertBudgetAsync.fulfilled, (state, action) => {
        const idx = state.budgets.findIndex((b) => b.categoryId === action.payload.categoryId);
        if (idx !== -1) {
          state.budgets[idx] = action.payload;
        } else {
          state.budgets.push(action.payload);
        }
        state.totalAllocated = state.budgets.reduce((sum, b) => sum + b.allocatedAmount, 0);
      })
      .addCase(deleteBudgetAsync.fulfilled, (state, action) => {
        state.budgets = state.budgets.filter((b) => b.id !== action.payload);
        state.totalAllocated = state.budgets.reduce((sum, b) => sum + b.allocatedAmount, 0);
      });
  },
});

export default budgetSlice.reducer;
