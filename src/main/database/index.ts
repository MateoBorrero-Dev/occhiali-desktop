import type Database from 'better-sqlite3';
import { openSqliteDatabase } from './connection';
import { applyMigrations } from './migrations';
import { ClientRepository } from './repositories/client-repository';
import { OpticalJobRepository } from './repositories/optical-job-repository';
import { OpticalFileRepository } from './repositories/optical-file-repository';
import { PrescriptionRepository } from './repositories/prescription-repository';
import { PrescriptionValueRepository } from './repositories/prescription-value-repository';
import { TreatmentRepository } from './repositories/treatment-repository';
import { QueryRepository } from './repositories/query-repository';
import { DeliveryReceiptRepository } from './repositories/delivery-receipt-repository';
import { PrescriptionJobService } from './services/prescription-job-service';
import { registerSearchFunction } from './search';

interface MigrationRow {
  id: string;
}

export class ApplicationDatabase {
  public readonly clients: ClientRepository;
  public readonly prescriptionValues: PrescriptionValueRepository;
  public readonly prescriptions: PrescriptionRepository;
  public readonly treatments: TreatmentRepository;
  public readonly opticalJobs: OpticalJobRepository;
  public readonly opticalFiles: OpticalFileRepository;
  public readonly queries: QueryRepository;
  public readonly deliveryReceipts: DeliveryReceiptRepository;
  public readonly prescriptionJobs: PrescriptionJobService;

  private constructor(private readonly database: Database.Database) {
    registerSearchFunction(database);
    this.clients = new ClientRepository(database);
    this.prescriptionValues = new PrescriptionValueRepository(database);
    this.prescriptions = new PrescriptionRepository(database, this.prescriptionValues);
    this.treatments = new TreatmentRepository(database);
    this.opticalJobs = new OpticalJobRepository(database, this.treatments);
    this.opticalFiles = new OpticalFileRepository(database);
    this.prescriptionJobs = new PrescriptionJobService(
      database,
      this.prescriptions,
      this.opticalJobs,
      this.clients,
    );
    this.queries = new QueryRepository(database);
    this.deliveryReceipts = new DeliveryReceiptRepository(database);
  }

  public static open(filePath: string): ApplicationDatabase {
    const database = openSqliteDatabase(filePath);
    try {
      applyMigrations(database);
      return new ApplicationDatabase(database);
    } catch (error: unknown) {
      database.close();
      throw error;
    }
  }

  public reapplyMigrations(): void {
    applyMigrations(this.database);
  }

  public getAppliedMigrationIds(): string[] {
    const rows = this.database
      .prepare('SELECT id FROM schema_migrations ORDER BY id')
      .all() as MigrationRow[];
    return rows.map((row) => row.id);
  }

  public transaction<T>(operation: () => T): T {
    return this.database.transaction(operation)();
  }

  public foreignKeyViolations(): unknown[] {
    return this.database.pragma('foreign_key_check') as unknown[];
  }

  public integrityCheck(): string {
    const rows = this.database.pragma('integrity_check') as Array<{ integrity_check: string }>;
    return rows.map((row) => row.integrity_check).join(', ');
  }

  public async backupTo(filePath: string): Promise<void> {
    await this.database.backup(filePath);
  }

  public close(): void {
    if (this.database.open) {
      this.database.close();
    }
  }
}
