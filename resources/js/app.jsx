import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  LayoutDashboard, Package, Tags, CalendarDays, Users, Search, Bell, Plus,
  ArrowUpRight, MoreHorizontal, Pencil, Trash2, Eye, EyeOff, X, Check,
  AlertCircle, Boxes, TrendingUp, Clock3, CircleCheck, Menu,
  SlidersHorizontal, CalendarCheck, ArrowRight, Sparkles, RefreshCw,
  ClipboardList, LogOut, Banknote, ShieldCheck, ChevronDown
} from 'lucide-react';
import '../css/app.css';

const money = (n) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(n || 0));

const formatDate = (value) =>
  value
    ? new Date(`${String(value).slice(0, 10)}T00:00:00`).toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '—';

const today = () => {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
};

const calcDays = (start, end) => {
  if (!start || !end) return 1;
  const s = new Date(`${start}T00:00:00`);
  const e = new Date(`${end}T00:00:00`);
  const diff = Math.round((e - s) / 86400000);
  return Math.max(1, Number.isFinite(diff) ? diff : 1);
};

const calcRentalTotal = (rental) => {
  if (rental?.total_amount !== undefined && rental?.total_amount !== null) {
    return Number(rental.total_amount);
  }
  return (rental?.rental_details || []).reduce((sum, d) => sum + Number(d.subtotal || 0), 0);
};

const blankCategory = { name: '', description: '' };
const blankItem = {
  category_id: '',
  name: '',
  code: '',
  description: '',
  stock: 0,
  rental_price: '',
  condition: 'baik',
};
const blankRental = {
  user_id: '',
  rental_date: today(),
  return_date: today(),
  status: 'menunggu',
  notes: '',
  details: [{ item_id: '', quantity: 1 }],
};
const blankCustomer = {
  name: '',
  email: '',
  role: 'pelanggan',
  password: '',
};

const RENTAL_STATUSES = ['menunggu', 'disetujui', 'dipinjam', 'selesai', 'ditolak'];

function syncCsrfToken(token) {
  if (!token) return;
  const meta = document.querySelector('meta[name="csrf-token"]');
  if (meta) {
    meta.setAttribute('content', token);
  }
}

async function api(path, options = {}) {
  const token = document.querySelector('meta[name="csrf-token"]')?.content || '';
  const response = await fetch(`/api/${path}`, {
    ...options,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-CSRF-TOKEN': token,
      ...(options.headers || {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const data = await response.json().catch(() => ({}));
  if (data.csrf_token) {
    syncCsrfToken(data.csrf_token);
  }

  if (!response.ok) {
    const validation = data.errors ? Object.values(data.errors).flat().join(' ') : '';
    throw new Error(validation || data.message || 'Permintaan gagal. Coba lagi.');
  }

  return data;
}

function App() {
  const [user, setUser] = useState(null);
  const [page, setPage] = useState('dashboard');
  const [authMode, setAuthMode] = useState('login');
  const [showPassword, setShowPassword] = useState(false);
  const [authForm, setAuthForm] = useState({
    name: '',
    email: '',
    password: '',
    password_confirmation: '',
  });
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authChecking, setAuthChecking] = useState(true);

  const [mobileNav, setMobileNav] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const notifRef = useRef(null);
  const profileRef = useRef(null);

  const [dashboard, setDashboard] = useState(null);
  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [rentals, setRentals] = useState([]);
  const [customers, setCustomers] = useState([]);

  const [search, setSearch] = useState('');
  const [itemCategoryFilter, setItemCategoryFilter] = useState('semua');
  const [itemConditionFilter, setItemConditionFilter] = useState('semua');
  const [rentalStatusFilter, setRentalStatusFilter] = useState('semua');
  const [customerRoleFilter, setCustomerRoleFilter] = useState('semua');

  const [modal, setModal] = useState(null);
  const [detailRental, setDetailRental] = useState(null);
  const [confirmState, setConfirmState] = useState(null);
  const [rentalCart, setRentalCart] = useState([]);
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [toast, setToast] = useState(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const isStaff = user?.role === 'petugas';

  const notify = (message, type = 'success') => setToast({ message, type });

  const loadAll = async (targetUser = user, showRefreshToast = false) => {
    if (!targetUser) return;

    setRefreshing(true);
    setError('');

    try {
      if (targetUser.role === 'petugas') {
        const [d, c, i, r, u] = await Promise.all([
          api('dashboard'),
          api('categories'),
          api('items'),
          api('rentals'),
          api('customers'),
        ]);
        setDashboard(d);
        setCategories(c);
        setItems(i);
        setRentals(r);
        setCustomers(u);
      } else {
        const [c, i, r] = await Promise.all([
          api('categories'),
          api('items'),
          api('my-rentals'),
        ]);
        setDashboard(null);
        setCategories(c);
        setItems(i);
        setRentals(r);
        setCustomers([]);
      }
      if (showRefreshToast) {
        notify('Data terbaru berhasil dimuat.', 'info');
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    let active = true;

    const checkSession = async () => {
      try {
        const result = await api('auth/me');
        if (!active) return;
        setUser(result.user);
        setPage(result.user.role === 'petugas' ? 'dashboard' : 'items');
      } catch {
        if (!active) return;
        setUser(null);
      } finally {
        if (active) setAuthChecking(false);
      }
    };

    checkSession();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (user) {
      loadAll(user);
    }
  }, [user]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3400);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const handleOutside = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleAuth = async (e) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError('');

    try {
      const result = await api(`auth/${authMode}`, {
        method: 'POST',
        body:
          authMode === 'register'
            ? authForm
            : { email: authForm.email, password: authForm.password },
      });

      const loggedUser = result.user || (await api('auth/me')).user;
      setPage(loggedUser.role === 'petugas' ? 'dashboard' : 'items');
      setUser(loggedUser);
      setAuthForm({ name: '', email: '', password: '', password_confirmation: '' });
      setShowPassword(false);
      notify(authMode === 'register' ? 'Akun berhasil dibuat. Selamat datang!' : `Selamat datang kembali, ${loggedUser.name}!`);
    } catch (e) {
      setAuthError(e.message);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    if (logoutBusy) return;
    setLogoutBusy(true);
    try {
      await api('auth/logout', { method: 'POST' });
    } catch {
      // Tetap reset state klien jika sesi sudah berakhir di server
    } finally {
      setUser(null);
      setPage('dashboard');
      setDashboard(null);
      setCategories([]);
      setItems([]);
      setRentals([]);
      setCustomers([]);
      setDetailRental(null);
      setModal(null);
      setConfirmState(null);
      setRentalCart([]);
      setNotifOpen(false);
      setProfileMenuOpen(false);
      setMobileNav(false);
      setLogoutBusy(false);
      notify('Berhasil keluar dari akun.', 'info');
    }
  };

  const pendingRentals = useMemo(
    () => rentals.filter((r) => r.status === 'menunggu'),
    [rentals]
  );

  const nav = isStaff
    ? [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'MENU UTAMA' },
        { id: 'items', label: 'Inventaris barang', icon: Package, group: 'MENU UTAMA', count: items.length },
        { id: 'categories', label: 'Kategori', icon: Tags, group: 'MENU UTAMA', count: categories.length },
        { id: 'rentals', label: 'Transaksi rental', icon: CalendarDays, group: 'TRANSAKSI', count: pendingRentals.length },
        { id: 'customers', label: 'Pelanggan & akun', icon: Users, group: 'LAINNYA', count: customers.length },
      ]
    : [
        { id: 'items', label: 'Katalog inventaris', icon: Package, group: 'MENU UTAMA', count: items.length },
        { id: 'rentals', label: 'Penyewaan saya', icon: CalendarDays, group: 'TRANSAKSI', count: pendingRentals.length },
      ];

  const title = nav.find((n) => n.id === page)?.label || (isStaff ? 'Dashboard' : 'Katalog inventaris');

  const changePage = (id, options = {}) => {
    setPage(id);
    setSearch('');
    setMobileNav(false);
    setNotifOpen(false);
    setProfileMenuOpen(false);
    setError('');
    if (options.categoryId !== undefined) {
      setItemCategoryFilter(String(options.categoryId));
    } else if (id === 'items' && !options.preserveFilters) {
      setItemCategoryFilter('semua');
      setItemConditionFilter('semua');
    }
    if (id === 'rentals' && !options.preserveFilters) {
      setRentalStatusFilter('semua');
    }
    if (id === 'customers' && !options.preserveFilters) {
      setCustomerRoleFilter('semua');
    }
  };

  const openCreate = (type, prefill = {}) => {
    setError('');
    if (type === 'category') {
      setForm({ ...blankCategory, ...prefill });
    } else if (type === 'item') {
      setForm({ ...blankItem, ...prefill });
    } else if (type === 'customer') {
      setForm({ ...blankCustomer, ...prefill });
    } else {
      const { item_id: prefillItemId, details: prefillDetails, ...restPrefill } = prefill;
      let initialDetails = [{ item_id: '', quantity: 1 }];

      if (Array.isArray(prefillDetails) && prefillDetails.length > 0) {
        initialDetails = prefillDetails.map((d) => ({
          item_id: String(d.item_id),
          quantity: Number(d.quantity || 1),
        }));
      } else if (prefillItemId) {
        if (!isStaff && rentalCart.length > 0) {
          const exists = rentalCart.some((c) => String(c.item_id) === String(prefillItemId));
          initialDetails = exists
            ? rentalCart.map((c) => ({ item_id: String(c.item_id), quantity: c.quantity }))
            : [
                ...rentalCart.map((c) => ({ item_id: String(c.item_id), quantity: c.quantity })),
                { item_id: String(prefillItemId), quantity: 1 },
              ];
        } else {
          initialDetails = [{ item_id: String(prefillItemId), quantity: 1 }];
        }
      } else if (!isStaff && rentalCart.length > 0) {
        initialDetails = rentalCart.map((c) => ({
          item_id: String(c.item_id),
          quantity: c.quantity,
        }));
      }

      setForm({
        ...blankRental,
        user_id: isStaff ? '' : String(user?.id || ''),
        details: initialDetails,
        ...restPrefill,
      });
    }
    setModal({ type, mode: 'create' });
  };

  const addToCart = (item) => {
    const maxStock = Math.max(0, Number(item.stock));
    if (maxStock <= 0 || item.condition === 'rusak') return;

    setRentalCart((prev) => {
      const existing = prev.find((entry) => String(entry.item_id) === String(item.id));
      if (existing) {
        if (existing.quantity >= maxStock) {
          notify(`Stok ${item.name} maksimal ${maxStock} unit.`, 'info');
          return prev;
        }
        notify(`Jumlah ${item.name} ditambah menjadi ${existing.quantity + 1} unit.`);
        return prev.map((entry) =>
          String(entry.item_id) === String(item.id)
            ? { ...entry, quantity: entry.quantity + 1 }
            : entry
        );
      }
      notify(`${item.name} ditambahkan ke daftar sewa.`);
      return [...prev, { item_id: String(item.id), quantity: 1 }];
    });
  };

  const updateCartQty = (itemId, delta) => {
    const targetItem = items.find((i) => String(i.id) === String(itemId));
    const maxStock = targetItem ? Number(targetItem.stock) : 99;
    setRentalCart((prev) =>
      prev
        .map((entry) => {
          if (String(entry.item_id) !== String(itemId)) return entry;
          const next = Math.min(maxStock, entry.quantity + delta);
          return next <= 0 ? null : { ...entry, quantity: next };
        })
        .filter(Boolean)
    );
  };

  const removeFromCart = (itemId) => {
    setRentalCart((prev) => prev.filter((entry) => String(entry.item_id) !== String(itemId)));
  };

  const openEdit = (type, row) => {
    setError('');
    let values = {};
    if (type === 'category') {
      values = { name: row.name, description: row.description || '' };
    } else if (type === 'item') {
      values = {
        category_id: String(row.category_id),
        name: row.name,
        code: row.code,
        description: row.description || '',
        stock: row.stock,
        rental_price: String(row.rental_price),
        condition: row.condition,
      };
    } else if (type === 'customer') {
      values = {
        name: row.name,
        email: row.email,
        role: row.role,
        password: '',
      };
    } else {
      values = {
        user_id: String(row.user_id),
        rental_date: String(row.rental_date).slice(0, 10),
        return_date: String(row.return_date).slice(0, 10),
        status: row.status,
        notes: row.notes || '',
        details: (row.rental_details || []).map((d) => ({
          item_id: String(d.item_id),
          quantity: d.quantity,
        })),
      };
    }
    setForm(values);
    setModal({ type, mode: 'edit', row });
  };

  const getEndpoint = (type) => {
    if (type === 'category') return 'categories';
    if (type === 'item') return 'items';
    if (type === 'customer') return 'customers';
    return isStaff ? 'rentals' : 'my-rentals';
  };

  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { type, mode, row } = modal;
      const endpoint = getEndpoint(type);
      const payload = { ...form };
      if (type === 'customer' && mode === 'edit' && !payload.password) {
        delete payload.password;
      }

      await api(mode === 'edit' ? `${endpoint}/${row.id}` : endpoint, {
        method: mode === 'edit' ? 'PUT' : 'POST',
        body: payload,
      });

      setModal(null);
      if (type === 'rental' && mode === 'create' && !isStaff) {
        setRentalCart([]);
      }
      notify(mode === 'edit' ? 'Perubahan berhasil disimpan.' : 'Data baru berhasil ditambahkan.');
      await loadAll();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const askRemove = (type, row) => {
    const labelMap = {
      category: `kategori "${row.name}"`,
      item: `barang "${row.name}"`,
      rental: isStaff
        ? `transaksi RNT-${String(row.id).padStart(4, '0')}`
        : `pengajuan penyewaan RNT-${String(row.id).padStart(4, '0')}`,
      customer: `akun "${row.name}"`,
    };
    const isCancelAction = type === 'rental' && !isStaff;

    setConfirmState({
      title: isCancelAction ? 'Batalkan pengajuan?' : 'Hapus data?',
      message: isCancelAction
        ? `Apakah Anda yakin ingin membatalkan ${labelMap[type]}? Tindakan ini tidak dapat dikembalikan.`
        : `Apakah Anda yakin ingin menghapus ${labelMap[type]}? Data yang dihapus tidak dapat dipulihkan.`,
      confirmLabel: isCancelAction ? 'Ya, batalkan' : 'Ya, hapus',
      onConfirm: async () => {
        const endpoint = getEndpoint(type);
        await api(`${endpoint}/${row.id}`, { method: 'DELETE' });
        if (detailRental?.id === row.id) {
          setDetailRental(null);
        }
        notify(isCancelAction ? 'Pengajuan berhasil dibatalkan.' : 'Data berhasil dihapus.');
        await loadAll();
      },
    });
  };

  const handleStatusChange = async (rental, nextStatus) => {
    if (!isStaff || rental.status === nextStatus) return;
    setStatusBusy(true);
    try {
      const res = await api(`rentals/${rental.id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      setDetailRental(res.data);
      notify(`Status transaksi diubah menjadi "${nextStatus}".`);
      await loadAll();
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      setStatusBusy(false);
    }
  };

  if (authChecking) {
    return (
      <div className="auth-loading-screen">
        <div className="auth-loading-spinner" />
        <span>Memeriksa sesi masuk...</span>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="auth-screen">
        <section className="auth-banner">
          <div className="auth-brand">
            <div className="brand-mark">
              <Boxes size={22} />
            </div>
            <div>
              Sewa<span>Space</span>
            </div>
          </div>

          <h1>Sewa kebutuhanmu, kelola inventaris lebih mudah.</h1>
          <p>
            Platform terpadu untuk memantau stok perlengkapan acara, mengatur pengajuan penyewaan,
            dan memproses transaksi dengan cepat.
          </p>

          <div className="auth-highlights">
            <div className="auth-highlight-item">
              <Package size={18} />
              <span>Katalog inventaris lengkap dengan status stok real-time</span>
            </div>
            <div className="auth-highlight-item">
              <CalendarCheck size={18} />
              <span>Pengajuan & persetujuan sewa terstruktur otomatis</span>
            </div>
            <div className="auth-highlight-item">
              <ShieldCheck size={18} />
              <span>Akses terpisah untuk Petugas dan Pelanggan</span>
            </div>
          </div>
        </section>

        <section className="auth-content">
          <form className="auth-form" onSubmit={handleAuth}>
            <h2>{authMode === 'login' ? 'Selamat datang!' : 'Buat akun baru'}</h2>
            <p className="auth-description">
              {authMode === 'login'
                ? 'Masuk ke akun SewaSpace untuk mengelola atau menyewa perlengkapan.'
                : 'Daftar sebagai pelanggan untuk mulai mengajukan penyewaan.'}
            </p>

            {authError && <div className="auth-error">{authError}</div>}

            <div className="auth-fields">
              {authMode === 'register' && (
                <label className="field">
                  <span>
                    Nama lengkap<i> *</i>
                  </span>
                  <input
                    type="text"
                    placeholder="Contoh: Andi Wijaya"
                    value={authForm.name}
                    onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })}
                    required
                  />
                </label>
              )}

              <label className="field">
                <span>
                  Email<i> *</i>
                </span>
                <input
                  type="email"
                  placeholder="nama@email.com"
                  value={authForm.email}
                  onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
                  required
                />
              </label>

              <label className="field">
                <span>
                  Password<i> *</i>
                </span>
                <div className="password-wrap">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Minimal 8 karakter"
                    value={authForm.password}
                    onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </label>

              {authMode === 'register' && (
                <label className="field">
                  <span>
                    Konfirmasi password<i> *</i>
                  </span>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Ulangi password"
                    value={authForm.password_confirmation}
                    onChange={(e) =>
                      setAuthForm({ ...authForm, password_confirmation: e.target.value })
                    }
                    required
                  />
                </label>
              )}

              <button className="auth-submit" type="submit" disabled={authBusy}>
                {authBusy && <span className="button-loader" />}
                {authBusy ? 'Memproses...' : authMode === 'login' ? 'Masuk ke Workspace' : 'Daftar Sekarang'}
              </button>
            </div>

            <p className="auth-switch">
              {authMode === 'login' ? 'Belum punya akun? ' : 'Sudah punya akun? '}
              <button
                type="button"
                onClick={() => {
                  setAuthMode(authMode === 'login' ? 'register' : 'login');
                  setAuthError('');
                }}
              >
                {authMode === 'login' ? 'Daftar sekarang' : 'Masuk'}
              </button>
            </p>
          </form>
        </section>
      </div>
    );
  }

  return (
    <div className="app-shell">
      {mobileNav && (
        <button className="mobile-scrim" onClick={() => setMobileNav(false)} aria-label="Tutup menu" />
      )}

      <aside className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}>
        <div className="brand">
          <div className="brand-mark">
            <Boxes size={22} />
          </div>
          <div>
            <strong>
              sewaspace<span>.</span>
            </strong>
            <small>RENTAL MANAGEMENT</small>
          </div>
          <button className="close-nav" onClick={() => setMobileNav(false)} aria-label="Tutup">
            <X size={18} />
          </button>
        </div>

        <div className="workspace">
          <div className="workspace-icon">SS</div>
          <div className="workspace-copy">
            <b>Rental Workspace</b>
            <small>{isStaff ? 'Panel Petugas' : 'Portal Pelanggan'}</small>
          </div>
          <span className="workspace-role-dot" title="Terhubung" />
        </div>

        {['MENU UTAMA', 'TRANSAKSI', 'LAINNYA'].map((group) => {
          const itemsInGroup = nav.filter((n) => n.group === group);
          if (itemsInGroup.length === 0) return null;
          return (
            <div className="nav-group" key={group}>
              <div className="nav-label">{group}</div>
              {itemsInGroup.map((n) => (
                <button
                  key={n.id}
                  className={`nav-item ${page === n.id ? 'active' : ''}`}
                  onClick={() => changePage(n.id)}
                >
                  <n.icon size={18} strokeWidth={1.9} />
                  <span>{n.label}</span>
                  {n.count > 0 && <i>{n.count}</i>}
                </button>
              ))}
            </div>
          );
        })}

        <div className="sidebar-bottom">
          <div className="help-card">
            <div className="help-icon">
              <Sparkles size={16} />
            </div>
            <b>Butuh bantuan?</b>
            <p>Pelajari alur penyewaan dan pengelolaan stok inventaris di sini.</p>
            <button type="button" onClick={() => setHelpOpen(true)}>
              Panduan singkat <ArrowRight size={14} />
            </button>
          </div>

          <div className="profile">
            <div className="avatar">{(user?.name || 'U').slice(0, 2).toUpperCase()}</div>
            <div className="profile-info">
              <b>{user?.name || 'Pengguna'}</b>
              <small>{isStaff ? 'Petugas' : 'Pelanggan'}</small>
            </div>
            <button
              type="button"
              className="logout-button"
              title="Keluar dari akun"
              aria-label="Keluar dari akun"
              disabled={logoutBusy}
              onClick={handleLogout}
            >
              <LogOut size={15} />
              <span>{logoutBusy ? '...' : 'Keluar'}</span>
            </button>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button className="mobile-menu" onClick={() => setMobileNav(true)} aria-label="Buka menu">
              <Menu size={20} />
            </button>
            <div className="breadcrumb">
              Workspace <span>/</span> <b>{title}</b>
            </div>
          </div>

          <div className="topbar-actions">
            <div className="date-chip">
              <CalendarDays size={15} />
              {new Date().toLocaleDateString('id-ID', {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })}
            </div>

            <button
              className="icon-button"
              onClick={() => loadAll(user, true)}
              title="Muat ulang data"
              aria-label="Muat ulang data"
            >
              <RefreshCw size={16} className={refreshing ? 'spin' : ''} />
            </button>

            <div className="notif-wrapper" ref={notifRef}>
              <button
                className="icon-button notification"
                onClick={() => setNotifOpen((prev) => !prev)}
                title="Notifikasi transaksi"
                aria-label="Notifikasi transaksi"
              >
                <Bell size={17} />
                {pendingRentals.length > 0 && <i />}
              </button>

              {notifOpen && (
                <div className="notif-dropdown">
                  <div className="notif-header">
                    <b>{isStaff ? 'Menunggu Persetujuan' : 'Status Pengajuan'}</b>
                    <span>{pendingRentals.length} menunggu</span>
                  </div>
                  <div className="notif-list">
                    {pendingRentals.length === 0 ? (
                      <div className="notif-empty">Tidak ada transaksi menunggu saat ini.</div>
                    ) : (
                      pendingRentals.slice(0, 5).map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          className="notif-item"
                          onClick={() => {
                            setNotifOpen(false);
                            setDetailRental(r);
                          }}
                        >
                          <b>
                            RNT-{String(r.id).padStart(4, '0')} · {r.user?.name || 'Pelanggan'}
                          </b>
                          <small>
                            {formatDate(r.rental_date)} – {formatDate(r.return_date)} ·{' '}
                            {money(calcRentalTotal(r))}
                          </small>
                        </button>
                      ))
                    )}
                  </div>
                  <button
                    type="button"
                    className="notif-footer"
                    onClick={() => changePage('rentals')}
                  >
                    Buka semua transaksi
                  </button>
                </div>
              )}
            </div>

            <div className="profile-wrapper" ref={profileRef}>
              <button
                type="button"
                className="top-profile-trigger"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                aria-label="Menu akun"
              >
                <div className="top-avatar">
                  {(user?.name || 'U').slice(0, 2).toUpperCase()}
                </div>
                <span className="top-profile-name">{user?.name || 'Pengguna'}</span>
                <ChevronDown size={15} />
              </button>

              {profileMenuOpen && (
                <div className="profile-dropdown">
                  <div className="profile-dropdown-head">
                    <b>{user?.name || 'Pengguna'}</b>
                    <small>{user?.email}</small>
                    <span className={`role-pill ${isStaff ? 'staff' : ''}`}>
                      {isStaff ? 'Petugas' : 'Pelanggan'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="profile-dropdown-action"
                    disabled={logoutBusy}
                    onClick={handleLogout}
                  >
                    <LogOut size={16} />
                    <span>{logoutBusy ? 'Sedang keluar...' : 'Keluar dari Akun'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <div className="page-content">
          {error && !modal && (
            <div className="inline-error">
              <AlertCircle size={17} />
              <span>{error}</span>
              <button onClick={() => setError('')} aria-label="Tutup pesan error">
                <X size={15} />
              </button>
            </div>
          )}

          {page === 'dashboard' && isStaff && (
            <Dashboard
              user={user}
              dashboard={dashboard}
              rentals={rentals}
              items={items}
              changePage={changePage}
              openCreate={openCreate}
              onInspect={setDetailRental}
            />
          )}

          {page === 'items' && (
            <ItemsPage
              items={items}
              categories={categories}
              search={search}
              setSearch={setSearch}
              categoryFilter={itemCategoryFilter}
              setCategoryFilter={setItemCategoryFilter}
              conditionFilter={itemConditionFilter}
              setConditionFilter={setItemConditionFilter}
              rentalCart={rentalCart}
              addToCart={addToCart}
              updateCartQty={updateCartQty}
              removeFromCart={removeFromCart}
              clearCart={() => setRentalCart([])}
              openCreate={openCreate}
              openEdit={openEdit}
              remove={askRemove}
              isStaff={isStaff}
            />
          )}

          {page === 'categories' && isStaff && (
            <CategoriesPage
              categories={categories}
              search={search}
              setSearch={setSearch}
              openCreate={openCreate}
              openEdit={openEdit}
              remove={askRemove}
              onSelectCategory={(catId) => changePage('items', { categoryId: catId })}
            />
          )}

          {page === 'rentals' && (
            <RentalsPage
              rentals={rentals}
              search={search}
              setSearch={setSearch}
              statusFilter={rentalStatusFilter}
              setStatusFilter={setRentalStatusFilter}
              openCreate={openCreate}
              openEdit={openEdit}
              onInspect={setDetailRental}
              remove={askRemove}
              isStaff={isStaff}
            />
          )}

          {page === 'customers' && isStaff && (
            <CustomersPage
              customers={customers}
              currentUserId={user.id}
              search={search}
              setSearch={setSearch}
              roleFilter={customerRoleFilter}
              setRoleFilter={setCustomerRoleFilter}
              openCreate={openCreate}
              openEdit={openEdit}
              remove={askRemove}
            />
          )}
        </div>

        <footer className="footer">
          <span>© 2026 SewaSpace. Sistem Manajemen Penyewaan & Inventaris.</span>
          <span>
            Operasional lebih rapi & terpantau <span className="footer-heart">✦</span>
          </span>
        </footer>
      </main>

      {modal && (
        <FormModal
          modal={modal}
          form={form}
          setForm={setForm}
          categories={categories}
          items={items}
          customers={customers}
          user={user}
          isStaff={isStaff}
          busy={busy}
          error={error}
          close={() => {
            setModal(null);
            setError('');
          }}
          save={save}
        />
      )}

      {detailRental && (
        <RentalDetailModal
          rental={detailRental}
          isStaff={isStaff}
          statusBusy={statusBusy}
          onClose={() => setDetailRental(null)}
          onStatusChange={handleStatusChange}
          onEdit={() => {
            const target = detailRental;
            setDetailRental(null);
            openEdit('rental', target);
          }}
          onCancelRental={() => askRemove('rental', detailRental)}
        />
      )}

      {confirmState && (
        <ConfirmModal
          state={confirmState}
          onClose={() => setConfirmState(null)}
          onSuccess={() => setConfirmState(null)}
          onError={(msg) => notify(msg, 'error')}
        />
      )}

      {helpOpen && <HelpModal isStaff={isStaff} onClose={() => setHelpOpen(false)} />}

      {toast && (
        <div className={`toast toast-${toast.type}`}>
          <span className="toast-icon">
            {toast.type === 'error' ? <AlertCircle size={17} /> : <Check size={17} />}
          </span>
          <span>{toast.message}</span>
          <button onClick={() => setToast(null)} aria-label="Tutup notifikasi">
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}

function PageHeading({ eyebrow, title, description, action, actionLabel = 'Tambah data' }) {
  return (
    <div className="page-heading">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action && (
        <button className="primary-button" onClick={action}>
          <Plus size={17} />
          {actionLabel}
        </button>
      )}
    </div>
  );
}

function StatCard({ label, value, change, icon: Icon, tone = 'purple', caption }) {
  return (
    <div className="stat-card">
      <div className="stat-top">
        <span>{label}</span>
        <div className={`stat-icon ${tone}`}>
          <Icon size={19} />
        </div>
      </div>
      <div className="stat-value">{value ?? '—'}</div>
      <div className="stat-foot">
        <span className="stat-trend">
          <TrendingUp size={13} />
          {change}
        </span>
        <span>{caption}</span>
      </div>
    </div>
  );
}

function Dashboard({ user, dashboard, rentals, items, changePage, openCreate, onInspect }) {
  const latest = rentals.slice(0, 5);
  return (
    <>
      <div className="welcome-banner">
        <div className="welcome-copy">
          <div className="welcome-tag">
            <Sparkles size={13} /> WORKSPACE OVERVIEW
          </div>
          <h1>Halo, {user?.name || 'Pengguna'}!</h1>
          <p>
            Pantau stok inventaris, pengajuan penyewaan baru, dan total pendapatan dari satu dashboard.
          </p>
          <div className="welcome-actions">
            <button onClick={() => openCreate('rental')} className="welcome-primary">
              <Plus size={16} /> Buat transaksi
            </button>
            <button onClick={() => changePage('items')} className="welcome-secondary">
              Lihat inventaris <ArrowRight size={15} />
            </button>
          </div>
        </div>
        <div className="welcome-art">
          <div className="art-orbit orbit-one" />
          <div className="art-orbit orbit-two" />
          <div className="art-box">
            <Package size={54} strokeWidth={1.3} />
          </div>
          <div className="float-card float-card-top">
            <span className="float-dot" /> Stok siap disewa
          </div>
          <div className="float-card float-card-bottom">
            <Banknote size={15} /> {money(dashboard?.total_revenue ?? 0)}
          </div>
        </div>
      </div>

      <div className="section-title-row">
        <div>
          <h2>Ringkasan operasional</h2>
          <p>Statistik terbaru inventaris dan transaksi penyewaan Anda.</p>
        </div>
        <span className="live-badge">
          <span /> Data real-time
        </span>
      </div>

      <div className="stats-grid">
        <StatCard
          label="Total kategori"
          value={dashboard?.total_categories ?? '—'}
          change="Aktif"
          caption="kelompok barang"
          icon={Tags}
          tone="purple"
        />
        <StatCard
          label="Total barang"
          value={dashboard?.total_items ?? '—'}
          change={`${dashboard?.low_stock_items ?? 0} menipis`}
          caption="jenis perlengkapan"
          icon={Package}
          tone="blue"
        />
        <StatCard
          label="Stok tersedia"
          value={dashboard?.total_stock ?? '—'}
          change="Siap pakai"
          caption="unit inventaris"
          icon={Boxes}
          tone="green"
        />
        <StatCard
          label="Transaksi rental"
          value={dashboard?.total_rentals ?? '—'}
          change={`${dashboard?.active_rentals ?? 0} berjalan`}
          caption="total pengajuan"
          icon={CalendarCheck}
          tone="orange"
        />
      </div>

      <div className="dashboard-columns">
        <section className="panel recent-panel">
          <div className="panel-heading">
            <div>
              <h3>Transaksi terbaru</h3>
              <p>Klik ikon mata untuk melihat detail barang dan mengubah status.</p>
            </div>
            <button className="text-link" onClick={() => changePage('rentals')}>
              Lihat semua <ArrowRight size={15} />
            </button>
          </div>

          {latest.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title="Belum ada transaksi"
              text="Transaksi rental yang dibuat akan muncul di sini."
            />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Pelanggan</th>
                    <th>Tanggal sewa</th>
                    <th>Total</th>
                    <th>Status</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {latest.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <div className="person-cell">
                          <div className="mini-avatar">
                            {(r.user?.name || 'P').slice(0, 1).toUpperCase()}
                          </div>
                          <div>
                            <b>{r.user?.name || 'Pelanggan'}</b>
                            <small>
                              RNT-{String(r.id).padStart(4, '0')} · {r.rental_details?.length || 0}{' '}
                              jenis barang
                            </small>
                          </div>
                        </div>
                      </td>
                      <td>{formatDate(r.rental_date)}</td>
                      <td className="price-cell">{money(calcRentalTotal(r))}</td>
                      <td>
                        <StatusBadge status={r.status} />
                      </td>
                      <td>
                        <button
                          className="row-action"
                          title="Lihat detail transaksi"
                          onClick={() => onInspect(r)}
                        >
                          <Eye size={15} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="panel-bottom">
            <span>
              <Clock3 size={14} /> {dashboard?.pending_rentals ?? 0} transaksi menunggu persetujuan
            </span>
            <button onClick={() => changePage('rentals')}>Kelola transaksi</button>
          </div>
        </section>

        <section className="panel inventory-panel">
          <div className="panel-heading">
            <div>
              <h3>Inventaris teratas</h3>
              <p>Stok perlengkapan yang terdata di sistem.</p>
            </div>
            <button className="dots-button" onClick={() => changePage('items')} title="Buka inventaris">
              <MoreHorizontal size={18} />
            </button>
          </div>

          {items.slice(0, 5).length === 0 ? (
            <EmptyState
              icon={Package}
              title="Inventaris masih kosong"
              text="Tambahkan barang untuk mulai mengelola stok."
            />
          ) : (
            <div className="inventory-list">
              {items.slice(0, 5).map((item, i) => (
                <div className="inventory-row" key={item.id}>
                  <div className={`product-icon product-${i % 4}`}>
                    <Package size={18} />
                  </div>
                  <div className="product-copy">
                    <b>{item.name}</b>
                    <small>
                      {item.category?.name || 'Tanpa kategori'} · {item.code}
                    </small>
                  </div>
                  <div className="product-stock">
                    <b>{item.stock}</b>
                    <small>unit</small>
                  </div>
                </div>
              ))}
            </div>
          )}

          <button className="inventory-footer" onClick={() => changePage('items')}>
            Buka semua inventaris <ArrowRight size={15} />
          </button>
        </section>
      </div>

      <div className="quick-actions">
        <div>
          <div className="quick-icon purple">
            <Plus size={19} />
          </div>
          <div>
            <b>Tambah inventaris</b>
            <p>Catat barang perlengkapan baru beserta harga sewa harian.</p>
          </div>
          <button onClick={() => openCreate('item')} aria-label="Tambah inventaris">
            <ArrowUpRight size={17} />
          </button>
        </div>

        <div>
          <div className="quick-icon orange">
            <CalendarCheck size={19} />
          </div>
          <div>
            <b>Buat penyewaan</b>
            <p>Catat transaksi penyewaan baru untuk pelanggan.</p>
          </div>
          <button onClick={() => openCreate('rental')} aria-label="Buat penyewaan">
            <ArrowUpRight size={17} />
          </button>
        </div>

        <div>
          <div className="quick-icon blue">
            <Tags size={19} />
          </div>
          <div>
            <b>Atur kategori</b>
            <p>Kelompokkan perlengkapan agar lebih mudah dicari.</p>
          </div>
          <button onClick={() => changePage('categories')} aria-label="Atur kategori">
            <ArrowUpRight size={17} />
          </button>
        </div>
      </div>
    </>
  );
}

function SearchBar({ value, onChange, placeholder = 'Cari data...' }) {
  return (
    <div className="search-box">
      <Search size={16} />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      {value && (
        <button type="button" onClick={() => onChange('')} aria-label="Hapus pencarian">
          <X size={14} />
        </button>
      )}
    </div>
  );
}

function TableToolbar({ search, setSearch, onReset, children, placeholder }) {
  return (
    <div className="table-toolbar">
      <SearchBar value={search} onChange={setSearch} placeholder={placeholder} />
      <div className="toolbar-actions">
        {children}
        <button
          type="button"
          className="filter-button"
          onClick={() => {
            setSearch('');
            if (onReset) onReset();
          }}
        >
          <SlidersHorizontal size={15} /> Reset
        </button>
      </div>
    </div>
  );
}

function ItemsPage({
  items,
  categories,
  search,
  setSearch,
  categoryFilter,
  setCategoryFilter,
  conditionFilter,
  setConditionFilter,
  rentalCart = [],
  addToCart,
  updateCartQty,
  removeFromCart,
  clearCart,
  openCreate,
  openEdit,
  remove,
  isStaff = true,
}) {
  const filtered = items.filter((i) => {
    const matchText = `${i.name} ${i.code} ${i.description || ''} ${i.category?.name || ''} ${i.condition}`
      .toLowerCase()
      .includes(search.toLowerCase());
    const matchCategory =
      categoryFilter === 'semua' || String(i.category_id) === String(categoryFilter);
    const matchCondition =
      conditionFilter === 'semua' || i.condition === conditionFilter;
    return matchText && matchCategory && matchCondition;
  });

  return (
    <>
      <PageHeading
        eyebrow={isStaff ? 'MANAJEMEN INVENTARIS' : 'KATALOG PERLENGKAPAN'}
        title={isStaff ? 'Inventaris barang' : 'Katalog inventaris'}
        description={
          isStaff
            ? 'Kelola seluruh perlengkapan, stok tersedia, harga sewa, dan kondisi barang.'
            : 'Pilih perlengkapan acara yang tersedia lalu klik Sewa untuk mengajukan peminjaman.'
        }
        action={isStaff ? () => openCreate('item') : () => openCreate('rental')}
        actionLabel={isStaff ? 'Tambah barang' : 'Ajukan penyewaan'}
      />

      <div className="stats-strip">
        <div>
          <span>Total jenis barang</span>
          <b>{items.length}</b>
        </div>
        <div>
          <span>Total unit stok</span>
          <b>{items.reduce((total, item) => total + Number(item.stock), 0)}</b>
        </div>
        <div>
          <span>Stok menipis (≤ 2)</span>
          <b className="warning-number">
            {items.filter((item) => Number(item.stock) <= 2).length}
          </b>
        </div>
        <div>
          <span>Kondisi baik</span>
          <b className="success-number">
            {items.filter((item) => item.condition === 'baik').length}
          </b>
        </div>
      </div>

      {!isStaff && rentalCart.length > 0 && (
        <div className="cart-banner">
          <div className="cart-banner-top">
            <div>
              <b>Daftar barang sewa dipilih ({rentalCart.length} jenis)</b>
              <small>
                Total {rentalCart.reduce((sum, entry) => sum + Number(entry.quantity), 0)} unit siap
                diajukan. Anda masih bisa menambah barang lain di bawah.
              </small>
            </div>
            <div className="cart-banner-actions">
              <button type="button" className="secondary-button" onClick={clearCart}>
                Kosongkan
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={() => openCreate('rental', { details: rentalCart })}
              >
                <CalendarCheck size={16} /> Ajukan Sewa ({rentalCart.length})
              </button>
            </div>
          </div>

          <div className="cart-chips">
            {rentalCart.map((entry) => {
              const item = items.find((i) => String(i.id) === String(entry.item_id));
              if (!item) return null;
              return (
                <div className="cart-chip" key={entry.item_id}>
                  <b>{item.name}</b>
                  <div className="cart-chip-qty">
                    <button
                      type="button"
                      aria-label={`Kurangi ${item.name}`}
                      onClick={() => updateCartQty(entry.item_id, -1)}
                    >
                      −
                    </button>
                    <span>{entry.quantity}</span>
                    <button
                      type="button"
                      aria-label={`Tambah ${item.name}`}
                      disabled={entry.quantity >= Number(item.stock)}
                      onClick={() => updateCartQty(entry.item_id, 1)}
                    >
                      +
                    </button>
                  </div>
                  <button
                    type="button"
                    className="cart-chip-remove"
                    title="Hapus dari daftar"
                    onClick={() => removeFromCart(entry.item_id)}
                  >
                    <X size={14} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <section className="panel data-panel">
        <div className="panel-heading">
          <div>
            <h3>Daftar inventaris</h3>
            <p>
              Menampilkan {filtered.length} dari {items.length} barang terdaftar.
            </p>
          </div>
          <span className="count-pill">{filtered.length} barang</span>
        </div>

        <TableToolbar
          search={search}
          setSearch={setSearch}
          onReset={() => {
            setCategoryFilter('semua');
            setConditionFilter('semua');
          }}
          placeholder="Cari nama, kode, kategori..."
        >
          <select
            className="status-select"
            aria-label="Filter kategori"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="semua">Semua kategori</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            className="status-select"
            aria-label="Filter kondisi"
            value={conditionFilter}
            onChange={(e) => setConditionFilter(e.target.value)}
          >
            <option value="semua">Semua kondisi</option>
            <option value="baik">Baik</option>
            <option value="perlu perawatan">Perlu perawatan</option>
            <option value="rusak">Rusak</option>
          </select>
        </TableToolbar>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Nama barang</th>
                <th>Kategori</th>
                <th>Kode</th>
                <th>Stok</th>
                <th>Harga / hari</th>
                <th>Kondisi</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item, i) => {
                const canRent = Number(item.stock) > 0 && item.condition !== 'rusak';
                const stockClass =
                  Number(item.stock) === 0 ? 'empty' : Number(item.stock) <= 2 ? 'low' : '';

                return (
                  <tr key={item.id}>
                    <td>
                      <div className="product-cell">
                        <div className={`product-icon product-${i % 4}`}>
                          <Package size={18} />
                        </div>
                        <div>
                          <b>{item.name}</b>
                          <small>{item.description || 'Tidak ada deskripsi'}</small>
                        </div>
                      </div>
                    </td>
                    <td>{item.category?.name || '—'}</td>
                    <td>
                      <span className="code-pill">{item.code}</span>
                    </td>
                    <td>
                      <span className={`stock-pill ${stockClass}`}>
                        {item.stock} unit
                      </span>
                    </td>
                    <td className="price-cell">{money(item.rental_price)}</td>
                    <td>
                      <ConditionBadge value={item.condition} />
                    </td>
                    <td>
                      {isStaff ? (
                        <RowActions
                          onEdit={() => openEdit('item', item)}
                          onDelete={() => remove('item', item)}
                        />
                      ) : (
                        <div className="row-actions">
                          <button
                            type="button"
                            className="rent-pill-btn"
                            disabled={!canRent}
                            onClick={() => addToCart(item)}
                            title="Tambahkan ke daftar sewa"
                          >
                            <Plus size={14} /> {canRent ? 'Tambah' : 'Habis'}
                          </button>
                          <button
                            type="button"
                            className="rent-pill-btn"
                            disabled={!canRent}
                            onClick={() => openCreate('rental', { item_id: item.id })}
                            title="Ajukan sewa langsung"
                          >
                            Sewa
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {filtered.length === 0 && (
            <EmptyState
              icon={Package}
              title="Barang tidak ditemukan"
              text="Coba ubah filter atau kata kunci pencarian lain."
            />
          )}
        </div>

        <div className="table-foot">
          <span>Data inventaris perlengkapan</span>
          <span>{filtered.length} barang ditampilkan</span>
        </div>
      </section>
    </>
  );
}

function CategoriesPage({
  categories,
  search,
  setSearch,
  openCreate,
  openEdit,
  remove,
  onSelectCategory,
}) {
  const filtered = categories.filter((c) =>
    `${c.name} ${c.description || ''}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <>
      <PageHeading
        eyebrow="PENGELOMPOKAN INVENTARIS"
        title="Kategori barang"
        description="Atur kategori agar perlengkapan acara lebih mudah dicari dan dikelompokkan."
        action={() => openCreate('category')}
        actionLabel="Tambah kategori"
      />

      <div className="category-grid">
        {filtered.map((c, i) => (
          <div className="category-card" key={c.id}>
            <div className={`category-illustration category-tone-${i % 4}`}>
              <Tags size={28} />
              <span>{String(i + 1).padStart(2, '0')}</span>
            </div>
            <div className="category-card-body">
              <div className="category-card-top">
                <h3>{c.name}</h3>
                <button
                  className="dots-button"
                  title="Ubah kategori"
                  onClick={() => openEdit('category', c)}
                >
                  <Pencil size={15} />
                </button>
              </div>
              <p>{c.description || 'Belum ada deskripsi kategori.'}</p>
              <div className="category-card-foot">
                <button
                  type="button"
                  className="category-link-count"
                  onClick={() => onSelectCategory(c.id)}
                  title="Lihat barang di kategori ini"
                >
                  <Package size={15} />
                  {c.items_count ?? 0} jenis barang
                </button>
                <div>
                  <button title="Ubah" onClick={() => openEdit('category', c)}>
                    <Pencil size={14} />
                  </button>
                  <button title="Hapus" onClick={() => remove('category', c)}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </div>
          </div>
        ))}

        <button className="add-category-card" onClick={() => openCreate('category')}>
          <div>
            <Plus size={22} />
          </div>
          <b>Buat kategori baru</b>
          <span>Kelompokkan barang dengan lebih rapi</span>
        </button>
      </div>

      {filtered.length === 0 && (
        <EmptyState
          icon={Tags}
          title="Kategori tidak ditemukan"
          text="Tambahkan kategori baru atau bersihkan kata kunci pencarian."
        />
      )}

      <section className="panel category-table-panel">
        <div className="panel-heading">
          <div>
            <h3>Semua kategori</h3>
            <p>Daftar kategori dan jumlah barang di dalamnya.</p>
          </div>
          <div className="compact-search">
            <SearchBar value={search} onChange={setSearch} placeholder="Cari kategori..." />
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Nama kategori</th>
                <th>Deskripsi</th>
                <th>Jumlah barang</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.id}>
                  <td>
                    <div className="category-name-cell">
                      <span>
                        <Tags size={16} />
                      </span>
                      <b>{c.name}</b>
                    </div>
                  </td>
                  <td>{c.description || '—'}</td>
                  <td>
                    <button
                      type="button"
                      className="count-pill"
                      style={{ border: 0 }}
                      onClick={() => onSelectCategory(c.id)}
                    >
                      {c.items_count ?? 0} barang
                    </button>
                  </td>
                  <td>
                    <RowActions
                      onEdit={() => openEdit('category', c)}
                      onDelete={() => remove('category', c)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function RentalsPage({
  rentals,
  search,
  setSearch,
  statusFilter,
  setStatusFilter,
  openCreate,
  openEdit,
  onInspect,
  remove,
  isStaff = true,
}) {
  const filtered = rentals.filter((r) =>
    `${r.user?.name || ''} ${r.user?.email || ''} ${r.status} ${r.notes || ''} RNT-${String(r.id).padStart(4, '0')}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );
  const statuses = ['semua', ...RENTAL_STATUSES];
  const shown = filtered.filter((r) => statusFilter === 'semua' || r.status === statusFilter);

  return (
    <>
      <PageHeading
        eyebrow="TRANSAKSI & PEMINJAMAN"
        title={isStaff ? 'Transaksi rental' : 'Penyewaan saya'}
        description={
          isStaff
            ? 'Pantau pengajuan masuk, perbarui status peminjaman, dan kelola pengembalian.'
            : 'Ajukan penyewaan baru dan pantau status peminjaman perlengkapan Anda.'
        }
        action={() => openCreate('rental')}
        actionLabel={isStaff ? 'Buat transaksi' : 'Ajukan penyewaan'}
      />

      <div className="rental-summary">
        <div>
          <span className="summary-icon orange">
            <Clock3 size={19} />
          </span>
          <div>
            <small>Menunggu</small>
            <b>{rentals.filter((r) => r.status === 'menunggu').length}</b>
          </div>
        </div>
        <div>
          <span className="summary-icon blue">
            <Package size={19} />
          </span>
          <div>
            <small>Disetujui / Dipinjam</small>
            <b>
              {rentals.filter((r) => r.status === 'dipinjam' || r.status === 'disetujui').length}
            </b>
          </div>
        </div>
        <div>
          <span className="summary-icon green">
            <CircleCheck size={19} />
          </span>
          <div>
            <small>Selesai</small>
            <b>{rentals.filter((r) => r.status === 'selesai').length}</b>
          </div>
        </div>
        <div>
          <span className="summary-icon purple">
            <ClipboardList size={19} />
          </span>
          <div>
            <small>Total transaksi</small>
            <b>{rentals.length}</b>
          </div>
        </div>
      </div>

      <section className="panel data-panel">
        <div className="panel-heading">
          <div>
            <h3>{isStaff ? 'Semua transaksi' : 'Riwayat pengajuan'}</h3>
            <p>
              {isStaff
                ? 'Klik ikon mata untuk detail lengkap atau mengubah status dengan cepat.'
                : 'Klik ikon mata untuk melihat rincian biaya dan daftar barang.'}
            </p>
          </div>
          <span className="count-pill">{shown.length} transaksi</span>
        </div>

        <TableToolbar
          search={search}
          setSearch={setSearch}
          onReset={() => setStatusFilter('semua')}
          placeholder="Cari kode RNT, nama pelanggan, catatan..."
        >
          <select
            className="status-select"
            aria-label="Filter status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            {statuses.map((s) => (
              <option key={s} value={s}>
                {s === 'semua' ? 'Semua status' : s[0].toUpperCase() + s.slice(1)}
              </option>
            ))}
          </select>
        </TableToolbar>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID / Pelanggan</th>
                <th>Periode sewa</th>
                <th>Barang</th>
                <th>Total biaya</th>
                <th>Status</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const days = calcDays(
                  String(r.rental_date).slice(0, 10),
                  String(r.return_date).slice(0, 10)
                );
                return (
                  <tr key={r.id}>
                    <td>
                      <div className="person-cell">
                        <div className="mini-avatar">
                          {(r.user?.name || 'P').slice(0, 1).toUpperCase()}
                        </div>
                        <div>
                          <b>RNT-{String(r.id).padStart(4, '0')}</b>
                          <small>{r.user?.name || 'Pelanggan'}</small>
                        </div>
                      </div>
                    </td>
                    <td>
                      <b>{formatDate(r.rental_date)}</b>
                      <div style={{ fontSize: '12px', color: 'var(--muted)' }}>
                        s/d {formatDate(r.return_date)} ({days} hari)
                      </div>
                    </td>
                    <td>
                      <span className="count-pill">
                        {r.rental_details?.length || 0} jenis barang
                      </span>
                      {(r.rental_details || []).length > 0 && (
                        <div className="item-summary-list">
                          {r.rental_details
                            .map((d) => `${d.item?.name || 'Barang'} ×${d.quantity}`)
                            .join(', ')}
                        </div>
                      )}
                    </td>
                    <td className="price-cell">{money(calcRentalTotal(r))}</td>
                    <td>
                      <StatusBadge status={r.status} />
                    </td>
                    <td>
                      <div className="row-actions">
                        <button
                          title="Lihat detail"
                          aria-label="Lihat detail transaksi"
                          onClick={() => onInspect(r)}
                        >
                          <Eye size={15} />
                        </button>
                        {isStaff && (
                          <>
                            <button
                              title="Ubah data"
                              aria-label="Ubah transaksi"
                              onClick={() => openEdit('rental', r)}
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              title="Hapus data"
                              aria-label="Hapus transaksi"
                              className="delete-action"
                              onClick={() => remove('rental', r)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </>
                        )}
                        {!isStaff && r.status === 'menunggu' && (
                          <button
                            title="Batalkan pengajuan"
                            aria-label="Batalkan pengajuan"
                            className="delete-action"
                            onClick={() => remove('rental', r)}
                          >
                            <X size={15} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {shown.length === 0 && (
            <EmptyState
              icon={CalendarDays}
              title="Transaksi tidak ditemukan"
              text="Ubah filter pencarian atau buat transaksi rental baru."
            />
          )}
        </div>

        <div className="table-foot">
          <span>Data transaksi rental</span>
          <span>{shown.length} data ditampilkan</span>
        </div>
      </section>
    </>
  );
}

function CustomersPage({
  customers,
  currentUserId,
  search,
  setSearch,
  roleFilter,
  setRoleFilter,
  openCreate,
  openEdit,
  remove,
}) {
  const filtered = customers.filter((c) => {
    const matchText = `${c.name} ${c.email} ${c.role}`
      .toLowerCase()
      .includes(search.toLowerCase());
    const matchRole = roleFilter === 'semua' || c.role === roleFilter;
    return matchText && matchRole;
  });

  return (
    <>
      <PageHeading
        eyebrow="DATA PENGGUNA"
        title="Pelanggan & akun"
        description="Kelola akun pelanggan maupun petugas yang memiliki akses ke sistem."
        action={() => openCreate('customer')}
        actionLabel="Tambah akun"
      />

      <div className="stats-strip">
        <div>
          <span>Total akun</span>
          <b>{customers.length}</b>
        </div>
        <div>
          <span>Pelanggan</span>
          <b>{customers.filter((c) => c.role === 'pelanggan').length}</b>
        </div>
        <div>
          <span>Petugas</span>
          <b>{customers.filter((c) => c.role === 'petugas').length}</b>
        </div>
        <div>
          <span>Status sistem</span>
          <b className="success-number">Aktif</b>
        </div>
      </div>

      <section className="panel data-panel">
        <div className="panel-heading">
          <div>
            <h3>Daftar akun terdaftar</h3>
            <p>Informasi akun pengguna beserta riwayat jumlah transaksi.</p>
          </div>
          <span className="count-pill">{filtered.length} akun</span>
        </div>

        <TableToolbar
          search={search}
          setSearch={setSearch}
          onReset={() => setRoleFilter('semua')}
          placeholder="Cari nama, email, atau role..."
        >
          <select
            className="status-select"
            aria-label="Filter role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
          >
            <option value="semua">Semua role</option>
            <option value="pelanggan">Pelanggan</option>
            <option value="petugas">Petugas</option>
          </select>
        </TableToolbar>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Nama pengguna</th>
                <th>Email</th>
                <th>Role</th>
                <th>Transaksi</th>
                <th>Bergabung</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.id}>
                  <td>
                    <div className="person-cell">
                      <div className="mini-avatar">{c.name.slice(0, 1).toUpperCase()}</div>
                      <div>
                        <b>
                          {c.name} {c.id === currentUserId && '(Anda)'}
                        </b>
                        <small>ID pengguna #{c.id}</small>
                      </div>
                    </div>
                  </td>
                  <td>{c.email}</td>
                  <td>
                    <span className={`role-pill ${c.role === 'petugas' ? 'staff' : ''}`}>
                      {c.role}
                    </span>
                  </td>
                  <td>
                    <span className="count-pill">{c.rentals_count ?? 0} transaksi</span>
                  </td>
                  <td>{formatDate(c.created_at)}</td>
                  <td>
                    <div className="row-actions">
                      <button
                        title="Ubah akun"
                        aria-label="Ubah akun"
                        onClick={() => openEdit('customer', c)}
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        title={
                          c.id === currentUserId
                            ? 'Tidak dapat menghapus akun sendiri'
                            : 'Hapus akun'
                        }
                        aria-label="Hapus akun"
                        className="delete-action"
                        disabled={c.id === currentUserId}
                        onClick={() => remove('customer', c)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {filtered.length === 0 && (
            <EmptyState
              icon={Users}
              title="Akun tidak ditemukan"
              text="Coba kata kunci pencarian atau filter role lain."
            />
          )}
        </div>

        <div className="table-foot">
          <span>Manajemen akun pengguna</span>
          <span>{filtered.length} akun ditampilkan</span>
        </div>
      </section>
    </>
  );
}

function RowActions({ onEdit, onDelete }) {
  return (
    <div className="row-actions">
      <button title="Ubah data" aria-label="Ubah data" onClick={onEdit}>
        <Pencil size={15} />
      </button>
      <button title="Hapus data" aria-label="Hapus data" className="delete-action" onClick={onDelete}>
        <Trash2 size={15} />
      </button>
    </div>
  );
}

function StatusBadge({ status }) {
  const map = {
    menunggu: ['pending', 'Menunggu'],
    disetujui: ['approved', 'Disetujui'],
    dipinjam: ['borrowed', 'Dipinjam'],
    selesai: ['done', 'Selesai'],
    ditolak: ['rejected', 'Ditolak'],
  };
  const [cl, label] = map[status] || ['pending', status || '—'];
  return (
    <span className={`status-badge ${cl}`}>
      <i />
      {label}
    </span>
  );
}

function ConditionBadge({ value }) {
  const map = {
    baik: ['condition-good', 'Baik'],
    'perlu perawatan': ['condition-care', 'Perlu perawatan'],
    rusak: ['condition-bad', 'Rusak'],
  };
  const [cl, label] = map[value] || ['condition-good', value];
  return <span className={`condition-badge ${cl}`}>{label}</span>;
}

function EmptyState({ icon: Icon, title, text }) {
  return (
    <div className="empty-state">
      <div>
        <Icon size={24} />
      </div>
      <b>{title}</b>
      <p>{text}</p>
    </div>
  );
}

function FormModal({
  modal,
  form,
  setForm,
  categories,
  items,
  customers,
  user,
  isStaff,
  busy,
  error,
  close,
  save,
}) {
  const { type, mode } = modal;
  const labelMap = {
    category: 'kategori',
    item: 'barang',
    customer: 'akun pengguna',
    rental: isStaff ? 'transaksi rental' : 'pengajuan penyewaan',
  };

  const set = (key, value) => setForm((old) => ({ ...old, [key]: value }));

  const rentalDays = calcDays(form.rental_date, form.return_date);
  const estimatedTotal = (form.details || []).reduce((sum, detail) => {
    const matched = items.find((i) => String(i.id) === String(detail.item_id));
    if (!matched) return sum;
    return sum + Number(matched.rental_price || 0) * Number(detail.quantity || 0) * rentalDays;
  }, 0);

  const selectedIds = (form.details || []).map((d) => String(d.item_id)).filter(Boolean);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section className="modal-card">
        <div className="modal-heading">
          <div>
            <div className="eyebrow">{mode === 'edit' ? 'PERBARUI DATA' : 'FORMULIR DATA BARU'}</div>
            <h2>
              {mode === 'edit' ? 'Ubah' : 'Tambah'} {labelMap[type]}
            </h2>
            <p>
              {type === 'category'
                ? 'Lengkapi informasi kategori barang.'
                : type === 'item'
                  ? 'Masukkan informasi inventaris perlengkapan dengan benar.'
                  : type === 'customer'
                    ? 'Atur informasi akun pengguna dan perannya.'
                    : 'Isi jadwal sewa dan daftar perlengkapan yang dibutuhkan.'}
            </p>
          </div>
          <button type="button" className="modal-close" onClick={close} aria-label="Tutup modal">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={save}>
          <div className="modal-body">
            {error && (
              <div className="form-error">
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
            )}

            {type === 'category' && (
              <>
                <Field label="Nama kategori" required>
                  <input
                    autoFocus
                    value={form.name || ''}
                    onChange={(e) => set('name', e.target.value)}
                    placeholder="Contoh: Kamera & Lensa"
                    maxLength="100"
                    required
                  />
                </Field>
                <Field label="Deskripsi">
                  <textarea
                    rows="4"
                    value={form.description || ''}
                    onChange={(e) => set('description', e.target.value)}
                    placeholder="Jelaskan perlengkapan yang termasuk dalam kategori ini..."
                  />
                </Field>
              </>
            )}

            {type === 'item' && (
              <>
                <div className="form-grid">
                  <Field label="Nama barang" required>
                    <input
                      autoFocus
                      value={form.name || ''}
                      onChange={(e) => set('name', e.target.value)}
                      placeholder="Contoh: Proyektor Epson"
                      required
                    />
                  </Field>
                  <Field label="Kode barang" required>
                    <input
                      value={form.code || ''}
                      onChange={(e) => set('code', e.target.value)}
                      placeholder="PRJ-001"
                      required
                    />
                  </Field>
                </div>

                <Field label="Kategori" required>
                  <select
                    value={form.category_id || ''}
                    onChange={(e) => set('category_id', e.target.value)}
                    required
                  >
                    <option value="">Pilih kategori barang</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  {categories.length === 0 && (
                    <small className="field-hint">Tambahkan kategori terlebih dahulu.</small>
                  )}
                </Field>

                <div className="form-grid">
                  <Field label="Jumlah stok" required>
                    <input
                      type="number"
                      min="0"
                      value={form.stock ?? 0}
                      onChange={(e) => set('stock', e.target.value)}
                      required
                    />
                  </Field>
                  <Field label="Harga sewa / hari (Rp)" required>
                    <input
                      type="number"
                      min="0"
                      value={form.rental_price || ''}
                      onChange={(e) => set('rental_price', e.target.value)}
                      placeholder="150000"
                      required
                    />
                  </Field>
                </div>

                <Field label="Kondisi barang" required>
                  <select
                    value={form.condition || 'baik'}
                    onChange={(e) => set('condition', e.target.value)}
                  >
                    <option value="baik">Baik</option>
                    <option value="perlu perawatan">Perlu perawatan</option>
                    <option value="rusak">Rusak</option>
                  </select>
                </Field>

                <Field label="Deskripsi">
                  <textarea
                    rows="3"
                    value={form.description || ''}
                    onChange={(e) => set('description', e.target.value)}
                    placeholder="Spesifikasi atau kelengkapan barang..."
                  />
                </Field>
              </>
            )}

            {type === 'customer' && (
              <>
                <div className="form-grid">
                  <Field label="Nama lengkap" required>
                    <input
                      autoFocus
                      value={form.name || ''}
                      onChange={(e) => set('name', e.target.value)}
                      placeholder="Nama pengguna"
                      required
                    />
                  </Field>
                  <Field label="Role akun" required>
                    <select
                      value={form.role || 'pelanggan'}
                      onChange={(e) => set('role', e.target.value)}
                    >
                      <option value="pelanggan">Pelanggan</option>
                      <option value="petugas">Petugas</option>
                    </select>
                  </Field>
                </div>

                <Field label="Email" required>
                  <input
                    type="email"
                    value={form.email || ''}
                    onChange={(e) => set('email', e.target.value)}
                    placeholder="pengguna@email.com"
                    required
                  />
                </Field>

                <Field
                  label={mode === 'edit' ? 'Password baru (opsional)' : 'Password'}
                  required={mode === 'create'}
                >
                  <input
                    type="password"
                    minLength="8"
                    value={form.password || ''}
                    onChange={(e) => set('password', e.target.value)}
                    placeholder={
                      mode === 'edit'
                        ? 'Kosongkan jika tidak ingin mengubah password'
                        : 'Minimal 8 karakter'
                    }
                    required={mode === 'create'}
                  />
                </Field>
              </>
            )}

            {type === 'rental' && (
              <>
                {isStaff ? (
                  <Field label="Pelanggan" required>
                    <select
                      value={form.user_id || ''}
                      onChange={(e) => set('user_id', e.target.value)}
                      required
                    >
                      <option value="">Pilih pelanggan</option>
                      {customers
                        .filter((c) => c.role === 'pelanggan')
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} — {c.email}
                          </option>
                        ))}
                    </select>
                  </Field>
                ) : (
                  <div className="customer-chip">
                    <div className="mini-avatar">{(user?.name || 'P').slice(0, 1).toUpperCase()}</div>
                    <div>
                      <b>{user?.name}</b>
                      <small>{user?.email} · Status awal: Menunggu persetujuan</small>
                    </div>
                  </div>
                )}

                <div className="form-grid">
                  <Field label="Tanggal sewa" required>
                    <input
                      type="date"
                      value={form.rental_date || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setForm((old) => ({
                          ...old,
                          rental_date: val,
                          return_date: old.return_date < val ? val : old.return_date,
                        }));
                      }}
                      required
                    />
                  </Field>
                  <Field label="Tanggal kembali" required>
                    <input
                      type="date"
                      min={form.rental_date || today()}
                      value={form.return_date || ''}
                      onChange={(e) => set('return_date', e.target.value)}
                      required
                    />
                  </Field>
                </div>

                <div className="rental-detail-editor">
                  <div className="detail-editor-heading">
                    <b>Barang yang disewa</b>
                    <button
                      type="button"
                      disabled={(form.details || []).length >= items.length}
                      onClick={() =>
                        setForm((old) => ({
                          ...old,
                          details: [...(old.details || []), { item_id: '', quantity: 1 }],
                        }))
                      }
                    >
                      <Plus size={14} /> Tambah barang
                    </button>
                  </div>

                  {(form.details || []).map((detail, index) => {
                    const selectedItem = items.find((i) => String(i.id) === String(detail.item_id));
                    const maxQty =
                      mode === 'create' && selectedItem
                        ? Math.max(1, Number(selectedItem.stock))
                        : 9999;
                    const currentQty = Number(detail.quantity || 0);
                    const rowSubtotal = selectedItem
                      ? Number(selectedItem.rental_price || 0) * currentQty * rentalDays
                      : 0;

                    return (
                      <div className="detail-editor-row" key={index}>
                        <select
                          aria-label="Pilih barang"
                          value={detail.item_id || ''}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            const nextItem = items.find((i) => String(i.id) === String(nextId));
                            setForm((old) => ({
                              ...old,
                              details: (old.details || []).map((d, i) => {
                                if (i !== index) return d;
                                const qty = Number(d.quantity || 1);
                                const clampedQty =
                                  mode === 'create' && nextItem
                                    ? Math.min(Math.max(1, qty), Math.max(1, Number(nextItem.stock)))
                                    : Math.max(1, qty);
                                return { ...d, item_id: nextId, quantity: clampedQty };
                              }),
                            }));
                          }}
                          required
                        >
                          <option value="">Pilih barang inventaris</option>
                          {items.map((item) => {
                            const isPickedElsewhere =
                              selectedIds.includes(String(item.id)) &&
                              String(detail.item_id) !== String(item.id);
                            const unavailableOnCreate =
                              mode === 'create' &&
                              (Number(item.stock) <= 0 || item.condition === 'rusak');

                            return (
                              <option
                                key={item.id}
                                value={item.id}
                                disabled={isPickedElsewhere || unavailableOnCreate}
                              >
                                {item.name} · stok {item.stock} · {money(item.rental_price)}/hari
                                {item.condition === 'rusak' ? ' (Rusak)' : ''}
                              </option>
                            );
                          })}
                        </select>

                        <div className="qty-stepper">
                          <button
                            type="button"
                            aria-label="Kurangi jumlah"
                            disabled={currentQty <= 1}
                            onClick={() =>
                              setForm((old) => ({
                                ...old,
                                details: (old.details || []).map((d, i) =>
                                  i === index
                                    ? { ...d, quantity: Math.max(1, Number(d.quantity || 1) - 1) }
                                    : d
                                ),
                              }))
                            }
                          >
                            −
                          </button>
                          <input
                            aria-label="Jumlah"
                            type="number"
                            min="1"
                            max={
                              mode === 'create' && selectedItem
                                ? Math.max(1, Number(selectedItem.stock))
                                : undefined
                            }
                            value={detail.quantity ?? ''}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setForm((old) => ({
                                ...old,
                                details: (old.details || []).map((d, i) =>
                                  i === index ? { ...d, quantity: raw } : d
                                ),
                              }));
                            }}
                            onBlur={() => {
                              setForm((old) => ({
                                ...old,
                                details: (old.details || []).map((d, i) => {
                                  if (i !== index) return d;
                                  const num = Math.max(1, Math.min(maxQty, Number(d.quantity || 1)));
                                  return { ...d, quantity: num };
                                }),
                              }));
                            }}
                            required
                          />
                          <button
                            type="button"
                            aria-label="Tambah jumlah"
                            disabled={mode === 'create' && selectedItem && currentQty >= maxQty}
                            onClick={() =>
                              setForm((old) => ({
                                ...old,
                                details: (old.details || []).map((d, i) =>
                                  i === index
                                    ? {
                                        ...d,
                                        quantity: Math.min(maxQty, Number(d.quantity || 0) + 1),
                                      }
                                    : d
                                ),
                              }))
                            }
                          >
                            +
                          </button>
                        </div>

                        <span className="detail-row-subtotal">{money(rowSubtotal)}</span>

                        <button
                          type="button"
                          className="remove-detail"
                          title="Hapus baris barang"
                          disabled={form.details.length === 1}
                          onClick={() =>
                            setForm((old) => ({
                              ...old,
                              details: (old.details || []).filter((_, i) => i !== index),
                            }))
                          }
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    );
                  })}

                  {items.length === 0 && (
                    <small className="field-hint">Belum ada barang inventaris yang tersedia.</small>
                  )}
                </div>

                {isStaff && (
                  <Field label="Status transaksi" required>
                    <select
                      value={form.status || 'menunggu'}
                      onChange={(e) => set('status', e.target.value)}
                    >
                      {RENTAL_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s[0].toUpperCase() + s.slice(1)}
                        </option>
                      ))}
                    </select>
                  </Field>
                )}

                <Field label="Catatan">
                  <textarea
                    rows="3"
                    value={form.notes || ''}
                    onChange={(e) => set('notes', e.target.value)}
                    placeholder="Contoh: Keperluan acara seminar kampus..."
                  />
                </Field>

                <div className="rental-estimate-card">
                  <div>
                    <span>Estimasi durasi: {rentalDays} hari</span>
                    <small style={{ color: 'var(--muted)', fontSize: '11.5px' }}>
                      Dihitung otomatis dari harga harian & jumlah unit
                    </small>
                  </div>
                  <b>{money(estimatedTotal)}</b>
                </div>
              </>
            )}
          </div>

          <div className="modal-footer">
            <button type="button" className="secondary-button" onClick={close}>
              Batal
            </button>
            <button type="submit" className="primary-button" disabled={busy}>
              {busy ? <span className="button-loader" /> : <Check size={16} />}
              {busy ? 'Menyimpan...' : 'Simpan data'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function RentalDetailModal({
  rental,
  isStaff,
  statusBusy,
  onClose,
  onStatusChange,
  onEdit,
  onCancelRental,
}) {
  const days = calcDays(
    String(rental.rental_date).slice(0, 10),
    String(rental.return_date).slice(0, 10)
  );
  const total = calcRentalTotal(rental);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="modal-card">
        <div className="modal-heading">
          <div>
            <div className="eyebrow">DETAIL TRANSAKSI</div>
            <h2>RNT-{String(rental.id).padStart(4, '0')}</h2>
            <p>Ringkasan informasi penyewa, jadwal, dan rincian biaya barang.</p>
          </div>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Tutup">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="detail-summary-grid">
            <div className="detail-box">
              <small>Pelanggan</small>
              <b>{rental.user?.name || 'Pelanggan'}</b>
              {rental.user?.email && (
                <div style={{ fontSize: '12px', color: 'var(--muted)' }}>{rental.user.email}</div>
              )}
            </div>
            <div className="detail-box">
              <small>Status transaksi</small>
              <div style={{ marginTop: '4px' }}>
                <StatusBadge status={rental.status} />
              </div>
            </div>
            <div className="detail-box">
              <small>Periode penyewaan</small>
              <b>
                {formatDate(rental.rental_date)} – {formatDate(rental.return_date)}
              </b>
              <div style={{ fontSize: '12px', color: 'var(--muted)' }}>Durasi {days} hari</div>
            </div>
            <div className="detail-box">
              <small>Catatan</small>
              <b>{rental.notes || 'Tidak ada catatan'}</b>
            </div>
          </div>

          <div className="detail-items-box">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Barang</th>
                    <th>Qty</th>
                    <th>Harga/hari</th>
                    <th>Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {(rental.rental_details || []).map((d) => (
                    <tr key={d.id}>
                      <td>
                        <b>{d.item?.name || 'Barang'}</b>
                        <div style={{ fontSize: '11.5px', color: 'var(--muted)' }}>
                          {d.item?.code || '—'} · {d.rental_days} hari
                        </div>
                      </td>
                      <td>{d.quantity} unit</td>
                      <td>{money(d.price_per_day)}</td>
                      <td className="price-cell">{money(d.subtotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="detail-total-bar">
              <span>Total Biaya Penyewaan</span>
              <b>{money(total)}</b>
            </div>
          </div>

          {isStaff && (
            <div>
              <div
                style={{
                  fontSize: '12.5px',
                  fontWeight: 700,
                  color: 'var(--text-secondary)',
                  marginBottom: '8px',
                }}
              >
                Perbarui status cepat (stok diperbarui otomatis):
              </div>
              <div className="status-actions">
                {RENTAL_STATUSES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={statusBusy || rental.status === s}
                    className={`quick-status-btn ${rental.status === s ? 'active' : ''}`}
                    onClick={() => onStatusChange(rental, s)}
                  >
                    {s[0].toUpperCase() + s.slice(1)}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          {!isStaff && rental.status === 'menunggu' && (
            <button type="button" className="danger-button" onClick={onCancelRental}>
              <X size={15} /> Batalkan Pengajuan
            </button>
          )}
          {isStaff && (
            <button type="button" className="secondary-button" onClick={onEdit}>
              <Pencil size={15} /> Ubah Data
            </button>
          )}
          <button type="button" className="primary-button" onClick={onClose}>
            Tutup
          </button>
        </div>
      </section>
    </div>
  );
}

function ConfirmModal({ state, onClose, onSuccess, onError }) {
  const [working, setWorking] = useState(false);

  const handleConfirm = async () => {
    setWorking(true);
    try {
      await state.onConfirm();
      onSuccess();
    } catch (e) {
      onError(e.message);
      onClose();
    } finally {
      setWorking(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !working) onClose();
      }}
    >
      <section className="modal-card confirm-card">
        <div className="modal-heading">
          <div>
            <div className="eyebrow">KONFIRMASI</div>
            <h2>{state.title}</h2>
          </div>
          <button type="button" className="modal-close" onClick={onClose} disabled={working}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="confirm-body">
            <div className="confirm-icon">
              <AlertCircle size={22} />
            </div>
            <p>{state.message}</p>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="secondary-button" onClick={onClose} disabled={working}>
            Batal
          </button>
          <button type="button" className="danger-button" onClick={handleConfirm} disabled={working}>
            {working ? <span className="button-loader" /> : <Trash2 size={15} />}
            {working ? 'Memproses...' : state.confirmLabel}
          </button>
        </div>
      </section>
    </div>
  );
}

function HelpModal({ isStaff, onClose }) {
  const steps = isStaff
    ? [
        {
          title: 'Kelola Kategori & Inventaris',
          text: 'Buat kategori terlebih dahulu, lalu tambahkan barang beserta kode unik, jumlah stok, kondisi, dan tarif sewa harian.',
        },
        {
          title: 'Proses Pengajuan Pelanggan',
          text: 'Buka menu Transaksi rental atau klik lonceng notifikasi untuk memeriksa pengajuan berstatus Menunggu.',
        },
        {
          title: 'Stok Otomatis Tersinkron',
          text: 'Saat status diubah menjadi Disetujui atau Dipinjam, stok barang berkurang otomatis dan kembali saat status Selesai atau Ditolak.',
        },
      ]
    : [
        {
          title: 'Pilih Perlengkapan',
          text: 'Jelajahi Katalog inventaris, gunakan filter kategori atau pencarian, lalu klik tombol Sewa pada barang yang tersedia.',
        },
        {
          title: 'Tentukan Tanggal & Jumlah',
          text: 'Isi tanggal sewa dan kembali. Estimasi total biaya dihitung otomatis berdasarkan durasi dan tarif harian.',
        },
        {
          title: 'Pantau Status Pengajuan',
          text: 'Cek halaman Penyewaan saya untuk melihat persetujuan petugas. Pengajuan berstatus Menunggu masih dapat dibatalkan.',
        },
      ];

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="modal-card">
        <div className="modal-heading">
          <div>
            <div className="eyebrow">PANDUAN PENGGUNAAN</div>
            <h2>Pusat bantuan SewaSpace</h2>
            <p>Ringkasan langkah kerja untuk {isStaff ? 'Petugas' : 'Pelanggan'}.</p>
          </div>
          <button type="button" className="modal-close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">
          <div className="help-steps">
            {steps.map((step, idx) => (
              <div className="help-step" key={idx}>
                <span>{idx + 1}</span>
                <div>
                  <b>{step.title}</b>
                  <p>{step.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="modal-footer">
          <button type="button" className="primary-button" onClick={onClose}>
            Mengerti
          </button>
        </div>
      </section>
    </div>
  );
}

function Field({ label, required, children }) {
  return (
    <label className="field">
      <span>
        {label}
        {required && <i> *</i>}
      </span>
      {children}
    </label>
  );
}

createRoot(document.getElementById('app')).render(<App />);
