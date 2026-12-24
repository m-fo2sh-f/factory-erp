<?php

declare(strict_types=1);

namespace App\Modules\Factory\Services;

use App\Modules\Auth\Models\User;
use App\Modules\Catalog\Actions\CreateItemAction;
use App\Modules\Catalog\Actions\SyncItemPackagingAction;
use App\Modules\Catalog\Models\Item;
use App\Modules\Expenses\Models\Expense;
use App\Modules\Parties\Actions\CreatePartyAction;
use App\Modules\Parties\Models\Party;
use App\Modules\Payments\Actions\CreatePaymentAction;
use App\Modules\Payments\Actions\ManagePaymentLifecycleAction;
use App\Modules\Production\Actions\CreateProductionBatchAction;
use App\Modules\Production\Actions\CreateShopFloorIssueAction;
use App\Modules\Production\Actions\CreateStockAdjustmentAction;
use App\Modules\Purchases\Actions\CancelPurchaseInvoiceAction;
use App\Modules\Purchases\Actions\CreatePurchaseInvoiceAction;
use App\Modules\Returns\Actions\CreateReturnAction;
use App\Modules\Sales\Actions\CreateSalesInvoiceAction;
use App\Support\Sequences\NumberSequenceInterface;
use Carbon\CarbonImmutable;

final class DemoFactoryDataSeeder
{
    public function __construct(
        private readonly CreatePartyAction $createParty,
        private readonly CreateItemAction $createItem,
        private readonly SyncItemPackagingAction $syncPackaging,
        private readonly CreateStockAdjustmentAction $createAdjustment,
        private readonly CreatePurchaseInvoiceAction $createPurchase,
        private readonly CancelPurchaseInvoiceAction $cancelPurchase,
        private readonly CreateProductionBatchAction $createProductionBatch,
        private readonly CreateShopFloorIssueAction $createShopFloorIssue,
        private readonly CreateSalesInvoiceAction $createSale,
        private readonly CreatePaymentAction $createPayment,
        private readonly ManagePaymentLifecycleAction $paymentLifecycle,
        private readonly CreateReturnAction $createReturn,
        private readonly NumberSequenceInterface $sequences,
    ) {}

    /**
     * Seeds realistic mock garment factory data through real domain actions.
     * Returns false when the factory already contains parties or items (safe guard).
     */
    public function seed(): bool
    {
        if (Party::query()->exists() || Item::query()->exists()) {
            return false;
        }

        $owner = User::query()->orderBy('id')->firstOrFail();
        $userId = (int) $owner->id;
        $today = CarbonImmutable::today();
        $d = static fn (int $daysAgo): string => $today->subDays($daysAgo)->format('Y-m-d');

        // 1. Suppliers & Traders
        $eman = $this->createParty->execute([
            'name' => 'شركة إيمان وشيرين للأقمشة',
            'phone' => '01063993774',
            'address' => 'المحلة الكبرى — شارع البحر',
            'type' => 'supplier',
            'supplier_category' => 'fabric',
            'opening_balance' => '91430.00',
            'notes' => 'مورد رئيسي للفاسيه والسنجل',
        ], $userId);

        $mahalla = $this->createParty->execute([
            'name' => 'مصنع المحلة للغزل والنسيج',
            'phone' => '01008817882',
            'address' => 'المنطقة الصناعية — المحلة',
            'type' => 'supplier',
            'supplier_category' => 'fabric',
            'opening_balance' => '25000.00',
        ], $userId);

        $nileBags = $this->createParty->execute([
            'name' => 'مصنع النيل للأكياس والبوسترات',
            'phone' => '01123456789',
            'address' => 'طنطا — طريق القاهرة',
            'type' => 'supplier',
            'supplier_category' => 'supplies',
            'opening_balance' => '4500.00',
        ], $userId);

        $fathThreads = $this->createParty->execute([
            'name' => 'محلات الفتح للخيوط ومستلزمات التشغيل',
            'phone' => '01234567891',
            'address' => 'وسط البلد — المحلة',
            'type' => 'supplier',
            'supplier_category' => 'supplies',
            'opening_balance' => '0.00',
        ], $userId);

        $shaaban = $this->createParty->execute([
            'name' => 'الحاج شعبان ومحمود',
            'phone' => '01006689007',
            'address' => 'القاهرة — الموسكي',
            'type' => 'trader',
            'opening_balance' => '18500.00',
            'notes' => 'شغل جملة أسبوعي',
        ], $userId);

        $sayed = $this->createParty->execute([
            'name' => 'الحاج السيد عبد المنعم',
            'phone' => '01030057511',
            'address' => 'الإسكندرية — المنشية',
            'type' => 'trader',
            'opening_balance' => '27000.00',
        ], $userId);

        $noor = $this->createParty->execute([
            'name' => 'شركة النور لتجارة الملابس',
            'phone' => '01288796886',
            'address' => 'المنصورة — شارع العباسي',
            'type' => 'trader',
            'opening_balance' => '0.00',
        ], $userId);

        $hoda = $this->createParty->execute([
            'name' => 'محلات الهدى للجملة',
            'phone' => '01144556677',
            'address' => 'الزقازيق — ميدان التحرير',
            'type' => 'trader',
            'opening_balance' => '12000.00',
        ], $userId);

        // 2. Catalog Items (fabrics, supplies, finished goods)
        $fasia = $this->createItem->execute([
            'name' => 'قماش فاسيه مكس',
            'type' => 'fabric',
            'unit' => 'kg',
            'min_stock' => '80.000',
            'default_cost_price' => '122.00',
        ]);
        $single = $this->createItem->execute([
            'name' => 'قماش سنجل ليكرا',
            'type' => 'fabric',
            'unit' => 'kg',
            'min_stock' => '100.000',
            'default_cost_price' => '185.00',
        ]);
        $milton = $this->createItem->execute([
            'name' => 'قماش ميلتون قطن',
            'type' => 'fabric',
            'unit' => 'kg',
            'min_stock' => '60.000',
            'default_cost_price' => '210.00',
        ]);

        $bag = $this->createItem->execute([
            'name' => 'أكياس تغليف شفاف',
            'type' => 'supply',
            'unit' => 'piece',
            'min_stock' => '500.000',
            'default_cost_price' => '1.50',
        ]);
        $poster = $this->createItem->execute([
            'name' => 'بوستر موديل كرتون',
            'type' => 'supply',
            'unit' => 'piece',
            'min_stock' => '500.000',
            'default_cost_price' => '2.00',
        ]);
        $blackThread = $this->createItem->execute([
            'name' => 'خيط أسود (بكرة كبيرة)',
            'type' => 'supply',
            'unit' => 'cone',
            'min_stock' => '30.000',
            'default_cost_price' => '35.00',
        ]);
        $whiteThread = $this->createItem->execute([
            'name' => 'خيط أبيض (بكرة كبيرة)',
            'type' => 'supply',
            'unit' => 'cone',
            'min_stock' => '30.000',
            'default_cost_price' => '33.00',
        ]);

        $pajamaButton = $this->createItem->execute([
            'name' => 'بيجامة زرار',
            'type' => 'finished',
            'unit' => 'piece',
            'min_stock' => '60.000',
            'default_cost_price' => '95.83',
            'default_sale_price' => '142.50',
        ]);
        $pajamaSummer = $this->createItem->execute([
            'name' => 'بيجامة صيفي قطن',
            'type' => 'finished',
            'unit' => 'piece',
            'min_stock' => '96.000',
            'default_cost_price' => '70.83',
            'default_sale_price' => '112.50',
        ]);
        $miltonTrack = $this->createItem->execute([
            'name' => 'ترنج ميلتون مبطن',
            'type' => 'finished',
            'unit' => 'piece',
            'min_stock' => '48.000',
            'default_cost_price' => '137.50',
            'default_sale_price' => '200.00',
        ]);

        // Link packaging defaults (1 bag + 1 poster per piece)
        $packaging = [
            ['supply_item_id' => $bag->id, 'qty_per_piece' => '1.000'],
            ['supply_item_id' => $poster->id, 'qty_per_piece' => '1.000'],
        ];
        $this->syncPackaging->execute($pajamaButton, $packaging);
        $this->syncPackaging->execute($pajamaSummer, $packaging);
        $this->syncPackaging->execute($miltonTrack, $packaging);

        // 3. Opening Stock Adjustments
        $this->createAdjustment->execute([
            'item_id' => $pajamaButton->id,
            'adjustment_type' => 'opening_stock',
            'quantity' => '120.000',
            'unit_cost' => '95.83',
            'adjustment_date' => $d(24),
            'notes' => 'رصيد أول المدة بالمخزن الجاهز',
        ], $userId);
        $this->createAdjustment->execute([
            'item_id' => $pajamaSummer->id,
            'adjustment_type' => 'opening_stock',
            'quantity' => '96.000',
            'unit_cost' => '70.83',
            'adjustment_date' => $d(24),
            'notes' => 'رصيد أول المدة بالمخزن الجاهز',
        ], $userId);
        $this->createAdjustment->execute([
            'item_id' => $fasia->id,
            'adjustment_type' => 'opening_stock',
            'quantity' => '120.000',
            'unit_cost' => '118.00',
            'adjustment_date' => $d(24),
            'notes' => 'أتواب متبقية من الشهر السابق',
        ], $userId);

        // 4. Purchase Invoices (fabrics with tare/rolls + supplies + 1 cancelled example)
        $this->createPurchase->execute([
            'party_id' => $eman->id,
            'supplier_invoice_ref' => '0000092',
            'invoice_date' => $d(22),
            'discount' => '500.00',
            'paid_amount' => '15000.00',
            'payment_method' => 'cash',
            'notes' => '22 توب فاسيه مكس خام صافي',
            'items' => [
                [
                    'item_id' => $fasia->id,
                    'rolls_count' => 22,
                    'gross_quantity' => '418.600',
                    'tare_weight' => '13.200',
                    'unit_price' => '122.00',
                ],
            ],
        ], $userId);

        $this->createPurchase->execute([
            'party_id' => $mahalla->id,
            'supplier_invoice_ref' => 'MHL-415',
            'invoice_date' => $d(20),
            'discount' => '0.00',
            'paid_amount' => '20000.00',
            'payment_method' => 'bank',
            'notes' => 'توريد سنجل وميلتون للموسم',
            'items' => [
                [
                    'item_id' => $single->id,
                    'rolls_count' => 15,
                    'gross_quantity' => '310.000',
                    'tare_weight' => '10.000',
                    'unit_price' => '185.00',
                ],
                [
                    'item_id' => $milton->id,
                    'rolls_count' => 10,
                    'gross_quantity' => '208.500',
                    'tare_weight' => '8.500',
                    'unit_price' => '210.00',
                ],
            ],
        ], $userId);

        $this->createPurchase->execute([
            'party_id' => $nileBags->id,
            'invoice_date' => $d(21),
            'discount' => '200.00',
            'paid_amount' => '3000.00',
            'payment_method' => 'cash',
            'items' => [
                [
                    'item_id' => $bag->id,
                    'gross_quantity' => '2000.000',
                    'unit_price' => '1.50',
                ],
                [
                    'item_id' => $poster->id,
                    'gross_quantity' => '2000.000',
                    'unit_price' => '2.00',
                ],
            ],
        ], $userId);

        $this->createPurchase->execute([
            'party_id' => $fathThreads->id,
            'invoice_date' => $d(19),
            'paid_amount' => '1500.00',
            'payment_method' => 'instapay',
            'items' => [
                [
                    'item_id' => $blackThread->id,
                    'gross_quantity' => '80.000',
                    'unit_price' => '35.00',
                ],
                [
                    'item_id' => $whiteThread->id,
                    'gross_quantity' => '50.000',
                    'unit_price' => '33.00',
                ],
            ],
        ], $userId);

        $cancelledPurchase = $this->createPurchase->execute([
            'party_id' => $eman->id,
            'invoice_date' => $d(17),
            'notes' => 'فاتورة مسجلة بالخطأ لتجربة الإلغاء',
            'items' => [
                [
                    'item_id' => $fasia->id,
                    'rolls_count' => 2,
                    'gross_quantity' => '40.000',
                    'tare_weight' => '1.000',
                    'unit_price' => '122.00',
                ],
            ],
        ], $userId);
        $this->cancelPurchase->execute((int) $cancelledPurchase->id, $userId);

        // 5. Production Batches (تقفيل شيفت)
        $this->createProductionBatch->execute([
            'finished_item_id' => $pajamaButton->id,
            'produced_quantity' => '300.000',
            'waste_kg' => '8.500',
            'batch_date' => $d(16),
            'notes' => 'شيفت صباحي — مقاسات كاملة',
            'materials' => [
                ['item_id' => $fasia->id, 'quantity_used' => '180.000'],
                ['item_id' => $bag->id, 'quantity_used' => '300.000'],
                ['item_id' => $poster->id, 'quantity_used' => '300.000'],
            ],
        ], $userId);

        $this->createProductionBatch->execute([
            'finished_item_id' => $pajamaSummer->id,
            'produced_quantity' => '240.000',
            'waste_kg' => '5.000',
            'batch_date' => $d(14),
            'notes' => 'تقفيل ألوان صيفي',
            'materials' => [
                ['item_id' => $single->id, 'quantity_used' => '110.000'],
                ['item_id' => $bag->id, 'quantity_used' => '240.000'],
                ['item_id' => $poster->id, 'quantity_used' => '240.000'],
            ],
        ], $userId);

        $this->createProductionBatch->execute([
            'finished_item_id' => $miltonTrack->id,
            'produced_quantity' => '144.000',
            'waste_kg' => '6.200',
            'batch_date' => $d(11),
            'notes' => 'دفعة شتوي أولى',
            'materials' => [
                ['item_id' => $milton->id, 'quantity_used' => '125.000'],
                ['item_id' => $bag->id, 'quantity_used' => '144.000'],
                ['item_id' => $poster->id, 'quantity_used' => '144.000'],
            ],
        ], $userId);

        // 6. Shop floor thread issues (صرف للصالة) + shelf count correction
        $this->createShopFloorIssue->execute([
            'issue_date' => $d(15),
            'notes' => 'صرف خيوط بداية الأسبوع لخطوط الخياطة',
            'items' => [
                ['item_id' => $blackThread->id, 'quantity' => '20.000'],
                ['item_id' => $whiteThread->id, 'quantity' => '15.000'],
            ],
        ], $userId);

        $this->createShopFloorIssue->execute([
            'issue_date' => $d(7),
            'notes' => 'صرف خيوط منتصف الشهر',
            'items' => [
                ['item_id' => $blackThread->id, 'quantity' => '15.000'],
                ['item_id' => $whiteThread->id, 'quantity' => '10.000'],
            ],
        ], $userId);

        // Count correction on black thread (80 - 20 - 15 = 45 system -> 41 actual on shelf)
        $this->createAdjustment->execute([
            'item_id' => $blackThread->id,
            'adjustment_type' => 'count_correction',
            'quantity' => '41.000',
            'adjustment_date' => $d(4),
            'notes' => 'جرد الرف الفعلي — استهلاك 4 بكرات بالصالة',
        ], $userId);

        // 7. Sales Invoices (stored in exact whole pieces, priced per piece or per dozen)
        $this->createSale->execute([
            'party_id' => $shaaban->id,
            'invoice_date' => $d(13),
            'packages_count' => 1,
            'paid_amount' => '5000.00',
            'payment_method' => 'cash',
            'notes' => 'استلام مباشر من المصنع',
            'items' => [
                ['item_id' => $pajamaButton->id, 'quantity' => '90', 'total_pieces' => 90, 'price_mode' => 'dozen', 'unit_price' => '1710.00'],
            ],
        ], $userId);

        $this->createSale->execute([
            'party_id' => $sayed->id,
            'invoice_date' => $d(12),
            'packages_count' => 3,
            'discount' => '350.00',
            'paid_amount' => '10000.00',
            'payment_method' => 'bank',
            'items' => [
                ['item_id' => $pajamaButton->id, 'quantity' => '120', 'total_pieces' => 120, 'price_mode' => 'dozen', 'unit_price' => '1710.00'],
                ['item_id' => $pajamaSummer->id, 'quantity' => '72', 'total_pieces' => 72, 'price_mode' => 'dozen', 'unit_price' => '1350.00'],
            ],
        ], $userId);

        $this->createSale->execute([
            'party_id' => $noor->id,
            'invoice_date' => $d(9),
            'packages_count' => 2,
            'paid_amount' => '8000.00',
            'payment_method' => 'instapay',
            'items' => [
                ['item_id' => $miltonTrack->id, 'quantity' => '60', 'total_pieces' => 60, 'price_mode' => 'dozen', 'unit_price' => '2400.00'],
                ['item_id' => $pajamaSummer->id, 'quantity' => '51', 'total_pieces' => 51, 'price_mode' => 'dozen', 'unit_price' => '1350.00'],
            ],
        ], $userId);

        $this->createSale->execute([
            'party_id' => $hoda->id,
            'invoice_date' => $d(6),
            'packages_count' => 2,
            'paid_amount' => '0.00',
            'payment_method' => 'cash',
            'notes' => 'آجل بالكامل — سداد الأسبوع القادم',
            'items' => [
                ['item_id' => $pajamaButton->id, 'quantity' => '96', 'total_pieces' => 96, 'price_mode' => 'dozen', 'unit_price' => '1720.00'],
                ['item_id' => $miltonTrack->id, 'quantity' => '42', 'total_pieces' => 42, 'price_mode' => 'dozen', 'unit_price' => '2420.00'],
            ],
        ], $userId);

        $this->createSale->execute([
            'party_id' => $shaaban->id,
            'invoice_date' => $d(2),
            'packages_count' => 1,
            'paid_amount' => '4000.00',
            'payment_method' => 'cash',
            'items' => [
                ['item_id' => $pajamaSummer->id, 'quantity' => '60', 'total_pieces' => 60, 'price_mode' => 'dozen', 'unit_price' => '1350.00'],
                ['item_id' => $pajamaButton->id, 'quantity' => '30', 'total_pieces' => 30, 'price_mode' => 'dozen', 'unit_price' => '1710.00'],
            ],
        ], $userId);

        // 8. Standalone Payments, Settlement Discount & Cheques
        $this->createPayment->execute([
            'party_id' => $sayed->id,
            'method' => 'cash',
            'amount' => '12000.00',
            'payment_date' => $d(10),
            'notes' => 'دفعة على الحساب',
        ], $userId);

        $this->createPayment->execute([
            'party_id' => $sayed->id,
            'kind' => 'discount',
            'method' => 'discount',
            'amount' => '850.00',
            'payment_date' => $d(8),
            'notes' => 'خصم شتوي',
        ], $userId);

        $clearedCheque = $this->createPayment->execute([
            'party_id' => $shaaban->id,
            'method' => 'cheque',
            'amount' => '7500.00',
            'cheque_number' => 'CHQ-4021',
            'due_date' => $d(3),
            'payment_date' => $d(10),
            'notes' => 'شيك بنكي مسحوب من البنك الأهلي',
        ], $userId);
        $this->paymentLifecycle->clearCheque((int) $clearedCheque->id, $userId);

        $this->createPayment->execute([
            'party_id' => $hoda->id,
            'method' => 'cheque',
            'amount' => '10000.00',
            'cheque_number' => 'CHQ-8890',
            'due_date' => $today->addDays(7)->format('Y-m-d'),
            'payment_date' => $d(1),
            'notes' => 'شيك آجل مستحق خلال أسبوع',
        ], $userId);

        $this->createPayment->execute([
            'party_id' => $eman->id,
            'method' => 'bank',
            'amount' => '40000.00',
            'payment_date' => $d(5),
            'notes' => 'تحويل دفعة من حساب الأقمشة',
        ], $userId);

        $this->createPayment->execute([
            'party_id' => $mahalla->id,
            'method' => 'cash',
            'amount' => '25000.00',
            'payment_date' => $d(3),
            'notes' => 'سداد نقدي بالمصنع',
        ], $userId);

        // 9. Returns (sales return with good + damaged, and purchase return)
        $this->createReturn->execute([
            'type' => 'sales_return',
            'party_id' => $sayed->id,
            'return_date' => $d(5),
            'refunded_amount' => '500.00',
            'notes' => 'مرتجع مقاسات + دستة بها عيب خياطة',
            'items' => [
                ['item_id' => $pajamaButton->id, 'quantity' => '12.000', 'unit_price' => '142.50', 'condition' => 'good'],
                ['item_id' => $pajamaSummer->id, 'quantity' => '6.000', 'unit_price' => '112.50', 'condition' => 'damaged'],
            ],
        ], $userId);

        $this->createReturn->execute([
            'type' => 'purchase_return',
            'party_id' => $eman->id,
            'return_date' => $d(4),
            'notes' => 'توب قماش به بقع صباغة',
            'items' => [
                ['item_id' => $fasia->id, 'quantity' => '18.000', 'unit_price' => '122.00'],
            ],
        ], $userId);

        // 10. Factory Daily Expenses
        $expenses = [
            ['daysAgo' => 18, 'category' => 'rent', 'description' => 'إيجار صالة المصنع والمخزن', 'amount' => '12000.00'],
            ['daysAgo' => 12, 'category' => 'salaries', 'description' => 'يوميات وسلف عمال القص والتقفيل', 'amount' => '18500.00'],
            ['daysAgo' => 9, 'category' => 'electricity', 'description' => 'فاتورة كهرباء المصنع (3 فاز)', 'amount' => '4200.00'],
            ['daysAgo' => 6, 'category' => 'transport', 'description' => 'نقل بضاعة وأقمشة من المحلة للقاهرة', 'amount' => '1650.00'],
            ['daysAgo' => 2, 'category' => 'maintenance', 'description' => 'صيانة وتزييت ماكينات الأوفر والسنجر', 'amount' => '1100.00'],
        ];

        foreach ($expenses as $exp) {
            Expense::query()->create([
                'expense_number' => $this->sequences->next('expense', 'EXP', 6),
                'expense_date' => $d($exp['daysAgo']),
                'category' => $exp['category'],
                'description' => $exp['description'],
                'amount' => $exp['amount'],
                'status' => 'posted',
                'notes' => null,
                'created_by' => $userId,
            ]);
        }

        return true;
    }
}
