<?php

declare(strict_types=1);

namespace App\Providers;

use App\Modules\Attachments\Console\PurgeDeletedAttachmentsCommand;
use App\Modules\Auth\Actions\SeedFactoryOwnerAction;
use App\Modules\Auth\Models\User;
use App\Modules\Catalog\Contracts\ItemPriceReaderInterface;
use App\Modules\Catalog\Services\EloquentItemPriceReader;
use App\Modules\Factory\Console\CheckSecurityCommand;
use App\Modules\Factory\Console\CleanupIdempotencyKeysCommand;
use App\Modules\Factory\Console\MigrateFactoriesCommand;
use App\Modules\Factory\Console\ReconcileFactoriesCommand;
use App\Modules\Factory\Console\SeedDemoFactoriesCommand;
use App\Modules\Factory\Console\SeedFactoriesCommand;
use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use App\Modules\Factory\Contracts\FactoryContextInterface;
use App\Modules\Factory\Contracts\FactoryDatabaseProvisionerInterface;
use App\Modules\Factory\Contracts\FactoryDisplayProfileReaderInterface;
use App\Modules\Factory\Contracts\FactoryRegistryInterface;
use App\Modules\Factory\Services\ConfigFactoryRegistry;
use App\Modules\Factory\Services\FactoryConnectionSwitcher;
use App\Modules\Factory\Services\FactoryContext;
use App\Modules\Factory\Services\FactoryDatabaseProvisioner;
use App\Modules\Factory\Services\FactorySeedingOrchestrator;
use App\Modules\Inventory\Contracts\StockBucketServiceInterface;
use App\Modules\Inventory\Contracts\StockLotIssuerInterface;
use App\Modules\Inventory\Contracts\StockLotQueryInterface;
use App\Modules\Inventory\Contracts\StockLotReceiverInterface;
use App\Modules\Inventory\Services\DamagedLotLedgerService;
use App\Modules\Inventory\Services\IssueStockLotService;
use App\Modules\Inventory\Services\ReceiveStockLotService;
use App\Modules\Inventory\Services\StockBucketService;
use App\Modules\Inventory\Services\StockLotQueryService;
use App\Modules\Parties\Contracts\OpeningBalanceManagerInterface;
use App\Modules\Parties\Contracts\PartyLastPriceResolverInterface;
use App\Modules\Parties\Contracts\PartyLedgerInterface;
use App\Modules\Parties\Services\DefaultPartyLastPriceResolver;
use App\Modules\Parties\Services\OpeningBalanceLedgerWriter;
use App\Modules\Parties\Services\PartyLedgerService;
use App\Modules\Payments\Contracts\PaymentRecorderInterface;
use App\Modules\Payments\Services\PaymentRecorderService;
use App\Modules\Purchases\Contracts\PurchasePriceReaderInterface;
use App\Modules\Purchases\Services\EloquentPurchasePriceReader;
use App\Modules\Returns\Console\RepairLegacyReturnCogsCommand;
use App\Modules\Sales\Contracts\SalesPriceReaderInterface;
use App\Modules\Sales\Services\EloquentSalesPriceReader;
use App\Modules\Settings\Actions\GetFactorySettingsAction;
use App\Modules\Settings\Actions\SeedFactorySettingsAction;
use App\Modules\Settings\Contracts\FactorySettingsProviderInterface;
use App\Modules\Settings\Services\DatabaseFactoryDisplayProfileReader;
use App\Support\Sequences\NumberSequenceInterface;
use App\Support\Sequences\NumberSequenceService;
use Illuminate\Support\ServiceProvider;
use Laravel\Sanctum\PersonalAccessToken;
use Laravel\Sanctum\Sanctum;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->scoped(FactoryContextInterface::class, FactoryContext::class);
        $this->app->singleton(FactoryRegistryInterface::class, ConfigFactoryRegistry::class);
        $this->app->scoped(FactoryConnectionSwitcherInterface::class, FactoryConnectionSwitcher::class);
        $this->app->scoped(FactoryDatabaseProvisionerInterface::class, FactoryDatabaseProvisioner::class);
        $this->app->scoped(FactoryDisplayProfileReaderInterface::class, DatabaseFactoryDisplayProfileReader::class);
        $this->app->scoped(FactorySettingsProviderInterface::class, GetFactorySettingsAction::class);
        $this->app->scoped(PartyLedgerInterface::class, PartyLedgerService::class);
        $this->app->scoped(OpeningBalanceManagerInterface::class, OpeningBalanceLedgerWriter::class);
        $this->app->scoped(ItemPriceReaderInterface::class, EloquentItemPriceReader::class);
        $this->app->scoped(PurchasePriceReaderInterface::class, EloquentPurchasePriceReader::class);
        $this->app->scoped(SalesPriceReaderInterface::class, EloquentSalesPriceReader::class);
        $this->app->scoped(PaymentRecorderInterface::class, PaymentRecorderService::class);
        $this->app->scoped(StockLotQueryInterface::class, StockLotQueryService::class);
        $this->app->scoped(StockLotReceiverInterface::class, ReceiveStockLotService::class);
        $this->app->scoped(StockLotIssuerInterface::class, IssueStockLotService::class);
        $this->app->scoped(StockBucketServiceInterface::class, StockBucketService::class);
        $this->app->scoped(DamagedLotLedgerService::class);
        $this->app->scoped(PartyLastPriceResolverInterface::class, DefaultPartyLastPriceResolver::class);
        $this->app->singleton(NumberSequenceInterface::class, NumberSequenceService::class);

        $this->app->scoped(FactorySeedingOrchestrator::class, function ($app): FactorySeedingOrchestrator {
            return new FactorySeedingOrchestrator(
                $app->make(FactoryConnectionSwitcherInterface::class),
                $app->make(FactoryContextInterface::class),
                [
                    $app->make(SeedFactorySettingsAction::class),
                    $app->make(SeedFactoryOwnerAction::class),
                ],
            );
        });
    }

    public function boot(): void
    {
        Sanctum::authenticateAccessTokensUsing(static function (PersonalAccessToken $accessToken, bool $isValid): bool {
            if (! $isValid) {
                return false;
            }

            $tokenable = $accessToken->tokenable;

            return $tokenable instanceof User && $tokenable->is_active;
        });

        if ($this->app->runningInConsole()) {
            $this->commands([
                MigrateFactoriesCommand::class,
                SeedFactoriesCommand::class,
                SeedDemoFactoriesCommand::class,
                ReconcileFactoriesCommand::class,
                CleanupIdempotencyKeysCommand::class,
                CheckSecurityCommand::class,
                RepairLegacyReturnCogsCommand::class,
                PurgeDeletedAttachmentsCommand::class,
            ]);
        }
    }
}
