<?php

use App\Models\Category;
use App\Models\Item;
use App\Models\Rental;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

it('reserves and restores inventory as a rental changes status', function () {
    $staff = User::factory()->create(['role' => 'petugas']);
    $customer = User::factory()->create(['role' => 'pelanggan']);
    $category = Category::create(['name' => 'Audio']);
    $item = Item::create([
        'category_id' => $category->id,
        'name' => 'Speaker',
        'code' => 'AUD-001',
        'stock' => 3,
        'rental_price' => 1500,
        'condition' => 'baik',
    ]);

    $response = $this->actingAs($staff)->postJson('/api/rentals', [
        'user_id' => $customer->id,
        'rental_date' => '2030-01-10',
        'return_date' => '2030-01-12',
        'status' => 'disetujui',
        'details' => [
            ['item_id' => $item->id, 'quantity' => 2],
        ],
    ]);

    $response->assertStatus(201)->assertJsonFragment(['status' => 'disetujui']);
    expect($item->fresh()->stock)->toBe(1);

    $rental = Rental::firstOrFail();

    $this->actingAs($staff)
        ->patchJson("/api/rentals/{$rental->id}/status", ['status' => 'selesai'])
        ->assertOk();

    expect($item->fresh()->stock)->toBe(3);
    expect($rental->fresh()->status)->toBe('selesai');
});

it('rejects staff accounts as rental customers', function () {
    $staff = User::factory()->create(['role' => 'petugas']);
    $otherStaff = User::factory()->create(['role' => 'petugas']);
    $category = Category::create(['name' => 'Audio']);
    $item = Item::create([
        'category_id' => $category->id,
        'name' => 'Speaker',
        'code' => 'AUD-001',
        'stock' => 3,
        'rental_price' => 1500,
        'condition' => 'baik',
    ]);

    $response = $this->actingAs($staff)->postJson('/api/rentals', [
        'user_id' => $otherStaff->id,
        'rental_date' => '2030-01-10',
        'return_date' => '2030-01-12',
        'status' => 'menunggu',
        'details' => [
            ['item_id' => $item->id, 'quantity' => 1],
        ],
    ]);

    $response->assertUnprocessable()->assertInvalid(['user_id']);
    $this->assertDatabaseCount('rentals', 0);
});

it('allows customers to create and cancel their own pending rentals', function () {
    $customer = User::factory()->create(['role' => 'pelanggan']);
    $category = Category::create(['name' => 'Audio']);
    $item = Item::create([
        'category_id' => $category->id,
        'name' => 'Speaker',
        'code' => 'AUD-001',
        'stock' => 3,
        'rental_price' => 1500,
        'condition' => 'baik',
    ]);

    $response = $this->actingAs($customer)->postJson('/api/my-rentals', [
        'rental_date' => '2030-01-10',
        'return_date' => '2030-01-12',
        'details' => [
            ['item_id' => $item->id, 'quantity' => 1],
        ],
    ]);

    $response->assertStatus(201)->assertJsonFragment([
        'user_id' => $customer->id,
        'status' => 'menunggu',
    ]);
    expect($item->fresh()->stock)->toBe(3);

    $rental = Rental::firstOrFail();

    $this->actingAs($customer)
        ->deleteJson("/api/my-rentals/{$rental->id}")
        ->assertOk();

    $this->assertDatabaseMissing('rentals', ['id' => $rental->id]);
});

it("prevents customers from cancelling another user's rental", function () {
    $customer = User::factory()->create(['role' => 'pelanggan']);
    $otherCustomer = User::factory()->create(['role' => 'pelanggan']);
    $rental = Rental::create([
        'user_id' => $otherCustomer->id,
        'rental_date' => '2030-01-10',
        'return_date' => '2030-01-12',
        'status' => 'menunggu',
    ]);

    $this->actingAs($customer)
        ->deleteJson("/api/my-rentals/{$rental->id}")
        ->assertForbidden();

    $this->assertModelExists($rental);
});

it('keeps approved rentals when a customer attempts to cancel them', function () {
    $customer = User::factory()->create(['role' => 'pelanggan']);
    $rental = Rental::create([
        'user_id' => $customer->id,
        'rental_date' => '2030-01-10',
        'return_date' => '2030-01-12',
        'status' => 'disetujui',
    ]);

    $this->actingAs($customer)
        ->deleteJson("/api/my-rentals/{$rental->id}")
        ->assertUnprocessable();

    $this->assertModelExists($rental);
});

it('rejects combined duplicate item quantities that exceed available stock', function () {
    $staff = User::factory()->create(['role' => 'petugas']);
    $customer = User::factory()->create(['role' => 'pelanggan']);
    $category = Category::create(['name' => 'Audio']);
    $item = Item::create([
        'category_id' => $category->id,
        'name' => 'Speaker',
        'code' => 'AUD-001',
        'stock' => 3,
        'rental_price' => 1500,
        'condition' => 'baik',
    ]);

    $response = $this->actingAs($staff)->postJson('/api/rentals', [
        'user_id' => $customer->id,
        'rental_date' => '2030-01-10',
        'return_date' => '2030-01-12',
        'status' => 'menunggu',
        'details' => [
            ['item_id' => $item->id, 'quantity' => 2],
            ['item_id' => $item->id, 'quantity' => 2],
        ],
    ]);

    $response->assertUnprocessable();
    $this->assertDatabaseCount('rentals', 0);
    expect($item->fresh()->stock)->toBe(3);
});
