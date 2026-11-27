import React, { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { Provider } from 'react-redux';
import { TamaguiProvider } from '@tamagui/core';
import { store, useAppDispatch, useAppSelector } from './src/redux/store';
import { tamaguiConfig } from './src/tamagui.config';
import { initDatabase } from './src/services/database';
import { RootNavigator } from './src/navigation/RootNavigator';
import { getApiAccessToken, onSessionReplaced } from './src/api/client';
import { FinanceApi } from './src/api/financeApi';
import { logout } from './src/redux/slices/authSlice';
import { loadTransactions } from './src/redux/slices/expenseSlice';
import { loadBudgets } from './src/redux/slices/budgetSlice';
import { loadWalletsAndJars } from './src/redux/slices/walletSlice';
import { loadRecurringAndDebts } from './src/redux/slices/recurringSlice';
import { loadSimulationData } from './src/redux/slices/simulationSlice';
import { loadNotifications } from './src/redux/slices/notificationSlice';
import { showAppNotice } from './src/utils/appNotice';
import { AppLockGate } from './src/components/ui/AppLockGate';

export const navigationRef = createNavigationContainerRef<any>();

const RealtimeSyncBridge: React.FC = () => {
  const dispatch = useAppDispatch();
  const { isAuthenticated, isDarkMode } = useAppSelector((state) => state.auth);
  const lastSyncVersionRef = useRef<number | null>(null);
  const handlingKickRef = useRef(false);

  useEffect(() => {
    onSessionReplaced((message) => {
      if (handlingKickRef.current) return;
      handlingKickRef.current = true;
      dispatch(logout());
      lastSyncVersionRef.current = null;
      if (navigationRef.isReady()) {
        navigationRef.reset({ index: 0, routes: [{ name: 'Login' }] });
      }
      showAppNotice('Đăng nhập trên thiết bị khác', message, () => {
        handlingKickRef.current = false;
      });
      setTimeout(() => {
        handlingKickRef.current = false;
      }, 2000);
    });
    return () => onSessionReplaced(null);
  }, [dispatch]);

  useEffect(() => {
    if (!isAuthenticated || !getApiAccessToken()) {
      lastSyncVersionRef.current = null;
      return;
    }

    let cancelled = false;
    const syncOnce = async () => {
      if (cancelled || !getApiAccessToken()) return;
      try {
        const state = await FinanceApi.getSyncState();
        if (cancelled) return;
        if (lastSyncVersionRef.current === null) {
          lastSyncVersionRef.current = state.syncVersion;
          return;
        }
        if (state.syncVersion !== lastSyncVersionRef.current) {
          lastSyncVersionRef.current = state.syncVersion;
          dispatch(loadTransactions());
          dispatch(loadBudgets());
          dispatch(loadWalletsAndJars());
          dispatch(loadRecurringAndDebts());
          dispatch(loadSimulationData());
          dispatch(loadNotifications());
        }
      } catch {
        /* Network/offline fallback; SESSION_REPLACED is handled by client interceptor */
      }
    };

    syncOnce();
    const timer = setInterval(syncOnce, 6000);

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') syncOnce();
    });

    const onWindowFocus = () => syncOnce();
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.addEventListener('focus', onWindowFocus);
    }

    return () => {
      cancelled = true;
      clearInterval(timer);
      appStateSub.remove();
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.removeEventListener('focus', onWindowFocus);
      }
    };
  }, [dispatch, isAuthenticated]);

  return <StatusBar style={isDarkMode ? 'light' : 'dark'} />;
};

export default function App() {
  useEffect(() => {
    initDatabase();
  }, []);

  return (
    <SafeAreaProvider>
      <Provider store={store}>
        <TamaguiProvider config={tamaguiConfig} defaultTheme="light">
          <NavigationContainer ref={navigationRef}>
            <RealtimeSyncBridge />
            <AppLockGate />
            <RootNavigator />
          </NavigationContainer>
        </TamaguiProvider>
      </Provider>
    </SafeAreaProvider>
  );
}
