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

let unsubTx = null;
let unsubCat = null;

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

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}
function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function setSyncStatus(text, isError = false) {
  const badge = document.getElementById("syncStatus");
  if (!badge) return;
  badge.textContent = text;
  badge.classList.toggle("text-danger", isError);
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
  renderAll();
});

// =========================================================================
// 6. REALTIME SYNC FIRESTORE PER AKUN
// =========================================================================
function cleanupListeners() {
  if (unsubTx) unsubTx();
  if (unsubCat) unsubCat();
  allTransactions = [];
  allCategories = [];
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
    populateTxFilterSelects();
    renderAll();
  });
}

// =========================================================================
// 7. INPUT PEMASUKAN, PENGELUARAN, & KELOLA/EDIT KATEGORI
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

  const form = e.currentTarget;
  const submitBtn = form.querySelector('button[type="submit"]');
  const amountInput = document.getElementById("expenseAmount");
  const dateInput = document.getElementById("expenseDate");
  const noteInput = document.getElementById("expenseNote");

  const catObj = allCategories.find((c) => c.id === expenseCategorySelect.value);
  const subCategory = expenseSubCategorySelect.value || "Umum";
  const rawAmount = String(amountInput.value ?? "").trim().replace(",", ".");
  const amount = Number(rawAmount);
  const date = dateInput.value;
  const note = noteInput.value.trim() || subCategory;

  amountInput.setCustomValidity("");

  if (!catObj) {
    setSyncStatus?.("Pilih kategori terlebih dahulu", true);
    return;
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    amountInput.setCustomValidity("Masukkan nominal lebih dari 0.");
    amountInput.reportValidity();
    return;
  }
  if (!date) {
    setSyncStatus?.("Tanggal pengeluaran wajib diisi", true);
    return;
  }

  const normalizedAmount = Number.isInteger(amount)
    ? amount
    : Math.round(amount * 100) / 100;

  if (submitBtn) submitBtn.disabled = true;
  setSyncStatus?.("Menyimpan...");

  try {
    await addDoc(collection(db, "users", currentUser.uid, "transactions"), {
      flow: "expense",
      categoryId: catObj.id,
      categoryName: catObj.name,
      subCategory,
      amount: normalizedAmount,
      date,
      monthKey: date.slice(0, 7),
      note,
      createdAt: serverTimestamp()
    });

    const selectedCatId = expenseCategorySelect.value;
    const selectedSubCat = expenseSubCategorySelect.value;
    const selectedDate = dateInput.value;

    form.reset();
    expenseCategorySelect.value = selectedCatId;
    updateSubCategoryOptions();
    if (selectedSubCat) expenseSubCategorySelect.value = selectedSubCat;
    dateInput.value = selectedDate || todayISO();
    setSyncStatus?.("Tersinkronisasi");
  } catch (err) {
    console.error("Gagal menyimpan pengeluaran:", err);
    setSyncStatus?.("Gagal menyimpan (cek koneksi)", true);
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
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

// Panel Edit Kategori, Sub-Kategori & Target Bulanan
const editCategoryPanel = document.getElementById("editCategoryPanel");
const editCategoryForm = document.getElementById("editCategoryForm");
const editCatIdInput = document.getElementById("editCatId");
const editCatNameInput = document.getElementById("editCatName");
const editCatSubsInput = document.getElementById("editCatSubs");
const editCatTargetInput = document.getElementById("editCatTarget");

function openEditCategoryPanel(cat) {
  editCatIdInput.value = cat.id;
  editCatNameInput.value = cat.name || "";
  editCatSubsInput.value = Array.isArray(cat.subs) ? cat.subs.join(", ") : "";
  editCatTargetInput.value = Number(cat.monthlyTarget) || 0;
  editCategoryPanel.classList.remove("hidden");
  editCategoryPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function closeEditCategoryPanel() {
  editCategoryPanel.classList.add("hidden");
  editCategoryForm.reset();
  editCatIdInput.value = "";
}

document.getElementById("cancelEditCatBtn").addEventListener("click", closeEditCategoryPanel);

editCategoryForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return;

  const catId = editCatIdInput.value;
  const name = editCatNameInput.value.trim();
  const subs = editCatSubsInput.value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const monthlyTarget = Number(editCatTargetInput.value) || 0;

  if (!catId || !name || subs.length === 0 || monthlyTarget < 0) return;

  await updateDoc(doc(db, "users", currentUser.uid, "categories", catId), {
    name,
    subs,
    monthlyTarget,
    updatedAt: serverTimestamp()
  });

  closeEditCategoryPanel();
});

// =========================================================================
// FILTER KATEGORI & SUB-KATEGORI PADA JEJAK TRANSAKSI
// =========================================================================
const txCategoryFilter = document.getElementById("txCategoryFilter");
const txSubCategoryFilter = document.getElementById("txSubCategoryFilter");

function populateTxFilterSelects() {
  const prevCat = txCategoryFilter.value || "ALL";
  const prevSub = txSubCategoryFilter.value || "ALL";

  txCategoryFilter.innerHTML = `<option value="ALL">Semua Kategori</option>`;

  allCategories.forEach((cat) => {
    const opt = document.createElement("option");
    opt.value = cat.id;
    opt.textContent = cat.name;
    txCategoryFilter.appendChild(opt);
  });

  const optIncome = document.createElement("option");
  optIncome.value = "INCOME_ONLY";
  optIncome.textContent = "Semua Pemasukan";
  txCategoryFilter.appendChild(optIncome);

  const validValues = ["ALL", "INCOME_ONLY", ...allCategories.map((c) => c.id)];
  txCategoryFilter.value = validValues.includes(prevCat) ? prevCat : "ALL";

  updateTxSubCategoryFilterOptions(prevSub);
}

function updateTxSubCategoryFilterOptions(preferredSub = "ALL") {
  const selectedVal = txCategoryFilter.value;
  txSubCategoryFilter.innerHTML = `<option value="ALL">Semua Sub-Kategori</option>`;

  if (selectedVal === "ALL" || selectedVal === "INCOME_ONLY") {
    txSubCategoryFilter.disabled = true;
    txSubCategoryFilter.value = "ALL";
    return;
  }

  const catObj = allCategories.find((c) => c.id === selectedVal);
  if (!catObj || !Array.isArray(catObj.subs) || catObj.subs.length === 0) {
    txSubCategoryFilter.disabled = true;
    txSubCategoryFilter.value = "ALL";
    return;
  }

  txSubCategoryFilter.disabled = false;
  catObj.subs.forEach((sub) => {
    const opt = document.createElement("option");
    opt.value = sub;
    opt.textContent = sub;
    txSubCategoryFilter.appendChild(opt);
  });

  txSubCategoryFilter.value = catObj.subs.includes(preferredSub) ? preferredSub : "ALL";
}

txCategoryFilter.addEventListener("change", () => {
  updateTxSubCategoryFilterOptions("ALL");
  renderTransactionTable();
});

txSubCategoryFilter.addEventListener("change", () => {
  renderTransactionTable();
});

document.getElementById("resetTxFilterBtn").addEventListener("click", () => {
  txCategoryFilter.value = "ALL";
  updateTxSubCategoryFilterOptions("ALL");
  renderTransactionTable();
});

// =========================================================================
// 8. RENDER VISUAL SALDO, KATEGORI WARNING MERAH, & TABEL
// =========================================================================
function renderAll() {
  renderBalancesAndSummary();
  renderCategoryVisuals();
  renderManageCategories();
  renderTransactionTable();
  renderExpenseCharts();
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
    chip.className = "cat-chip cat-chip-detailed";
    const subsText = Array.isArray(cat.subs) && cat.subs.length ? cat.subs.join(", ") : "-";
    chip.innerHTML = `
      <div class="cat-chip-info">
        <div><strong>${cat.name}</strong> <span class="muted">(Target: ${formatRupiah(cat.monthlyTarget)})</span></div>
        <small class="muted">Sub-kategori: ${subsText}</small>
      </div>
      <div class="cat-chip-actions">
        <button type="button" class="btn btn-outline btn-sm" data-edit-cat="${cat.id}">Edit</button>
        <button type="button" class="btn btn-danger btn-sm" data-del-cat="${cat.id}">Hapus</button>
      </div>
    `;

    chip.querySelector("[data-edit-cat]").addEventListener("click", () => {
      openEditCategoryPanel(cat);
    });

    chip.querySelector("[data-del-cat]").addEventListener("click", async () => {
      if (!confirm(`Hapus kategori "${cat.name}"?`)) return;
      if (editCatIdInput.value === cat.id) closeEditCategoryPanel();
      await deleteDoc(doc(db, "users", currentUser.uid, "categories", cat.id));
    });

    list.appendChild(chip);
  });
}

function renderTransactionTable() {
  const tbody = document.getElementById("transactionTableBody");
  tbody.innerHTML = "";

  const catFilterVal = txCategoryFilter.value;
  const subFilterVal = txSubCategoryFilter.value;
  const selectedCatObj = allCategories.find((c) => c.id === catFilterVal);

  const filtered = allTransactions.filter((tx) => {
    if (tx.monthKey !== selectedMonth) return false;

    if (catFilterVal === "INCOME_ONLY") {
      return tx.flow === "income";
    }

    if (catFilterVal !== "ALL") {
      if (tx.flow !== "expense") return false;
      const matchCat =
        tx.categoryId === catFilterVal ||
        (selectedCatObj && tx.categoryName === selectedCatObj.name);
      if (!matchCat) return false;

      if (subFilterVal !== "ALL" && tx.subCategory !== subFilterVal) {
        return false;
      }
    }

    return true;
  });

  document.getElementById("txCountBadge").textContent = `${filtered.length} transaksi`;

  const totalFilteredNominal = filtered.reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
  const filterSummaryEl = document.getElementById("txFilterSummary");
  if (catFilterVal === "ALL") {
    filterSummaryEl.textContent = `Menampilkan semua transaksi bulan ${selectedMonth}`;
  } else if (catFilterVal === "INCOME_ONLY") {
    filterSummaryEl.textContent = `Filter: Semua Pemasukan • Total: ${formatRupiah(totalFilteredNominal)}`;
  } else {
    const catLabel = selectedCatObj ? selectedCatObj.name : "Kategori";
    const subLabel = subFilterVal !== "ALL" ? ` / ${subFilterVal}` : "";
    filterSummaryEl.textContent = `Filter: ${catLabel}${subLabel} • Total: ${formatRupiah(totalFilteredNominal)}`;
  }

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center muted">Tidak ada transaksi yang cocok dengan filter pada bulan ${selectedMonth}.</td></tr>`;
    return;
  }

  filtered.forEach((tx) => {
    const isIncome = tx.flow === "income";
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${escapeHtml(tx.date)}</td>
      <td><span class="${isIncome ? "text-success" : "text-danger"}"><strong>${isIncome ? "Pemasukan" : "Pengeluaran"}</strong></span></td>
      <td>${escapeHtml(tx.categoryName)}${tx.subCategory && tx.subCategory !== "-" ? ` / ${escapeHtml(tx.subCategory)}` : ""}</td>
      <td>${escapeHtml(tx.note || "-")}</td>
      <td class="text-right ${isIncome ? "text-success" : "text-danger"}"><strong>${isIncome ? "+" : "-"} ${formatRupiah(tx.amount)}</strong></td>
      <td class="text-center">
        <div class="primer-actions" style="justify-content: center;">
          <button type="button" class="btn btn-outline btn-sm" data-edit-tx="${escapeHtml(tx.id)}">Edit</button>
          <button type="button" class="btn btn-danger btn-sm" data-del-tx="${escapeHtml(tx.id)}">Hapus</button>
        </div>
      </td>
    `;

    tr.querySelector("[data-edit-tx]").addEventListener("click", () => {
      openEditTransaction(tx.id);
    });

    tr.querySelector("[data-del-tx]").addEventListener("click", async () => {
      if (!confirm("Hapus transaksi ini?")) return;
      try {
        setSyncStatus("Menghapus...");
        await deleteDoc(doc(db, "users", currentUser.uid, "transactions", tx.id));
        setSyncStatus("Tersinkronisasi");
      } catch (err) {
        console.error("Gagal menghapus transaksi:", err);
        setSyncStatus("Gagal menghapus transaksi", true);
      }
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

// =========================================================================
// 10. GRAFIK BATANG PENGELUARAN BULANAN (SVG VERTIKAL + KATEGORI/SUB-KAT)
// =========================================================================
let categoryChartMode = "category"; // "category" | "subcategory"
let dailyChartScaleMode = "compressed"; // "compressed" | "linear"

const btnChartByCat = document.getElementById("btnChartByCat");
const btnChartBySub = document.getElementById("btnChartBySub");
const catChartSubtitle = document.getElementById("catChartSubtitle");

const btnScaleCompressed = document.getElementById("btnScaleCompressed");
const btnScaleLinear = document.getElementById("btnScaleLinear");

function syncScaleButtons() {
  if (!btnScaleCompressed || !btnScaleLinear) return;
  const isCompressed = dailyChartScaleMode === "compressed";

  btnScaleCompressed.classList.toggle("btn-primary", isCompressed);
  btnScaleCompressed.classList.toggle("active", isCompressed);
  btnScaleCompressed.classList.toggle("btn-outline", !isCompressed);

  btnScaleLinear.classList.toggle("btn-primary", !isCompressed);
  btnScaleLinear.classList.toggle("active", !isCompressed);
  btnScaleLinear.classList.toggle("btn-outline", isCompressed);
}

if (btnScaleCompressed && btnScaleLinear) {
  btnScaleCompressed.addEventListener("click", () => {
    dailyChartScaleMode = "compressed";
    syncScaleButtons();
    renderDailyExpenseChart();
  });

  btnScaleLinear.addEventListener("click", () => {
    dailyChartScaleMode = "linear";
    syncScaleButtons();
    renderDailyExpenseChart();
  });
}

if (btnChartByCat && btnChartBySub) {
  btnChartByCat.addEventListener("click", () => {
    categoryChartMode = "category";
    btnChartByCat.classList.remove("btn-outline");
    btnChartByCat.classList.add("btn-primary", "active");
    btnChartBySub.classList.remove("btn-primary", "active");
    btnChartBySub.classList.add("btn-outline");
    if (catChartSubtitle) {
      catChartSubtitle.textContent = "Menampilkan total nominal pengeluaran per kategori pada bulan terpilih.";
    }
    renderCategoryExpenseChart();
  });

  btnChartBySub.addEventListener("click", () => {
    categoryChartMode = "subcategory";
    btnChartBySub.classList.remove("btn-outline");
    btnChartBySub.classList.add("btn-primary", "active");
    btnChartByCat.classList.remove("btn-primary", "active");
    btnChartByCat.classList.add("btn-outline");
    if (catChartSubtitle) {
      catChartSubtitle.textContent = "Menampilkan total nominal pengeluaran per sub-kategori pada bulan terpilih.";
    }
    renderCategoryExpenseChart();
  });
}

function renderExpenseCharts() {
  syncScaleButtons();
  renderDailyExpenseChart();
  renderCategoryExpenseChart();
}

function formatCompactRupiah(num) {
  const val = Number(num) || 0;
  if (val === 0) return "0";
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1).replace(".", ",")} jt`;
  if (val >= 1_000) return `${Math.round(val / 1_000)} rb`;
  return String(Math.round(val));
}

function getDaysInMonthKey(monthKey) {
  const parts = (monthKey || "").split("-");
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  if (!year || !month) return 30;
  return new Date(year, month, 0).getDate();
}

function normalizeBarHeight(value, maxValue, mode) {
  if (value <= 0 || maxValue <= 0) return 0;
  if (mode === "linear") {
    return value / maxValue;
  }
  // Kompresi puncak (akar pangkat 0.55) agar hari kecil tetap terlihat tanpa menghilangkan dominasi puncak
  return Math.pow(value / maxValue, 0.55);
}

function renderDailyExpenseChart() {
  const container = document.getElementById("dailyExpenseChart");
  if (!container) return;

  const monthExpenses = allTransactions.filter(
    (tx) => tx.flow === "expense" && tx.monthKey === selectedMonth
  );

  const daysInMonth = getDaysInMonthKey(selectedMonth);
  const dailyTotals = Array.from({ length: daysInMonth }, (_, idx) => ({
    day: idx + 1,
    date: `${selectedMonth}-${String(idx + 1).padStart(2, "0")}`,
    total: 0,
    count: 0
  }));

  monthExpenses.forEach((tx) => {
    const dayNum = Number((tx.date || "").slice(8, 10));
    if (dayNum >= 1 && dayNum <= daysInMonth) {
      dailyTotals[dayNum - 1].total += Number(tx.amount) || 0;
      dailyTotals[dayNum - 1].count += 1;
    }
  });

  const totalMonthExpense = dailyTotals.reduce((s, d) => s + d.total, 0);
  const activeDays = dailyTotals.filter((d) => d.total > 0);

  if (!activeDays.length) {
    container.innerHTML = `<p class="muted">Belum ada pengeluaran tercatat pada bulan ${selectedMonth}.</p>`;
    return;
  }

  const maxVal = Math.max(...dailyTotals.map((d) => d.total), 1);
  const avgActiveVal = totalMonthExpense / activeDays.length;

  // Dimensi SVG responsif dengan ruang sumbu
  const width = 760;
  const height = 240;
  const padLeft = 56;
  const padRight = 14;
  const padTop = 18;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const slotW = plotW / daysInMonth;
  const barW = Math.max(5, Math.min(18, slotW * 0.68));

  const avgRatio = normalizeBarHeight(avgActiveVal, maxVal, dailyChartScaleMode);
  const avgY = padTop + plotH * (1 - Math.min(avgRatio, 1));

  const gridRatios = [0, 0.5, 1];
  const gridLinesSvg = gridRatios
    .map((r) => {
      const y = padTop + plotH * (1 - r);
      const labelVal = r === 0 ? 0 : maxVal * r;
      return `
        <line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${width - padRight}" y2="${y.toFixed(1)}" class="svg-grid-line" />
        <text x="${padLeft - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="svg-axis-text">${formatCompactRupiah(labelVal)}</text>
      `;
    })
    .join("");

  const barsSvg = dailyTotals
    .map((d, i) => {
      const xCenter = padLeft + i * slotW + slotW / 2;
      const x = xCenter - barW / 2;
      const showTickLabel = d.day === 1 || d.day % 5 === 0 || d.day === daysInMonth;
      const xLabel = showTickLabel
        ? `<text x="${xCenter.toFixed(1)}" y="${height - 10}" text-anchor="middle" class="svg-axis-text">${d.day}</text>`
        : "";

      if (d.total <= 0) {
        return `
          ${xLabel}
          <circle cx="${xCenter.toFixed(1)}" cy="${(padTop + plotH - 2).toFixed(1)}" r="1.4" class="svg-empty-dot" />
        `;
      }

      const ratio = normalizeBarHeight(d.total, maxVal, dailyChartScaleMode);
      const barH = Math.max(4, ratio * plotH);
      const y = padTop + plotH - barH;
      const isPeak = d.total === maxVal;
      const isAboveAvg = d.total > avgActiveVal;
      const barClass = isPeak ? "svg-bar svg-bar-peak" : isAboveAvg ? "svg-bar svg-bar-high" : "svg-bar";

      return `
        ${xLabel}
        <rect
          x="${x.toFixed(1)}"
          y="${y.toFixed(1)}"
          width="${barW.toFixed(1)}"
          height="${barH.toFixed(1)}"
          rx="3"
          class="${barClass}"
          data-date="${d.date}"
          data-total="${d.total}"
          data-count="${d.count}"
        />
      `;
    })
    .join("");

  container.innerHTML = `
    <div class="svg-chart-meta">
      <span>Puncak: <strong>${formatRupiah(maxVal)}</strong></span>
      <span>Rata-rata hari aktif: <strong>${formatRupiah(avgActiveVal)}</strong></span>
      <span>Total bulan: <strong>${formatRupiah(totalMonthExpense)}</strong></span>
    </div>
    <div id="dailyChartTooltip" class="svg-tooltip" role="status">
      Klik atau sentuh salah satu batang tanggal untuk melihat rincian.
    </div>
    <div class="svg-scroll-box">
      <svg viewBox="0 0 ${width} ${height}" class="daily-bar-svg" aria-label="Grafik pengeluaran harian">
        ${gridLinesSvg}
        <line x1="${padLeft}" y1="${avgY.toFixed(1)}" x2="${width - padRight}" y2="${avgY.toFixed(1)}" class="svg-avg-line" />
        <text x="${width - padRight}" y="${Math.max(padTop + 10, avgY - 5).toFixed(1)}" text-anchor="end" class="svg-avg-label">Rata-rata</text>
        ${barsSvg}
      </svg>
    </div>
  `;

  const tooltip = container.querySelector("#dailyChartTooltip");
  const rects = container.querySelectorAll(".svg-bar");

  const showDetail = (rect) => {
    rects.forEach((el) => el.classList.remove("is-selected"));
    rect.classList.add("is-selected");
    const date = rect.dataset.date;
    const total = Number(rect.dataset.total) || 0;
    const count = Number(rect.dataset.count) || 0;
    const share = totalMonthExpense > 0 ? ((total / totalMonthExpense) * 100).toFixed(1) : "0.0";
    if (tooltip) {
      tooltip.innerHTML = `<strong>${date}</strong> • ${formatRupiah(total)} (${count} transaksi • ${share}% dari bulan ini)`;
    }
  };

  rects.forEach((rect) => {
    rect.addEventListener("mouseenter", () => showDetail(rect));
    rect.addEventListener("click", () => showDetail(rect));
  });
}

function renderBarChartRows(containerId, items, emptyText, barColorClass = "") {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = "";

  if (!items.length) {
    container.innerHTML = `<p class="muted">${emptyText}</p>`;
    return;
  }

  const maxVal = Math.max(...items.map((item) => item.total), 1);
  const grandTotal = items.reduce((s, item) => s + item.total, 0) || 1;

  items.forEach((item) => {
    const pctWidth = Math.max(3, (item.total / maxVal) * 100);
    const sharePct = ((item.total / grandTotal) * 100).toFixed(1);
    const row = document.createElement("div");
    row.className = "bar-row";
    row.innerHTML = `
      <div class="bar-meta">
        <span class="bar-label" title="${item.label}">${item.label}</span>
        <span class="bar-share muted">${sharePct}%</span>
        <strong class="bar-value">${formatRupiah(item.total)}</strong>
      </div>
      <div class="bar-track">
        <div class="bar-fill ${barColorClass}" style="width: ${Math.min(pctWidth, 100)}%"></div>
      </div>
    `;
    container.appendChild(row);
  });
}

function renderCategoryExpenseChart() {
  const monthExpenses = allTransactions.filter(
    (tx) => tx.flow === "expense" && tx.monthKey === selectedMonth
  );

  const groupedMap = new Map();

  monthExpenses.forEach((tx) => {
    const catName = tx.categoryName || "Tanpa Kategori";
    const subName = tx.subCategory && tx.subCategory !== "-" ? tx.subCategory : "Umum";
    const key = categoryChartMode === "subcategory"
      ? `${catName} / ${subName}`
      : catName;

    const prev = groupedMap.get(key) || 0;
    groupedMap.set(key, prev + (Number(tx.amount) || 0));
  });

  const sortedItems = Array.from(groupedMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([label, total]) => ({ label, total }));

  renderBarChartRows(
    "categoryExpenseChart",
    sortedItems,
    `Belum ada pengeluaran tercatat pada bulan ${selectedMonth}.`,
    "bar-fill-cat"
  );
}
// =========================================================================
// 11. BATCH 2: EDIT TRANSAKSI (PANEL #editTxPanel)
// =========================================================================
const editTxPanel = document.getElementById("editTxPanel");
const editTxForm = document.getElementById("editTxForm");
const editTxIdInput = document.getElementById("editTxId");
const editTxCategorySelect = document.getElementById("editTxCategory");
const editTxSubCategorySelect = document.getElementById("editTxSubCategory");
const editTxAmountInput = document.getElementById("editTxAmount");
const editTxDateInput = document.getElementById("editTxDate");
const editTxNoteInput = document.getElementById("editTxNote");

function populateEditTxSubCategories(catId, selectedSub = "") {
  if (!editTxSubCategorySelect) return;
  const catObj = allCategories.find((c) => c.id === catId);
  const subs = Array.isArray(catObj?.subs) && catObj.subs.length
    ? catObj.subs
    : ["Umum"];

  editTxSubCategorySelect.innerHTML = subs
    .map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`)
    .join("");

  if (selectedSub && subs.includes(selectedSub)) {
    editTxSubCategorySelect.value = selectedSub;
  } else if (selectedSub && selectedSub !== "-") {
    const opt = document.createElement("option");
    opt.value = selectedSub;
    opt.textContent = selectedSub;
    editTxSubCategorySelect.appendChild(opt);
    editTxSubCategorySelect.value = selectedSub;
  }
}

function openEditTransaction(txId) {
  const tx = allTransactions.find((item) => item.id === txId);
  if (!tx || !editTxPanel) return;

  editTxIdInput.value = tx.id;
  editTxAmountInput.value = Number(tx.amount) || "";
  editTxDateInput.value = tx.date || todayISO();
  editTxNoteInput.value = tx.note || "";

  const isExpense = tx.flow === "expense";
  editTxCategorySelect.disabled = !isExpense;
  editTxSubCategorySelect.disabled = !isExpense;

  if (isExpense) {
    editTxCategorySelect.innerHTML = allCategories
      .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`)
      .join("");
    const matchedCat = allCategories.find(
      (c) => c.id === tx.categoryId || c.name === tx.categoryName
    );
    const chosenCatId = matchedCat?.id || allCategories[0]?.id || "";
    editTxCategorySelect.value = chosenCatId;
    populateEditTxSubCategories(chosenCatId, tx.subCategory || "Umum");
  } else {
    editTxCategorySelect.innerHTML = `<option value="">Pemasukan</option>`;
    editTxSubCategorySelect.innerHTML = `<option value="">${escapeHtml(
      tx.subCategory && tx.subCategory !== "-" ? tx.subCategory : tx.categoryName || "Saldo"
    )}</option>`;
  }

  editTxPanel.classList.remove("hidden");
  editTxPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

editTxCategorySelect?.addEventListener("change", () => {
  populateEditTxSubCategories(editTxCategorySelect.value);
});

document.getElementById("cancelEditTxBtn")?.addEventListener("click", () => {
  editTxForm?.reset();
  editTxPanel?.classList.add("hidden");
});

editTxForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return;

  const txId = editTxIdInput.value;
  const tx = allTransactions.find((item) => item.id === txId);
  if (!tx) return;

  const submitBtn = editTxForm.querySelector('button[type="submit"]');
  const rawAmount = String(editTxAmountInput.value ?? "").trim().replace(",", ".");
  const amount = Number(rawAmount);
  const date = editTxDateInput.value;
  const note = editTxNoteInput.value.trim();

  editTxAmountInput.setCustomValidity("");
  if (!Number.isFinite(amount) || amount <= 0 || !date) {
    editTxAmountInput.setCustomValidity("Masukkan nominal lebih dari 0.");
    editTxAmountInput.reportValidity();
    return;
  }

  const normalizedAmount = Number.isInteger(amount)
    ? amount
    : Math.round(amount * 100) / 100;

  const payload = {
    amount: normalizedAmount,
    date,
    monthKey: date.slice(0, 7),
    note: note || tx.subCategory || tx.categoryName || "Transaksi"
  };

  if (tx.flow === "expense") {
    const catObj = allCategories.find((c) => c.id === editTxCategorySelect.value);
    if (catObj) {
      payload.categoryId = catObj.id;
      payload.categoryName = catObj.name;
    }
    payload.subCategory = editTxSubCategorySelect.value || "Umum";
  }

  if (submitBtn) submitBtn.disabled = true;
  setSyncStatus("Menyimpan perubahan...");

  try {
    await updateDoc(doc(db, "users", currentUser.uid, "transactions", txId), payload);
    editTxForm.reset();
    editTxPanel.classList.add("hidden");
    setSyncStatus("Tersinkronisasi");
  } catch (err) {
    console.error("Gagal mengupdate transaksi:", err);
    setSyncStatus("Gagal menyimpan perubahan", true);
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
});

// --- Quick Preset Nominal (#expenseAmount) ---
const expensePresetBar = document.getElementById("expensePresetBar");
const expenseAmountInput = document.getElementById("expenseAmount");

expensePresetBar?.addEventListener("click", (e) => {
  const addBtn = e.target.closest("[data-preset-add]");
  const resetBtn = e.target.closest("[data-preset-reset]");
  if (!expenseAmountInput) return;

  if (addBtn) {
    const delta = Number(addBtn.dataset.presetAdd) || 0;
    const current = Number(expenseAmountInput.value) || 0;
    expenseAmountInput.value = current + delta;
    expenseAmountInput.dispatchEvent(new Event("input", { bubbles: true }));
  } else if (resetBtn) {
    expenseAmountInput.value = "";
  }
});
// =========================================================================
// 12. BATCH 2: EXPORT CADANGAN (CSV & JSON)
// =========================================================================
function getMonthExportRows() {
  return allTransactions
    .filter((tx) => tx.monthKey === selectedMonth)
    .map((tx) => ({
      id: tx.id,
      date: tx.date || "",
      monthKey: tx.monthKey || selectedMonth,
      flow: tx.flow || "",
      categoryId: tx.categoryId || "",
      categoryName: tx.categoryName || "",
      subCategory: tx.subCategory || "",
      amount: Number(tx.amount) || 0,
      note: tx.note || ""
    }));
}

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function csvCell(val) {
  const str = String(val ?? "").replaceAll('"', '""');
  return `"${str}"`;
}

document.getElementById("exportCsvBtn")?.addEventListener("click", () => {
  const rows = getMonthExportRows();
  const headers = [
    "id", "date", "monthKey", "flow",
    "categoryId", "categoryName", "subCategory", "amount", "note"
  ];
  const lines = [
    headers.join(","),
    ...rows.map((r) => headers.map((h) => csvCell(r[h])).join(","))
  ];
  downloadFile(
    `monify-transaksi-${selectedMonth}.csv`,
    lines.join("\n"),
    "text/csv;charset=utf-8;"
  );
});

document.getElementById("exportJsonBtn")?.addEventListener("click", () => {
  const payload = {
    exportedAt: new Date().toISOString(),
    monthKey: selectedMonth,
    categoriesCount: allCategories.length,
    transactions: getMonthExportRows()
  };
  downloadFile(
    `monify-backup-${selectedMonth}.json`,
    JSON.stringify(payload, null, 2),
    "application/json"
  );
});
