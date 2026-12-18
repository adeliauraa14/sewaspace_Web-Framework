<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Models\Item;
use App\Models\Rental;
use App\Models\RentalDetail;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class WorkspaceController extends Controller
{
    /**
     * Status transaksi yang menahan stok barang.
     *
     * @var list<string>
     */
    private const STOCK_HOLDING_STATUSES = ['disetujui', 'dipinjam'];

    /**
     * Daftar status transaksi rental yang valid.
     *
     * @var list<string>
     */
    private const RENTAL_STATUSES = ['menunggu', 'disetujui', 'dipinjam', 'selesai', 'ditolak'];

    /**
     * Ambil ringkasan metrik untuk halaman dashboard petugas.
     */
    public function dashboard(): JsonResponse
    {
        $totalRevenue = (float) RentalDetail::whereHas('rental', function ($query) {
            $query->whereIn('status', ['disetujui', 'dipinjam', 'selesai']);
        })->sum('subtotal');

        return response()->json([
            'total_categories' => Category::count(),
            'total_items' => Item::count(),
            'total_stock' => (int) Item::sum('stock'),
            'low_stock_items' => Item::where('stock', '<=', 2)->count(),
            'total_rentals' => Rental::count(),
            'pending_rentals' => Rental::where('status', 'menunggu')->count(),
            'active_rentals' => Rental::whereIn('status', self::STOCK_HOLDING_STATUSES)->count(),
            'completed_rentals' => Rental::where('status', 'selesai')->count(),
            'total_customers' => User::where('role', 'pelanggan')->count(),
            'total_revenue' => $totalRevenue,
            'recent_rentals' => Rental::with('user:id,name,email', 'rentalDetails.item:id,name,code,rental_price')
                ->withSum('rentalDetails as total_amount', 'subtotal')
                ->latest()
                ->take(6)
                ->get(),
            'popular_items' => Item::with('category:id,name')
                ->orderByDesc('stock')
                ->take(5)
                ->get(),
        ]);
    }

    /**
     * Ambil seluruh kategori beserta jumlah barangnya.
     */
    public function categories(): JsonResponse
    {
        $categories = Category::withCount('items')->latest()->get();

        return response()->json($categories);
    }

    /**
     * Simpan kategori baru atau perbarui kategori yang sudah ada.
     */
    public function saveCategory(Request $request, ?Category $category = null): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:100', Rule::unique('categories', 'name')->ignore($category?->id)],
            'description' => ['nullable', 'string'],
        ]);

        if ($category) {
            $category->update($data);
        } else {
            $category = Category::create($data);
        }

        return response()->json([
            'message' => 'Kategori berhasil disimpan.',
            'data' => $category->loadCount('items'),
        ], $category->wasRecentlyCreated ? 201 : 200);
    }

    /**
     * Hapus kategori jika belum digunakan oleh barang mana pun.
     */
    public function deleteCategory(Category $category): JsonResponse
    {
        if ($category->items()->exists()) {
            return response()->json([
                'message' => 'Kategori tidak dapat dihapus karena masih digunakan oleh barang.',
            ], 422);
        }

        $category->delete();

        return response()->json(['message' => 'Kategori berhasil dihapus.']);
    }

    /**
     * Ambil seluruh data barang inventaris beserta kategorinya.
     */
    public function items(): JsonResponse
    {
        $items = Item::with('category:id,name')->latest()->get();

        return response()->json($items);
    }

    /**
     * Simpan barang baru atau perbarui barang yang sudah ada.
     */
    public function saveItem(Request $request, ?Item $item = null): JsonResponse
    {
        $data = $request->validate([
            'category_id' => ['required', 'integer', 'exists:categories,id'],
            'name' => ['required', 'string', 'max:150'],
            'code' => ['required', 'string', 'max:50', Rule::unique('items', 'code')->ignore($item?->id)],
            'description' => ['nullable', 'string'],
            'stock' => ['required', 'integer', 'min:0'],
            'rental_price' => ['required', 'numeric', 'min:0'],
            'condition' => ['required', Rule::in(['baik', 'perlu perawatan', 'rusak'])],
        ]);

        if ($item) {
            $item->update($data);
        } else {
            $item = Item::create($data);
        }

        return response()->json([
            'message' => 'Data barang berhasil disimpan.',
            'data' => $item->load('category:id,name'),
        ], $item->wasRecentlyCreated ? 201 : 200);
    }

    /**
     * Hapus barang jika belum pernah tercatat di transaksi rental.
     */
    public function deleteItem(Item $item): JsonResponse
    {
        if ($item->rentalDetails()->exists()) {
            return response()->json([
                'message' => 'Barang tidak dapat dihapus karena sudah tercatat dalam transaksi rental.',
            ], 422);
        }

        $item->delete();

        return response()->json(['message' => 'Barang berhasil dihapus.']);
    }

    /**
     * Ambil daftar transaksi rental sesuai peran pengguna.
     */
    public function rentals(Request $request): JsonResponse
    {
        $query = Rental::with(
            'user:id,name,email',
            'rentalDetails.item:id,name,code,rental_price'
        )->withSum('rentalDetails as total_amount', 'subtotal');

        if ($request->user()->role === 'pelanggan') {
            $query->where('user_id', $request->user()->id);
        }

        return response()->json($query->latest()->get());
    }

    /**
     * Buat atau perbarui transaksi rental beserta detail dan penyesuaian stok.
     */
    public function saveRental(Request $request, ?Rental $rental = null): JsonResponse
    {
        $user = $request->user();
        $isStaff = $user->role === 'petugas';

        if (! $isStaff && ($rental || $request->isMethod('put'))) {
            abort(403, 'Pelanggan tidak dapat mengubah transaksi melalui endpoint ini.');
        }

        $rules = [
            'rental_date' => ['required', 'date'],
            'return_date' => ['required', 'date', 'after_or_equal:rental_date'],
            'notes' => ['nullable', 'string'],
            'details' => [$rental ? 'sometimes' : 'required', 'array', 'min:1'],
            'details.*.item_id' => ['required_with:details', 'integer', 'exists:items,id'],
            'details.*.quantity' => ['required_with:details', 'integer', 'min:1'],
        ];

        if ($isStaff) {
            $rules['user_id'] = [
                'required',
                'integer',
                Rule::exists('users', 'id')->where('role', 'pelanggan'),
            ];
            $rules['status'] = ['required', Rule::in(self::RENTAL_STATUSES)];
        }

        $data = $request->validate($rules);

        if (! $isStaff) {
            $data['user_id'] = $user->id;
            $data['status'] = 'menunggu';
        }

        $details = $data['details'] ?? null;
        unset($data['details']);

        $isNew = ! $rental;

        DB::transaction(function () use (&$rental, $data, $details, $isNew) {
            if (! $isNew) {
                $rental = Rental::with('rentalDetails')->lockForUpdate()->findOrFail($rental->id);
                if ($this->holdsStock($rental->status)) {
                    $this->adjustStockForRental($rental, 1);
                }
            }

            $days = $this->calculateRentalDays($data['rental_date'], $data['return_date']);

            if ($isNew) {
                $rental = Rental::create($data);
            } else {
                $rental->update($data);
            }

            if ($details !== null) {
                $groupedDetails = $this->normalizeDetails($details);
                $items = Item::whereIn('id', array_keys($groupedDetails))
                    ->lockForUpdate()
                    ->get()
                    ->keyBy('id');

                $rental->rentalDetails()->delete();

                foreach ($groupedDetails as $itemId => $quantity) {
                    $item = $items->get($itemId);
                    if (! $item) {
                        throw ValidationException::withMessages([
                            'details' => ['Barang yang dipilih tidak ditemukan.'],
                        ]);
                    }

                    if ($isNew && $item->condition === 'rusak') {
                        throw ValidationException::withMessages([
                            'details' => ["Barang {$item->name} sedang dalam kondisi rusak dan tidak dapat disewa."],
                        ]);
                    }

                    if ($quantity > (int) $item->stock) {
                        throw ValidationException::withMessages([
                            'details' => ["Jumlah {$item->name} melebihi stok yang tersedia ({$item->stock} unit)."],
                        ]);
                    }

                    $price = (float) $item->rental_price;

                    RentalDetail::create([
                        'rental_id' => $rental->id,
                        'item_id' => $item->id,
                        'quantity' => $quantity,
                        'price_per_day' => $price,
                        'rental_days' => $days,
                        'subtotal' => $price * $quantity * $days,
                    ]);
                }
            } else {
                $rental->load('rentalDetails');
                foreach ($rental->rentalDetails as $existingDetail) {
                    $existingDetail->update([
                        'rental_days' => $days,
                        'subtotal' => (float) $existingDetail->price_per_day * (int) $existingDetail->quantity * $days,
                    ]);
                }
            }

            $rental->load('rentalDetails');
            if ($this->holdsStock($rental->status)) {
                $this->adjustStockForRental($rental, -1);
            }
        });

        return response()->json([
            'message' => 'Transaksi rental berhasil disimpan.',
            'data' => $this->loadRentalResource($rental),
        ], $isNew ? 201 : 200);
    }

    /**
     * Perbarui status transaksi rental secara cepat oleh petugas dengan penyesuaian stok otomatis.
     */
    public function updateRentalStatus(Request $request, Rental $rental): JsonResponse
    {
        $data = $request->validate([
            'status' => ['required', Rule::in(self::RENTAL_STATUSES)],
        ]);

        DB::transaction(function () use (&$rental, $data) {
            $rental = Rental::with('rentalDetails')->lockForUpdate()->findOrFail($rental->id);
            $wasHolding = $this->holdsStock($rental->status);
            $willHold = $this->holdsStock($data['status']);

            if ($wasHolding && ! $willHold) {
                $this->adjustStockForRental($rental, 1);
            } elseif (! $wasHolding && $willHold) {
                $this->adjustStockForRental($rental, -1);
            }

            $rental->update(['status' => $data['status']]);
        });

        return response()->json([
            'message' => 'Status transaksi berhasil diperbarui.',
            'data' => $this->loadRentalResource($rental),
        ]);
    }

    /**
     * Hapus transaksi rental oleh petugas dan pulihkan stok jika sedang dipinjam/disetujui.
     */
    public function deleteRental(Rental $rental): JsonResponse
    {
        DB::transaction(function () use ($rental) {
            $lockedRental = Rental::with('rentalDetails')->lockForUpdate()->findOrFail($rental->id);
            if ($this->holdsStock($lockedRental->status)) {
                $this->adjustStockForRental($lockedRental, 1);
            }
            $lockedRental->delete();
        });

        return response()->json(['message' => 'Transaksi rental berhasil dihapus.']);
    }

    /**
     * Batalkan pengajuan penyewaan milik pelanggan sendiri yang masih berstatus menunggu.
     */
    public function cancelMyRental(Request $request, Rental $rental): JsonResponse
    {
        return DB::transaction(function () use ($request, $rental): JsonResponse {
            $lockedRental = Rental::query()
                ->lockForUpdate()
                ->findOrFail($rental->id);

            if ($lockedRental->user_id !== $request->user()->id) {
                abort(403, 'Anda tidak dapat membatalkan transaksi milik pengguna lain.');
            }

            if ($lockedRental->status !== 'menunggu') {
                return response()->json([
                    'message' => 'Hanya pengajuan berstatus menunggu yang dapat dibatalkan.',
                ], 422);
            }

            $lockedRental->delete();

            return response()->json(['message' => 'Pengajuan penyewaan berhasil dibatalkan.']);
        });
    }

    /**
     * Ambil daftar seluruh akun pengguna beserta jumlah transaksinya.
     */
    public function customers(): JsonResponse
    {
        $users = User::select('id', 'name', 'email', 'role', 'created_at')
            ->withCount('rentals')
            ->orderBy('name')
            ->get();

        return response()->json($users);
    }

    /**
     * Tambah atau perbarui akun pengguna (pelanggan atau petugas).
     */
    public function saveCustomer(Request $request, ?User $customer = null): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', Rule::unique('users', 'email')->ignore($customer?->id)],
            'role' => ['required', Rule::in(['petugas', 'pelanggan'])],
            'password' => [$customer ? 'nullable' : 'required', 'string', 'min:8'],
        ]);

        if ($customer && $customer->id === $request->user()->id && $data['role'] !== 'petugas') {
            return response()->json([
                'message' => 'Anda tidak dapat mengubah peran akun sendiri menjadi pelanggan.',
            ], 422);
        }

        if (empty($data['password'])) {
            unset($data['password']);
        }

        if ($customer) {
            $customer->update($data);
        } else {
            $customer = User::create($data);
        }

        $customer->loadCount('rentals');

        return response()->json([
            'message' => $customer->wasRecentlyCreated ? 'Akun berhasil ditambahkan.' : 'Data akun berhasil diperbarui.',
            'data' => [
                'id' => $customer->id,
                'name' => $customer->name,
                'email' => $customer->email,
                'role' => $customer->role,
                'created_at' => $customer->created_at,
                'rentals_count' => $customer->rentals_count,
            ],
        ], $customer->wasRecentlyCreated ? 201 : 200);
    }

    /**
     * Hapus akun pengguna jika bukan akun aktif dan belum memiliki transaksi.
     */
    public function deleteCustomer(Request $request, User $customer): JsonResponse
    {
        if ($customer->id === $request->user()->id) {
            return response()->json([
                'message' => 'Anda tidak dapat menghapus akun yang sedang digunakan.',
            ], 422);
        }

        if ($customer->rentals()->exists()) {
            return response()->json([
                'message' => 'Akun tidak dapat dihapus karena memiliki riwayat transaksi rental.',
            ], 422);
        }

        $customer->delete();

        return response()->json(['message' => 'Akun berhasil dihapus.']);
    }

    private function holdsStock(string $status): bool
    {
        return in_array($status, self::STOCK_HOLDING_STATUSES, true);
    }

    private function calculateRentalDays(string $rentalDate, string $returnDate): int
    {
        $start = Carbon::parse($rentalDate)->startOfDay();
        $end = Carbon::parse($returnDate)->startOfDay();

        return max(1, (int) $start->diffInDays($end));
    }

    /**
     * Gabungkan detail dengan item_id sama agar validasi stok tidak terlewati.
     *
     * @param  array<int, array{item_id: int|string, quantity: int|string}>  $details
     * @return array<int, int>
     */
    private function normalizeDetails(array $details): array
    {
        $grouped = [];
        foreach ($details as $detail) {
            $itemId = (int) $detail['item_id'];
            $grouped[$itemId] = ($grouped[$itemId] ?? 0) + (int) $detail['quantity'];
        }

        return $grouped;
    }

    private function adjustStockForRental(Rental $rental, int $direction): void
    {
        foreach ($rental->rentalDetails as $detail) {
            $item = Item::where('id', $detail->item_id)->lockForUpdate()->firstOrFail();
            $quantity = (int) $detail->quantity;

            if ($direction > 0) {
                $item->increment('stock', $quantity);
            } else {
                if ($quantity > (int) $item->stock) {
                    throw ValidationException::withMessages([
                        'details' => ["Stok {$item->name} tidak mencukupi (tersisa {$item->stock} unit)."],
                    ]);
                }

                $item->decrement('stock', $quantity);
            }
        }
    }

    private function loadRentalResource(Rental $rental): Rental
    {
        return $rental->load(
            'user:id,name,email',
            'rentalDetails.item:id,name,code,rental_price'
        )->loadSum('rentalDetails as total_amount', 'subtotal');
    }
}
