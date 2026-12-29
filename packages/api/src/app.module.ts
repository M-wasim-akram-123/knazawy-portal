import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { AirlinesModule } from './airlines/airlines.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { BillsModule } from './bills/bills.module';
import { BranchesModule } from './branches/branches.module';
import { CatalogueModule } from './catalogue/catalogue.module';
import { DeliveriesModule } from './deliveries/deliveries.module';
import { DisputesModule } from './disputes/disputes.module';
import { ForecastModule } from './forecast/forecast.module';
import { HealthModule } from './health/health.module';
import { InvoicesModule } from './invoices/invoices.module';
import { ItemsModule } from './items/items.module';
import { LedgerModule } from './ledger/ledger.module';
import { LocationsModule } from './locations/locations.module';
import { MealCostsModule } from './meal-costs/meal-costs.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PosModule } from './pos/pos.module';
import { PosSetupModule } from './pos-setup/pos-setup.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProductionModule } from './production/production.module';
import { PurchasesModule } from './purchases/purchases.module';
import { RateCardsModule } from './rate-cards/rate-cards.module';
import { ReceiptsModule } from './receipts/receipts.module';
import { RecipesModule } from './recipes/recipes.module';
import { ReportsModule } from './reports/reports.module';
import { RequestsModule } from './requests/requests.module';
import { RoomBoardModule } from './room-board/room-board.module';
import { RoomInvoicesModule } from './room-invoices/room-invoices.module';
import { RoomRequestsModule } from './room-requests/room-requests.module';
import { RoomSetupModule } from './room-setup/room-setup.module';
import { StockModule } from './stock/stock.module';
import { SupplierInvoicesModule } from './supplier-invoices/supplier-invoices.module';
import { SuppliersModule } from './suppliers/suppliers.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
    }),
    PrismaModule,
    AuditModule,
    AuthModule,
    AirlinesModule,
    HealthModule,
    InvoicesModule,
    LedgerModule,
    ItemsModule,
    SuppliersModule,
    UsersModule,
    LocationsModule,
    PurchasesModule,
    ReceiptsModule,
    BillsModule,
    SupplierInvoicesModule,
    BranchesModule,
    CatalogueModule,
    DeliveriesModule,
    DisputesModule,
    ForecastModule,
    NotificationsModule,
    RecipesModule,
    ReportsModule,
    ProductionModule,
    MealCostsModule,
    RequestsModule,
    RoomSetupModule,
    RoomBoardModule,
    RoomRequestsModule,
    RoomInvoicesModule,
    RateCardsModule,
    StockModule,
    PosSetupModule,
    PosModule,
  ],
})
export class AppModule {}
