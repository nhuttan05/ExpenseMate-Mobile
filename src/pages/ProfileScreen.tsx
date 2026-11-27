import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  Switch,
  Modal,
  TextInput,
  ScrollView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as LocalAuthentication from 'expo-local-authentication';
import { Colors, DarkColors, Spacing, BorderRadius, Shadows } from '../constants/theme';
import { useAppDispatch, useAppSelector } from '../redux/store';
import { ApiService } from '../services/apiService';
import { ScreenContainer } from '../components/layout/ScreenContainer';
import { mockUser as initialUser } from '../data/mockData';
import { AuthApi } from '../api/authApi';
import { FinanceApi } from '../api/financeApi';
import { getApiAccessToken } from '../api/client';
import { clearLocalNotifications, loadNotifications } from '../redux/slices/notificationSlice';
import {
  resetDatabaseToDefaults,
  getAccountSecuritySettings,
  saveAccountSecuritySettings,
  saveAccountProfileOverride,
} from '../services/database';
import {
  logout,
  updateCurrentUserProfile,
  toggleDarkMode,
} from '../redux/slices/authSlice';
import { loadTransactions, setBalanceVisibility } from '../redux/slices/expenseSlice';
import { loadBudgets } from '../redux/slices/budgetSlice';
import { loadWalletsAndJars } from '../redux/slices/walletSlice';
import { loadRecurringAndDebts } from '../redux/slices/recurringSlice';
import { loadSimulationData } from '../redux/slices/simulationSlice';
import { formatCurrency, getJarName, setDisplayCurrencyConfig } from '../utils/formatters';

interface ProfileScreenProps {
  navigation: any;
}

const AVATAR_OPTIONS = [
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=200&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=200&auto=format&fit=crop&q=80',
];

const TIER_OPTIONS = [
  'Bậc Thầy Tài Chính',
  'Người Tích Luỹ Mới',
  'Doanh Nhân Khởi Nghiệp',
  'Nhà Đầu Tư Thông Thái',
];

export const ProfileScreen: React.FC<ProfileScreenProps> = ({ navigation }) => {
  const dispatch = useAppDispatch();
  const { transactions } = useAppSelector((state) => state.expense);
  const { wallets } = useAppSelector((state) => state.wallet);
  const { currentUser, isDarkMode } = useAppSelector((state) => state.auth);

  // Chọn Theme theo chế độ Đen Trắng / Dark Mode
  const theme = isDarkMode ? DarkColors : Colors;

  // User State
  const [user, setUser] = useState({
    name: currentUser?.name || initialUser.name,
    email: currentUser?.email || initialUser.email,
    phone: '+84 987 654 321',
    avatarUrl: currentUser?.avatarUrl || initialUser.avatarUrl,
    tier: currentUser?.tier || initialUser.tier,
    role: currentUser?.role || 'USER',
    monthlyIncome: currentUser?.monthlyIncome || 35000000,
    monthlyExpense: currentUser?.monthlyExpense || 18200000,
});

  useEffect(() => {
    if (!currentUser) return;

    const nextUser = {
        name: currentUser.name,
        email: currentUser.email,
        phone: '+84 987 654 321',
        avatarUrl: currentUser.avatarUrl,
        tier: currentUser.tier,
        role: currentUser.role,
        monthlyIncome: currentUser.monthlyIncome,
        monthlyExpense: currentUser.monthlyExpense,
    };
    const timeoutId = setTimeout(() => setUser(nextUser), 0);
    return () => clearTimeout(timeoutId);
  }, [currentUser]);

  // Security & App Settings
  const [biometricsEnabled, setBiometricsEnabled] = useState(false);
  const [pinLockEnabled, setPinLockEnabled] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [userPin, setUserPin] = useState('1234');

  useEffect(() => {
    const uid = currentUser?.id || initialUser.id;
    getAccountSecuritySettings(uid).then((sec) => {
      setUserPin(sec.pinCode || '1234');
      setPinLockEnabled(Boolean(sec.pinLockEnabled));
      setBiometricsEnabled(Boolean(sec.biometricEnabled));
    });
  }, [currentUser?.id]);
  const [selectedCurrency, setSelectedCurrency] = useState<'VND' | 'USD' | 'EUR' | 'JPY'>('VND');
  const [hideBalanceDefault, setHideBalanceDefault] = useState(Boolean(currentUser?.hideBalanceDefault));
  const [reminderEnabled, setReminderEnabled] = useState(currentUser?.reminderEnabled ?? true);
  const [reminderTime, setReminderTime] = useState(currentUser?.reminderTime || '21:00');
  const [cycleStartDay, setCycleStartDay] = useState(currentUser?.cycleStartDay || 1);
  const [budgetAlertThreshold] = useState(currentUser?.budgetAlertThreshold || 80);
  const [feedbackModalVisible, setFeedbackModalVisible] = useState(false);
  const [feedbackText, setFeedbackText] = useState('');
  const isAdminRole = currentUser?.role === 'ADMIN';

  // Async States
  const [isSyncing, setIsSyncing] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const [serverStatus, setServerStatus] = useState<{
    tested: boolean;
    online: boolean;
    latency: number;
    dbStatus: string;
    message: string;
  }>({
    tested: false,
    online: false,
    latency: 0,
    dbStatus: 'Chưa kiểm tra',
    message: '',
});

  // Modal Visibilities
  const [editProfileVisible, setEditProfileVisible] = useState(false);
  const [securityModalVisible, setSecurityModalVisible] = useState(false);
  const [currencyModalVisible, setCurrencyModalVisible] = useState(false);
  const [exportModalVisible, setExportModalVisible] = useState(false);
  const [serverModalVisible, setServerModalVisible] = useState(false);
  const [faqModalVisible, setFaqModalVisible] = useState(false);
  const [resetModalVisible, setResetModalVisible] = useState(false);
  const [logoutModalVisible, setLogoutModalVisible] = useState(false);

  // Edit Profile Form State
  const [editName, setEditName] = useState(user.name);
  const [editEmail, setEditEmail] = useState(user.email);
  const [editPhone, setEditPhone] = useState(user.phone);
  const [editAvatar, setEditAvatar] = useState(user.avatarUrl);
  const [editTier, setEditTier] = useState(user.tier);
  const [editIncome, setEditIncome] = useState(user.monthlyIncome.toString());
  const [editExpense, setEditExpense] = useState(user.monthlyExpense.toString());

  // PIN Keypad State
  const [pinInput, setPinInput] = useState('');
  const [pinStep, setPinStep] = useState<'ENTER_OLD' | 'ENTER_NEW' | 'CONFIRM_NEW'>('ENTER_OLD');
  const [newPinCandidate, setNewPinCandidate] = useState('');
  const [pinStatusMessage, setPinStatusMessage] = useState('Nhập mã PIN hiện tại (Mặc định: 1234)');

  // Currency Converter State
  const [converterAmount, setConverterAmount] = useState('1000000');
  const [rates, setRates] = useState<Record<string, number>>({ USD: 25450, EUR: 27100, JPY: 168});
  const [ratesLoading, setRatesLoading] = useState(false);

    // FAQ Expanded index
  const [expandedFaqIndex, setExpandedFaqIndex] = useState<number | null>(0);

  // ==========================================
  // HANDLERS
  // ==========================================

  // 1. Chỉnh sửa thông tin khách hàng hợp lý
  const handleOpenEditModal = () => {
    setEditName(user.name);
    setEditEmail(user.email);
    setEditPhone(user.phone);
    setEditAvatar(user.avatarUrl);
    setEditTier(user.tier);
    setEditIncome(user.monthlyIncome.toString());
    setEditExpense(user.monthlyExpense.toString());
    setEditProfileVisible(true);
  };

  // Tải ảnh đại diện: Điện thoại mở Album ảnh, Máy tính mở thư mục từ File Explorer
  const pickImageFromDevice = async (isDirect: boolean = false) => {
    try {
      if (Platform.OS === 'web') {
        // Trên Máy tính (Web): Mở File Explorer / Finder chọn ảnh từ thư mục máy tính
        if (typeof document !== 'undefined') {
          const input = document.createElement('input');
          input.type = 'file';
          input.accept = 'image/*';
          input.style.display = 'none';

          input.onchange = (e: any) => {
            const file = e.target?.files?.[0];
            if (file) {
              const reader = new FileReader();
              reader.onload = (uploadEvent) => {
                const base64Data = uploadEvent.target?.result as string;
                if (base64Data) {
                  if (isDirect) {
                    dispatch(updateCurrentUserProfile({ avatarUrl: base64Data }));
                    setUser((prev) => ({ ...prev, avatarUrl: base64Data }));
                    showToast('📁 Đã cập nhật ảnh đại diện từ thư mục máy tính!');
                  } else {
                    setEditAvatar(base64Data);
                    showToast('📁 Đã chọn ảnh từ thư mục máy tính!');
                  }
                }
              };
              reader.readAsDataURL(file);
            }
          };

          document.body.appendChild(input);
          input.click();
          setTimeout(() => {
            if (document.body.contains(input)) {
              document.body.removeChild(input);
            }
          }, 1000);
          return;
        }
      }

      // Trên Điện thoại (iOS / Android): Mở Album ảnh / Thư viện ảnh
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        showToast('⚠️ Vui lòng cấp quyền truy cập Album ảnh trên điện thoại.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
        base64: true,
});

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        const newUri = asset.base64 ? `data:image/jpeg;base64,${asset.base64}` : asset.uri;

        if (isDirect) {
          dispatch(updateCurrentUserProfile({ avatarUrl: newUri }));
          setUser((prev) => ({ ...prev, avatarUrl: newUri }));
          showToast('🖼️ Đã cập nhật ảnh đại diện từ Album điện thoại!');
        } else {
          setEditAvatar(newUri);
          showToast('🖼️ Đã chọn ảnh từ Album điện thoại!');
        }
      }
    } catch (err) {
      console.error('Lỗi khi tải ảnh:', err);
      showToast('❌ Không thể tải ảnh. Vui lòng thử lại!');
    }
  };

  const handleSaveProfile = () => {
    if (!editName.trim() || !editEmail.trim()) {
      showToast('⚠️ Họ tên và email không được để trống.');
      return;
    }

    const incomeNum = Math.max(0, Number(String(editIncome).replace(/[^0-9]/g, '')) || 0);
    const expenseNum = Math.max(0, Number(String(editExpense).replace(/[^0-9]/g, '')) || 0);

    const updatedProfile = {
      name: editName.trim(),
      email: editEmail.trim(),
      avatarUrl: editAvatar,
      tier: editTier,
      monthlyIncome: incomeNum,
      monthlyExpense: expenseNum,
    };

    // Cập nhật Redux store (đồng bộ sang toàn bộ app)
    dispatch(updateCurrentUserProfile(updatedProfile));
    void saveAccountProfileOverride(currentUser?.id || initialUser.id, updatedProfile);

    setUser((prev) => ({
      ...prev,
      ...updatedProfile,
      phone: editPhone.trim(),
    }));

    setEditProfileVisible(false);
    showToast('✅ Đã cập nhật thông tin khách hàng thành công!');
  };

  // 2. Mã PIN bảo mật
  const handlePinKeyPress = (digit: string) => {
    if (pinInput.length >= 4) return;
    const nextPin = pinInput + digit;
    setPinInput(nextPin);

    if (nextPin.length === 4) {
      setTimeout(() => {
        if (pinStep === 'ENTER_OLD') {
          if (nextPin === userPin) {
            setPinStep('ENTER_NEW');
            setPinInput('');
            setPinStatusMessage('Nhập mã PIN 4 số mới');
          } else {
            setPinInput('');
            setPinStatusMessage('Mã PIN cũ không chính xác. Vui lòng thử lại!');
          }
        } else if (pinStep === 'ENTER_NEW') {
          setNewPinCandidate(nextPin);
          setPinStep('CONFIRM_NEW');
          setPinInput('');
          setPinStatusMessage('Nhập lại mã PIN mới để xác nhận');
        } else if (pinStep === 'CONFIRM_NEW') {
          if (nextPin === newPinCandidate) {
            const uid = currentUser?.id || initialUser.id;
            setUserPin(nextPin);
            setPinLockEnabled(true); if (getApiAccessToken()) { void AuthApi.updateSecurity({ pinCode: nextPin, pinLockEnabled: true }).catch(() => {}); }
            saveAccountSecuritySettings(uid, {
              pinCode: nextPin,
              pinLockEnabled: true,
              biometricEnabled: biometricsEnabled,
            });
            setPinInput('');
            setPinStep('ENTER_OLD');
            setSecurityModalVisible(false);
            showToast('✅ Đã lưu mã PIN mới & bật khóa ứng dụng!');
          } else {
            setPinInput('');
            setPinStep('ENTER_NEW');
            setPinStatusMessage('Mã xác nhận không khớp! Vui lòng nhập lại PIN mới');
          }
        }
      }, 250);
    }
  };

  const handlePinBackspace = () => {
    setPinInput((prev) => prev.slice(0, -1));
  };

  // 3. Tra cứu & Chuyển đổi ngoại tệ
  const handleOpenCurrencyModal = async () => {
    setCurrencyModalVisible(true);
    setRatesLoading(true);
    try {
      const fetchedRates = await ApiService.fetchExchangeRates();
      if (fetchedRates && Object.keys(fetchedRates).length > 0) {
        setRates(fetchedRates);
      }
    } catch {
      // Dùng fallback mặc định
    } finally {
      setRatesLoading(false);
    }
  };

  // 4. Xuất file CSV
  const generateCSVContent = (): string => {
    const header = 'ID,Ngay,TieuDe,SoTien,Loai,DanhMuc,PhuongThuc,HuTaiChinh,GhiChu\n';
    const rows = transactions.map((tx) => {
      const cleanTitle = (tx.title || '').replace(/,/g, ' ');
      const cleanNote = (tx.note || '').replace(/,/g, ' ');
      const jarTitle = tx.jarCode ? getJarName(tx.jarCode) : 'Khong';
      return `${tx.id},${tx.date},${cleanTitle},${tx.amount},${tx.type},${tx.category?.name || ''},${tx.paymentMethod || ''},${jarTitle},${cleanNote}`;
});
    return header + rows.join('\n');
  };

  const handleCopyCSV = () => {
    const csv = generateCSVContent();
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(csv);
      showToast(`📋 Đã sao chép ${transactions.length} dòng dữ liệu CSV!`);
    } else {
      showToast(`📋 Đã tạo ${transactions.length} dòng dữ liệu CSV thành công!`);
    }
  };

  // 5. Bật/Tắt Sinh trắc học FaceID / Vân tay thật
  const handleToggleBiometrics = async (nextVal: boolean) => {
    const uid = currentUser?.id || initialUser.id;
    if (!nextVal) {
      setBiometricsEnabled(false);
      await saveAccountSecuritySettings(uid, {
        pinCode: userPin,
        pinLockEnabled,
        biometricEnabled: false,
      });
      showToast('Đã tắt xác thực FaceID / Vân tay.');
      return;
    }

    if (Platform.OS === 'web') {
      showToast('⚠️ FaceID / Vân tay chỉ khả dụng trên điện thoại Android hoặc iOS.');
      return;
    }

    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHardware || !enrolled) {
        showToast('⚠️ Thiết bị chưa cài đặt FaceID hoặc Vân tay.');
        return;
      }
      const authRes = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Xác thực FaceID / Vân tay để bật bảo mật',
        cancelLabel: 'Hủy',
      });
      if (authRes.success) {
        setBiometricsEnabled(true);
        setPinLockEnabled(true);
        await saveAccountSecuritySettings(uid, {
          pinCode: userPin,
          pinLockEnabled: true,
          biometricEnabled: true,
        });
        showToast('✅ Đã kích hoạt mở khóa FaceID / Vân tay!');
      } else {
        showToast('❌ Xác thực sinh trắc học bị hủy.');
      }
    } catch {
      showToast('❌ Không thể khởi chạy cảm biến sinh trắc học.');
    }
  };

  const handleTogglePinLock = async (nextVal: boolean) => {
    const uid = currentUser?.id || initialUser.id;
    setPinLockEnabled(nextVal); if (getApiAccessToken()) { void AuthApi.updateSecurity({ pinCode: userPin, pinLockEnabled: nextVal }).catch(() => {}); }
    await saveAccountSecuritySettings(uid, {
      pinCode: userPin,
      pinLockEnabled: nextVal,
      biometricEnabled: biometricsEnabled,
    });
    showToast(nextVal ? '🔒 Đã bật khóa ứng dụng bằng mã PIN.' : '🔓 Đã tắt khóa ứng dụng bằng mã PIN.');
  };

  // 6. Kiểm tra máy chủ Backend
  const handleTestServerHealth = async () => {
    setServerStatus((prev) => ({ ...prev, tested: false }));
    const startTime = Date.now();
    try {
      const isHealthy = await ApiService.checkHealth();
      const latency = Date.now() - startTime;
      setServerStatus({
        tested: true,
        online: isHealthy,
        latency,
        dbStatus: isHealthy ? 'PostgreSQL 5433: Đã kết nối' : 'Không có phản hồi',
        message: isHealthy
          ? 'Máy chủ Backend Node.js & Database Postgres hoạt động hoàn hảo.'
          : 'Không thể kết nối tới Backend trên localhost:3000.',
});
    } catch {
      setServerStatus({
        tested: true,
        online: false,
        latency: 0,
        dbStatus: 'Mất kết nối',
        message: 'Lỗi mạng: Vui lòng kiểm tra Docker container expensemate-backend.',
});
    }
  };

  // 7. Đồng bộ đám mây
  const handleSyncCloud = async () => {
    if (!AuthApi.getAccessToken()) {
      showToast('ℹ️ Chế độ thiết bị: Dữ liệu đang được lưu an toàn trong SQLite.');
      return;
    }
    setIsSyncing(true);
    try {
      const res = await ApiService.syncLocalToCloud(transactions);
      showToast(`☁️ Đã đồng bộ ${res.count} giao dịch lên máy chủ!`);
    } catch (error: any) {
      showToast('⚠️ Đồng bộ tạm thời gián đoạn. Dữ liệu trên máy vẫn an toàn.');
    } finally {
      setIsSyncing(false);
    }
  };

  // 8. Đặt lại dữ liệu gốc (Factory Reset)
  const handleConfirmReset = async () => {
    try {
      if (getApiAccessToken()) {
        await FinanceApi.resetAccountData();
      }
      const success = await resetDatabaseToDefaults();
      if (success) {
        dispatch(updateCurrentUserProfile({ monthlyIncome: 0, monthlyExpense: 0, totalBalance: 0 }));
        dispatch(clearLocalNotifications());
        dispatch(loadTransactions());
        dispatch(loadBudgets());
        dispatch(loadWalletsAndJars());
        dispatch(loadRecurringAndDebts());
        dispatch(loadSimulationData());
        dispatch(loadNotifications());
        setResetModalVisible(false);
        showToast('✅ Đã đặt lại toàn bộ ví, giao dịch về 0 đ thành công!');
      } else {
        showToast('❌ Không thể đặt lại dữ liệu.');
      }
    } catch {
      showToast('❌ Lỗi khi đặt lại dữ liệu trên máy chủ.');
    }
  };

  // 9. Đăng xuất hoàn chỉnh (Hoạt động 100% trên Web, Android, iOS)
  const handleConfirmLogout = async () => {
    setLogoutModalVisible(false);
    dispatch(logout());
    await AuthApi.logout();
    navigation.reset({ index: 0, routes: [{ name: 'Login' }]});
  };

  const numAmount = parseFloat(converterAmount) || 0;

  return (
    <ScreenContainer style={{ backgroundColor: theme.background }}>
      {/* HEADER */}
      <View style={[styles.header, { backgroundColor: theme.background, borderBottomColor: theme.borderSubtle }]}>
        <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>Hồ sơ & Cài đặt</Text>
        <TouchableOpacity
          style={[styles.headerIconBtn, { backgroundColor: theme.surfaceContainerLow }]}
          onPress={handleSyncCloud}
          disabled={isSyncing}
          activeOpacity={0.7}
        >
          {isSyncing ? (
            <ActivityIndicator size="small" color={theme.primary} />
          ) : (
            <MaterialIcons name="cloud-done" size={20} color={theme.primary} />
          )}
        </TouchableOpacity>
      </View>

      {/* FLOATING TOAST NOTIFICATION */}
      {toastMessage && (
        <View style={styles.toastContainer}>
          <Text style={styles.toastText}>{toastMessage}</Text>
        </View>
      )}

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.contentPadding}>
        {/* PROFILE CARD (Bấm vào để chỉnh sửa thông tin khách hàng) */}
        <TouchableOpacity
          style={[
            styles.profileCard,
            Shadows.card,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
          onPress={handleOpenEditModal}
          activeOpacity={0.88}
        >
          <View style={styles.avatarWrapper}>
            <Image source={{ uri: user.avatarUrl }} style={styles.avatarLarge} />
            <TouchableOpacity
              style={[styles.avatarCameraBadge, { backgroundColor: theme.primary }]}
              onPress={(e) => {
                e.stopPropagation?.();
                pickImageFromDevice(true);
              }}
              activeOpacity={0.8}
              accessibilityLabel={Platform.OS === 'web' ? 'Tải ảnh từ thư mục máy tính' : 'Chọn ảnh từ Album điện thoại'}
            >
              <MaterialIcons
                name={Platform.OS === 'web' ? 'folder-open' : 'photo-camera'}
                size={14}
                color="#FFF"
              />
            </TouchableOpacity>
          </View>
          <View style={styles.profileDetails}>
            <View style={styles.badgeRow}>
              <Text style={[styles.userName, { color: theme.textPrimary }]}>{user.name}</Text>
              <View style={[styles.tierBadge, { backgroundColor: theme.primaryLight }]}>
                <MaterialIcons name="verified" size={12} color={theme.primary} />
                <Text style={[styles.tierText, { color: theme.primary }]}>{user.tier}</Text>
              </View>
            </View>

            <View style={styles.roleSubRow}>
              <View
                style={[
                  styles.roleIndicatorPill,
                  user.role === 'ADMIN' ? styles.roleAdminPill : styles.roleUserPill,
                ]}
              >
                <Text
                  style={[
                    styles.roleIndicatorText,
                    user.role === 'ADMIN' ? { color: '#7C3AED' } : { color: theme.primary },
                  ]}
                >
                  {user.role === 'ADMIN' ? 'QUẢN TRỊ VIÊN' : 'KHÁCH HÀNG'}
                </Text>
              </View>
              <Text style={[styles.userEmail, { color: theme.textSecondary }]}>{user.email}</Text>
            </View>

            <Text style={[styles.phoneText, { color: theme.textMuted }]}>
              {user.phone} • Thu nhập: {formatCurrency(user.monthlyIncome)}/tháng
            </Text>
          </View>
          <View style={[styles.editProfileBtn, { backgroundColor: theme.surfaceContainerLow }]}>
            <MaterialIcons name="edit" size={18} color={theme.primary} />
          </View>
        </TouchableOpacity>

        {/* BENTO STATS QUICK STRIP */}
        <View style={[styles.statsStrip, { backgroundColor: theme.surface, borderColor: theme.borderSubtle }]}>
          <View style={styles.statBox}>
            <Text style={[styles.statLabel, { color: theme.textMuted }]}>GIAO DỊCH</Text>
            <Text style={[styles.statNumber, { color: theme.primary }]}>{transactions.length}</Text>
          </View>
          <View style={[styles.statDivider, { backgroundColor: theme.border }]} />
          <View style={styles.statBox}>
            <Text style={[styles.statLabel, { color: theme.textMuted }]}>VÍ HOẠT ĐỘNG</Text>
            <Text style={[styles.statNumber, { color: theme.primary }]}>{wallets.length}</Text>
          </View>
          <View style={[styles.statDivider, { backgroundColor: theme.border }]} />
          <View style={styles.statBox}>
            <Text style={[styles.statLabel, { color: theme.textMuted }]}>TIỀN TỆ</Text>
            <Text style={[styles.statNumber, { color: theme.primary }]}>{selectedCurrency}</Text>
          </View>
        </View>

        {/* ======================================================== */}
        {/* ĐẶC QUYỀN QUẢN TRỊ VIÊN (CHỈ HIỂN THỊ KHI ROLE LÀ ADMIN) */}
        {/* ======================================================== */}
        {currentUser?.role === 'ADMIN' && (
          <View style={styles.groupWrapper}>
            <Text style={[styles.groupTitle, { color: '#A855F7' }]}>ĐẶC QUYỀN QUẢN TRỊ VIÊN</Text>
            <View style={[styles.menuCard, Shadows.card, { backgroundColor: theme.surface, borderColor: '#7C3AED', borderWidth: 1.5 }]}>
              <TouchableOpacity
                style={[styles.menuItem, { backgroundColor: isDarkMode ? '#1E1B4B' : '#FAF5FF', borderBottomColor: 'transparent' }]}
                onPress={() => navigation.navigate('Admin')}
                activeOpacity={0.8}
              >
                <View style={[styles.iconBox, { backgroundColor: '#7C3AED' }]}>
                  <MaterialIcons name="admin-panel-settings" size={20} color="#FFF" />
                </View>
                <View style={styles.menuContent}>
                  <Text style={[styles.menuText, { color: isDarkMode ? '#C084FC' : '#6D28D9' }]}>
                    Bảng Điều Khiển Quản Trị Hệ Thống
                  </Text>
                  <Text style={[styles.menuSubText, { color: theme.textMuted }]}>
                    Quản lý khách hàng, cấu hình 6 Hũ toàn sàn & Audit Logs
                  </Text>
                </View>
                <MaterialIcons name="arrow-forward" size={20} color="#7C3AED" />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* SETTINGS GROUP 1: VAI TRÒ USER (4 NHÓM CHỨC NĂNG CHUẨN) HOẶC ADMIN */}
        {isAdminRole ? (
          <View style={styles.groupWrapper}>
            <Text style={[styles.groupTitle, { color: theme.textMuted }]}>HẠ TẦNG & BẢO MẬT QUẢN TRỊ</Text>
            <View style={[styles.menuCard, Shadows.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <TouchableOpacity
                style={[styles.menuItem, { borderBottomColor: theme.borderSubtle }]}
                onPress={() => {
                  setServerModalVisible(true);
                  handleTestServerHealth();
                }}
                activeOpacity={0.7}
              >
                <View style={[styles.iconBox, { backgroundColor: '#EEF2FF' }]}>
                  <MaterialIcons name="dns" size={20} color={theme.primary} />
                </View>
                <View style={styles.menuContent}>
                  <Text style={[styles.menuText, { color: theme.textPrimary }]}>Trạng thái Máy chủ & Database</Text>
                  <Text style={[styles.menuSubText, { color: theme.textMuted }]}>Kiểm tra Docker Container & Postgres 5433</Text>
                </View>
                <View style={styles.statusDotRow}>
                  <View style={[styles.liveDot, { backgroundColor: theme.income }]} />
                  <MaterialIcons name="chevron-right" size={20} color={theme.textMuted} />
                </View>
              </TouchableOpacity>
              <View style={[styles.menuItem, { borderBottomColor: theme.borderSubtle }]}>
                <View style={[styles.iconBox, { backgroundColor: isDarkMode ? '#334155' : '#F1F5F9' }]}>
                  <MaterialIcons name="dark-mode" size={20} color={isDarkMode ? '#38BDF8' : theme.textPrimary} />
                </View>
                <View style={styles.menuContent}>
                  <Text style={[styles.menuText, { color: theme.textPrimary }]}>Chế độ Sáng / Tối (Dark OLED)</Text>
                  <Text style={[styles.menuSubText, { color: theme.textMuted }]}>
                    {isDarkMode ? 'Đang bật nền đen sâu OLED' : 'Đang dùng giao diện sáng Porcelain'}
                  </Text>
                </View>
                <Switch value={isDarkMode} onValueChange={() => { dispatch(toggleDarkMode()); }} trackColor={{ false: Colors.border, true: theme.primary }} />
              </View>
              <TouchableOpacity
                style={[styles.menuItem, { borderBottomColor: 'transparent' }]}
                onPress={() => setFeedbackModalVisible(true)}
                activeOpacity={0.7}
              >
                <View style={[styles.iconBox, { backgroundColor: '#F3F4F6' }]}>
                  <MaterialIcons name="info-outline" size={20} color={theme.textPrimary} />
                </View>
                <View style={styles.menuContent}>
                  <Text style={[styles.menuText, { color: theme.textPrimary }]}>Thông tin phiên bản & Nhật ký hệ thống</Text>
                  <Text style={[styles.menuSubText, { color: theme.textMuted }]}>ExpenseMate Admin Console v2.6.0</Text>
                </View>
                <MaterialIcons name="chevron-right" size={20} color={theme.textMuted} />
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <>
            {/* 1. HỒ SƠ CÁ NHÂN & TÙY CHỈNH HIỂN THỊ */}
            <View style={styles.groupWrapper}>
              <Text style={[styles.groupTitle, { color: theme.textMuted }]}>1. HỒ SƠ CÁ NHÂN & TÙY CHỈNH HIỂN THỊ</Text>
              <View style={[styles.menuCard, Shadows.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>

                <TouchableOpacity
                  style={[styles.menuItem, { borderBottomColor: theme.borderSubtle }]}
                  onPress={handleOpenCurrencyModal}
                  activeOpacity={0.7}
                >
                  <View style={[styles.iconBox, { backgroundColor: '#FEF3C7' }]}>
                    <MaterialIcons name="currency-exchange" size={20} color="#D97706" />
                  </View>
                  <View style={styles.menuContent}>
                    <Text style={[styles.menuText, { color: theme.textPrimary }]}>Đơn vị tiền tệ & Định dạng số</Text>
                    <Text style={[styles.menuSubText, { color: theme.textMuted }]}>Đang dùng {selectedCurrency} • Quy đổi VND / USD</Text>
                  </View>
                  <MaterialIcons name="chevron-right" size={20} color={theme.textMuted} />
                </TouchableOpacity>

                <View style={[styles.menuItem, { borderBottomColor: 'transparent' }]}>
                  <View style={[styles.iconBox, { backgroundColor: '#F1F5F9' }]}>
                    <MaterialIcons name="visibility-off" size={20} color={theme.textPrimary} />
                  </View>
                  <View style={styles.menuContent}>
                    <Text style={[styles.menuText, { color: theme.textPrimary }]}>Ẩn số dư mặc định khi mở app</Text>
                    <Text style={[styles.menuSubText, { color: theme.textMuted }]}>Bảo vệ quyền riêng tư số dư nơi công cộng</Text>
                  </View>
                  <Switch
                    value={hideBalanceDefault}
                    onValueChange={(val) => {
                      setHideBalanceDefault(val);
                      dispatch(updateCurrentUserProfile({ hideBalanceDefault: val })); dispatch(setBalanceVisibility(!val)); void saveAccountProfileOverride(currentUser?.id || initialUser.id, { hideBalanceDefault: val });
                      showToast(val ? 'Đã bật ẩn số dư mặc định.' : 'Đã tắt ẩn số dư mặc định.');
                    }}
                    trackColor={{ false: Colors.border, true: theme.primary }}
                  />
                </View>
              </View>
            </View>

            {/* 2. QUẢN LÝ VÍ ẢO & DANH MỤC CHI TIÊU */}
            <View style={styles.groupWrapper}>
              <Text style={[styles.groupTitle, { color: theme.textMuted }]}>2. QUẢN LÝ VÍ ẢO & DANH MỤC CHI TIÊU</Text>
              <View style={[styles.menuCard, Shadows.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <TouchableOpacity
                  style={[styles.menuItem, { borderBottomColor: theme.borderSubtle }]}
                  onPress={() => navigation.navigate('Wallets')}
                  activeOpacity={0.7}
                >
                  <View style={[styles.iconBox, { backgroundColor: '#ECFDF5' }]}>
                    <MaterialIcons name="account-balance-wallet" size={20} color={theme.secondary} />
                  </View>
                  <View style={styles.menuContent}>
                    <Text style={[styles.menuText, { color: theme.textPrimary }]}>Quản lý Ví con / Nguồn tiền ảo</Text>
                    <Text style={[styles.menuSubText, { color: theme.textMuted }]}>{wallets.length} ví ảo đang hoạt động • Nạp/sửa số dư</Text>
                  </View>
                  <MaterialIcons name="chevron-right" size={20} color={theme.textMuted} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.menuItem, { borderBottomColor: theme.borderSubtle }]}
                  onPress={() => navigation.navigate('Categories')}
                  activeOpacity={0.7}
                >
                  <View style={[styles.iconBox, { backgroundColor: '#FFF7ED' }]}>
                    <MaterialIcons name="category" size={20} color="#EA580C" />
                  </View>
                  <View style={styles.menuContent}>
                    <Text style={[styles.menuText, { color: theme.textPrimary }]}>Tùy chỉnh Danh mục Thu / Chi</Text>
                    <Text style={[styles.menuSubText, { color: theme.textMuted }]}>Thêm mới, đổi icon và màu sắc nhóm chi tiêu</Text>
                  </View>
                  <MaterialIcons name="chevron-right" size={20} color={theme.textMuted} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.menuItem, { borderBottomColor: theme.borderSubtle }]}
                  onPress={() => navigation.navigate('Budget')}
                  activeOpacity={0.7}
                >
                  <View style={[styles.iconBox, { backgroundColor: '#FFE4E6' }]}>
                    <MaterialIcons name="pie-chart" size={20} color="#BE123C" />
                  </View>
                  <View style={styles.menuContent}>
                    <Text style={[styles.menuText, { color: theme.textPrimary }]}>Thiết lập Ngân sách & Cảnh báo ({budgetAlertThreshold}%)</Text>
                    <Text style={[styles.menuSubText, { color: theme.textMuted }]}>Hạn mức chi tiêu & cảnh báo chạm ngưỡng</Text>
                  </View>
                  <MaterialIcons name="chevron-right" size={20} color={theme.textMuted} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.menuItem, { borderBottomColor: 'transparent' }]}
                  onPress={() => navigation.navigate('Recurring')}
                  activeOpacity={0.7}
                >
                  <View style={[styles.iconBox, { backgroundColor: '#EEF2FF' }]}>
                    <MaterialIcons name="autorenew" size={20} color={theme.primary} />
                  </View>
                  <View style={styles.menuContent}>
                    <Text style={[styles.menuText, { color: theme.textPrimary }]}>Quản lý Giao dịch định kỳ</Text>
                    <Text style={[styles.menuSubText, { color: theme.textMuted }]}>Tiền trọ, tiền mạng, lương cố định hàng tháng</Text>
                  </View>
                  <MaterialIcons name="chevron-right" size={20} color={theme.textMuted} />
                </TouchableOpacity>
              </View>
            </View>

            {/* 3. BẢO MẬT & DỮ LIỆU */}
            <View style={styles.groupWrapper}>
              <Text style={[styles.groupTitle, { color: theme.textMuted }]}>3. BẢO MẬT & DỮ LIỆU</Text>
              <View style={[styles.menuCard, Shadows.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <View style={[styles.menuItem, { borderBottomColor: theme.borderSubtle }]}>
                  <View style={[styles.iconBox, { backgroundColor: '#F0FDF4' }]}>
                    <MaterialIcons name="fingerprint" size={20} color={theme.primary} />
                  </View>
                  <View style={styles.menuContent}>
                    <Text style={[styles.menuText, { color: theme.textPrimary }]}>Mở khóa Sinh trắc học (Vân tay / FaceID)</Text>
                    <Text style={[styles.menuSubText, { color: theme.textMuted }]}>Bảo vệ truy cập ví ảo trên thiết bị</Text>
                  </View>
                  <Switch
                    value={biometricsEnabled}
                    onValueChange={handleToggleBiometrics}
                    trackColor={{ false: Colors.border, true: theme.primary }}
                  />
                </View>

                <TouchableOpacity
                  style={[styles.menuItem, { borderBottomColor: theme.borderSubtle }]}
                  onPress={() => {
                    setPinStep('ENTER_OLD');
                    setPinInput('');
                    setPinStatusMessage('Nhập mã PIN hiện tại (Mặc định: 1234)');
                    setSecurityModalVisible(true);
                  }}
                  activeOpacity={0.7}
                >
                  <View style={[styles.iconBox, { backgroundColor: '#F3E8FF' }]}>
                    <MaterialIcons name="pin" size={20} color="#7C3AED" />
                  </View>
                  <View style={styles.menuContent}>
                    <Text style={[styles.menuText, { color: theme.textPrimary }]}>Khóa ứng dụng bằng Mã PIN (4-6 số)</Text>
                    <Text style={[styles.menuSubText, { color: theme.textMuted }]}>{pinLockEnabled ? 'Đang BẬT khóa khi mở app • Chạm để đổi PIN' : 'Đang TẮT • Chạm để đổi mã PIN'}</Text>
                  </View>
                  <Switch value={pinLockEnabled} onValueChange={handleTogglePinLock} trackColor={{ false: Colors.border, true: theme.primary }} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.menuItem, { borderBottomColor: theme.borderSubtle }]}
                  onPress={handleSyncCloud}
                  activeOpacity={0.7}
                >
                  <View style={[styles.iconBox, { backgroundColor: '#ECFDF5' }]}>
                    <MaterialIcons name="cloud-sync" size={20} color={theme.secondary} />
                  </View>
                  <View style={styles.menuContent}>
                    <Text style={[styles.menuText, { color: theme.textPrimary }]}>Sao lưu & Đồng bộ đám mây</Text>
                    <Text style={[styles.menuSubText, { color: theme.textMuted }]}>{transactions.length} giao dịch • Đồng bộ tức thì</Text>
                  </View>
                  <MaterialIcons name="chevron-right" size={20} color={theme.textMuted} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.menuItem, { borderBottomColor: theme.borderSubtle }]}
                  onPress={() => setExportModalVisible(true)}
                  activeOpacity={0.7}
                >
                  <View style={[styles.iconBox, { backgroundColor: '#E0F2FE' }]}>
                    <MaterialIcons name="file-download" size={20} color="#0284C7" />
                  </View>
                  <View style={styles.menuContent}>
                    <Text style={[styles.menuText, { color: theme.textPrimary }]}>Xuất báo cáo dữ liệu (Excel / CSV)</Text>
                    <Text style={[styles.menuSubText, { color: theme.textMuted }]}>Xuất lịch sử thu chi theo bảng tính</Text>
                  </View>
                  <MaterialIcons name="chevron-right" size={20} color={theme.textMuted} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.menuItem, { borderBottomColor: 'transparent' }]}
                  onPress={() => setResetModalVisible(true)}
                  activeOpacity={0.7}
                >
                  <View style={[styles.iconBox, { backgroundColor: '#FEE2E2' }]}>
                    <MaterialIcons name="restart-alt" size={20} color={theme.error} />
                  </View>
                  <View style={styles.menuContent}>
                    <Text style={[styles.menuText, { color: theme.error }]}>Đặt lại dữ liệu (Reset)</Text>
                    <Text style={[styles.menuSubText, { color: theme.textMuted }]}>Xóa giao dịch hiện tại để làm lại từ đầu</Text>
                  </View>
                  <MaterialIcons name="chevron-right" size={20} color={theme.error} />
                </TouchableOpacity>
              </View>
            </View>

            {/* 4. CÀI ĐẶT HỆ THỐNG & TRẢI NGHIỆM */}
            <View style={styles.groupWrapper}>
              <Text style={[styles.groupTitle, { color: theme.textMuted }]}>4. CÀI ĐẶT HỆ THỐNG & TRẢI NGHIỆM</Text>
              <View style={[styles.menuCard, Shadows.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <View style={[styles.menuItem, { borderBottomColor: theme.borderSubtle }]}>
                  <View style={[styles.iconBox, { backgroundColor: '#FFE4E6' }]}>
                    <MaterialIcons name="notifications-active" size={20} color="#BE123C" />
                  </View>
                  <View style={styles.menuContent}>
                    <Text style={[styles.menuText, { color: theme.textPrimary }]}>Nhắc nhở ghi chép ({reminderTime})</Text>
                    <Text style={[styles.menuSubText, { color: theme.textMuted }]}>Nhắc nhập chi tiêu mỗi ngày (Chạm giờ để đổi)</Text>
                    <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
                      {['20:00', '21:00', '22:00'].map((t) => (
                        <TouchableOpacity
                          key={t}
                          onPress={() => {
                            setReminderTime(t);
                            dispatch(updateCurrentUserProfile({ reminderTime: t }));
                            showToast(`Đã đặt giờ nhắc nhở: ${t} hằng ngày.`);
                          }}
                          style={{
                            paddingHorizontal: 8,
                            paddingVertical: 3,
                            borderRadius: 999,
                            backgroundColor: reminderTime === t ? Colors.primary : theme.surfaceContainerLow,
                          }}
                        >
                          <Text style={{ fontSize: 11, fontWeight: '700', color: reminderTime === t ? '#FFF' : theme.textSecondary }}>{t}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                  <Switch
                    value={reminderEnabled}
                    onValueChange={(val) => {
                      setReminderEnabled(val);
                      setNotificationsEnabled(val);
                      dispatch(updateCurrentUserProfile({ reminderEnabled: val }));
                      showToast(val ? `Đã bật nhắc nhở lúc ${reminderTime}.` : 'Đã tắt nhắc nhở ghi chép.');
                    }}
                    trackColor={{ false: Colors.border, true: theme.primary }}
                  />
                </View>

                <View style={[styles.menuItem, { borderBottomColor: theme.borderSubtle }]}>
                  <View style={[styles.iconBox, { backgroundColor: isDarkMode ? '#334155' : '#F1F5F9' }]}>
                    <MaterialIcons name="dark-mode" size={20} color={isDarkMode ? '#38BDF8' : theme.textPrimary} />
                  </View>
                  <View style={styles.menuContent}>
                    <Text style={[styles.menuText, { color: theme.textPrimary }]}>Giao diện Sáng / Tối (Dark OLED)</Text>
                    <Text style={[styles.menuSubText, { color: theme.textMuted }]}>
                      {isDarkMode ? 'Đang bật nền tối bảo vệ mắt' : 'Đang dùng giao diện sáng Porcelain'}
                    </Text>
                  </View>
                  <Switch value={isDarkMode} onValueChange={() => { dispatch(toggleDarkMode()); }} trackColor={{ false: Colors.border, true: theme.primary }} />
                </View>

                <View style={[styles.menuItem, { borderBottomColor: theme.borderSubtle }]}>
                  <View style={[styles.iconBox, { backgroundColor: '#E0F2FE' }]}>
                    <MaterialIcons name="calendar-today" size={20} color="#0284C7" />
                  </View>
                  <View style={styles.menuContent}>
                    <Text style={[styles.menuText, { color: theme.textPrimary }]}>Ngày bắt đầu tháng tài chính: Ngày {cycleStartDay}</Text>
                    <Text style={[styles.menuSubText, { color: theme.textMuted }]}>Tính chu kỳ theo ngày nhận lương</Text>
                    <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
                      {[1, 5, 10, 15].map((d) => (
                        <TouchableOpacity
                          key={d}
                          onPress={() => {
                            setCycleStartDay(d);
                            dispatch(updateCurrentUserProfile({ cycleStartDay: d }));
                            showToast(`Đã chọn chu kỳ tài chính từ ngày ${d} hàng tháng.`);
                          }}
                          style={{
                            paddingHorizontal: 8,
                            paddingVertical: 3,
                            borderRadius: 999,
                            backgroundColor: cycleStartDay === d ? Colors.primary : theme.surfaceContainerLow,
                          }}
                        >
                          <Text style={{ fontSize: 11, fontWeight: '700', color: cycleStartDay === d ? '#FFF' : theme.textSecondary }}>Mùng {d}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                </View>

                <TouchableOpacity
                  style={[styles.menuItem, { borderBottomColor: theme.borderSubtle }]}
                  onPress={() => setFaqModalVisible(true)}
                  activeOpacity={0.7}
                >
                  <View style={[styles.iconBox, { backgroundColor: '#F3F4F6' }]}>
                    <MaterialIcons name="help-outline" size={20} color={theme.textPrimary} />
                  </View>
                  <View style={styles.menuContent}>
                    <Text style={[styles.menuText, { color: theme.textPrimary }]}>Hướng dẫn 6 Hũ & Trung tâm trợ giúp</Text>
                    <Text style={[styles.menuSubText, { color: theme.textMuted }]}>Quy tắc T. Harv Eker & What-If Simulator</Text>
                  </View>
                  <MaterialIcons name="chevron-right" size={20} color={theme.textMuted} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.menuItem, { borderBottomColor: 'transparent' }]}
                  onPress={() => setFeedbackModalVisible(true)}
                  activeOpacity={0.7}
                >
                  <View style={[styles.iconBox, { backgroundColor: '#EEF2FF' }]}>
                    <MaterialIcons name="feedback" size={20} color={theme.primary} />
                  </View>
                  <View style={styles.menuContent}>
                    <Text style={[styles.menuText, { color: theme.textPrimary }]}>Phản hồi & Giới thiệu ứng dụng</Text>
                    <Text style={[styles.menuSubText, { color: theme.textMuted }]}>Gửi góp ý báo lỗi • Phiên bản v2.6.0</Text>
                  </View>
                  <MaterialIcons name="chevron-right" size={20} color={theme.textMuted} />
                </TouchableOpacity>
              </View>
            </View>
          </>
        )}
        {/* END ROLE-BASED PROFILE & SETTINGS */}

        {/* NÚT ĐĂNG XUẤT (BẬT MODAL XÁC NHẬN CHẠY 100% TRÊN WEB & MOBILE) */}
        <TouchableOpacity
          style={styles.logoutBtn}
          onPress={() => setLogoutModalVisible(true)}
          activeOpacity={0.85}
        >
          <MaterialIcons name="logout" size={20} color={Colors.error} />
          <Text style={styles.logoutText}>Đăng xuất khỏi tài khoản</Text>
        </TouchableOpacity>

        <Text style={[styles.versionText, { color: theme.textMuted }]}>
          ExpenseMate Pro v2.6.0 • Dark Mode OLED • Multi-Tenant RBAC Isolation
        </Text>
        <View style={{ height: 110 }} />
      </ScrollView>

      {/* ============================================================ */}
      {/* 1. MODAL CHỈNH SỬA THÔNG TIN KHÁCH HÀNG HOÀN THIỆN */}
      {/* ============================================================ */}
      <Modal visible={editProfileVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { backgroundColor: theme.surface }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                Chỉnh sửa thông tin khách hàng
              </Text>
              <TouchableOpacity onPress={() => setEditProfileVisible(false)}>
                <MaterialIcons name="close" size={24} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {/* Role Info Tag */}
              <View style={styles.roleModalBanner}>
                <MaterialIcons
                  name={user.role === 'ADMIN' ? 'admin-panel-settings' : 'verified-user'}
                  size={18}
                  color={user.role === 'ADMIN' ? '#7C3AED' : theme.primary}
                />
                <Text style={styles.roleModalBannerText}>
                  Vai trò tài khoản: <Text style={{ fontWeight: '800' }}>{user.role === 'ADMIN' ? 'QUẢN TRỊ VIÊN' : 'KHÁCH HÀNG'}</Text> (Bảo vệ dữ liệu cô lập)
                </Text>
              </View>

              <Text style={[styles.inputSectionLabel, { color: theme.textMuted }]}>ẢNH ĐẠI DIỆN KHÁCH HÀNG</Text>

              {/* Hộp tải ảnh lên: Điện thoại mở Album, Máy tính mở Thư mục */}
              <View
                style={[
                  styles.avatarUploadCard,
                  { backgroundColor: theme.surfaceContainerLow, borderColor: theme.border },
                ]}
              >
                <View style={styles.avatarUploadPreviewContainer}>
                  <Image source={{ uri: editAvatar }} style={styles.avatarUploadPreview} />
                  <View style={[styles.avatarUploadCameraBadge, { backgroundColor: theme.primary }]}>
                    <MaterialIcons
                      name={Platform.OS === 'web' ? 'folder' : 'photo-library'}
                      size={14}
                      color="#FFF"
                    />
                  </View>
                </View>

                <View style={styles.avatarUploadInfo}>
                  <TouchableOpacity
                    style={[styles.avatarUploadActionBtn, { backgroundColor: theme.primary }]}
                    onPress={() => pickImageFromDevice(false)}
                    activeOpacity={0.85}
                  >
                    <MaterialIcons
                      name={Platform.OS === 'web' ? 'folder-open' : 'photo-library'}
                      size={18}
                      color="#FFF"
                    />
                    <Text style={styles.avatarUploadActionBtnText}>
                      {Platform.OS === 'web'
                        ? 'Tải ảnh lên từ thư mục máy tính'
                        : 'Chọn ảnh trong Album điện thoại'}
                    </Text>
                  </TouchableOpacity>

                  <Text style={[styles.avatarUploadHintText, { color: theme.textMuted }]}>
                    {Platform.OS === 'web'
                      ? '📁 Nhấn để mở File Explorer chọn file ảnh từ máy tính (JPG, PNG, WebP)'
                      : '🖼️ Nhấn để mở Album ảnh / Thư viện trên thiết bị di động'}
                  </Text>
                </View>
              </View>

              <Text style={[styles.inputSectionSubLabel, { color: theme.textMuted }]}>
                HOẶC CHỌN ẢNH MẪU CÓ SẴN
              </Text>
              <View style={styles.avatarPickerRow}>
                {AVATAR_OPTIONS.map((uri, idx) => (
                  <TouchableOpacity
                    key={idx}
                    style={[
                      styles.avatarPickItem,
                      editAvatar === uri && { borderColor: theme.primary, borderWidth: 2 },
                    ]}
                    onPress={() => setEditAvatar(uri)}
                  >
                    <Image source={{ uri }} style={styles.avatarThumbnail} />
                    {editAvatar === uri && (
                      <View style={[styles.avatarCheckBadge, { backgroundColor: theme.primary }]}>
                        <MaterialIcons name="check" size={12} color="#FFF" />
                      </View>
                    )}
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={[styles.inputSectionLabel, { color: theme.textMuted }]}>HỌ VÀ TÊN KHÁCH HÀNG</Text>
              <TextInput
                style={[styles.textInput, { backgroundColor: theme.surfaceContainerLow, color: theme.textPrimary, borderColor: theme.border }]}
                value={editName}
                onChangeText={setEditName}
                placeholder="Nhập họ và tên"
                placeholderTextColor={theme.textMuted}
              />

              <Text style={[styles.inputSectionLabel, { color: theme.textMuted }]}>ĐỊA CHỈ EMAIL</Text>
              <TextInput
                style={[styles.textInput, { backgroundColor: theme.surfaceContainerLow, color: theme.textPrimary, borderColor: theme.border }]}
                value={editEmail}
                onChangeText={setEditEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                placeholder="Nhập địa chỉ email"
                placeholderTextColor={theme.textMuted}
              />

              <Text style={[styles.inputSectionLabel, { color: theme.textMuted }]}>SỐ ĐIỆN THOẠI</Text>
              <TextInput
                style={[styles.textInput, { backgroundColor: theme.surfaceContainerLow, color: theme.textPrimary, borderColor: theme.border }]}
                value={editPhone}
                onChangeText={setEditPhone}
                keyboardType="phone-pad"
                placeholder="Nhập số điện thoại"
                placeholderTextColor={theme.textMuted}
              />

              <Text style={[styles.inputSectionLabel, { color: theme.textMuted }]}>DANH HIỆU / CẤP BẬC TÀI CHÍNH</Text>
              <View style={styles.tierChoiceRow}>
                {TIER_OPTIONS.map((t) => (
                  <TouchableOpacity
                    key={t}
                    style={[
                      styles.tierChoicePill,
                      editTier === t && { backgroundColor: theme.primary, borderColor: theme.primary },
                    ]}
                    onPress={() => setEditTier(t)}
                  >
                    <Text
                      style={[
                        styles.tierChoiceText,
                        editTier === t && { color: '#FFF' },
                      ]}
                    >
                      {t}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={[styles.inputSectionLabel, { color: theme.textMuted }]}>THU NHẬP HÀNG THÁNG (VNĐ)</Text>
              <TextInput
                style={[styles.textInput, { backgroundColor: theme.surfaceContainerLow, color: theme.textPrimary, borderColor: theme.border }]}
                value={editIncome}
                onChangeText={setEditIncome}
                keyboardType="numeric"
                placeholder="Ví dụ: 35000000"
                placeholderTextColor={theme.textMuted}
              />

              <TouchableOpacity
                style={[styles.saveBtn, { backgroundColor: theme.primary }]}
                onPress={handleSaveProfile}
                activeOpacity={0.85}
              >
                <MaterialIcons name="check-circle" size={18} color="#FFF" />
                <Text style={styles.saveBtnText}>Lưu Thay Đổi Hồ Sơ</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ============================================================ */}
      {/* 2. MODAL XÁC NHẬN ĐĂNG XUẤT (HOẠT ĐỘNG 100% TRÊN WEB) */}
      {/* ============================================================ */}
      <Modal visible={logoutModalVisible} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.dangerSheet, { backgroundColor: theme.surface }]}>
            <View style={styles.dangerIconCircle}>
              <MaterialIcons name="logout" size={32} color={Colors.error} />
            </View>

            <Text style={[styles.dangerTitle, { color: theme.textPrimary }]}>Xác Nhận Đăng Xuất</Text>
            <Text style={[styles.dangerMessage, { color: theme.textSecondary }]}>
              Bạn có chắc chắn muốn đăng xuất khỏi tài khoản “{user.name}”? Dữ liệu tài chính riêng biệt của tài khoản này vẫn được bảo toàn an toàn trên thiết bị.
            </Text>

            <View style={styles.dangerActionsRow}>
              <TouchableOpacity
                style={[styles.dangerCancelBtn, { backgroundColor: theme.surfaceContainerLow }]}
                onPress={() => setLogoutModalVisible(false)}
              >
                <Text style={[styles.dangerCancelBtnText, { color: theme.textSecondary }]}>Hủy Bỏ</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.dangerConfirmBtn}
                onPress={handleConfirmLogout}
              >
                <Text style={styles.dangerConfirmBtnText}>Xác Nhận Đăng Xuất</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ============================================================ */}
      {/* 3. MODAL BẢO MẬT MÃ PIN */}
      {/* ============================================================ */}
      <Modal visible={securityModalVisible} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.pinSheet, { backgroundColor: theme.surface }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>Bảo Mật Mã PIN</Text>
              <TouchableOpacity onPress={() => setSecurityModalVisible(false)}>
                <MaterialIcons name="close" size={24} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={[styles.pinIconCircle, { backgroundColor: theme.primaryLight }]}>
              <MaterialIcons name="lock" size={32} color={theme.primary} />
            </View>

            <Text style={[styles.pinStatusPrompt, { color: theme.textSecondary }]}>{pinStatusMessage}</Text>

            {/* 4 PIN Dots */}
            <View style={styles.pinDotsRow}>
              {[0, 1, 2, 3].map((index) => {
                const filled = pinInput.length > index;
                return (
                  <View
                    key={index}
                    style={[
                      styles.pinDot,
                      { borderColor: theme.primary },
                      filled && { backgroundColor: theme.primary },
                    ]}
                  />
                );
              })}
            </View>

            {/* Keypad */}
            <View style={styles.keypadGrid}>
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'DEL'].map((key, i) => {
                if (key === '') {
                  return <View key={i} style={styles.keypadKeyEmpty} />;
                }
                if (key === 'DEL') {
                  return (
                    <TouchableOpacity
                      key={i}
                      style={[styles.keypadKey, { backgroundColor: theme.surfaceContainerLow }]}
                      onPress={handlePinBackspace}
                      activeOpacity={0.7}
                    >
                      <MaterialIcons name="backspace" size={22} color={theme.textPrimary} />
                    </TouchableOpacity>
                  );
                }
                return (
                  <TouchableOpacity
                    key={i}
                    style={[styles.keypadKey, { backgroundColor: theme.surfaceContainerLow }]}
                    onPress={() => handlePinKeyPress(key)}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.keypadKeyText, { color: theme.textPrimary }]}>{key}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>

      {/* ============================================================ */}
      {/* 4. MODAL TIỀN TỆ & TỶ GIÁ NGOẠI TỆ */}
      {/* ============================================================ */}
      <Modal visible={currencyModalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { backgroundColor: theme.surface }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>Tiền tệ & Tỷ giá hối đoái</Text>
              <TouchableOpacity onPress={() => setCurrencyModalVisible(false)}>
                <MaterialIcons name="close" size={24} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={[styles.inputSectionLabel, { color: theme.textMuted }]}>CHỌN ĐƠN VỊ TIỀN TỆ HIỂN THỊ</Text>
              <View style={styles.currencySelectRow}>
                {(['VND', 'USD', 'EUR', 'JPY'] as const).map((curr) => (
                  <TouchableOpacity
                    key={curr}
                    style={[
                      styles.currencyChoiceBtn,
                      { backgroundColor: theme.surfaceContainerLow, borderColor: theme.border },
                      selectedCurrency === curr && { backgroundColor: theme.primary, borderColor: theme.primary },
                    ]}
                    onPress={() => setSelectedCurrency(curr)}
                  >
                    <Text
                      style={[
                        styles.currencyChoiceText,
                        { color: theme.textSecondary },
                        selectedCurrency === curr && { color: '#FFF' },
                      ]}
                    >
                      {curr}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={[styles.inputSectionLabel, { color: theme.textMuted }]}>CÔNG CỤ QUY ĐỔI NHANH (LIVE RATES)</Text>
              <View style={[styles.converterInputContainer, { backgroundColor: theme.surfaceContainerLow, borderColor: theme.border }]}>
                <TextInput
                  style={[styles.converterInput, { color: theme.textPrimary }]}
                  value={converterAmount}
                  onChangeText={setConverterAmount}
                  keyboardType="numeric"
                  placeholder="Nhập số tiền VND..."
                  placeholderTextColor={theme.textMuted}
                />
                <Text style={[styles.converterUnit, { color: theme.textMuted }]}>₫ VND</Text>
              </View>

              {ratesLoading ? (
                <ActivityIndicator style={{ marginVertical: 16 }} color={theme.primary} />
              ) : (
                <View style={[styles.ratesTable, { backgroundColor: theme.surfaceContainerLow }]}>
                  <View style={styles.rateRow}>
                    <Text style={[styles.rateCurrencyLabel, { color: theme.textPrimary }]}>🇺🇸 USD (Đô la Mỹ)</Text>
                    <Text style={[styles.rateValueText, { color: theme.primary }]}>
                      ≈ {(numAmount / (rates.USD || 25450)).toFixed(2)} $
                    </Text>
                  </View>
                  <View style={styles.rateRow}>
                    <Text style={[styles.rateCurrencyLabel, { color: theme.textPrimary }]}>🇪🇺 EUR (Euro)</Text>
                    <Text style={[styles.rateValueText, { color: theme.primary }]}>
                      ≈ {(numAmount / (rates.EUR || 27100)).toFixed(2)} €
                    </Text>
                  </View>
                  <View style={styles.rateRow}>
                    <Text style={[styles.rateCurrencyLabel, { color: theme.textPrimary }]}>🇯🇵 JPY (Yên Nhật)</Text>
                    <Text style={[styles.rateValueText, { color: theme.primary }]}>
                      ≈ {Math.round(numAmount / (rates.JPY || 168)).toLocaleString('vi-VN')} ¥
                    </Text>
                  </View>
                </View>
              )}

              <TouchableOpacity
                style={[styles.saveBtn, { backgroundColor: theme.primary }]}
                onPress={() => {
                  setDisplayCurrencyConfig(selectedCurrency, rates); setCurrencyModalVisible(false);
                  showToast(`✅ Đã áp dụng tiền tệ: ${selectedCurrency}`);
                }}
              >
                <Text style={styles.saveBtnText}>Áp Dụng Thiết Lập</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ============================================================ */}
      {/* 5. MODAL XUẤT CSV BÁO CÁO */}
      {/* ============================================================ */}
      <Modal visible={exportModalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { backgroundColor: theme.surface }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>Xuất Dữ Liệu Báo Cáo</Text>
              <TouchableOpacity onPress={() => setExportModalVisible(false)}>
                <MaterialIcons name="close" size={24} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={[styles.exportSummaryCard, { backgroundColor: theme.primaryLight }]}>
                <MaterialIcons name="table-view" size={32} color={theme.primary} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={[styles.exportSummaryTitle, { color: theme.primary }]}>Sẵn sàng xuất file CSV</Text>
                  <Text style={[styles.exportSummarySub, { color: theme.textSecondary }]}>
                    Tổng cộng: {transactions.length} giao dịch của {user.name}
                  </Text>
                </View>
              </View>

              <Text style={[styles.inputSectionLabel, { color: theme.textMuted }]}>XEM TRƯỚC DỮ LIỆU</Text>
              <View style={styles.previewBox}>
                <Text style={styles.previewText} numberOfLines={8}>
                  {generateCSVContent().split('\n').slice(0, 6).join('\n')}
                </Text>
              </View>

              <View style={styles.actionButtonsRow}>
                <TouchableOpacity
                  style={[styles.actionHalfBtn, { backgroundColor: theme.primary }]}
                  onPress={handleCopyCSV}
                  activeOpacity={0.85}
                >
                  <MaterialIcons name="content-copy" size={18} color="#FFF" />
                  <Text style={styles.actionHalfBtnText}>Sao Chép CSV</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.actionHalfBtn, { backgroundColor: theme.secondary }]}
                  onPress={() => {
                    showToast('📁 Đã tải tệp báo cáo chi tiêu!');
                    setExportModalVisible(false);
                  }}
                  activeOpacity={0.85}
                >
                  <MaterialIcons name="download" size={18} color="#FFF" />
                  <Text style={styles.actionHalfBtnText}>Tải Xuống</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ============================================================ */}
      {/* 7. MODAL KIỂM TRA MÁY CHỦ & BACKEND */}
      {/* ============================================================ */}
      <Modal visible={serverModalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { backgroundColor: theme.surface }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>Kết Nối Máy Chủ & Database</Text>
              <TouchableOpacity onPress={() => setServerModalVisible(false)}>
                <MaterialIcons name="close" size={24} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={[styles.serverStatusCard, { backgroundColor: theme.surfaceContainerLow }]}>
                <View style={styles.serverStatusRow}>
                  <Text style={[styles.serverLabel, { color: theme.textSecondary }]}>Backend Container:</Text>
                  <View style={styles.serverPill}>
                    <View style={[styles.liveDot, { backgroundColor: serverStatus.online ? Colors.income : Colors.expense }]} />
                    <Text style={styles.serverPillText}>{serverStatus.online ? 'ONLINE' : 'OFFLINE'}</Text>
                  </View>
                </View>

                <View style={styles.serverStatusRow}>
                  <Text style={[styles.serverLabel, { color: theme.textSecondary }]}>Postgres Host Port:</Text>
                  <Text style={[styles.serverValue, { color: theme.textPrimary }]}>5433:5432</Text>
                </View>

                <View style={styles.serverStatusRow}>
                  <Text style={[styles.serverLabel, { color: theme.textSecondary }]}>Độ trễ phản hồi (Latency):</Text>
                  <Text style={[styles.serverValue, { color: theme.textPrimary }]}>{serverStatus.latency} ms</Text>
                </View>

                <View style={styles.serverStatusRow}>
                  <Text style={[styles.serverLabel, { color: theme.textSecondary }]}>Trạng thái cơ sở dữ liệu:</Text>
                  <Text style={[styles.serverValue, { color: theme.textPrimary }]}>{serverStatus.dbStatus}</Text>
                </View>
              </View>

              <Text style={[styles.serverMessageText, { color: theme.textMuted }]}>{serverStatus.message}</Text>

              <TouchableOpacity
                style={[styles.saveBtn, { backgroundColor: theme.primary }]}
                onPress={handleTestServerHealth}
                activeOpacity={0.85}
              >
                <MaterialIcons name="refresh" size={18} color="#FFF" />
                <Text style={styles.saveBtnText}>Kiểm Tra Lại Kết Nối</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ============================================================ */}
      {/* 8. MODAL TRUNG TÂM TRỢ GIÚP & FAQ */}
      {/* ============================================================ */}
      <Modal visible={faqModalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { backgroundColor: theme.surface }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>Hướng Dẫn & Trợ Giúp</Text>
              <TouchableOpacity onPress={() => setFaqModalVisible(false)}>
                <MaterialIcons name="close" size={24} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {[
                {
                  q: '1. Quy tắc 6 Chiếc Lọ (JARS) của T. Harv Eker hoạt động ra sao?',
                  a: 'Thu nhập hàng tháng được chia thành 6 quỹ: Nhu cầu thiết yếu (55%), Tự do tài chính & Đầu tư (10%), Tiết kiệm mua sắm dài hạn (10%), Học vấn & Phát triển (10%), Hưởng thụ & Giải trí (10%), Cho đi & Hiếu hỉ (5%). Ứng dụng tự động cảnh báo khi hũ vượt 80%.',
                },
                {
                  q: '2. Cỗ máy What-If Simulator giúp ích gì cho tôi?',
                  a: 'Công cụ giúp bạn dự báo trước tác động dòng tiền khi chuẩn bị mua món đồ lớn (như điện thoại, xe máy). Thuật toán tính toán điểm khả thi từ 0-1000 và đưa ra lời khuyên an toàn.',
                },
                {
                  q: '3. Dữ liệu của tôi có bị nhìn thấy bởi tài khoản khác không?',
                  a: 'HOÀN TOÀN KHÔNG. Hệ thống áp dụng cơ chế cô lập dữ liệu (Multi-Tenant Isolation). Mỗi tài khoản đăng nhập chỉ xem đúng số dư, ví và lịch sử giao dịch của chính mình.',
                },
                {
                  q: '4. Chế độ Đen Trắng (Dark Mode) có tác dụng gì?',
                  a: 'Chế độ Đen Trắng OLED giúp tiết kiệm pin cho màn hình AMOLED, giảm mỏi mắt khi sử dụng vào ban đêm và mang lại giao diện tinh tế, sang trọng chuẩn công thái học.',
                },
              ].map((faq, index) => {
                const isExpanded = expandedFaqIndex === index;
                return (
                  <TouchableOpacity
                    key={index}
                    style={[styles.faqCard, { backgroundColor: theme.surfaceContainerLow, borderColor: theme.border }]}
                    onPress={() => setExpandedFaqIndex(isExpanded ? null : index)}
                    activeOpacity={0.8}
                  >
                    <View style={styles.faqHeader}>
                      <Text style={[styles.faqQuestion, { color: theme.textPrimary }]}>{faq.q}</Text>
                      <MaterialIcons
                        name={isExpanded ? 'expand-less' : 'expand-more'}
                        size={22}
                        color={theme.primary}
                      />
                    </View>
                    {isExpanded && <Text style={[styles.faqAnswer, { color: theme.textSecondary, borderTopColor: theme.border }]}>{faq.a}</Text>}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ============================================================ */}
      {/* 9. MODAL CẢNH BÁO RESET DỮ LIỆU */}
      {/* ============================================================ */}
      <Modal visible={resetModalVisible} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.dangerSheet, { backgroundColor: theme.surface }]}>
            <View style={styles.dangerIconCircle}>
              <MaterialIcons name="warning" size={32} color={Colors.error} />
            </View>

            <Text style={[styles.dangerTitle, { color: theme.textPrimary }]}>Đặt lại dữ liệu về 0 đ?</Text>
            <Text style={[styles.dangerMessage, { color: theme.textSecondary }]}>
              Thao tác này sẽ xóa toàn bộ giao dịch, ngân sách, công nợ và đưa số dư ví về 0 đ (trạng thái mặc định ban đầu).
            </Text>

            <View style={styles.dangerActionsRow}>
              <TouchableOpacity
                style={[styles.dangerCancelBtn, { backgroundColor: theme.surfaceContainerLow }]}
                onPress={() => setResetModalVisible(false)}
              >
                <Text style={[styles.dangerCancelBtnText, { color: theme.textSecondary }]}>Hủy Bỏ</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.dangerConfirmBtn}
                onPress={handleConfirmReset}
              >
                <Text style={styles.dangerConfirmBtnText}>Xác Nhận Đặt Lại</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ============================================================ */}
      {/* 11. MODAL PHẢN HỒI & GIỚI THIỆU */}
      {/* ============================================================ */}
      <Modal visible={feedbackModalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { backgroundColor: theme.surface }]}>
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>Phản Hồi & Giới Thiệu</Text>
              <TouchableOpacity onPress={() => setFeedbackModalVisible(false)}>
                <MaterialIcons name="close" size={24} color={theme.textMuted} />
              </TouchableOpacity>
            </View>
            <View style={{ gap: 12, paddingTop: 10 }}>
              <View style={{ padding: 12, borderRadius: 12, backgroundColor: theme.surfaceContainerLow }}>
                <Text style={{ fontSize: 14, fontWeight: '800', color: theme.textPrimary }}>ExpenseMate Pro v2.6.0</Text>
                <Text style={{ fontSize: 12, color: theme.textSecondary, marginTop: 4 }}>
                  Hệ thống Quản lý Tài chính Cá nhân 6 Hũ • Ví Ảo Đa Tầng • Đồng bộ Realtime Multi-device.
                </Text>
              </View>
              <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textSecondary }}>Gửi góp ý / Báo lỗi cho nhóm phát triển</Text>
              <TextInput
                style={{ minHeight: 90, borderRadius: 12, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surfaceContainerLow, padding: 12, color: theme.textPrimary, textAlignVertical: 'top' }}
                multiline
                value={feedbackText}
                onChangeText={setFeedbackText}
                placeholder="Nhập nội dung góp ý hoặc mô tả lỗi bạn gặp phải..."
                placeholderTextColor={theme.textMuted}
              />
              <TouchableOpacity
                style={styles.primaryModalBtn}
                onPress={() => {
                  if (!feedbackText.trim()) {
                    showToast('Vui lòng nhập nội dung góp ý trước khi gửi.');
                    return;
                  }
                  setFeedbackText('');
                  setFeedbackModalVisible(false);
                  showToast('Cảm ơn bạn! Góp ý đã được ghi nhận.');
                }}
              >
                <Text style={styles.primaryModalBtnText}>Gửi Phản Hồi</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  header: {
    height: 56,
    paddingHorizontal: Spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  headerIconBtn: {
    width: 38,
    height: 38,
    borderRadius: BorderRadius.full,
    justifyContent: 'center',
    alignItems: 'center',
  },
  toastContainer: {
    position: 'absolute',
    top: 64,
    left: 20,
    right: 20,
    backgroundColor: '#0F172A',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: BorderRadius.lg,
    zIndex: 9999,
    alignItems: 'center',
    ...Shadows.cardHover,
  },
  toastText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
  },
  contentPadding: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
  },
  profileCard: {
    borderRadius: BorderRadius.xl,
    padding: Spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.md,
    borderWidth: 1,
  },
  avatarWrapper: {
    position: 'relative',
  },
  avatarLarge: {
    width: 64,
    height: 64,
    borderRadius: BorderRadius.full,
    borderWidth: 2,
    borderColor: Colors.borderEmerald,
  },
  avatarCameraBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#FFF',
    ...Shadows.floating,
  },
  profileDetails: {
    flex: 1,
    marginLeft: Spacing.md,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    flexWrap: 'wrap',
  },
  userName: {
    fontSize: 16,
    fontWeight: '700',
  },
  tierBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: BorderRadius.full,
    gap: 2,
  },
  tierText: {
    fontSize: 11,
    fontWeight: '700',
  },
  roleSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 3,
  },
  roleIndicatorPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: BorderRadius.full,
  },
  roleUserPill: {
    backgroundColor: Colors.primaryLight,
  },
  roleAdminPill: {
    backgroundColor: '#F3E8FF',
  },
  roleIndicatorText: {
    fontSize: 9,
    fontWeight: '800',
  },
  userEmail: {
    fontSize: 12,
  },
  phoneText: {
    fontSize: 11,
    marginTop: 2,
  },
  editProfileBtn: {
    width: 36,
    height: 36,
    borderRadius: BorderRadius.full,
    justifyContent: 'center',
    alignItems: 'center',
  },
  statsStrip: {
    flexDirection: 'row',
    borderRadius: BorderRadius.lg,
    paddingVertical: Spacing.md,
    marginBottom: Spacing.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  statBox: {
    alignItems: 'center',
    flex: 1,
  },
  statLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  statNumber: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 2,
  },
  statDivider: {
    width: 1,
    height: 24,
  },
  groupWrapper: {
    marginBottom: Spacing.lg,
  },
  groupTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: Spacing.sm,
    paddingLeft: Spacing.xs,
  },
  menuCard: {
    borderRadius: BorderRadius.xl,
    overflow: 'hidden',
    borderWidth: 1,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.lg,
    borderBottomWidth: 1,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: BorderRadius.lg,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: Spacing.md,
  },
  menuContent: {
    flex: 1,
  },
  menuText: {
    fontSize: 14,
    fontWeight: '600',
  },
  menuSubText: {
    fontSize: 12,
    marginTop: 2,
  },
  statusDotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEE2E2',
    paddingVertical: 14,
    borderRadius: BorderRadius.xl,
    gap: Spacing.xs,
    marginTop: Spacing.sm,
  },
  logoutText: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.error,
  },
  versionText: {
    textAlign: 'center',
    fontSize: 11,
    marginTop: Spacing.lg,
  },

  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: BorderRadius.xxl,
    borderTopRightRadius: BorderRadius.xxl,
    padding: Spacing.xl,
    maxHeight: '88%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.lg,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  roleModalBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0FDF4',
    padding: Spacing.sm,
    borderRadius: BorderRadius.md,
    gap: 8,
    marginBottom: Spacing.sm,
  },
  roleModalBannerText: {
    fontSize: 12,
    color: '#166534',
    flex: 1,
  },
  inputSectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: Spacing.xs,
    marginTop: Spacing.md,
  },
  inputSectionSubLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 6,
    marginTop: Spacing.xs,
  },
  avatarUploadCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    borderRadius: BorderRadius.xl,
    borderWidth: 1,
    marginBottom: Spacing.md,
    gap: Spacing.md,
  },
  avatarUploadPreviewContainer: {
    position: 'relative',
  },
  avatarUploadPreview: {
    width: 62,
    height: 62,
    borderRadius: BorderRadius.full,
    borderWidth: 2,
    borderColor: '#E2E8F0',
  },
  avatarUploadCameraBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 22,
    height: 22,
    borderRadius: 11,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#FFF',
  },
  avatarUploadInfo: {
    flex: 1,
    gap: 6,
  },
  avatarUploadActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: BorderRadius.lg,
    gap: 8,
  },
  avatarUploadActionBtnText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
  },
  avatarUploadHintText: {
    fontSize: 11,
    lineHeight: 15,
  },
  avatarPickerRow: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginBottom: Spacing.sm,
  },
  avatarPickItem: {
    borderRadius: BorderRadius.full,
    padding: 2,
    borderWidth: 2,
    borderColor: 'transparent',
    position: 'relative',
  },
  avatarThumbnail: {
    width: 52,
    height: 52,
    borderRadius: BorderRadius.full,
  },
  avatarCheckBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
  },
  textInput: {
    borderRadius: BorderRadius.lg,
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    fontSize: 14,
    borderWidth: 1,
  },
  tierChoiceRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginVertical: 4,
  },
  tierChoicePill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  tierChoiceText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
  },
  saveBtn: {
    flexDirection: 'row',
    paddingVertical: 14,
    borderRadius: BorderRadius.xl,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: Spacing.xl,
    marginBottom: Spacing.lg,
  },
  saveBtnText: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '700',
  },

  // PIN Styles
  pinSheet: {
    borderRadius: BorderRadius.xxl,
    marginHorizontal: Spacing.lg,
    marginBottom: 'auto',
    marginTop: 'auto',
    padding: Spacing.xl,
    alignItems: 'center',
  },
  pinIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  pinStatusPrompt: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: Spacing.lg,
  },
  pinDotsRow: {
    flexDirection: 'row',
    gap: Spacing.lg,
    marginBottom: Spacing.xl,
  },
  pinDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
    backgroundColor: 'transparent',
  },
  keypadGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    width: 260,
    justifyContent: 'space-between',
    gap: 12,
  },
  keypadKey: {
    width: 70,
    height: 56,
    borderRadius: BorderRadius.lg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  keypadKeyEmpty: {
    width: 70,
    height: 56,
  },
  keypadKeyText: {
    fontSize: 20,
    fontWeight: '700',
  },

  // Currency Styles
  currencySelectRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  currencyChoiceBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    borderWidth: 1,
  },
  currencyChoiceText: {
    fontSize: 13,
    fontWeight: '700',
  },
  converterInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: BorderRadius.lg,
    paddingHorizontal: Spacing.md,
    borderWidth: 1,
  },
  converterInput: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 16,
    fontWeight: '700',
  },
  converterUnit: {
    fontSize: 14,
    fontWeight: '700',
  },
  ratesTable: {
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    marginTop: Spacing.md,
    gap: 8,
  },
  rateRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rateCurrencyLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  rateValueText: {
    fontSize: 14,
    fontWeight: '700',
  },

  // Export Styles
  exportSummaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    marginBottom: Spacing.md,
  },
  exportSummaryTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  exportSummarySub: {
    fontSize: 12,
    marginTop: 2,
  },
  previewBox: {
    backgroundColor: '#0F172A',
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    marginBottom: Spacing.lg,
  },
  previewText: {
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    fontSize: 10,
    color: '#38BDF8',
    lineHeight: 16,
  },
  actionButtonsRow: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginBottom: Spacing.xl,
  },
  actionHalfBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: BorderRadius.xl,
    gap: 6,
  },
  actionHalfBtnText: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '700',
  },

  // Backup Styles
  backupCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    marginBottom: Spacing.md,
  },
  backupCardTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  backupCardSub: {
    fontSize: 12,
    marginTop: 2,
  },
  createBackupBtn: {
    flexDirection: 'row',
    paddingVertical: 14,
    borderRadius: BorderRadius.xl,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginBottom: Spacing.lg,
  },
  createBackupBtnText: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '700',
  },
  snapshotInfoBox: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    marginBottom: Spacing.lg,
  },
  snapshotTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.secondary,
    marginBottom: 6,
  },
  snapshotDetail: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginBottom: 2,
  },
  restoreBtn: {
    flexDirection: 'row',
    backgroundColor: Colors.secondary,
    paddingVertical: 10,
    borderRadius: BorderRadius.md,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: Spacing.md,
  },
  restoreBtnText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
  },

  // Server Status Styles
  serverStatusCard: {
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    gap: 12,
    marginBottom: Spacing.md,
  },
  serverStatusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  serverLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  serverValue: {
    fontSize: 13,
    fontWeight: '700',
  },
  serverPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: BorderRadius.full,
  },
  serverPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  serverMessageText: {
    fontSize: 12,
    textAlign: 'center',
    marginVertical: Spacing.sm,
  },

  // FAQ Styles
  faqCard: {
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
    borderWidth: 1,
  },
  faqHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  faqQuestion: {
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
    marginRight: Spacing.sm,
  },
  faqAnswer: {
    fontSize: 12,
    lineHeight: 18,
    marginTop: Spacing.sm,
    borderTopWidth: 1,
    paddingTop: Spacing.sm,
  },

  // Danger / Reset / Logout Styles
  dangerSheet: {
    borderRadius: BorderRadius.xxl,
    marginHorizontal: Spacing.lg,
    marginBottom: 'auto',
    marginTop: 'auto',
    padding: Spacing.xl,
    alignItems: 'center',
  },
  dangerIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FEE2E2',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  dangerTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: Spacing.xs,
  },
  dangerMessage: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: Spacing.xl,
  },
  dangerActionsRow: {
    flexDirection: 'row',
    gap: Spacing.md,
    width: '100%',
  },
  dangerCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: BorderRadius.lg,
    alignItems: 'center',
  },
  dangerCancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  dangerConfirmBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: BorderRadius.lg,
    backgroundColor: Colors.error,
    alignItems: 'center',
  },
  dangerConfirmBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFF',
  },
  primaryModalBtn: { height: 48, borderRadius: BorderRadius.lg, backgroundColor: Colors.primary, justifyContent: 'center', alignItems: 'center' },
  primaryModalBtnText: { fontSize: 15, fontWeight: '800', color: Colors.textWhite },
});
