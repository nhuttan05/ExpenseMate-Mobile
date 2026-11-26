import { createAsyncThunk, createSlice, PayloadAction } from '@reduxjs/toolkit';
import { NotificationItem } from '../../types';
import { FinanceApi } from '../../api/financeApi';
import { getApiAccessToken } from '../../api/client';

interface NotificationState {
  items: NotificationItem[];
  loading: boolean;
}

const initialState: NotificationState = {
  items: [],
  loading: false,
};

export const loadNotifications = createAsyncThunk('notification/loadAll', async () => {
  if (!getApiAccessToken()) return null;
  try {
    const remote = await FinanceApi.listNotifications();
    return remote.map((n) => ({
      id: n.id,
      type: (['WARNING', 'INCOME', 'REMINDER', 'AI', 'INFO'].includes(n.type)
        ? n.type
        : 'INFO') as NotificationItem['type'],
      title: n.title,
      message: n.message,
      createdAt: n.createdAt,
      isRead: Boolean(n.isRead),
    }));
  } catch {
    return null;
  }
});

export const markNotificationReadAsync = createAsyncThunk(
  'notification/markRead',
  async (id: string) => {
    if (getApiAccessToken()) {
      try {
        await FinanceApi.markNotificationRead(id);
      } catch {
        /* ignore offline */
      }
    }
    return id;
  }
);

export const markAllNotificationsReadAsync = createAsyncThunk(
  'notification/markAllRead',
  async () => {
    if (getApiAccessToken()) {
      try {
        await FinanceApi.markAllNotificationsRead();
      } catch {
        /* ignore offline */
      }
    }
  }
);

export const notificationSlice = createSlice({
  name: 'notification',
  initialState,
  reducers: {
    pushActivityNotification: (
      state,
      action: PayloadAction<{
        title: string;
        message: string;
        type?: NotificationItem['type'];
      }>
    ) => {
      state.items.unshift({
        id: `nt_local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: action.payload.title,
        message: action.payload.message,
        type: action.payload.type || 'INFO',
        createdAt: new Date().toISOString(),
        isRead: false,
      });
      if (state.items.length > 50) {
        state.items = state.items.slice(0, 50);
      }
    },
    clearLocalNotifications: (state) => {
      state.items = [];
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadNotifications.fulfilled, (state, action) => {
        if (action.payload) {
          state.items = action.payload;
        }
      })
      .addCase(markNotificationReadAsync.fulfilled, (state, action) => {
        const target = state.items.find((n) => n.id === action.payload);
        if (target) target.isRead = true;
      })
      .addCase(markAllNotificationsReadAsync.fulfilled, (state) => {
        state.items.forEach((n) => {
          n.isRead = true;
        });
      });
  },
});

export const { pushActivityNotification, clearLocalNotifications } = notificationSlice.actions;
export default notificationSlice.reducer;
