import React, { useEffect, useRef, useState } from 'react';
import {
  AppState,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import * as LocalAuthentication from 'expo-local-authentication';
import { Colors, DarkColors, BorderRadius, Spacing } from '../../constants/theme';
import { useAppSelector } from '../../redux/store';
import { getAccountSecuritySettings } from '../../services/database';

export const AppLockGate: React.FC = () => {
  const { isAuthenticated, currentUser, isDarkMode } = useAppSelector((state) => state.auth);
  const theme = isDarkMode ? DarkColors : Colors;

  const [locked, setLocked] = useState(false);
  const [expectedPin, setExpectedPin] = useState('1234');
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const appStateRef = useRef(AppState.currentState);

  const checkAndLockIfEnabled = async () => {
    await Promise.resolve();
    if (!isAuthenticated || !currentUser?.id) {
      setLocked(false);
      return;
    }
    const sec = await getAccountSecuritySettings(currentUser.id);
    setExpectedPin(sec.pinCode || '1234');
    setBiometricEnabled(Boolean(sec.biometricEnabled));
    if (sec.pinLockEnabled) {
      setPinInput('');
      setErrorMsg(null);
      setLocked(true);
    } else {
      setLocked(false);
    }
  };

  useEffect(() => {
    const id = setTimeout(() => {
      void checkAndLockIfEnabled();
    }, 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, currentUser?.id]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (appStateRef.current?.match(/inactive|background/) && nextState === 'active') {
        checkAndLockIfEnabled();
      }
      appStateRef.current = nextState;
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, currentUser?.id]);

  const handleBiometricUnlock = async () => {
    if (Platform.OS === 'web') {
      setErrorMsg('Sinh trắc học chỉ hỗ trợ trên điện thoại Android / iOS.');
      return;
    }
    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHardware || !enrolled) {
        setErrorMsg('Thiết bị chưa bật FaceID / Vân tay.');
        return;
      }
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Mở khóa ExpenseMate',
        cancelLabel: 'Dùng mã PIN',
        fallbackLabel: 'Nhập mã PIN',
      });
      if (res.success) {
        setLocked(false);
        setPinInput('');
        setErrorMsg(null);
      } else {
        setErrorMsg('Xác thực sinh trắc học không thành công.');
      }
    } catch {
      setErrorMsg('Không thể khởi chạy xác thực sinh trắc học.');
    }
  };

  const handleKeyPress = (digit: string) => {
    setErrorMsg(null);
    const next = pinInput + digit;
    setPinInput(next);
    if (next.length >= expectedPin.length) {
      if (next === expectedPin) {
        setLocked(false);
        setPinInput('');
        setErrorMsg(null);
      } else {
        setErrorMsg('Mã PIN không đúng, vui lòng thử lại.');
        setPinInput('');
      }
    }
  };

  if (!locked) return null;

  return (
    <Modal visible={locked} animationType="fade" transparent={false}>
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <View style={styles.lockIconBox}>
          <MaterialIcons name="lock" size={34} color={Colors.primary} />
        </View>
        <Text style={[styles.title, { color: theme.textPrimary }]}>Ứng dụng đang được khóa</Text>
        <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
          Nhập mã PIN ({expectedPin.length} số) để tiếp tục truy cập {currentUser?.name}
        </Text>

        <View style={styles.dotsRow}>
          {Array.from({ length: expectedPin.length }).map((_, idx) => (
            <View
              key={idx}
              style={[
                styles.dot,
                { borderColor: Colors.primary },
                pinInput.length > idx && { backgroundColor: Colors.primary },
              ]}
            />
          ))}
        </View>

        {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

        <View style={styles.keypad}>
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <TouchableOpacity
              key={d}
              style={[styles.keyBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
              onPress={() => handleKeyPress(d)}
            >
              <Text style={[styles.keyText, { color: theme.textPrimary }]}>{d}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            style={[styles.keyBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
            onPress={handleBiometricUnlock}
            disabled={!biometricEnabled}
          >
            <MaterialIcons
              name="fingerprint"
              size={24}
              color={biometricEnabled ? Colors.primary : theme.textMuted}
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.keyBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
            onPress={() => handleKeyPress('0')}
          >
            <Text style={[styles.keyText, { color: theme.textPrimary }]}>0</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.keyBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
            onPress={() => setPinInput((p) => p.slice(0, -1))}
          >
            <MaterialIcons name="backspace" size={22} color={theme.textSecondary} />
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
  },
  lockIconBox: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: Colors.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.lg,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 13,
    textAlign: 'center',
    marginBottom: Spacing.xl,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 14,
    marginBottom: Spacing.lg,
  },
  dot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
  },
  errorText: {
    color: Colors.error,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: Spacing.md,
  },
  keypad: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    width: 264,
    gap: 12,
    justifyContent: 'center',
    marginTop: Spacing.sm,
  },
  keyBtn: {
    width: 76,
    height: 60,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  keyText: {
    fontSize: 22,
    fontWeight: '800',
  },
});
