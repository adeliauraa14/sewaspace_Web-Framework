<?php

use App\Http\Controllers\Api\WorkspaceController;
use App\Http\Controllers\AuthController;
use Illuminate\Support\Facades\Route;

// Login dan registrasi dapat diakses tanpa login.
Route::prefix('api/auth')->group(function () {
    Route::post('/register', [AuthController::class, 'register']);
    Route::post('/login', [AuthController::class, 'login']);

    Route::middleware('auth')->group(function () {
        Route::post('/logout', [AuthController::class, 'logout']);
        Route::get('/me', [AuthController::class, 'me']);
    });
});

// Semua endpoint di bawah ini memerlukan login.
Route::prefix('api')->name('api.')->middleware('auth')->group(function () {

    // Inventaris dapat dilihat oleh petugas dan pelanggan.
    Route::get('/categories', [WorkspaceController::class, 'categories']);
    Route::get('/items', [WorkspaceController::class, 'items']);

    // Fitur khusus petugas.
    Route::middleware('role:petugas')->group(function () {
        Route::get('/dashboard', [WorkspaceController::class, 'dashboard']);

        Route::post('/categories', [WorkspaceController::class, 'saveCategory']);
        Route::put('/categories/{category}', [WorkspaceController::class, 'saveCategory']);
        Route::delete('/categories/{category}', [WorkspaceController::class, 'deleteCategory']);

        Route::post('/items', [WorkspaceController::class, 'saveItem']);
        Route::put('/items/{item}', [WorkspaceController::class, 'saveItem']);
        Route::delete('/items/{item}', [WorkspaceController::class, 'deleteItem']);

        Route::get('/customers', [WorkspaceController::class, 'customers']);
        Route::post('/customers', [WorkspaceController::class, 'saveCustomer']);
        Route::put('/customers/{customer}', [WorkspaceController::class, 'saveCustomer']);
        Route::delete('/customers/{customer}', [WorkspaceController::class, 'deleteCustomer']);

        // Petugas dapat mengelola semua transaksi.
        Route::get('/rentals', [WorkspaceController::class, 'rentals']);
        Route::post('/rentals', [WorkspaceController::class, 'saveRental']);
        Route::put('/rentals/{rental}', [WorkspaceController::class, 'saveRental']);
        Route::patch('/rentals/{rental}/status', [WorkspaceController::class, 'updateRentalStatus']);
        Route::delete('/rentals/{rental}', [WorkspaceController::class, 'deleteRental']);
    });

    // Pelanggan hanya boleh melihat, mengajukan, dan membatalkan transaksi yang masih menunggu.
    Route::middleware('role:pelanggan')->group(function () {
        Route::get('/my-rentals', [WorkspaceController::class, 'rentals']);
        Route::post('/my-rentals', [WorkspaceController::class, 'saveRental']);
        Route::delete('/my-rentals/{rental}', [WorkspaceController::class, 'cancelMyRental']);
    });
});

// Tetap arahkan halaman aplikasi ke React.
Route::view('/{path?}', 'react')->where('path', '^(?!api).*$');
