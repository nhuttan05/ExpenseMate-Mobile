import * as SQLite from 'expo-sqlite';
import { Platform } from 'react-native';
import {
  Transaction,
  Budget,
  Wallet,
  JarEnvelope,
  RecurringTransaction,
  DebtLoanItem,
  WhatIfScenario,
  FinancialChallenge,
} from '../types';
import {
  initialTransactions,
  initialBudgets,
  initialWallets,
  initialJars,
  initialRecurring,
  initialDebts,
  initialScenarios,
  initialChallenges,
  accountStores,
} from '../data/mockData';

let currentActiveUserId = 'usr_001';

let db: SQLite.SQLiteDatabase | null = null;
let initializationPromise: Promise<void> | null = null;

// In-memory fallbacks (for Web or SQLite initialization fallback)
let memoryTransactions: Transaction[] = [...initialTransactions];
let memoryBudgets: Budget[] = [...initialBudgets];
let memoryWallets: Wallet[] = [...initialWallets];
let memoryJars: JarEnvelope[] = [...initialJars];
let memoryRecurring: RecurringTransaction[] = [...initialRecurring];
let memoryDebts: DebtLoanItem[] = [...initialDebts];
let memoryScenarios: WhatIfScenario[] = [...initialScenarios];
let memoryChallenges: FinancialChallenge[] = [...initialChallenges];

const WEB_STORE_PREFIX = 'expensemate_web_store_';

interface WebPersistedStore {
  transactions: Transaction[];
  wallets: Wallet[];
  budgets: Budget[];
  jars: JarEnvelope[];
  recurring: RecurringTransaction[];
  debts: DebtLoanItem[];
  scenarios: WhatIfScenario[];
  challenges: FinancialChallenge[];
}

const loadWebStore = (userId: string): WebPersistedStore | null => {
  if (Platform.OS !== 'web') return null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(`${WEB_STORE_PREFIX}${userId}`);
      if (!raw) return null;
      return JSON.parse(raw) as WebPersistedStore;
    }
  } catch {
    return null;
  }
  return null;
};

const saveWebStore = (userId: string = currentActiveUserId): void => {
  if (Platform.OS !== 'web') return;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const payload: WebPersistedStore = {
        transactions: memoryTransactions,
        wallets: memoryWallets,
        budgets: memoryBudgets,
        jars: memoryJars,
        recurring: memoryRecurring,
        debts: memoryDebts,
        scenarios: memoryScenarios,
        challenges: memoryChallenges,
      };
      window.localStorage.setItem(`${WEB_STORE_PREFIX}${userId}`, JSON.stringify(payload));
    }
  } catch {
    // Ignore storage quota errors on web
  }
};

const applyWebStoreToMemory = (persisted: WebPersistedStore) => {
  memoryTransactions = persisted.transactions || [];
  memoryWallets = persisted.wallets || [];
  memoryBudgets = persisted.budgets || [];
  memoryJars = persisted.jars || [];
  memoryRecurring = persisted.recurring || [];
  memoryDebts = persisted.debts || [];
  memoryScenarios = persisted.scenarios || [];
  memoryChallenges = persisted.challenges || [];
};

const initializeDatabase = async (): Promise<void> => {
  if (Platform.OS === 'web') {
    const persisted = loadWebStore(currentActiveUserId);
    if (persisted) {
      applyWebStoreToMemory(persisted);
    }
    console.log('[Database] Web platform: using reactive persistent storage');
    return;
  }

  try {
    db = await SQLite.openDatabaseAsync('expensemate.db');

    await db.execAsync(`
      PRAGMA journal_mode = WAL;

      CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL,
        amount REAL NOT NULL,
        type TEXT NOT NULL,
        categoryId TEXT NOT NULL,
        categoryName TEXT NOT NULL,
        categoryIcon TEXT NOT NULL,
        categoryColor TEXT NOT NULL,
        categoryBg TEXT NOT NULL,
        date TEXT NOT NULL,
        formattedTime TEXT,
        paymentMethod TEXT NOT NULL,
        walletId TEXT,
        targetWalletId TEXT,
        jarCode TEXT,
        note TEXT
      );

      CREATE TABLE IF NOT EXISTS budgets (
        id TEXT PRIMARY KEY NOT NULL,
        categoryId TEXT NOT NULL,
        categoryName TEXT NOT NULL,
        allocatedAmount REAL NOT NULL,
        spentAmount REAL NOT NULL,
        month TEXT NOT NULL,
        color TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS wallets (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        balance REAL NOT NULL,
        currency TEXT NOT NULL,
        icon TEXT NOT NULL,
        color TEXT NOT NULL,
        backgroundColor TEXT NOT NULL,
        accountNumber TEXT,
        creditLimit REAL,
        isExcludedFromTotal INTEGER DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS jars (
        id TEXT PRIMARY KEY NOT NULL,
        code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        vietnameseName TEXT NOT NULL,
        percentage REAL NOT NULL,
        allocatedAmount REAL NOT NULL,
        spentAmount REAL NOT NULL,
        color TEXT NOT NULL,
        icon TEXT NOT NULL,
        description TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS recurring_transactions (
        id TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL,
        amount REAL NOT NULL,
        type TEXT NOT NULL,
        categoryId TEXT NOT NULL,
        walletId TEXT NOT NULL,
        frequency TEXT NOT NULL,
        dayOfMonth INTEGER NOT NULL,
        status TEXT NOT NULL,
        nextDueDate TEXT NOT NULL,
        note TEXT
      );

      CREATE TABLE IF NOT EXISTS debts_loans (
        id TEXT PRIMARY KEY NOT NULL,
        personName TEXT NOT NULL,
        amount REAL NOT NULL,
        type TEXT NOT NULL,
        dueDate TEXT NOT NULL,
        status TEXT NOT NULL,
        note TEXT,
        createdAt TEXT NOT NULL,
        phoneNumber TEXT
      );

      CREATE TABLE IF NOT EXISTS whatif_scenarios (
        id TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL,
        targetAmount REAL NOT NULL,
        monthlyPayment REAL,
        durationMonths INTEGER,
        category TEXT NOT NULL,
        impactAssessment TEXT NOT NULL,
        recommendation TEXT NOT NULL,
        feasibilityScore REAL NOT NULL,
        safeToBuy INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS challenges (
        id TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        targetDays INTEGER NOT NULL,
        currentDays INTEGER NOT NULL,
        potentialSavings REAL NOT NULL,
        icon TEXT NOT NULL,
        status TEXT NOT NULL,
        badgeName TEXT NOT NULL,
        lastCheckInDate TEXT
      );

      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );
    `);

    const challengeColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(challenges)');
    if (!challengeColumns.some((c) => c.name === 'lastCheckInDate')) {
      await db.execAsync('ALTER TABLE challenges ADD COLUMN lastCheckInDate TEXT');
    }

    // Migrate databases created by older app versions. CREATE TABLE IF NOT EXISTS
    // does not add columns to an existing SQLite table, so older installs need
    // these optional transaction fields before any INSERT/UPDATE uses them.
    const transactionColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(transactions)');
    const existingTransactionColumns = new Set(transactionColumns.map((column) => column.name));
    for (const column of ['walletId', 'targetWalletId', 'jarCode']) {
      if (!existingTransactionColumns.has(column)) {
        await db.execAsync(`ALTER TABLE transactions ADD COLUMN ${column} TEXT`);
      }
    }

    // Seed Transactions
    const txCount = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM transactions');
    if (txCount?.count === 0) {
      for (const tx of initialTransactions) {
        await db.runAsync(
          `INSERT INTO transactions (id, title, amount, type, categoryId, categoryName, categoryIcon, categoryColor, categoryBg, date, formattedTime, paymentMethod, walletId, jarCode, note)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            tx.id,
            tx.title,
            tx.amount,
            tx.type,
            tx.category.id,
            tx.category.name,
            tx.category.icon,
            tx.category.color,
            tx.category.backgroundColor,
            tx.date,
            tx.formattedTime || null,
            tx.paymentMethod,
            tx.walletId || null,
            tx.jarCode || null,
            tx.note || null,
          ]
        );
      }
    }

    // Seed Budgets
    const budgetCount = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM budgets');
    if (budgetCount?.count === 0) {
      for (const b of initialBudgets) {
        await db.runAsync(
          `INSERT INTO budgets (id, categoryId, categoryName, allocatedAmount, spentAmount, month, color)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [b.id, b.categoryId, b.categoryName, b.allocatedAmount, b.spentAmount, b.month, b.color]
        );
      }
    }

    // Seed Wallets
    const walletCount = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM wallets');
    if (walletCount?.count === 0) {
      for (const w of initialWallets) {
        await db.runAsync(
          `INSERT INTO wallets (id, name, type, balance, currency, icon, color, backgroundColor, accountNumber, creditLimit, isExcludedFromTotal)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            w.id,
            w.name,
            w.type,
            w.balance,
            w.currency,
            w.icon,
            w.color,
            w.backgroundColor,
            w.accountNumber || null,
            w.creditLimit || null,
            w.isExcludedFromTotal ? 1 : 0,
          ]
        );
      }
    }

    // Seed Jars
    const jarCount = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM jars');
    if (jarCount?.count === 0) {
      for (const j of initialJars) {
        await db.runAsync(
          `INSERT INTO jars (id, code, name, vietnameseName, percentage, allocatedAmount, spentAmount, color, icon, description)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [j.id, j.code, j.name, j.vietnameseName, j.percentage, j.allocatedAmount, j.spentAmount, j.color, j.icon, j.description]
        );
      }
    }

    // Seed Recurring
    const recCount = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM recurring_transactions');
    if (recCount?.count === 0) {
      for (const r of initialRecurring) {
        await db.runAsync(
          `INSERT INTO recurring_transactions (id, title, amount, type, categoryId, walletId, frequency, dayOfMonth, status, nextDueDate, note)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [r.id, r.title, r.amount, r.type, r.categoryId, r.walletId, r.frequency, r.dayOfMonth, r.status, r.nextDueDate, r.note || null]
        );
      }
    }

    // Seed Debts
    const debtCount = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM debts_loans');
    if (debtCount?.count === 0) {
      for (const d of initialDebts) {
        await db.runAsync(
          `INSERT INTO debts_loans (id, personName, amount, type, dueDate, status, note, createdAt, phoneNumber)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [d.id, d.personName, d.amount, d.type, d.dueDate, d.status, d.note || null, d.createdAt, d.phoneNumber || null]
        );
      }
    }

    // Seed Scenarios
    const scCount = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM whatif_scenarios');
    if (scCount?.count === 0) {
      for (const s of initialScenarios) {
        await db.runAsync(
          `INSERT INTO whatif_scenarios (id, title, targetAmount, monthlyPayment, durationMonths, category, impactAssessment, recommendation, feasibilityScore, safeToBuy)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [s.id, s.title, s.targetAmount, s.monthlyPayment || null, s.durationMonths || null, s.category, s.impactAssessment, s.recommendation, s.feasibilityScore, s.safeToBuy ? 1 : 0]
        );
      }
    }

    // Seed Challenges
    const chCount = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM challenges');
    if (chCount?.count === 0) {
      for (const c of initialChallenges) {
        await db.runAsync(
          `INSERT INTO challenges (id, title, description, targetDays, currentDays, potentialSavings, icon, status, badgeName)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [c.id, c.title, c.description, c.targetDays, c.currentDays, c.potentialSavings, c.icon, c.status, c.badgeName]
        );
      }
    }
  } catch (error) {
    console.error('[Database] SQLite init error, using in-memory mode:', error);
  }
};

export const initDatabase = async (): Promise<void> => {
  if (!initializationPromise) {
    initializationPromise = initializeDatabase();
  }
  return initializationPromise;
};

// ==================== TRANSACTIONS ====================
export const fetchAllTransactions = async (): Promise<Transaction[]> => {
  await initDatabase();
  if (!db || Platform.OS === 'web') return [...memoryTransactions];
  try {
    const rows = await db.getAllAsync<any>('SELECT * FROM transactions ORDER BY date DESC, id DESC');
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      amount: r.amount,
      type: r.type,
      category: {
        id: r.categoryId,
        name: r.categoryName,
        icon: r.categoryIcon,
        color: r.categoryColor,
        backgroundColor: r.categoryBg,
        type: r.type === 'TRANSFER' ? 'EXPENSE' : r.type,
      },
      date: r.date,
      formattedTime: r.formattedTime,
      paymentMethod: r.paymentMethod,
      walletId: r.walletId || undefined,
      targetWalletId: r.targetWalletId || undefined,
      jarCode: r.jarCode || undefined,
      note: r.note || undefined,
    }));
  } catch (err) {
    return [...memoryTransactions];
  }
};

export const insertTransaction = async (tx: Transaction): Promise<void> => {
  await initDatabase();
  memoryTransactions = [tx, ...memoryTransactions];
  if (accountStores[currentActiveUserId]) {
    accountStores[currentActiveUserId].transactions = [
      tx,
      ...accountStores[currentActiveUserId].transactions,
    ];
  }

  // Auto update wallet balance
  if (tx.walletId) {
    const amountDelta = tx.type === 'INCOME' ? tx.amount : -tx.amount;
    await updateWalletBalance(tx.walletId, amountDelta);
  }
  if (tx.type === 'TRANSFER' && tx.targetWalletId) {
    await updateWalletBalance(tx.targetWalletId, tx.amount);
  }

  if (!db || Platform.OS === 'web') {
    saveWebStore();
    return;
  }
  try {
    await db.runAsync(
      `INSERT INTO transactions (id, title, amount, type, categoryId, categoryName, categoryIcon, categoryColor, categoryBg, date, formattedTime, paymentMethod, walletId, targetWalletId, jarCode, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        tx.id,
        tx.title,
        tx.amount,
        tx.type,
        tx.category.id,
        tx.category.name,
        tx.category.icon,
        tx.category.color,
        tx.category.backgroundColor,
        tx.date,
        tx.formattedTime || null,
        tx.paymentMethod,
        tx.walletId || null,
        tx.targetWalletId || null,
        tx.jarCode || null,
        tx.note || null,
      ]
    );
  } catch (err) {
    console.error('Insert transaction failed:', err);
  }
};

export const updateTransaction = async (tx: Transaction): Promise<void> => {
  await initDatabase();
  const previous = memoryTransactions.find((t) => t.id === tx.id);
  memoryTransactions = memoryTransactions.map((t) => (t.id === tx.id ? tx : t));
  if (accountStores[currentActiveUserId]) {
    accountStores[currentActiveUserId].transactions = accountStores[currentActiveUserId].transactions.map((t) =>
      t.id === tx.id ? tx : t
    );
  }

  if (previous) {
    if (previous.walletId) {
      const prevDelta = previous.type === 'INCOME' ? previous.amount : -previous.amount;
      await updateWalletBalance(previous.walletId, -prevDelta);
    }
    if (tx.walletId) {
      const nextDelta = tx.type === 'INCOME' ? tx.amount : -tx.amount;
      await updateWalletBalance(tx.walletId, nextDelta);
    }
  }

  if (!db || Platform.OS === 'web') {
    saveWebStore();
    return;
  }
  try {
    await db.runAsync(
      `UPDATE transactions SET title = ?, amount = ?, type = ?, categoryId = ?, categoryName = ?, categoryIcon = ?, categoryColor = ?, categoryBg = ?, date = ?, formattedTime = ?, paymentMethod = ?, walletId = ?, targetWalletId = ?, jarCode = ?, note = ? WHERE id = ?`,
      [
        tx.title,
        tx.amount,
        tx.type,
        tx.category.id,
        tx.category.name,
        tx.category.icon,
        tx.category.color,
        tx.category.backgroundColor,
        tx.date,
        tx.formattedTime || null,
        tx.paymentMethod,
        tx.walletId || null,
        tx.targetWalletId || null,
        tx.jarCode || null,
        tx.note || null,
        tx.id,
      ]
    );
  } catch (err) {
    console.error('Update transaction failed:', err);
  }
};

export const deleteTransaction = async (id: string): Promise<void> => {
  await initDatabase();
  const previous = memoryTransactions.find((t) => t.id === id);
  memoryTransactions = memoryTransactions.filter((t) => t.id !== id);
  if (accountStores[currentActiveUserId]) {
    accountStores[currentActiveUserId].transactions = accountStores[currentActiveUserId].transactions.filter(
      (t) => t.id !== id
    );
  }

  if (previous) {
    if (previous.walletId) {
      const prevDelta = previous.type === 'INCOME' ? previous.amount : -previous.amount;
      await updateWalletBalance(previous.walletId, -prevDelta);
    }
    if (previous.type === 'TRANSFER' && previous.targetWalletId) {
      await updateWalletBalance(previous.targetWalletId, -previous.amount);
    }
  }

  if (!db || Platform.OS === 'web') {
    saveWebStore();
    return;
  }
  try {
    await db.runAsync('DELETE FROM transactions WHERE id = ?', [id]);
  } catch (err) {
    console.error('Delete transaction failed:', err);
  }
};

// ==================== WALLETS ====================
export const fetchAllWallets = async (): Promise<Wallet[]> => {
  await initDatabase();
  if (!db || Platform.OS === 'web') return [...memoryWallets];
  try {
    const rows = await db.getAllAsync<any>('SELECT * FROM wallets ORDER BY balance DESC');
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      type: r.type,
      balance: r.balance,
      currency: r.currency,
      icon: r.icon,
      color: r.color,
      backgroundColor: r.backgroundColor,
      accountNumber: r.accountNumber || undefined,
      creditLimit: r.creditLimit || undefined,
      isExcludedFromTotal: Boolean(r.isExcludedFromTotal),
    }));
  } catch (err) {
    return [...memoryWallets];
  }
};

export const insertWallet = async (wallet: Wallet): Promise<void> => {
  await initDatabase();
  memoryWallets = [...memoryWallets, wallet];
  if (accountStores[currentActiveUserId]) {
    accountStores[currentActiveUserId].wallets = [...accountStores[currentActiveUserId].wallets, wallet];
  }
  if (!db || Platform.OS === 'web') {
    saveWebStore();
    return;
  }
  try {
    await db.runAsync(
      `INSERT INTO wallets (id, name, type, balance, currency, icon, color, backgroundColor, accountNumber, creditLimit, isExcludedFromTotal)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        wallet.id,
        wallet.name,
        wallet.type,
        wallet.balance,
        wallet.currency,
        wallet.icon,
        wallet.color,
        wallet.backgroundColor,
        wallet.accountNumber || null,
        wallet.creditLimit || null,
        wallet.isExcludedFromTotal ? 1 : 0,
      ]
    );
  } catch (err) {
    console.error('Insert wallet failed:', err);
  }
};

export const updateWalletBalance = async (walletId: string, deltaAmount: number): Promise<void> => {
  await initDatabase();
  memoryWallets = memoryWallets.map((w) => (w.id === walletId ? { ...w, balance: w.balance + deltaAmount } : w));
  if (accountStores[currentActiveUserId]) {
    accountStores[currentActiveUserId].wallets = accountStores[currentActiveUserId].wallets.map((w) =>
      w.id === walletId ? { ...w, balance: w.balance + deltaAmount } : w
    );
  }
  if (!db || Platform.OS === 'web') {
    saveWebStore();
    return;
  }
  try {
    await db.runAsync('UPDATE wallets SET balance = balance + ? WHERE id = ?', [deltaAmount, walletId]);
  } catch (err) {
    console.error('Update wallet balance failed:', err);
  }
};

export const setWalletExactBalance = async (
  walletId: string,
  newBalance: number,
  note?: string,
  recordAdjustmentTransaction: boolean = true
): Promise<Transaction | null> => {
  await initDatabase();
  const targetWallet = memoryWallets.find((w) => w.id === walletId);
  const oldBalance = targetWallet ? targetWallet.balance : 0;
  const delta = newBalance - oldBalance;

  memoryWallets = memoryWallets.map((w) => (w.id === walletId ? { ...w, balance: newBalance } : w));

  if (accountStores[currentActiveUserId]) {
    accountStores[currentActiveUserId].wallets = accountStores[currentActiveUserId].wallets.map((w) =>
      w.id === walletId ? { ...w, balance: newBalance } : w
    );
  }

  let adjustmentTx: Transaction | null = null;
  if (recordAdjustmentTransaction && delta !== 0 && targetWallet) {
    const isIncrease = delta > 0;
    adjustmentTx = {
      id: `tx_adj_${Date.now()}`,
      title: note?.trim() || `Điều chỉnh số dư ${targetWallet.name}`,
      amount: Math.abs(delta),
      type: isIncrease ? 'INCOME' : 'EXPENSE',
      category: {
        id: isIncrease ? 'cat_adj_inc' : 'cat_adj_exp',
        name: isIncrease ? 'Điều chỉnh tăng số dư' : 'Điều chỉnh giảm số dư',
        icon: 'tune',
        color: isIncrease ? '#10B981' : '#EF4444',
        backgroundColor: isIncrease ? '#ECFDF5' : '#FEF2F2',
        type: isIncrease ? 'INCOME' : 'EXPENSE',
      },
      date: new Date().toISOString().split('T')[0],
      formattedTime: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
      paymentMethod: targetWallet.name,
      walletId: targetWallet.id,
      note: `Số dư cũ: ${oldBalance.toLocaleString('vi-VN')} đ → Số dư mới: ${newBalance.toLocaleString('vi-VN')} đ`,
    };

    memoryTransactions.unshift(adjustmentTx);
    if (accountStores[currentActiveUserId]) {
      accountStores[currentActiveUserId].transactions.unshift(adjustmentTx);
    }
  }

  if (!db || Platform.OS === 'web') {
    saveWebStore();
    return adjustmentTx;
  }

  try {
    await db.runAsync('UPDATE wallets SET balance = ? WHERE id = ?', [newBalance, walletId]);
    if (adjustmentTx) {
      await db.runAsync(
        `INSERT INTO transactions (id, title, amount, type, categoryId, categoryName, categoryIcon, categoryColor, categoryBg, date, formattedTime, paymentMethod, walletId, jarCode, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          adjustmentTx.id,
          adjustmentTx.title,
          adjustmentTx.amount,
          adjustmentTx.type,
          adjustmentTx.category.id,
          adjustmentTx.category.name,
          adjustmentTx.category.icon,
          adjustmentTx.category.color,
          adjustmentTx.category.backgroundColor,
          adjustmentTx.date,
          adjustmentTx.formattedTime || null,
          adjustmentTx.paymentMethod,
          adjustmentTx.walletId || null,
          adjustmentTx.jarCode || null,
          adjustmentTx.note || null,
        ]
      );
    }
  } catch (err) {
    console.error('Set exact wallet balance failed:', err);
  }

  return adjustmentTx;
};

export const transferBetweenWallets = async (
  fromWalletId: string,
  toWalletId: string,
  amount: number,
  fee: number = 0,
  note?: string
): Promise<Transaction> => {
  await initDatabase();
  await updateWalletBalance(fromWalletId, -(amount + fee));
  await updateWalletBalance(toWalletId, amount);

  const fromWallet = memoryWallets.find((w) => w.id === fromWalletId);
  const toWallet = memoryWallets.find((w) => w.id === toWalletId);

  const transferTx: Transaction = {
    id: `transfer_${Date.now()}`,
    title: `Chuyển ví: ${fromWallet?.name || 'Ví'} → ${toWallet?.name || 'Ví'}`,
    amount,
    type: 'TRANSFER',
    category: {
      id: 'cat_transfer',
      name: 'Chuyển tiền nội bộ',
      icon: 'sync-alt',
      color: '#0284C7',
      backgroundColor: '#E0F2FE',
      type: 'EXPENSE',
    },
    date: new Date().toISOString().split('T')[0],
    formattedTime: 'Vừa xong',
    paymentMethod: 'Chuyển khoản nội bộ',
    walletId: fromWalletId,
    targetWalletId: toWalletId,
    note: note || `Phí chuyển: ${fee.toLocaleString('vi-VN')} đ`,
  };

  await insertTransaction(transferTx);
  return transferTx;
};

// ==================== JARS (6 CHIẾC LỌ) ====================
export const fetchAllJars = async (): Promise<JarEnvelope[]> => {
  await initDatabase();
  if (!db || Platform.OS === 'web') return [...memoryJars];
  try {
    const rows = await db.getAllAsync<any>('SELECT * FROM jars ORDER BY percentage DESC');
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      vietnameseName: r.vietnameseName,
      percentage: r.percentage,
      allocatedAmount: r.allocatedAmount,
      spentAmount: r.spentAmount,
      color: r.color,
      icon: r.icon,
      description: r.description,
    }));
  } catch (err) {
    return [...memoryJars];
  }
};

export const updateJarAllocation = async (code: string, newPercentage: number, newAllocated: number): Promise<void> => {
  await initDatabase();
  memoryJars = memoryJars.map((j) => (j.code === code ? { ...j, percentage: newPercentage, allocatedAmount: newAllocated } : j));
  if (accountStores[currentActiveUserId]) {
    accountStores[currentActiveUserId].jars = accountStores[currentActiveUserId].jars.map((j) =>
      j.code === code ? { ...j, percentage: newPercentage, allocatedAmount: newAllocated } : j
    );
  }
  if (!db || Platform.OS === 'web') {
    saveWebStore();
    return;
  }
  try {
    await db.runAsync('UPDATE jars SET percentage = ?, allocatedAmount = ? WHERE code = ?', [newPercentage, newAllocated, code]);
  } catch (err) {
    console.error('Update jar failed:', err);
  }
};

export const updateAllJarsAllocation = async (updatedJars: JarEnvelope[]): Promise<void> => {
  await initDatabase();
  memoryJars = updatedJars.map((j) => ({ ...j }));
  if (accountStores[currentActiveUserId]) {
    accountStores[currentActiveUserId].jars = updatedJars.map((j) => ({ ...j }));
  }
  if (!db || Platform.OS === 'web') {
    saveWebStore();
    return;
  }
  try {
    for (const j of updatedJars) {
      await db.runAsync('UPDATE jars SET percentage = ?, allocatedAmount = ?, spentAmount = ? WHERE code = ?', [
        j.percentage,
        j.allocatedAmount,
        j.spentAmount,
        j.code,
      ]);
    }
  } catch (err) {
    console.error('Update all jars failed:', err);
  }
};

// ==================== RECURRING TRANSACTIONS ====================
export const fetchAllRecurring = async (): Promise<RecurringTransaction[]> => {
  await initDatabase();
  if (!db || Platform.OS === 'web') return [...memoryRecurring];
  try {
    const rows = await db.getAllAsync<any>('SELECT * FROM recurring_transactions ORDER BY dayOfMonth ASC');
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      amount: r.amount,
      type: r.type,
      categoryId: r.categoryId,
      walletId: r.walletId,
      frequency: r.frequency,
      dayOfMonth: r.dayOfMonth,
      status: r.status,
      nextDueDate: r.nextDueDate,
      note: r.note || undefined,
    }));
  } catch (err) {
    return [...memoryRecurring];
  }
};

export const insertRecurring = async (rec: RecurringTransaction): Promise<void> => {
  await initDatabase();
  memoryRecurring = [...memoryRecurring, rec];
  if (accountStores[currentActiveUserId]) {
    accountStores[currentActiveUserId].recurring = [
      ...(accountStores[currentActiveUserId].recurring || []),
      rec,
    ];
  }
  if (!db || Platform.OS === 'web') {
    saveWebStore();
    return;
  }
  try {
    await db.runAsync(
      `INSERT INTO recurring_transactions (id, title, amount, type, categoryId, walletId, frequency, dayOfMonth, status, nextDueDate, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [rec.id, rec.title, rec.amount, rec.type, rec.categoryId, rec.walletId, rec.frequency, rec.dayOfMonth, rec.status, rec.nextDueDate, rec.note || null]
    );
  } catch (err) {
    console.error('Insert recurring failed:', err);
  }
};

export const toggleRecurringStatus = async (id: string): Promise<void> => {
  await initDatabase();
  memoryRecurring = memoryRecurring.map((r) =>
    r.id === id ? { ...r, status: r.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE' } : r
  );
  if (accountStores[currentActiveUserId]?.recurring) {
    accountStores[currentActiveUserId].recurring = accountStores[currentActiveUserId].recurring!.map((r) =>
      r.id === id ? { ...r, status: r.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE' } : r
    );
  }
  if (!db || Platform.OS === 'web') {
    saveWebStore();
    return;
  }
  try {
    await db.runAsync(
      `UPDATE recurring_transactions SET status = CASE WHEN status = 'ACTIVE' THEN 'PAUSED' ELSE 'ACTIVE' END WHERE id = ?`,
      [id]
    );
  } catch (err) {
    console.error('Toggle recurring failed:', err);
  }
};

// ==================== DEBTS & LOANS (SỔ NỢ) ====================
export const fetchAllDebts = async (): Promise<DebtLoanItem[]> => {
  await initDatabase();
  if (!db || Platform.OS === 'web') return [...memoryDebts];
  try {
    const rows = await db.getAllAsync<any>('SELECT * FROM debts_loans ORDER BY status DESC, dueDate ASC');
    return rows.map((r) => ({
      id: r.id,
      personName: r.personName,
      amount: r.amount,
      type: r.type,
      dueDate: r.dueDate,
      status: r.status,
      note: r.note || undefined,
      createdAt: r.createdAt,
      phoneNumber: r.phoneNumber || undefined,
    }));
  } catch (err) {
    return [...memoryDebts];
  }
};

export const insertDebt = async (debt: DebtLoanItem): Promise<void> => {
  await initDatabase();
  memoryDebts = [debt, ...memoryDebts];
  if (accountStores[currentActiveUserId]) {
    accountStores[currentActiveUserId].debts = [debt, ...(accountStores[currentActiveUserId].debts || [])];
  }
  if (!db || Platform.OS === 'web') {
    saveWebStore();
    return;
  }
  try {
    await db.runAsync(
      `INSERT INTO debts_loans (id, personName, amount, type, dueDate, status, note, createdAt, phoneNumber)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [debt.id, debt.personName, debt.amount, debt.type, debt.dueDate, debt.status, debt.note || null, debt.createdAt, debt.phoneNumber || null]
    );
  } catch (err) {
    console.error('Insert debt failed:', err);
  }
};

export const settleDebt = async (id: string): Promise<void> => {
  await initDatabase();
  memoryDebts = memoryDebts.map((d) => (d.id === id ? { ...d, status: 'SETTLED' } : d));
  if (accountStores[currentActiveUserId]?.debts) {
    accountStores[currentActiveUserId].debts = accountStores[currentActiveUserId].debts!.map((d) =>
      d.id === id ? { ...d, status: 'SETTLED' } : d
    );
  }
  if (!db || Platform.OS === 'web') {
    saveWebStore();
    return;
  }
  try {
    await db.runAsync("UPDATE debts_loans SET status = 'SETTLED' WHERE id = ?", [id]);
  } catch (err) {
    console.error('Settle debt failed:', err);
  }
};

// ==================== WHAT-IF SCENARIOS ====================
export const fetchAllScenarios = async (): Promise<WhatIfScenario[]> => {
  await initDatabase();
  if (!db || Platform.OS === 'web') return [...memoryScenarios];
  try {
    const rows = await db.getAllAsync<any>('SELECT * FROM whatif_scenarios ORDER BY feasibilityScore DESC');
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      targetAmount: r.targetAmount,
      monthlyPayment: r.monthlyPayment || undefined,
      durationMonths: r.durationMonths || undefined,
      category: r.category,
      impactAssessment: r.impactAssessment,
      recommendation: r.recommendation,
      feasibilityScore: r.feasibilityScore,
      safeToBuy: Boolean(r.safeToBuy),
    }));
  } catch (err) {
    return [...memoryScenarios];
  }
};

export const insertScenario = async (sc: WhatIfScenario): Promise<void> => {
  await initDatabase();
  memoryScenarios = [sc, ...memoryScenarios];
  if (!db || Platform.OS === 'web') {
    saveWebStore();
    return;
  }
  try {
    await db.runAsync(
      `INSERT INTO whatif_scenarios (id, title, targetAmount, monthlyPayment, durationMonths, category, impactAssessment, recommendation, feasibilityScore, safeToBuy)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [sc.id, sc.title, sc.targetAmount, sc.monthlyPayment || null, sc.durationMonths || null, sc.category, sc.impactAssessment, sc.recommendation, sc.feasibilityScore, sc.safeToBuy ? 1 : 0]
    );
  } catch (err) {
    console.error('Insert scenario failed:', err);
  }
};

// ==================== CHALLENGES ====================
const getTodayIso = () => new Date().toISOString().slice(0, 10);

const enrichChallenge = (c: FinancialChallenge): FinancialChallenge => {
  const today = getTodayIso();
  const targetDays = Math.max(1, c.targetDays || 1);
  return {
    ...c,
    dailySavingsAmount: Math.round(c.potentialSavings / targetDays),
    checkedInToday: c.lastCheckInDate === today,
  };
};

export const fetchAllChallenges = async (): Promise<FinancialChallenge[]> => {
  await initDatabase();
  if (!db || Platform.OS === 'web') return memoryChallenges.map(enrichChallenge);
  try {
    const rows = await db.getAllAsync<any>('SELECT * FROM challenges ORDER BY targetDays ASC');
    return rows.map((r) =>
      enrichChallenge({
        id: r.id,
        title: r.title,
        description: r.description,
        targetDays: r.targetDays,
        currentDays: r.currentDays,
        potentialSavings: r.potentialSavings,
        icon: r.icon,
        status: r.status,
        badgeName: r.badgeName,
        lastCheckInDate: r.lastCheckInDate || undefined,
      })
    );
  } catch {
    return memoryChallenges.map(enrichChallenge);
  }
};

export const insertChallenge = async (ch: FinancialChallenge): Promise<void> => {
  await initDatabase();
  const enriched = enrichChallenge(ch);
  memoryChallenges = [enriched, ...memoryChallenges];
  if (!db || Platform.OS === 'web') {
    saveWebStore();
    return;
  }
  try {
    await db.runAsync(
      `INSERT INTO challenges (id, title, description, targetDays, currentDays, potentialSavings, icon, status, badgeName, lastCheckInDate)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        enriched.id,
        enriched.title,
        enriched.description,
        enriched.targetDays,
        enriched.currentDays,
        enriched.potentialSavings,
        enriched.icon,
        enriched.status,
        enriched.badgeName,
        enriched.lastCheckInDate || null,
      ]
    );
  } catch (err) {
    console.error('Insert challenge failed:', err);
  }
};

export const updateChallengeProgress = async (
  id: string
): Promise<{ alreadyCheckedInToday: boolean; challenge?: FinancialChallenge }> => {
  await initDatabase();
  const today = getTodayIso();
  const current = memoryChallenges.find((c) => c.id === id);
  if (current?.lastCheckInDate === today) {
    return { alreadyCheckedInToday: true, challenge: enrichChallenge(current) };
  }

  let updatedChallenge: FinancialChallenge | undefined;
  memoryChallenges = memoryChallenges.map((c) => {
    if (c.id !== id) return c;
    const nextDays = Math.min(c.targetDays, c.currentDays + 1);
    updatedChallenge = enrichChallenge({
      ...c,
      currentDays: nextDays,
      status: nextDays >= c.targetDays ? 'COMPLETED' : 'IN_PROGRESS',
      lastCheckInDate: today,
    });
    return updatedChallenge;
  });

  if (!db || Platform.OS === 'web') {
    saveWebStore();
    return { alreadyCheckedInToday: false, challenge: updatedChallenge };
  }
  try {
    await db.runAsync(
      `UPDATE challenges
       SET currentDays = MIN(targetDays, currentDays + 1),
           lastCheckInDate = ?,
           status = CASE WHEN currentDays + 1 >= targetDays THEN 'COMPLETED' ELSE 'IN_PROGRESS' END
       WHERE id = ?`,
      [today, id]
    );
  } catch (err) {
    console.error('Update challenge failed:', err);
  }
  return { alreadyCheckedInToday: false, challenge: updatedChallenge };
};

// ==================== BUDGETS ====================
export const fetchAllBudgets = async (): Promise<Budget[]> => {
  await initDatabase();
  if (!db || Platform.OS === 'web') return [...memoryBudgets];
  try {
    const rows = await db.getAllAsync<any>('SELECT * FROM budgets');
    return rows.map((r) => ({
      id: r.id,
      categoryId: r.categoryId,
      categoryName: r.categoryName,
      allocatedAmount: r.allocatedAmount,
      spentAmount: r.spentAmount,
      month: r.month,
      color: r.color,
    }));
  } catch (err) {
    return [...memoryBudgets];
  }
};

export const upsertLocalBudget = async (budget: Budget): Promise<void> => {
  await initDatabase();
  const existingIdx = memoryBudgets.findIndex((b) => b.categoryId === budget.categoryId);
  if (existingIdx !== -1) {
    memoryBudgets[existingIdx] = budget;
  } else {
    memoryBudgets = [...memoryBudgets, budget];
  }
  if (accountStores[currentActiveUserId]) {
    accountStores[currentActiveUserId].budgets = [...memoryBudgets];
  }
  if (!db || Platform.OS === 'web') {
    saveWebStore();
    return;
  }
  try {
    await db.runAsync(
      `INSERT OR REPLACE INTO budgets (id, categoryId, categoryName, allocatedAmount, spentAmount, month, color)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [budget.id, budget.categoryId, budget.categoryName, budget.allocatedAmount, budget.spentAmount, budget.month, budget.color]
    );
  } catch (err) {
    console.error('Upsert budget failed:', err);
  }
};

export const deleteLocalBudget = async (id: string): Promise<void> => {
  await initDatabase();
  memoryBudgets = memoryBudgets.filter((b) => b.id !== id);
  if (accountStores[currentActiveUserId]) {
    accountStores[currentActiveUserId].budgets = [...memoryBudgets];
  }
  if (!db || Platform.OS === 'web') {
    saveWebStore();
    return;
  }
  try {
    await db.runAsync('DELETE FROM budgets WHERE id = ?', [id]);
  } catch (err) {
    console.error('Delete budget failed:', err);
  }
};

// ==================== BACKUP & RESTORE & RESET ====================
export interface DatabaseSnapshot {
  version: string;
  exportedAt: string;
  transactions: Transaction[];
  wallets: Wallet[];
  budgets: Budget[];
  jars: JarEnvelope[];
  recurring: RecurringTransaction[];
  debts: DebtLoanItem[];
  scenarios: WhatIfScenario[];
  challenges: FinancialChallenge[];
}

export const exportAllDataSnapshot = async (): Promise<DatabaseSnapshot> => {
  const [transactions, wallets, budgets, jars, recurring, debts, scenarios, challenges] = await Promise.all([
    fetchAllTransactions(),
    fetchAllWallets(),
    fetchAllBudgets(),
    fetchAllJars(),
    fetchAllRecurring(),
    fetchAllDebts(),
    fetchAllScenarios(),
    fetchAllChallenges(),
  ]);

  return {
    version: '1.0.0',
    exportedAt: new Date().toISOString(),
    transactions,
    wallets,
    budgets,
    jars,
    recurring,
    debts,
    scenarios,
    challenges,
  };
};

export const restoreDataSnapshot = async (snapshot: DatabaseSnapshot): Promise<boolean> => {
  await initDatabase();
  try {
    if (snapshot.transactions) memoryTransactions = [...snapshot.transactions];
    if (snapshot.wallets) memoryWallets = [...snapshot.wallets];
    if (snapshot.budgets) memoryBudgets = [...snapshot.budgets];
    if (snapshot.jars) memoryJars = [...snapshot.jars];
    if (snapshot.recurring) memoryRecurring = [...snapshot.recurring];
    if (snapshot.debts) memoryDebts = [...snapshot.debts];
    if (snapshot.scenarios) memoryScenarios = [...snapshot.scenarios];
    if (snapshot.challenges) memoryChallenges = [...snapshot.challenges];

    if (!db || Platform.OS === 'web') {
      saveWebStore();
      return true;
    }

    await db.execAsync(`
      DELETE FROM transactions;
      DELETE FROM budgets;
      DELETE FROM wallets;
      DELETE FROM jars;
      DELETE FROM recurring_transactions;
      DELETE FROM debts_loans;
      DELETE FROM whatif_scenarios;
      DELETE FROM challenges;
    `);

    // Insert restored transactions
    if (snapshot.transactions) {
      for (const tx of snapshot.transactions) {
        await db.runAsync(
          `INSERT INTO transactions (id, title, amount, type, categoryId, categoryName, categoryIcon, categoryColor, categoryBg, date, formattedTime, paymentMethod, walletId, jarCode, note)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            tx.id,
            tx.title,
            tx.amount,
            tx.type,
            tx.category.id,
            tx.category.name,
            tx.category.icon,
            tx.category.color,
            tx.category.backgroundColor,
            tx.date,
            tx.formattedTime || null,
            tx.paymentMethod,
            tx.walletId || null,
            tx.jarCode || null,
            tx.note || null,
          ]
        );
      }
    }

    // Insert restored wallets
    if (snapshot.wallets) {
      for (const w of snapshot.wallets) {
        await db.runAsync(
          `INSERT INTO wallets (id, name, type, balance, currency, icon, color, backgroundColor, accountNumber, creditLimit, isExcludedFromTotal)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [w.id, w.name, w.type, w.balance, w.currency, w.icon, w.color, w.backgroundColor, w.accountNumber || null, w.creditLimit || null, w.isExcludedFromTotal ? 1 : 0]
        );
      }
    }

    return true;
  } catch (err) {
    console.error('Failed to restore snapshot:', err);
    return false;
  }
};

export interface AccountSecuritySettings {
  pinCode: string;
  pinLockEnabled: boolean;
  biometricEnabled: boolean;
}

const memorySecurityMap: Record<string, AccountSecuritySettings> = {};

export const getAccountSecuritySettings = async (userId: string): Promise<AccountSecuritySettings> => {
  const storageKey = `expensemate_sec_${userId}`;
  const fallback: AccountSecuritySettings = memorySecurityMap[userId] || {
    pinCode: '1234',
    pinLockEnabled: false,
    biometricEnabled: false,
  };

  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        memorySecurityMap[userId] = { ...fallback, ...parsed };
        return memorySecurityMap[userId];
      }
    }
  } catch {}

  await initDatabase();
  if (db && Platform.OS !== 'web') {
    try {
      const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', [storageKey]);
      if (row?.value) {
        const parsed = JSON.parse(row.value);
        memorySecurityMap[userId] = { ...fallback, ...parsed };
        return memorySecurityMap[userId];
      }
    } catch {}
  }

  return fallback;
};

export const saveAccountSecuritySettings = async (
  userId: string,
  settings: AccountSecuritySettings
): Promise<void> => {
  const storageKey = `expensemate_sec_${userId}`;
  memorySecurityMap[userId] = { ...settings };
  const serialized = JSON.stringify(settings);

  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(storageKey, serialized);
    }
  } catch {}

  await initDatabase();
  if (db && Platform.OS !== 'web') {
    try {
      await db.runAsync(
        'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
        [storageKey, serialized]
      );
    } catch {}
  }
};

export const getAccountProfileOverride = async (userId: string): Promise<Record<string, any>> => {
  const storageKey = `expensemate_profile_${userId}`;
  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) return JSON.parse(raw);
    }
  } catch {}
  await initDatabase();
  if (db && Platform.OS !== 'web') {
    try {
      const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', [storageKey]);
      if (row?.value) return JSON.parse(row.value);
    } catch {}
  }
  return {};
};

export const saveAccountProfileOverride = async (
  userId: string,
  patch: Record<string, any>
): Promise<void> => {
  const storageKey = `expensemate_profile_${userId}`;
  const current = await getAccountProfileOverride(userId);
  const merged = JSON.stringify({ ...current, ...patch });
  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(storageKey, merged);
    }
  } catch {}
  await initDatabase();
  if (db && Platform.OS !== 'web') {
    try {
      await db.runAsync('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)', [storageKey, merged]);
    } catch {}
  }
};

export const resetDatabaseToDefaults = async (): Promise<boolean> => {
  await initDatabase();
  try {
    const zeroJars: JarEnvelope[] = initialJars.map((j) => ({
      ...j,
      allocatedAmount: 0,
      spentAmount: 0,
    }));

    const zeroChallenges: FinancialChallenge[] = initialChallenges.map((c) => ({
      ...c,
      currentDays: 0,
      status: 'NOT_STARTED',
      lastCheckInDate: undefined,
      checkedInToday: false,
    }));

    memoryTransactions = [];
    memoryBudgets = [];
    memoryWallets = [];
    memoryJars = zeroJars;
    memoryRecurring = [];
    memoryDebts = [];
    memoryScenarios = [];
    memoryChallenges = zeroChallenges;

    if (accountStores[currentActiveUserId]) {
      accountStores[currentActiveUserId] = {
        ...accountStores[currentActiveUserId],
        transactions: [],
        budgets: [],
        wallets: [],
        jars: zeroJars,
      };
    }

    if (!db || Platform.OS === 'web') {
      saveWebStore();
      return true;
    }

    await db.execAsync(`
      DELETE FROM transactions;
      DELETE FROM budgets;
      DELETE FROM wallets;
      DELETE FROM jars;
      DELETE FROM recurring_transactions;
      DELETE FROM debts_loans;
      DELETE FROM whatif_scenarios;
      DELETE FROM challenges;
    `);

    for (const j of zeroJars) {
      await db.runAsync(
        `INSERT INTO jars (id, code, name, vietnameseName, percentage, allocatedAmount, spentAmount, color, icon, description)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [j.id, j.code, j.name, j.vietnameseName, j.percentage, 0, 0, j.color, j.icon, j.description]
      );
    }

    for (const c of zeroChallenges) {
      await db.runAsync(
        `INSERT INTO challenges (id, title, description, targetDays, currentDays, potentialSavings, icon, status, badgeName, lastCheckInDate)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [c.id, c.title, c.description, c.targetDays, 0, c.potentialSavings, c.icon, 'NOT_STARTED', c.badgeName, null]
      );
    }

    return true;
  } catch (err) {
    console.error('Failed to reset database to defaults:', err);
    return false;
  }
};

// ==================== MULTI-ACCOUNT ISOLATION ====================
export const getActiveUserId = (): string => currentActiveUserId;

export const switchActiveAccountDatabase = async (userId: string): Promise<boolean> => {
  await initDatabase();
  currentActiveUserId = userId;

  if (!accountStores[userId]) {
    accountStores[userId] = {
      user: {
        id: userId,
        name: 'Khách Hàng Mới',
        email: `${userId}@expensemate.com`,
        role: 'USER',
        tier: 'Người Dùng Mới',
        avatarUrl: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=250',
        totalBalance: 0,
        monthlyIncome: 0,
        monthlyExpense: 0,
        status: 'ACTIVE',
        joinedDate: new Date().toLocaleDateString('vi-VN'),
        transactionsCount: 0,
        walletsCount: 1,
        isDarkMode: false,
      },
      wallets: [
        {
          id: `w_${userId}_cash`,
          name: 'Ví Tiền Mặt Trong Túi',
          type: 'CASH',
          balance: 0,
          currency: 'VND',
          icon: 'payments',
          color: '#10B981',
          backgroundColor: '#ECFDF5',
          accountNumber: 'Ví chính',
        },
      ],
      transactions: [],
      budgets: [],
      jars: initialJars.map((j) => ({ ...j, allocatedAmount: 0, spentAmount: 0 })),
      recurring: [],
      debts: [],
      scenarios: [],
      challenges: [],
    };
  }

  const store = accountStores[userId];
  const persistedWeb = loadWebStore(userId);

  if (persistedWeb) {
    applyWebStoreToMemory(persistedWeb);
    store.transactions = [...memoryTransactions];
    store.wallets = [...memoryWallets];
    store.budgets = [...memoryBudgets];
    store.jars = [...memoryJars];
    store.recurring = [...memoryRecurring];
    store.debts = [...memoryDebts];
    store.scenarios = [...memoryScenarios];
    store.challenges = [...memoryChallenges];
  } else {
    memoryTransactions = store.transactions.map((t) => ({ ...t }));
    memoryWallets = store.wallets.map((w) => ({ ...w }));
    memoryBudgets = store.budgets.map((b) => ({ ...b }));
    memoryJars = store.jars.map((j) => ({ ...j }));
    memoryRecurring = (store.recurring || []).map((r) => ({ ...r }));
    memoryDebts = (store.debts || []).map((d) => ({ ...d }));
    memoryScenarios = (store.scenarios || []).map((s) => ({ ...s }));
    memoryChallenges = (store.challenges || []).map((c) => ({ ...c }));
    saveWebStore(userId);
  }

  if (!db || Platform.OS === 'web') return true;

  try {
    await db.execAsync(`
      DELETE FROM transactions;
      DELETE FROM budgets;
      DELETE FROM wallets;
      DELETE FROM jars;
      DELETE FROM recurring_transactions;
      DELETE FROM debts_loans;
      DELETE FROM whatif_scenarios;
      DELETE FROM challenges;
    `);

    // Insert user's isolated transactions
    for (const tx of store.transactions) {
      await db.runAsync(
        `INSERT INTO transactions (id, title, amount, type, categoryId, categoryName, categoryIcon, categoryColor, categoryBg, date, formattedTime, paymentMethod, walletId, jarCode, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          tx.id,
          tx.title,
          tx.amount,
          tx.type,
          tx.category.id,
          tx.category.name,
          tx.category.icon,
          tx.category.color,
          tx.category.backgroundColor,
          tx.date,
          tx.formattedTime || null,
          tx.paymentMethod,
          tx.walletId || null,
          tx.jarCode || null,
          tx.note || null,
        ]
      );
    }

    // Insert user's isolated wallets
    for (const w of store.wallets) {
      await db.runAsync(
        `INSERT INTO wallets (id, name, type, balance, currency, icon, color, backgroundColor, accountNumber, creditLimit, isExcludedFromTotal)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [w.id, w.name, w.type, w.balance, w.currency, w.icon, w.color, w.backgroundColor, w.accountNumber || null, w.creditLimit || null, w.isExcludedFromTotal ? 1 : 0]
      );
    }

    // Insert user's isolated budgets
    for (const b of store.budgets) {
      await db.runAsync(
        `INSERT INTO budgets (id, categoryId, categoryName, allocatedAmount, spentAmount, month, color)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [b.id, b.categoryId, b.categoryName, b.allocatedAmount, b.spentAmount, b.month, b.color]
      );
    }

    // Insert user's isolated jars
    for (const j of store.jars) {
      await db.runAsync(
        `INSERT INTO jars (id, code, name, vietnameseName, percentage, allocatedAmount, spentAmount, color, icon, description)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [j.id, j.code, j.name, j.vietnameseName, j.percentage, j.allocatedAmount, j.spentAmount, j.color, j.icon, j.description]
      );
    }

    for (const r of memoryRecurring) {
      await db.runAsync(
        `INSERT INTO recurring_transactions (id, title, amount, type, categoryId, walletId, frequency, dayOfMonth, status, nextDueDate, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [r.id, r.title, r.amount, r.type, r.categoryId, r.walletId, r.frequency, r.dayOfMonth, r.status, r.nextDueDate, r.note || null]
      );
    }

    for (const d of memoryDebts) {
      await db.runAsync(
        `INSERT INTO debts_loans (id, personName, amount, type, dueDate, status, note, createdAt, phoneNumber)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [d.id, d.personName, d.amount, d.type, d.dueDate, d.status, d.note || null, d.createdAt, d.phoneNumber || null]
      );
    }

    for (const s of memoryScenarios) {
      await db.runAsync(
        `INSERT INTO whatif_scenarios (id, title, targetAmount, monthlyPayment, durationMonths, category, impactAssessment, recommendation, feasibilityScore, safeToBuy)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [s.id, s.title, s.targetAmount, s.monthlyPayment || null, s.durationMonths || null, s.category, s.impactAssessment, s.recommendation, s.feasibilityScore, s.safeToBuy ? 1 : 0]
      );
    }

    for (const c of memoryChallenges) {
      await db.runAsync(
        `INSERT INTO challenges (id, title, description, targetDays, currentDays, potentialSavings, icon, status, badgeName)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [c.id, c.title, c.description, c.targetDays, c.currentDays, c.potentialSavings, c.icon, c.status, c.badgeName]
      );
    }

    return true;
  } catch (err) {
    console.error('Failed to isolate account data in SQLite:', err);
    return false;
  }
};
