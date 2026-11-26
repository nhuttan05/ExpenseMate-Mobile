import React, { useState } from 'react';
import {
  Alert,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { Colors, DarkColors, BorderRadius, Shadows, Spacing } from '../constants/theme';
import { categories as defaultCategories } from '../data/mockData';
import { Category } from '../types';
import { ScreenContainer } from '../components/layout/ScreenContainer';
import { useAppSelector } from '../redux/store';

interface CategoriesScreenProps {
  navigation?: any;
}

const ICON_CHOICES = ['restaurant', 'local-cafe', 'directions-car', 'shopping-bag', 'receipt-long', 'movie', 'favorite', 'school', 'payments', 'savings', 'label'];
const COLOR_CHOICES = ['#F97316', '#3B82F6', '#A855F7', '#EF4444', '#10B981', '#EC4899', '#0EA5E9', '#CA8A04'];

export const CategoriesScreen: React.FC<CategoriesScreenProps> = ({ navigation }) => {
  const { isDarkMode } = useAppSelector((state) => state.auth);
  const theme = isDarkMode ? DarkColors : Colors;

  const defaultIds = new Set(defaultCategories.map((c) => c.id));
  const [categoryList, setCategoryList] = useState<Category[]>(() =>
    defaultCategories.map((c) => ({ ...c }))
  );

  // Modal Create / Edit Category
  const [modalVisible, setModalVisible] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [formName, setFormName] = useState('');
  const [formType, setFormType] = useState<'EXPENSE' | 'INCOME'>('EXPENSE');
  const [formIcon, setFormIcon] = useState('label');
  const [formColor, setFormColor] = useState('#3B82F6');

  const openCreateModal = () => {
    setEditingCategory(null);
    setFormName('');
    setFormType('EXPENSE');
    setFormIcon('label');
    setFormColor('#3B82F6');
    setModalVisible(true);
  };

  const openEditModal = (cat: Category) => {
    setEditingCategory(cat);
    setFormName(cat.name);
    setFormType(cat.type);
    setFormIcon(cat.icon);
    setFormColor(cat.color);
    setModalVisible(true);
  };

  const handleSaveCategory = () => {
    const cleanName = formName.trim();
    if (!cleanName) {
      Alert.alert('Thiếu tên danh mục', 'Vui lòng nhập tên danh mục.');
      return;
    }

    if (editingCategory) {
      setCategoryList((prev) =>
        prev.map((c) =>
          c.id === editingCategory.id
            ? {
                ...c,
                name: cleanName,
                type: formType,
                icon: formIcon,
                color: formColor,
                backgroundColor: `${formColor}22`,
              }
            : c
        )
      );
      Alert.alert('Đã cập nhật', `Danh mục "${cleanName}" đã được cập nhật.`);
    } else {
      const newCategory: Category = {
        id: `cat_custom_${Date.now()}`,
        name: cleanName,
        icon: formIcon,
        color: formColor,
        backgroundColor: `${formColor}22`,
        type: formType,
      };
      setCategoryList((prev) => [...prev, newCategory]);
      Alert.alert('Đã thêm danh mục', `"${cleanName}" đã được tạo.`);
    }
    setModalVisible(false);
  };

  const handleDeleteCategory = (cat: Category) => {
    if (defaultIds.has(cat.id)) {
      Alert.alert('Danh mục gốc', 'Danh mục gốc của hệ thống chỉ có thể đổi tên, biểu tượng hoặc màu sắc.');
      return;
    }
    setCategoryList((prev) => prev.filter((c) => c.id !== cat.id));
    Alert.alert('Đã xóa', `Đã xóa danh mục "${cat.name}".`);
  };

  const handleGoToCategory = (cat: Category) => {
    navigation?.navigate('Transactions', { categoryName: cat.name, categoryId: cat.id });
  };

  return (
    <ScreenContainer>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <TouchableOpacity onPress={() => navigation?.goBack()} style={styles.headerBtn}>
          <MaterialIcons name="arrow-back" size={24} color={theme.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>Quản lý danh mục</Text>
        <TouchableOpacity onPress={openCreateModal} style={styles.headerBtn}>
          <MaterialIcons name="add" size={24} color={Colors.primary} />
        </TouchableOpacity>
      </View>

      <View style={styles.content}>
        <Text style={[styles.helper, { color: theme.textSecondary }]}>
          Chạm vào danh mục để đi tới các giao dịch thuộc danh mục đó. Bấm biểu tượng bút để đổi tên hoặc biểu tượng thùng rác để xóa danh mục tự tạo.
        </Text>

        <View style={[styles.card, { backgroundColor: theme.surface }]}>
          {categoryList.map((item, index) => {
            const isCustom = !defaultIds.has(item.id);
            return (
              <TouchableOpacity
                key={item.id}
                activeOpacity={0.75}
                onPress={() => handleGoToCategory(item)}
                style={[
                  styles.row,
                  index < categoryList.length - 1 && [styles.rowBorder, { borderBottomColor: theme.border }],
                ]}
              >
                <View style={[styles.iconBox, { backgroundColor: item.backgroundColor }]}>
                  <MaterialIcons name={item.icon as any} size={20} color={item.color} />
                </View>

                <View style={styles.rowText}>
                  <Text style={[styles.name, { color: theme.textPrimary }]}>{item.name}</Text>
                  <Text style={[styles.type, { color: theme.textMuted }]}>
                    {item.type === 'INCOME' ? 'Khoản thu' : 'Khoản chi'}
                    {isCustom ? ' • Tự tạo' : ' • Mặc định'}
                  </Text>
                </View>

                <View style={styles.actionsRow}>
                  <TouchableOpacity
                    style={[styles.miniActionBtn, { backgroundColor: theme.surfaceSubtle }]}
                    onPress={() => openEditModal(item)}
                  >
                    <MaterialIcons name="edit" size={16} color={Colors.primary} />
                  </TouchableOpacity>

                  {isCustom && (
                    <TouchableOpacity
                      style={[styles.miniActionBtn, { backgroundColor: '#FEE2E2' }]}
                      onPress={() => handleDeleteCategory(item)}
                    >
                      <MaterialIcons name="delete-outline" size={16} color={Colors.error} />
                    </TouchableOpacity>
                  )}

                  <MaterialIcons name="chevron-right" size={20} color={theme.textMuted} />
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        <TouchableOpacity style={[styles.addButton, Shadows.subtle]} onPress={openCreateModal}>
          <MaterialIcons name="add-circle-outline" size={20} color={Colors.textWhite} />
          <Text style={styles.addButtonText}>Thêm danh mục thu / chi mới</Text>
        </TouchableOpacity>
      </View>

      {/* MODAL THÊM / SỬA DANH MỤC */}
      <Modal visible={modalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { backgroundColor: theme.surface }]}>
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                {editingCategory ? 'Chỉnh sửa danh mục' : 'Thêm danh mục mới'}
              </Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <MaterialIcons name="close" size={24} color={theme.textMuted} />
              </TouchableOpacity>
            </View>

            <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>Tên danh mục</Text>
            <TextInput
              style={[
                styles.textInput,
                { backgroundColor: theme.surfaceSubtle, borderColor: theme.border, color: theme.textPrimary },
              ]}
              value={formName}
              onChangeText={setFormName}
              placeholder="Ví dụ: Tiền trọ, Thú cưng, Thu nhập phụ..."
              placeholderTextColor={theme.textMuted}
            />

            <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>Loại danh mục</Text>
            <View style={styles.pillRow}>
              {(['EXPENSE', 'INCOME'] as const).map((t) => (
                <TouchableOpacity
                  key={t}
                  onPress={() => setFormType(t)}
                  style={[
                    styles.typePill,
                    { borderColor: theme.border, backgroundColor: theme.surfaceSubtle },
                    formType === t && { backgroundColor: Colors.primary, borderColor: Colors.primary },
                  ]}
                >
                  <Text style={[styles.typePillText, { color: formType === t ? '#FFF' : theme.textSecondary }]}>
                    {t === 'EXPENSE' ? 'Khoản chi' : 'Khoản thu'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>Biểu tượng</Text>
            <View style={styles.pillRow}>
              {ICON_CHOICES.map((ic) => (
                <TouchableOpacity
                  key={ic}
                  onPress={() => setFormIcon(ic)}
                  style={[
                    styles.iconChoice,
                    { borderColor: formIcon === ic ? formColor : theme.border, backgroundColor: theme.surfaceSubtle },
                  ]}
                >
                  <MaterialIcons name={ic as any} size={18} color={formIcon === ic ? formColor : theme.textSecondary} />
                </TouchableOpacity>
              ))}
            </View>

            <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>Màu sắc</Text>
            <View style={styles.pillRow}>
              {COLOR_CHOICES.map((col) => (
                <TouchableOpacity
                  key={col}
                  onPress={() => setFormColor(col)}
                  style={[
                    styles.colorDot,
                    { backgroundColor: col },
                    formColor === col && styles.colorDotActive,
                  ]}
                />
              ))}
            </View>

            <TouchableOpacity style={styles.saveModalBtn} onPress={handleSaveCategory}>
              <Text style={styles.saveModalBtnText}>
                {editingCategory ? 'Lưu Thay Đổi' : 'Tạo Danh Mục'}
              </Text>
            </TouchableOpacity>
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
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
  },
  headerBtn: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: { fontSize: 18, fontWeight: '700' },
  content: { padding: Spacing.lg },
  helper: { fontSize: 13, lineHeight: 20, marginBottom: Spacing.lg },
  card: { borderRadius: BorderRadius.xl, overflow: 'hidden', ...Shadows.card },
  row: { flexDirection: 'row', alignItems: 'center', padding: Spacing.md },
  rowBorder: { borderBottomWidth: 1 },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: BorderRadius.full,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: Spacing.md,
  },
  rowText: { flex: 1 },
  name: { fontSize: 14, fontWeight: '700' },
  type: { fontSize: 12, marginTop: 2 },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  miniActionBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    justifyContent: 'center',
    alignItems: 'center',
  },
  addButton: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.sm,
    height: 50,
    marginTop: Spacing.xl,
    borderRadius: BorderRadius.lg,
    backgroundColor: Colors.primary,
  },
  addButtonText: { color: Colors.textWhite, fontSize: 14, fontWeight: '800' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: BorderRadius.xxl,
    borderTopRightRadius: BorderRadius.xxl,
    padding: Spacing.xl,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    marginBottom: Spacing.sm,
  },
  modalTitle: { fontSize: 17, fontWeight: '800' },
  inputLabel: { fontSize: 13, fontWeight: '700', marginTop: Spacing.md, marginBottom: 6 },
  textInput: {
    height: 46,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    fontSize: 14,
  },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  typePill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
  },
  typePillText: { fontSize: 13, fontWeight: '700' },
  iconChoice: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  colorDot: { width: 28, height: 28, borderRadius: 14 },
  colorDotActive: { borderWidth: 3, borderColor: '#0F172A' },
  saveModalBtn: {
    height: 48,
    borderRadius: BorderRadius.lg,
    backgroundColor: Colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: Spacing.xl,
    marginBottom: Spacing.md,
  },
  saveModalBtnText: { fontSize: 15, fontWeight: '800', color: Colors.textWhite },
});
