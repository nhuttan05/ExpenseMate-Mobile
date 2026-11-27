import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  TextInput,
  ScrollView,
  Alert,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { Colors, DarkColors, Spacing, BorderRadius, Shadows } from '../constants/theme';
import { formatCurrency, getJarName } from '../utils/formatters';
import { useAppDispatch, useAppSelector } from '../redux/store';
import { loadBudgets, upsertBudgetAsync, deleteBudgetAsync } from '../redux/slices/budgetSlice';
import { loadWalletsAndJars } from '../redux/slices/walletSlice';
import { ScreenContainer } from '../components/layout/ScreenContainer';
import { AnimatedCard } from '../components/ui/AnimatedCard';
import { AnimatedProgressBar } from '../components/ui/AnimatedProgressBar';
import { categories as defaultCategories } from '../data/mockData';

interface BudgetScreenProps {
  navigation: any;
}

export const BudgetScreen: React.FC<BudgetScreenProps> = ({ navigation }) => {
  const dispatch = useAppDispatch();
  const { budgets } = useAppSelector((state) => state.budget);
  const { transactions } = useAppSelector((state) => state.expense);
  const { jars } = useAppSelector((state) => state.wallet);
  const { currentUser, isDarkMode } = useAppSelector((state) => state.auth);
  const theme = isDarkMode ? DarkColors : Colors;

  const expenseCategories = useMemo(
    () => defaultCategories.filter((c) => c.type === 'EXPENSE'),
    []
  );

  // Modal Thêm / Đổi tên danh mục (không cài đặt hoặc chỉnh sửa hạn mức)
  const [budgetModalVisible, setBudgetModalVisible] = useState(false);
  const [editingBudgetCat, setEditingBudgetCat] = useState<{ id: string; name: string; color: string; allocatedAmount: number } | null>(null);
  const [customCategoryName, setCustomCategoryName] = useState('');
  const [selectedColor, setSelectedColor] = useState('#2563EB');

  const handleOpenCreateBudget = () => {
    setEditingBudgetCat(null);
    setCustomCategoryName('');
    setSelectedColor(expenseCategories[0]?.color || '#2563EB');
    setBudgetModalVisible(true);
  };

  const handleOpenEditBudget = (b: { categoryId: string; categoryName: string; allocatedAmount: number; color: string }) => {
    setEditingBudgetCat({ id: b.categoryId, name: b.categoryName, color: b.color, allocatedAmount: b.allocatedAmount });
    setCustomCategoryName(b.categoryName);
    setSelectedColor(b.color);
    setBudgetModalVisible(true);
  };

  useEffect(() => {
    dispatch(loadBudgets());
    dispatch(loadWalletsAndJars());
  }, [dispatch]);

  const currentMonthPrefix = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }, []);

  const currentMonthLabel = useMemo(() => {
    const now = new Date();
    return `Tháng ${now.getMonth() + 1}/${now.getFullYear()}`;
  }, []);

  const txMonthlyIncome = useMemo(
    () =>
      transactions
        .filter((t) => t.type === 'INCOME' && t.date?.startsWith(currentMonthPrefix))
        .reduce((sum, t) => sum + t.amount, 0),
    [transactions, currentMonthPrefix]
  );

  const monthlyIncome =
    txMonthlyIncome > 0
      ? Math.max(txMonthlyIncome, currentUser?.monthlyIncome || 0)
      : currentUser?.monthlyIncome || 0;

  const realtimeMonthlyExpense = useMemo(
    () =>
      transactions
        .filter((t) => t.type === 'EXPENSE' && t.date?.startsWith(currentMonthPrefix))
        .reduce((sum, t) => sum + t.amount, 0),
    [transactions, currentMonthPrefix]
  );

  // TÍNH TOÁN REALTIME CHO TỪNG DANH MỤC NGÂN SÁCH
  const realtimeBudgets = useMemo(() => {
    return budgets.map((b) => {
      const txSpent = transactions
        .filter(
          (t) =>
            t.type === 'EXPENSE' &&
            t.category?.id === b.categoryId &&
            (!t.date || t.date.startsWith(currentMonthPrefix))
        )
        .reduce((sum, t) => sum + t.amount, 0);

      return {
        ...b,
        spentAmount: txSpent > 0 ? txSpent : b.spentAmount,
      };
    });
  }, [budgets, transactions, currentMonthPrefix]);

  // TÍNH TOÁN REALTIME CHO 6 HŨ TÀI CHÍNH TỪ TRANSACTIONS
  const realtimeJars = useMemo(() => {
    const inferJar = (catId?: string): string => {
      if (catId === 'cat_cafe' || catId === 'cat_shopping' || catId === 'cat_entertainment') return 'PLAY';
      if (catId === 'cat_education') return 'EDU';
      if (catId === 'cat_investment') return 'FFA';
      if (catId === 'cat_give') return 'GIVE';
      return 'NEC';
    };

    return jars.map((jar) => {
      const txSpent = transactions
        .filter((t) => {
          if (t.type !== 'EXPENSE') return false;
          const txJar = t.jarCode || t.category?.jarCode || inferJar(t.category?.id);
          return txJar === jar.code;
        })
        .reduce((sum, t) => sum + t.amount, 0);

      const effectiveSpent = txSpent > 0 ? txSpent : jar.spentAmount;
      const effectiveAllocated =
        jar.allocatedAmount > 0
          ? jar.allocatedAmount
          : Math.round((monthlyIncome * jar.percentage) / 100);

      return {
        ...jar,
        allocatedAmount: effectiveAllocated,
        spentAmount: effectiveSpent,
      };
    });
  }, [jars, transactions, monthlyIncome]);

  const sumJarsAllocated = realtimeJars.reduce((sum, j) => sum + j.allocatedAmount, 0);
  // Tổng ngân sách tháng trong chi tiết 6 hũ luôn khớp với Thu nhập / Túi tiền hàng tháng
  const effectiveTotalBudget = sumJarsAllocated > 0 ? sumJarsAllocated : monthlyIncome;

  const percentage =
    effectiveTotalBudget > 0
      ? Math.min(Math.round((realtimeMonthlyExpense / effectiveTotalBudget) * 100), 100)
      : realtimeMonthlyExpense > 0
      ? 100
      : 0;
  const remaining = effectiveTotalBudget - realtimeMonthlyExpense;

  const handleSaveCategoryBudget = async () => {
    const cleanName = customCategoryName.trim();
    if (!cleanName) {
      Alert.alert('Thiếu tên danh mục', 'Vui lòng nhập tên danh mục theo ý thích của bạn.');
      return;
    }

    const matchedPreset = expenseCategories.find(
      (c) => c.name.toLowerCase() === cleanName.toLowerCase()
    );
    const categoryId = editingBudgetCat
      ? editingBudgetCat.id
      : matchedPreset?.id || `cat_custom_${Date.now()}`;
    const preservedAllocated = editingBudgetCat ? editingBudgetCat.allocatedAmount : 0;

    await dispatch(
      upsertBudgetAsync({
        categoryId,
        categoryName: cleanName,
        allocatedAmount: preservedAllocated,
        color: selectedColor || matchedPreset?.color || '#2563EB',
      })
    ).unwrap();

    setBudgetModalVisible(false);
    Alert.alert(
      editingBudgetCat ? 'Đã đổi tên danh mục' : 'Đã thêm danh mục mới',
      `Danh mục "${cleanName}" đã được lưu.`
    );
  };

  return (
    <ScreenContainer>
      {/* Header */}
      <View
        style={[
          styles.header,
          { backgroundColor: theme.background, borderBottomColor: theme.border },
        ]}
      >
        <View style={styles.headerLeft}>
          <TouchableOpacity
            style={[styles.backBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
            onPress={() =>
              navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Main')
            }
            activeOpacity={0.75}
          >
            <MaterialIcons name="arrow-back" size={22} color={theme.textPrimary} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>Quản lý ngân sách</Text>
        </View>
        <View style={styles.monthBadge}>
          <Text style={styles.monthBadgeText}>{currentMonthLabel}</Text>
        </View>
      </View>

      <View style={styles.contentPadding}>
        {/* Overall Budget Overview Card with Animated Progress */}
        <AnimatedCard
          delay={50}
          style={[styles.overviewCard, Shadows.card, { backgroundColor: theme.surface }]}
        >
          <View style={styles.overviewHeader}>
            <View>
              <Text style={[styles.overviewLabel, { color: theme.textMuted }]}>
                TỔNG NGÂN SÁCH THÁNG
              </Text>
              <Text style={[styles.overviewTotalAmount, { color: theme.textPrimary }]}>
                {formatCurrency(effectiveTotalBudget)}
              </Text>
            </View>
            <View
              style={[
                styles.percentageBadge,
                percentage > 80 ? styles.badgeWarning : styles.badgeSafe,
              ]}
            >
              <Text
                style={[
                  styles.percentageText,
                  percentage > 80 ? styles.textWarning : styles.textSafe,
                ]}
              >
                Đã dùng {percentage}%
              </Text>
            </View>
          </View>

          <View style={styles.progressContainer}>
            <AnimatedProgressBar
              progress={percentage}
              height={12}
              color={percentage > 80 ? Colors.error : Colors.primary}
            />
          </View>

          <View style={styles.statsRow}>
            <View>
              <Text style={[styles.statLabel, { color: theme.textMuted }]}>Đã chi tiêu thực tế</Text>
              <Text style={[styles.statValue, { color: Colors.error }]}>
                {formatCurrency(realtimeMonthlyExpense)}
              </Text>
            </View>
            <View style={[styles.statDivider, { backgroundColor: theme.border }]} />
            <View>
              <Text style={[styles.statLabel, { color: theme.textMuted }]}>Còn lại an toàn</Text>
              <Text
                style={[
                  styles.statValue,
                  { color: remaining >= 0 ? Colors.secondary : Colors.error },
                ]}
              >
                {formatCurrency(remaining)}
              </Text>
            </View>
          </View>

          {percentage >= 80 && (
            <View style={styles.warningAlert}>
              <MaterialIcons name="warning" size={18} color={Colors.error} />
              <Text style={styles.warningAlertText}>
                Cảnh báo: Chi tiêu đã vượt ngưỡng 80% ngân sách tháng. Hãy cân đối lại các khoản chi!
              </Text>
            </View>
          )}
        </AnimatedCard>

        {/* Category Budgets Section */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
            Ngân sách theo danh mục ({realtimeBudgets.length})
          </Text>
          <TouchableOpacity onPress={handleOpenCreateBudget}>
            <Text style={styles.sectionActionText}>+ Thêm mới</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.budgetList}>
          {realtimeBudgets.length === 0 ? (
            <AnimatedCard
              delay={100}
              style={[
                styles.budgetItemCard,
                Shadows.card,
                { backgroundColor: theme.surface, alignItems: 'center' },
              ]}
            >
              <Text style={{ fontSize: 13, color: theme.textMuted, textAlign: 'center' }}>
                Chưa có ngân sách riêng cho từng danh mục. Bấm &quot;Thiết lập ngân sách danh mục mới&quot; bên dưới để tạo hạn mức.
              </Text>
            </AnimatedCard>
          ) : (
            realtimeBudgets.map((b, index) => {
              const catPercent =
                b.allocatedAmount > 0
                  ? Math.min(Math.round((b.spentAmount / b.allocatedAmount) * 100), 100)
                  : b.spentAmount > 0
                  ? 100
                  : 0;
              const isNearLimit = catPercent >= 80;

              return (
                <AnimatedCard
                  key={b.id}
                  delay={100 + index * 40}
                  style={[styles.budgetItemCard, Shadows.card, { backgroundColor: theme.surface }]}
                >
                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() => handleOpenEditBudget(b)}
                  >
                    <View style={styles.itemHeader}>
                      <View style={styles.itemTitleGroup}>
                        <View style={[styles.categoryColorDot, { backgroundColor: b.color }]} />
                        <Text style={[styles.categoryTitle, { color: theme.textPrimary }]}>
                          {b.categoryName}
                        </Text>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text
                          style={[
                            styles.itemPercent,
                            { color: isNearLimit ? Colors.error : theme.textSecondary },
                          ]}
                        >
                          {catPercent}%
                        </Text>
                        <MaterialIcons name="edit" size={15} color={Colors.primary} />
                        <TouchableOpacity
                          onPress={() => {
                            dispatch(deleteBudgetAsync(b.id));
                          }}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          style={{ marginLeft: 4 }}
                        >
                          <MaterialIcons name="delete-outline" size={17} color={Colors.error} />
                        </TouchableOpacity>
                      </View>
                    </View>

                    <AnimatedProgressBar
                      progress={catPercent}
                      height={8}
                      color={isNearLimit ? Colors.error : b.color}
                      style={{ marginVertical: Spacing.xs }}
                    />

                    <View style={styles.itemFooter}>
                      <Text style={[styles.itemSpent, { color: theme.textSecondary }]}>
                        Đã chi {formatCurrency(b.spentAmount)}
                      </Text>
                      <Text style={[styles.itemAllocated, { color: theme.textMuted }]}>
                        {b.allocatedAmount > 0 ? `Hạn mức: ${formatCurrency(b.allocatedAmount)}` : 'Chạm để đổi tên'}
                      </Text>
                    </View>
                  </TouchableOpacity>
                </AnimatedCard>
              );
            })
          )}
        </View>

        {/* Section 6 Chiếc Lọ T. Harv Eker */}
        <View style={[styles.sectionHeader, { marginTop: Spacing.xl }]}>
          <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
            6 Hũ Quản Lý Chi Tiêu (T. Harv Eker)
          </Text>
          <Text style={styles.jarsBadgeTag}>Chuẩn 100% Tiếng Việt</Text>
        </View>

        <Text style={[styles.jarsGuideText, { color: theme.textMuted }]}>
          Phương pháp quản lý tài chính kinh điển chia thu nhập thành 6 hũ riêng biệt, tự động kiểm soát dòng tiền và kỷ luật chi tiêu.
        </Text>

        <View style={styles.budgetList}>
          {realtimeJars.map((jar, index) => {
            const jarPercent =
              jar.allocatedAmount > 0
                ? Math.min(Math.round((jar.spentAmount / jar.allocatedAmount) * 100), 100)
                : jar.spentAmount > 0
                ? 100
                : 0;
            const isNearLimit = jarPercent >= 80;
            const jarVietnameseTitle = getJarName(jar.code);
            const remainingJar = Math.max(0, jar.allocatedAmount - jar.spentAmount);

            return (
              <AnimatedCard
                key={jar.id}
                delay={150 + index * 40}
                style={[styles.budgetItemCard, Shadows.card, { backgroundColor: theme.surface }]}
              >
                <View style={styles.itemHeader}>
                  <View style={styles.itemTitleGroup}>
                    <View style={[styles.categoryColorDot, { backgroundColor: jar.color }]} />
                    <Text style={[styles.categoryTitle, { color: theme.textPrimary }]}>
                      {jarVietnameseTitle}
                    </Text>
                    <View style={styles.jarPercentPill}>
                      <Text style={styles.jarPercentPillText}>{jar.percentage}%</Text>
                    </View>
                  </View>
                  {isNearLimit ? (
                    <View style={styles.warningPillBox}>
                      <MaterialIcons name="warning" size={13} color={Colors.error} />
                      <Text style={styles.warningPillText}>Đã tiêu {jarPercent}% (Cảnh báo 80%)</Text>
                    </View>
                  ) : (
                    <Text style={[styles.itemPercent, { color: theme.textSecondary }]}>
                      Đã dùng {jarPercent}%
                    </Text>
                  )}
                </View>

                <AnimatedProgressBar
                  progress={jarPercent}
                  height={8}
                  color={isNearLimit ? Colors.error : jar.color}
                  style={{ marginVertical: Spacing.xs }}
                />

                <View style={styles.itemFooter}>
                  <Text style={[styles.itemSpent, { color: theme.textSecondary }]}>
                    Đã chi: {formatCurrency(jar.spentAmount)} / Hạn mức: {formatCurrency(jar.allocatedAmount)}
                  </Text>
                  <Text
                    style={[
                      styles.itemAllocated,
                      isNearLimit ? { color: Colors.error } : { color: Colors.secondary },
                    ]}
                  >
                    Còn lại: {formatCurrency(remainingJar)}
                  </Text>
                </View>
                <Text style={[styles.jarDescSmall, { color: theme.textMuted }]}>
                  {jar.description}
                </Text>
              </AnimatedCard>
            );
          })}
        </View>

        <TouchableOpacity
          style={[styles.addBudgetBtn, { backgroundColor: theme.surface }]}
          onPress={handleOpenCreateBudget}
          activeOpacity={0.8}
        >
          <MaterialIcons name="add-circle-outline" size={20} color={Colors.primary} />
          <Text style={styles.addBudgetBtnText}>Thiết lập ngân sách danh mục mới</Text>
        </TouchableOpacity>

        <View style={{ height: 100 }} />
      </View>

      {/* MODAL THIẾT LẬP NGÂN SÁCH DANH MỤC MỚI */}
      <Modal visible={budgetModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { backgroundColor: theme.surface }]}>
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                {editingBudgetCat ? 'Chỉnh Sửa Tên Danh Mục' : 'Thêm Danh Mục Mới'}
              </Text>
              <TouchableOpacity onPress={() => setBudgetModalVisible(false)}>
                <MaterialIcons name="close" size={24} color={theme.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>
                Tên danh mục (tùy chỉnh theo ý thích)
              </Text>
              <TextInput
                style={[
                  styles.textInput,
                  { backgroundColor: theme.surfaceSubtle, borderColor: theme.border, color: theme.textPrimary },
                ]}
                value={customCategoryName}
                onChangeText={setCustomCategoryName}
                placeholder="Ví dụ: Tiền trọ, Ăn vặt, Quần áo..."
                placeholderTextColor={theme.textMuted}
              />

              {!editingBudgetCat && (
                <>
                  <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>
                    Gợi ý nhanh (hoặc tự nhập tên ở trên)
                  </Text>
                  <View style={styles.catGrid}>
                    {expenseCategories.map((cat) => {
                      const active = customCategoryName.trim().toLowerCase() === cat.name.toLowerCase();
                      return (
                        <TouchableOpacity
                          key={cat.id}
                          onPress={() => {
                            setCustomCategoryName(cat.name);
                            setSelectedColor(cat.color);
                          }}
                          style={[
                            styles.catPill,
                            { backgroundColor: theme.surfaceSubtle, borderColor: theme.border },
                            active && { backgroundColor: Colors.primaryLight, borderColor: Colors.primary },
                          ]}
                        >
                          <MaterialIcons
                            name={cat.icon as any}
                            size={16}
                            color={active ? Colors.primary : cat.color}
                          />
                          <Text
                            style={[
                              styles.catPillText,
                              { color: active ? Colors.primary : theme.textPrimary },
                            ]}
                          >
                            {cat.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </>
              )}

              <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>Màu sắc đại diện</Text>
              <View style={styles.quickRow}>
                {['#2563EB', '#F97316', '#10B981', '#A855F7', '#EF4444', '#EC4899', '#0EA5E9'].map((col) => (
                  <TouchableOpacity
                    key={col}
                    onPress={() => setSelectedColor(col)}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 14,
                      backgroundColor: col,
                      borderWidth: selectedColor === col ? 3 : 0,
                      borderColor: theme.textPrimary,
                    }}
                  />
                ))}
              </View>

              <TouchableOpacity style={styles.saveBudgetBtn} onPress={handleSaveCategoryBudget}>
                <Text style={styles.saveBudgetBtnText}>
                  {editingBudgetCat ? 'Lưu Tên Danh Mục' : 'Thêm Danh Mục'}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  header: {
    height: 60,
    paddingHorizontal: Spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: BorderRadius.md,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  monthBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.primaryLight,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
  },
  monthBadgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.primary,
  },
  contentPadding: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
  },
  overviewCard: {
    borderRadius: BorderRadius.xl,
    padding: Spacing.lg,
    marginBottom: Spacing.xl,
  },
  overviewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  overviewLabel: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.8,
  },
  overviewTotalAmount: {
    fontSize: 26,
    fontWeight: '800',
    marginTop: 4,
  },
  percentageBadge: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: BorderRadius.full,
  },
  badgeSafe: {
    backgroundColor: Colors.secondaryLight,
  },
  badgeWarning: {
    backgroundColor: Colors.errorLight,
  },
  percentageText: {
    fontSize: 12,
    fontWeight: '700',
  },
  textSafe: {
    color: Colors.secondary,
  },
  textWarning: {
    color: Colors.error,
  },
  progressContainer: {
    marginVertical: Spacing.lg,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statLabel: {
    fontSize: 12,
    marginBottom: 4,
  },
  statValue: {
    fontSize: 16,
    fontWeight: '700',
  },
  statDivider: {
    width: 1,
    height: 30,
  },
  warningAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.errorLight,
    padding: Spacing.sm,
    borderRadius: BorderRadius.md,
    marginTop: Spacing.md,
    gap: 8,
  },
  warningAlertText: {
    flex: 1,
    fontSize: 12,
    color: Colors.error,
    fontWeight: '500',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  sectionActionText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primary,
  },
  budgetList: {
    gap: Spacing.md,
  },
  budgetItemCard: {
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
  },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  itemTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  categoryColorDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  categoryTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  itemPercent: {
    fontSize: 13,
    fontWeight: '700',
  },
  itemFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  itemSpent: {
    fontSize: 12,
    fontWeight: '500',
  },
  itemAllocated: {
    fontSize: 12,
    fontWeight: '600',
  },
  jarsBadgeTag: {
    fontSize: 10,
    fontWeight: '800',
    color: Colors.primary,
    backgroundColor: Colors.primaryLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: BorderRadius.full,
  },
  jarsGuideText: {
    fontSize: 12,
    lineHeight: 18,
    marginBottom: Spacing.md,
  },
  jarPercentPill: {
    backgroundColor: Colors.primaryLight,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: BorderRadius.sm,
  },
  jarPercentPillText: {
    fontSize: 10,
    fontWeight: '800',
    color: Colors.primary,
  },
  warningPillBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.errorLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: BorderRadius.full,
  },
  warningPillText: {
    fontSize: 10,
    fontWeight: '800',
    color: Colors.error,
  },
  jarDescSmall: {
    fontSize: 11,
    fontStyle: 'italic',
    marginTop: 6,
  },
  addBudgetBtn: {
    marginTop: Spacing.xl,
    height: 50,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    borderColor: Colors.primary,
    borderStyle: 'dashed',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  addBudgetBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.primary,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: BorderRadius.xxl,
    borderTopRightRadius: BorderRadius.xxl,
    padding: Spacing.xl,
    maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    marginBottom: Spacing.sm,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: Spacing.md,
    marginBottom: 8,
  },
  catGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  catPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
  },
  catPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  textInput: {
    height: 48,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    fontSize: 16,
    fontWeight: '700',
  },
  quickRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: Spacing.sm,
  },
  quickPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
  },
  saveBudgetBtn: {
    height: 48,
    borderRadius: BorderRadius.lg,
    backgroundColor: Colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: Spacing.xl,
    marginBottom: Spacing.md,
  },
  saveBudgetBtnText: {
    fontSize: 15,
    fontWeight: '800',
    color: Colors.textWhite,
  },
});
