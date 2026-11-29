import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  orderBy,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// =========================================================================
// 1. TEMPELKAN KONFIGURASI FIREBASE ANDA DI SINI
// =========================================================================
const firebaseConfig = {
  apiKey: "AIzaSyDxEdqVGJaATolC76auZmQlHDNm3Rj67gc",
  authDomain: "monify-app-fbe29.firebaseapp.com",
  projectId: "monify-app-fbe29",
  storageBucket: "monify-app-fbe29.firebasestorage.app",
  messagingSenderId: "901234065380",
  appId: "1:901234065380:web:e232e5936406abe66291f1"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// =========================================================================
// 2. STATE APLIKASI
// =========================================================================
let currentUser = null;
let isRegisterMode = false;
let selectedMonth = new Date().toISOString().slice(0, 7); // YYYY-MM
let allTransactions = [];
let allCategories = [];
let monthPrimerItems = [];

let unsubTx = null;
let unsubCat = null;
let unsubPrimer = null;

// Kategori bawaan saat akun baru pertama kali dibuat
const DEFAULT_CATEGORIES = [
  {
    name: "Kebutuhan Primer",
    subs: ["Tagihan Rutin", "Makan Pokok", "Listrik & Air", "Transportasi"],
    monthlyTarget: 2500000
  },
  {
    name: "Belanja Bulanan",
    subs: ["Makanan", "Skincare", "Kebutuhan Anak", "Perlengkapan Rumah"],
    monthlyTarget: 1500000
  },
  {
    name: "Hiburan",
    subs: ["Layanan Streaming", "Comfort Food", "Hobi", "Jalan-Jalan"],
    monthlyTarget: 750000
  }
];

// =========================================================================
// 3. HELPER FORMAT & VALIDASI
// =========================================================================
function formatRupiah(num) {
  const val = Number(num) || 0;
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(val);
}

function usernameToEmail(username) {
  const clean = username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
  return `${clean}@dompetbulanan.app`;
}

function getPrevMonthKey(monthKey) {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

// =========================================================================
// 4. AUTENTIKASI (SIGN IN & REGISTER)
// =========================================================================
const authView = document.getElementById("authView");
const appView = document.getElementById("appView");
const tabLogin = document.getElementById("tabLogin");
const tabRegister = document.getElementById("tabRegister");
const authForm = document.getElementById("authForm");
const authSubmitBtn = document.getElementById("authSubmitBtn");
const authError = document.getElementById("authError");

tabLogin.addEventListener("click", () => {
  isRegisterMode = false;
  tabLogin.classList.add("active");
  tabRegister.classList.remove("active");
  authSubmitBtn.textContent = "Masuk ke Catatan";
  authError.classList.add("hidden");
});

tabRegister.addEventListener("click", () => {
  isRegisterMode = true;
  tabRegister.classList.add("active");
  tabLogin.classList.remove("active");
  authSubmitBtn.textContent = "Buat Akun & Ruang Keuangan Baru";
  authError.classList.add("hidden");
});

authForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  authError.classList.add("hidden");

  const rawUsername = document.getElementById("authUsername").value.trim().toLowerCase();
  const password = document.getElementById("authPassword").value;

  if (!/^[a-z0-9._-]{3,24}$/.test(rawUsername)) {
    showAuthError("Username harus 3–24 karakter (huruf kecil, angka, titik, atau garis bawah).");
    return;
  }

  const email = usernameToEmail(rawUsername);
  authSubmitBtn.disabled = true;

  try {
    if (isRegisterMode) {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await initializeNewAccount(cred.user.uid, rawUsername);
    } else {
      await signInWithEmailAndPassword(auth, email, password);
    }
    authForm.reset();
  } catch (err) {
    showAuthError(mapFirebaseAuthError(err.code));
  } finally {
    authSubmitBtn.disabled = false;
  }
});

function showAuthError(msg) {
  authError.textContent = msg;
  authError.classList.remove("hidden");
}

function mapFirebaseAuthError(code) {
  switch (code) {
    case "auth/email-already-in-use":
      return "Username sudah terdaftar. Silakan gunakan username lain atau masuk.";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Username atau password tidak sesuai.";
    case "auth/weak-password":
      return "Password minimal 6 karakter.";
    default:
      return "Gagal memproses akun. Periksa koneksi internet atau konfigurasi Firebase.";
  }
}

// Inisialisasi ruang data terpisah saat akun baru dibuat
async function initializeNewAccount(uid, username) {
  const userRef = doc(db, "users", uid);
  await setDoc(userRef, {
    username,
    createdAt: serverTimestamp()
  });

  const catCol = collection(db, "users", uid, "categories");
  for (const cat of DEFAULT_CATEGORIES) {
    await addDoc(catCol, {
      name: cat.name,
      subs: cat.subs,
      monthlyTarget: cat.monthlyTarget,
      createdAt: serverTimestamp()
    });
  }
}

document.getElementById("logoutBtn").addEventListener("click", async () => {
  await signOut(auth);
});

onAuthStateChanged(auth, (user) => {
  currentUser = user;
  if (user) {
    const uname = user.email ? user.email.split("@")[0] : "pengguna";
    document.getElementById("activeUserLabel").textContent = `@${uname}`;
    authView.classList.add("hidden");
    appView.classList.remove("hidden");
    setupAppDefaults();
    subscribeUserData(user.uid);
  } else {
    cleanupListeners();
    appView.classList.add("hidden");
    authView.classList.remove("hidden");
  }
});

// =========================================================================
// 5. NAVIGASI 2 MENU & FILTER BULAN
// =========================================================================
document.querySelectorAll(".nav-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");

    const target = btn.dataset.target;
    document.querySelectorAll(".menu-section").forEach((sec) => sec.classList.add("hidden"));
    document.getElementById(target).classList.remove("hidden");
  });
});

function setupAppDefaults() {
  const monthFilter = document.getElementById("monthFilter");
  monthFilter.value = selectedMonth;
  document.getElementById("incomeDate").value = todayISO();
  document.getElementById("expenseDate").value = todayISO();
}

document.getElementById("monthFilter").addEventListener("change", (e) => {
  if (!e.target.value) return;
  selectedMonth = e.target.value;
  if (currentUser) {
    subscribeMonthPrimer(currentUser.uid, selectedMonth);
  }
  renderAll();
});

// =========================================================================
// 6. REALTIME SYNC FIRESTORE PER AKUN
// =========================================================================
function cleanupListeners() {
  if (unsubTx) unsubTx();
  if (unsubCat) unsubCat();
  if (unsubPrimer) unsubPrimer();
  allTransactions = [];
  allCategories = [];
  monthPrimerItems = [];
}

function subscribeUserData(uid) {
  cleanupListeners();

  // 1. Transaksi
  const txQuery = query(collection(db, "users", uid, "transactions"), orderBy("date", "desc"));
  unsubTx = onSnapshot(txQuery, (snap) => {
    allTransactions = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderAll();
  });

  // 2. Kategori & Target
  const catQuery = query(collection(db, "users", uid, "categories"), orderBy("name", "asc"));
  unsubCat = onSnapshot(catQuery, (snap) => {
    allCategories = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    populateCategorySelects();
    renderAll();
  });

  // 3. Kebutuhan Primer Bulan Terpilih
  subscribeMonthPrimer(uid, selectedMonth);
}

function subscribeMonthPrimer(uid, monthKey) {
  if (unsubPrimer) unsubPrimer();
  const primerDocRef = doc(db, "users", uid, "primerPlans", monthKey);
  unsubPrimer = onSnapshot(primerDocRef, (snap) => {
    monthPrimerItems = snap.exists() ? snap.data().items || [] : [];
    renderPrimerList();
  });
}

// =========================================================================
// 7. INPUT PEMASUKAN, PENGELUARAN, KATEGORI, & PRIMER
// =========================================================================
// Input Saldo Pemasukan
document.getElementById("incomeForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return;

  const typeLabel = document.getElementById("incomeType").value;
  const amount = Number(document.getElementById("incomeAmount").value);
  const date = document.getElementById("incomeDate").value;
  const note = document.getElementById("incomeNote").value.trim() || typeLabel;

  if (amount <= 0 || !date) return;

  await addDoc(collection(db, "users", currentUser.uid, "transactions"), {
    flow: "income",
    categoryName: typeLabel,
    subCategory: "-",
    amount,
    date,
    monthKey: date.slice(0, 7),
    note,
    createdAt: serverTimestamp()
  });

  e.target.reset();
  document.getElementById("incomeDate").value = todayISO();
});

// Dropdown Kategori & Sub-Kategori dinamis
const expenseCategorySelect = document.getElementById("expenseCategory");
const expenseSubCategorySelect = document.getElementById("expenseSubCategory");

function populateCategorySelects() {
  const prevCat = expenseCategorySelect.value;
  expenseCategorySelect.innerHTML = "";

  allCategories.forEach((cat) => {
    const opt = document.createElement("option");
    opt.value = cat.id;
    opt.textContent = cat.name;
    expenseCategorySelect.appendChild(opt);
  });

  if (prevCat && allCategories.some((c) => c.id === prevCat)) {
    expenseCategorySelect.value = prevCat;
  }
  updateSubCategoryOptions();
}

function updateSubCategoryOptions() {
  const selectedCat = allCategories.find((c) => c.id === expenseCategorySelect.value);
  expenseSubCategorySelect.innerHTML = "";

  const subs = selectedCat && Array.isArray(selectedCat.subs) && selectedCat.subs.length
    ? selectedCat.subs
    : ["Umum"];

  subs.forEach((sub) => {
    const opt = document.createElement("option");
    opt.value = sub;
    opt.textContent = sub;
    expenseSubCategorySelect.appendChild(opt);
  });
}

expenseCategorySelect.addEventListener("change", updateSubCategoryOptions);

// Input Pengeluaran
document.getElementById("expenseForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return;

  const catObj = allCategories.find((c) => c.id === expenseCategorySelect.value);
  const subCategory = expenseSubCategorySelect.value || "Umum";
  const amount = Number(document.getElementById("expenseAmount").value);
  const date = document.getElementById("expenseDate").value;
  const note = document.getElementById("expenseNote").value.trim() || subCategory;

  if (!catObj || amount <= 0 || !date) return;

  await addDoc(collection(db, "users", currentUser.uid, "transactions"), {
    flow: "expense",
    categoryId: catObj.id,
    categoryName: catObj.name,
    subCategory,
    amount,
    date,
    monthKey: date.slice(0, 7),
    note,
    createdAt: serverTimestamp()
  });

  e.target.reset();
  document.getElementById("expenseDate").value = todayISO();
  updateSubCategoryOptions();
});

// Tambah Kategori & Target Baru
document.getElementById("categoryForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return;

  const name = document.getElementById("newCatName").value.trim();
  const subsRaw = document.getElementById("newCatSubs").value;
  const monthlyTarget = Number(document.getElementById("newCatTarget").value) || 0;

  const subs = subsRaw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (!name || subs.length === 0) return;

  await addDoc(collection(db, "users", currentUser.uid, "categories"), {
    name,
    subs,
    monthlyTarget,
    createdAt: serverTimestamp()
  });

  e.target.reset();
});

// Kelola Kebutuhan Primer Tiap Bulan
document.getElementById("primerForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return;

  const name = document.getElementById("primerName").value.trim();
  const amount = Number(document.getElementById("primerAmount").value);
  if (!name || amount <= 0) return;

  const updated = [
    ...monthPrimerItems,
    { id: crypto.randomUUID(), name, amount, paid: false }
  ];

  await setDoc(doc(db, "users", currentUser.uid, "primerPlans", selectedMonth), {
    items: updated
  });

  e.target.reset();
});

document.getElementById("copyPrevPrimerBtn").addEventListener("click", async () => {
  if (!currentUser) return;
  const prevKey = getPrevMonthKey(selectedMonth);
  const prevSnap = await getDoc(doc(db, "users", currentUser.uid, "primerPlans", prevKey));

  if (!prevSnap.exists() || !(prevSnap.data().items || []).length) {
    alert(`Belum ada daftar kebutuhan primer pada bulan ${prevKey}.`);
    return;
  }

  const copied = prevSnap.data().items.map((item) => ({
    id: crypto.randomUUID(),
    name: item.name,
    amount: item.amount,
    paid: false
  }));

  await setDoc(doc(db, "users", currentUser.uid, "primerPlans", selectedMonth), {
    items: [...monthPrimerItems, ...copied]
  });
});

// =========================================================================
// 8. RENDER VISUAL SALDO, KATEGORI WARNING MERAH, PRIMER, & TABEL
// =========================================================================
function renderAll() {
  renderBalancesAndSummary();
  renderCategoryVisuals();
  renderManageCategories();
  renderPrimerList();
  renderTransactionTable();
}

function renderBalancesAndSummary() {
  // Saldo terkini = total seluruh pemasukan - total seluruh pengeluaran (lintas bulan)
  let totalIncomeAll = 0;
  let totalExpenseAll = 0;
  let monthIncome = 0;
  let monthExpense = 0;

  allTransactions.forEach((tx) => {
    const amt = Number(tx.amount) || 0;
    if (tx.flow === "income") {
      totalIncomeAll += amt;
      if (tx.monthKey === selectedMonth) monthIncome += amt;
    } else {
      totalExpenseAll += amt;
      if (tx.monthKey === selectedMonth) monthExpense += amt;
    }
  });

  const currentBalance = totalIncomeAll - totalExpenseAll;
  const monthNet = monthIncome - monthExpense;

  document.getElementById("currentBalanceDisplay").textContent = formatRupiah(currentBalance);
  document.getElementById("monthIncomeDisplay").textContent = formatRupiah(monthIncome);
  document.getElementById("monthExpenseDisplay").textContent = formatRupiah(monthExpense);
  document.getElementById("monthSelectedLabel").textContent = `Bulan ${selectedMonth}`;
  document.getElementById("monthNetDisplay").textContent = `Selisih bulan ini: ${formatRupiah(monthNet)}`;
}

function renderCategoryVisuals() {
  const container = document.getElementById("categoryProgressList");
  container.innerHTML = "";

  const monthExpenses = allTransactions.filter(
    (tx) => tx.flow === "expense" && tx.monthKey === selectedMonth
  );

  allCategories.forEach((cat) => {
    const spent = monthExpenses
      .filter((tx) => tx.categoryId === cat.id || tx.categoryName === cat.name)
      .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);

    const target = Number(cat.monthlyTarget) || 0;
    const ratio = target > 0 ? (spent / target) * 100 : 0;
    const isWarningRed = target > 0 && ratio >= 80;

    const card = document.createElement("div");
    card.className = `cat-card ${isWarningRed ? "warning-red" : ""}`;

    card.innerHTML = `
      <div class="cat-top">
        <strong>${cat.name}</strong>
        ${isWarningRed ? `<span class="warning-pill">${ratio >= 100 ? "MELEBIHI TARGET" : "HAMPIR BATAS"} (${Math.round(ratio)}%)</span>` : `<span class="muted">${target > 0 ? Math.round(ratio) + "%" : "Tanpa target"}</span>`}
      </div>
      <div><strong class="${isWarningRed ? "text-danger" : ""}">${formatRupiah(spent)}</strong> <span class="muted">/ ${target > 0 ? formatRupiah(target) : "Belum diatur"}</span></div>
      <div class="progress-track">
        <div class="progress-fill" style="width: ${Math.min(ratio, 100)}%"></div>
      </div>
      <small class="muted">Sub: ${(cat.subs || []).join(", ")}</small>
    `;

    container.appendChild(card);
  });
}

function renderManageCategories() {
  const list = document.getElementById("manageCategoryList");
  list.innerHTML = "";

  allCategories.forEach((cat) => {
    const chip = document.createElement("div");
    chip.className = "cat-chip";
    chip.innerHTML = `
      <span><strong>${cat.name}</strong> (Target: ${formatRupiah(cat.monthlyTarget)})</span>
      <button type="button" class="btn btn-outline btn-sm" data-edit-target="${cat.id}">Ubah Target</button>
      <button type="button" class="btn btn-danger btn-sm" data-del-cat="${cat.id}">Hapus</button>
    `;

    chip.querySelector("[data-edit-target]").addEventListener("click", async () => {
      const nextVal = prompt(`Masukkan target baru (Rp) untuk ${cat.name}:`, cat.monthlyTarget || 0);
      if (nextVal === null) return;
      const parsed = Number(nextVal);
      if (Number.isNaN(parsed) || parsed < 0) return;
      await updateDoc(doc(db, "users", currentUser.uid, "categories", cat.id), {
        monthlyTarget: parsed
      });
    });

    chip.querySelector("[data-del-cat]").addEventListener("click", async () => {
      if (!confirm(`Hapus kategori "${cat.name}"?`)) return;
      await deleteDoc(doc(db, "users", currentUser.uid, "categories", cat.id));
    });

    list.appendChild(chip);
  });
}

function renderPrimerList() {
  const container = document.getElementById("primerList");
  container.innerHTML = "";

  if (!monthPrimerItems.length) {
    container.innerHTML = `<p class="muted">Belum ada daftar kebutuhan primer untuk bulan ${selectedMonth}.</p>`;
    return;
  }

  monthPrimerItems.forEach((item) => {
    const row = document.createElement("div");
    row.className = `primer-item ${item.paid ? "paid" : ""}`;
    row.innerHTML = `
      <div>
        <strong>${item.name}</strong> — <span>${formatRupiah(item.amount)}</span>
        <div><small class="muted">${item.paid ? "Sudah dibayar & mengurangi saldo" : "Belum dibayar bulan ini"}</small></div>
      </div>
      <div class="primer-actions">
        ${!item.paid ? `<button type="button" class="btn btn-success btn-sm" data-pay="${item.id}">Bayar (Potong Saldo)</button>` : ""}
        <button type="button" class="btn btn-outline btn-sm" data-edit="${item.id}">Edit Nominal</button>
        <button type="button" class="btn btn-danger btn-sm" data-del="${item.id}">Hapus</button>
      </div>
    `;

    const payBtn = row.querySelector("[data-pay]");
    if (payBtn) {
      payBtn.addEventListener("click", async () => {
        const primerCat = allCategories.find((c) => c.name.toLowerCase().includes("primer")) || allCategories[0];
        await addDoc(collection(db, "users", currentUser.uid, "transactions"), {
          flow: "expense",
          categoryId: primerCat ? primerCat.id : "primer",
          categoryName: primerCat ? primerCat.name : "Kebutuhan Primer",
          subCategory: item.name,
          amount: Number(item.amount),
          date: `${selectedMonth}-01`,
          monthKey: selectedMonth,
          note: `Kebutuhan Primer: ${item.name}`,
          createdAt: serverTimestamp()
        });

        const updated = monthPrimerItems.map((p) => (p.id === item.id ? { ...p, paid: true } : p));
        await setDoc(doc(db, "users", currentUser.uid, "primerPlans", selectedMonth), { items: updated });
      });
    }

    row.querySelector("[data-edit]").addEventListener("click", async () => {
      const next = prompt(`Ubah nominal untuk ${item.name}:`, item.amount);
      if (next === null) return;
      const val = Number(next);
      if (Number.isNaN(val) || val <= 0) return;
      const updated = monthPrimerItems.map((p) => (p.id === item.id ? { ...p, amount: val } : p));
      await setDoc(doc(db, "users", currentUser.uid, "primerPlans", selectedMonth), { items: updated });
    });

    row.querySelector("[data-del]").addEventListener("click", async () => {
      const updated = monthPrimerItems.filter((p) => p.id !== item.id);
      await setDoc(doc(db, "users", currentUser.uid, "primerPlans", selectedMonth), { items: updated });
    });

    container.appendChild(row);
  });
}

function renderTransactionTable() {
  const tbody = document.getElementById("transactionTableBody");
  tbody.innerHTML = "";

  const filtered = allTransactions.filter((tx) => tx.monthKey === selectedMonth);
  document.getElementById("txCountBadge").textContent = `${filtered.length} transaksi`;

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center muted">Belum ada transaksi tercatat pada bulan ${selectedMonth}.</td></tr>`;
    return;
  }

  filtered.forEach((tx) => {
    const isIncome = tx.flow === "income";
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${tx.date}</td>
      <td><span class="${isIncome ? "text-success" : "text-danger"}"><strong>${isIncome ? "Pemasukan" : "Pengeluaran"}</strong></span></td>
      <td>${tx.categoryName}${tx.subCategory && tx.subCategory !== "-" ? ` / ${tx.subCategory}` : ""}</td>
      <td>${tx.note || "-"}</td>
      <td class="text-right ${isIncome ? "text-success" : "text-danger"}"><strong>${isIncome ? "+" : "-"} ${formatRupiah(tx.amount)}</strong></td>
      <td class="text-center"><button type="button" class="btn btn-outline btn-sm" data-del-tx="${tx.id}">Hapus</button></td>
    `;

    tr.querySelector("[data-del-tx]").addEventListener("click", async () => {
      if (!confirm("Hapus transaksi ini?")) return;
      await deleteDoc(doc(db, "users", currentUser.uid, "transactions", tx.id));
    });

    tbody.appendChild(tr);
  });
}

// =========================================================================
// 9. MENU B: KALKULATOR SIMULASI PENGELUARAN (50 / 30 / 20)
// =========================================================================
const simBalanceInput = document.getElementById("simBalanceInput");

function updateSimulation() {
  const saldo = Math.max(0, Number(simBalanceInput.value) || 0);
  const primer = saldo * 0.5;
  const wants = saldo * 0.3;
  const savings = saldo * 0.2;

  document.getElementById("simPrimerResult").textContent = formatRupiah(primer);
  document.getElementById("simWantsResult").textContent = formatRupiah(wants);
  document.getElementById("simSavingsResult").textContent = formatRupiah(savings);
}

simBalanceInput.addEventListener("input", updateSimulation);

document.getElementById("useCurrentBalanceBtn").addEventListener("click", () => {
  const totalIncome = allTransactions
    .filter((t) => t.flow === "income")
    .reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const totalExpense = allTransactions
    .filter((t) => t.flow === "expense")
    .reduce((s, t) => s + (Number(t.amount) || 0), 0);

  simBalanceInput.value = Math.max(0, totalIncome - totalExpense);
  updateSimulation();
});