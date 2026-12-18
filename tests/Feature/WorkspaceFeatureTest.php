<?php

use App\Models\Category;
use App\Models\Item;
use App\Models\Rental;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

test('authentication flow works for register, login, me, and logout', function () {
    $register = $this->postJson('/api/auth/register', [
        'name' => 'Siti Pelanggan',
        'email' => 'siti@example.com',
        'password' => 'password123',
        'password_confirmation' => 'password123',
    ]);

    $register->assertCreated()
        ->assertJsonPath('user.role', 'pelanggan')
        ->assertJsonStructure(['csrf_token', 'user']);

    $this->getJson('/api/auth/me')
        ->assertOk()
        ->assertJsonPath('user.email', 'siti@example.com');

    $this->postJson('/api/auth/logout')
        ->assertOk()
        ->assertJsonStructure(['csrf_token']);

    $this->getJson('/api/auth/me')->assertUnauthorized();

    $this->postJson('/api/auth/login', [
        'email' => 'siti@example.com',
        'password' => 'password123',
    ])->assertOk()->assertJsonPath('user.name', 'Siti Pelanggan');
});

test('staff can manage categories, items, and accounts', function () {
    $staff = User::factory()->create(['role' => 'petugas']);
    $this->actingAs($staff);

    $cat = $this->postJson('/api/categories', [
        'name' => 'Audio',
        'description' => 'Peralatan sound system',
    ])->assertCreated()->json('data');

    $item = $this->postJson('/api/items', [
        'category_id' => $cat['id'],
        'name' => 'Speaker Aktif',
        'code' => 'AUD-001',
        'description' => 'Speaker 500W',
        'stock' => 5,
        'rental_price' => 100000,
        'condition' => 'baik',
    ])->assertCreated()->json('data');

    $this->putJson("/api/items/{$item['id']}", [
        'category_id' => $cat['id'],
        'name' => 'Speaker Aktif Pro',
        'code' => 'AUD-001',
        'stock' => 6,
        'rental_price' => 120000,
        'condition' => 'baik',
    ])->assertOk()->assertJsonPath('data.name', 'Speaker Aktif Pro');

    // Cannot delete category while items exist
    $this->deleteJson("/api/categories/{$cat['id']}")->assertUnprocessable();

    // Staff can create and update customer accounts
    $customer = $this->postJson('/api/customers', [
        'name' => 'Rudi Penyewa',
        'email' => 'rudi@example.com',
        'role' => 'pelanggan',
        'password' => 'secret123',
    ])->assertCreated()->json('data');

    $this->putJson("/api/customers/{$customer['id']}", [
        'name' => 'Rudi Updated',
        'email' => 'rudi@example.com',
        'role' => 'pelanggan',
    ])->assertOk()->assertJsonPath('data.name', 'Rudi Updated');

    $this->deleteJson("/api/customers/{$customer['id']}")->assertOk();
    $this->deleteJson("/api/items/{$item['id']}")->assertOk();
    $this->deleteJson("/api/categories/{$cat['id']}")->assertOk();
});

test('customer can submit and cancel pending rental, while stock updates on staff approval and completion', function () {
    $staff = User::factory()->create(['role' => 'petugas']);
    $customer = User::factory()->create(['role' => 'pelanggan']);
    $otherCustomer = User::factory()->create(['role' => 'pelanggan']);

    $category = Category::create(['name' => 'Kamera', 'description' => 'Kamera acara']);
    $item = Item::create([
        'category_id' => $category->id,
        'name' => 'Sony A7',
        'code' => 'CAM-001',
        'stock' => 4,
        'rental_price' => 250000,
        'condition' => 'baik',
    ]);

    // Customer cannot access staff endpoints
    $this->actingAs($customer);
    $this->getJson('/api/dashboard')->assertForbidden();
    $this->postJson('/api/items', [])->assertForbidden();

    // Duplicate item rows exceeding stock should be rejected
    $this->postJson('/api/my-rentals', [
        'rental_date' => '2026-12-20',
        'return_date' => '2026-12-22',
        'details' => [
            ['item_id' => $item->id, 'quantity' => 3],
            ['item_id' => $item->id, 'quantity' => 2],
        ],
    ])->assertUnprocessable();

    // Valid customer rental submission
    $rental = $this->postJson('/api/my-rentals', [
        'rental_date' => '2026-12-20',
        'return_date' => '2026-12-22',
        'notes' => 'Acara wisuda',
        'details' => [
            ['item_id' => $item->id, 'quantity' => 2],
        ],
    ])->assertCreated()
        ->assertJsonPath('data.status', 'menunggu')
        ->assertJsonPath('data.total_amount', 1000000)
        ->json('data');

    // Stock remains 4 while menunggu
    expect($item->fresh()->stock)->toBe(4);

    // Other customer cannot cancel someone else's rental
    $this->actingAs($otherCustomer);
    $this->deleteJson("/api/my-rentals/{$rental['id']}")->assertForbidden();

    // Staff approves -> stock decreases to 2
    $this->actingAs($staff);
    $this->patchJson("/api/rentals/{$rental['id']}/status", ['status' => 'disetujui'])
        ->assertOk()
        ->assertJsonPath('data.status', 'disetujui');
    expect($item->fresh()->stock)->toBe(2);

    // Customer cannot cancel once disetujui
    $this->actingAs($customer);
    $this->deleteJson("/api/my-rentals/{$rental['id']}")->assertUnprocessable();

    // Staff marks selesai -> stock restored to 4
    $this->actingAs($staff);
    $this->patchJson("/api/rentals/{$rental['id']}/status", ['status' => 'selesai'])
        ->assertOk()
        ->assertJsonPath('data.status', 'selesai');
    expect($item->fresh()->stock)->toBe(4);

    // Dashboard reflects totals cleanly
    $this->getJson('/api/dashboard')
        ->assertOk()
        ->assertJsonPath('total_items', 1)
        ->assertJsonPath('total_rentals', 1)
        ->assertJsonPath('completed_rentals', 1)
        ->assertJsonPath('total_revenue', 1000000);

    // Customer creates and cancels a pending rental
    $this->actingAs($customer);
    $pending = $this->postJson('/api/my-rentals', [
        'rental_date' => '2026-12-25',
        'return_date' => '2026-12-25',
        'details' => [
            ['item_id' => $item->id, 'quantity' => 1],
        ],
    ])->assertCreated()->json('data');

    $this->deleteJson("/api/my-rentals/{$pending['id']}")->assertOk();
    expect(Rental::find($pending['id']))->toBeNull();
});
