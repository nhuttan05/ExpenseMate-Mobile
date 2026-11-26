import React, { useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { Colors, DarkColors, Spacing, BorderRadius, Shadows } from '../constants/theme';
import { ScreenContainer } from '../components/layout/ScreenContainer';
import { useAppDispatch, useAppSelector } from '../redux/store';
import {
  loadNotifications,
  markAllNotificationsReadAsync,
  markNotificationReadAsync,
} from '../redux/slices/notificationSlice';
import { formatCurrency } from '../utils/formatters';

interface NotificationsScreenProps {
  navigation: any;
}

interface DisplayNotification {
  id: string;
  type: 'WARNING' | 'INCOME' | 'REMINDER' | 'AI' | 'INFO';
  title: string;
  description: string;
  time: string;
  icon: string;
  iconBg: string;
  iconColor: string;
  isRead: boolean;
  isRealRecord: boolean;
}

const formatRelativeTime = (isoDate: string): string => {
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return isoDate;
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 1) return 'Vừa xong';
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} giờ trước`;
  return new Date(ts).toLocaleDateString('vi-VN');
};

const getStyleForType = (type: DisplayNotification['type']) => {
  switch (type) {
    case 'WARNING':
      return { icon: 'warning', iconBg: '#FFDAD6', iconColor: Colors.error };
    case 'INCOME':
      return { icon: 'payments', iconBg: '#D1FAE5', iconColor: Colors.secondary };
    case 'AI':
      return { icon: 'auto-awesome', iconBg: '#EEF2FF', iconColor: Colors.primary };
    case 'REMINDER':
      return { icon: 'schedule', iconBg: '#FEF3C7', iconColor: '#B45309' };
    default:
      return { icon: 'notifications-active', iconBg: '#E0F2FE', iconColor: '#0284C7' };
  }
};

export const NotificationsScreen: React.FC<NotificationsScreenProps> = ({ navigation }) => {
  const dispatch = useAppDispatch();
  const { isDarkMode } = useAppSelector((state) => state.auth);
  const { items } = useAppSelector((state) => state.notification);
  const { transactions } = useAppSelector((state) => state.expense);
  const { budgets } = useAppSelector((state) => state.budget);
  const { challenges } = useAppSelector((state) => state.simulation);
  const theme = isDarkMode ? DarkColors : Colors;

  useEffect(() => {
    dispatch(loadNotifications());
  }, [dispatch]);

  const notifications = useMemo<DisplayNotification[]>(() => {
    const list: DisplayNotification[] = items.map((n) => {
      const styleMeta = getStyleForType(n.type);
      return {
        id: n.id,
        type: n.type,
        title: n.title,
        description: n.message,
        time: formatRelativeTime(n.createdAt),
        ...styleMeta,
        isRead: n.isRead,
        isRealRecord: true,
      };
    });

    // If running offline or before backend notifications arrive, derive accurate activity notifications
    // directly from real user data (budgets, recent transactions, challenge check-ins)
    if (list.length === 0) {
      budgets.forEach((b) => {
        const spent = transactions
          .filter((t) => t.type === 'EXPENSE' && t.category?.id === b.categoryId)
          .reduce((s, t) => s + t.amount, 0);
        const effectiveSpent = spent > 0 ? spent : b.spentAmount;
        if (b.allocatedAmount > 0 && effectiveSpent / b.allocatedAmount >= 0.8) {
          const pct = Math.round((effectiveSpent / b.allocatedAmount) * 100);
          list.push({
            id: `derived_budget_${b.id}`,
            type: 'WARNING',
            title: pct >= 100 ? `Vượt hạn mức: ${b.categoryName}` : `Cảnh báo ngân sách: ${b.categoryName}`,
            description: `Đã sử dụng ${pct}% hạn mức (${formatCurrency(effectiveSpent)} / ${formatCurrency(b.allocatedAmount)}).`,
            time: 'Cập nhật thực tế',
            ...getStyleForType('WARNING'),
            isRead: false,
            isRealRecord: false,
          });
        }
      });

      challenges.forEach((ch) => {
        if (ch.currentDays > 0) {
          const daily = ch.dailySavingsAmount ?? Math.round(ch.potentialSavings / Math.max(1, ch.targetDays));
          list.push({
            id: `derived_ch_${ch.id}`,
            type: 'AI',
            title: `Thử thách "${ch.title}"`,
            description: `Đã điểm danh ${ch.currentDays}/${ch.targetDays} ngày, tích lũy tiết kiệm được ${formatCurrency(daily * ch.currentDays)}.`,
            time: ch.lastCheckInDate || 'Đang thực hiện',
            ...getStyleForType('AI'),
            isRead: true,
            isRealRecord: false,
          });
        }
      });

      transactions.slice(0, 5).forEach((tx) => {
        const isInc = tx.type === 'INCOME';
        list.push({
          id: `derived_tx_${tx.id}`,
          type: isInc ? 'INCOME' : 'INFO',
          title: isInc ? `Đã nhận: ${tx.title}` : `Giao dịch: ${tx.title}`,
          description: `${isInc ? '+' : '-'}${formatCurrency(tx.amount)} • ${tx.paymentMethod} (${tx.category?.name || 'Khác'})`,
          time: tx.formattedTime || tx.date,
          ...getStyleForType(isInc ? 'INCOME' : 'INFO'),
          isRead: true,
          isRealRecord: false,
        });
      });
    }

    return list;
  }, [items, budgets, transactions, challenges]);

  return (
    <ScreenContainer>
      <View style={styles.header}>
        <TouchableOpacity
          style={[styles.iconBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
          onPress={() => navigation.goBack()}
        >
          <MaterialIcons name="arrow-back" size={24} color={theme.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>Trung tâm Thông báo</Text>
        <TouchableOpacity onPress={() => dispatch(markAllNotificationsReadAsync())}>
          <Text style={styles.markAllText}>Đọc tất cả</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.contentPadding}>
        {notifications.length === 0 ? (
          <View style={[styles.emptyBox, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <MaterialIcons name="notifications-none" size={40} color={theme.textMuted} />
            <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>Chưa có thông báo hoạt động</Text>
            <Text style={[styles.emptyDesc, { color: theme.textMuted }]}>
              Mọi giao dịch, thay đổi số dư ví, cảnh báo ngân sách và điểm danh thử thách sẽ được ghi nhận tại đây.
            </Text>
          </View>
        ) : (
          <View style={[styles.notifCard, Shadows.card, { backgroundColor: theme.surface }]}>
            {notifications.map((item, index) => {
              const isLast = index === notifications.length - 1;
              return (
                <TouchableOpacity
                  key={item.id}
                  activeOpacity={0.75}
                  onPress={() => {
                    if (item.isRealRecord && !item.isRead) {
                      dispatch(markNotificationReadAsync(item.id));
                    }
                  }}
                  style={[
                    styles.notifItem,
                    !isLast && [styles.itemBorder, { borderBottomColor: theme.border }],
                    !item.isRead && { backgroundColor: isDarkMode ? 'rgba(59,130,246,0.12)' : '#F0FDF4' },
                  ]}
                >
                  <View style={[styles.notifIcon, { backgroundColor: item.iconBg }]}>
                    <MaterialIcons name={item.icon as any} size={22} color={item.iconColor} />
                  </View>

                  <View style={styles.notifContent}>
                    <View style={styles.titleRow}>
                      <Text style={[styles.notifTitle, { color: theme.textPrimary }]}>{item.title}</Text>
                      {!item.isRead && <View style={styles.unreadDot} />}
                    </View>
                    <Text style={[styles.notifDesc, { color: theme.textSecondary }]}>{item.description}</Text>
                    <Text style={[styles.notifTime, { color: theme.textMuted }]}>{item.time}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </View>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.lg,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: BorderRadius.md,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  markAllText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primary,
  },
  contentPadding: {
    paddingHorizontal: Spacing.md,
  },
  notifCard: {
    borderRadius: BorderRadius.xxl,
    overflow: 'hidden',
  },
  notifItem: {
    flexDirection: 'row',
    padding: Spacing.md,
    gap: Spacing.md,
  },
  itemBorder: {
    borderBottomWidth: 1,
  },
  notifIcon: {
    width: 44,
    height: 44,
    borderRadius: BorderRadius.lg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  notifContent: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  notifTitle: {
    fontSize: 15,
    fontWeight: '700',
    flex: 1,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.primary,
    marginLeft: 8,
  },
  notifDesc: {
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 6,
  },
  notifTime: {
    fontSize: 11,
    fontWeight: '500',
  },
  emptyBox: {
    padding: Spacing.xl,
    borderRadius: BorderRadius.xl,
    borderWidth: 1,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  emptyDesc: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
});
