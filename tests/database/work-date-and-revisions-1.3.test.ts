import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ApplicationDatabase } from '../../src/main/database';
import { openSqliteDatabase } from '../../src/main/database/connection';
import { applyMigrations, getAvailableMigrations } from '../../src/main/database/migrations';
import { parseCreateOpticalJobInput } from '../../src/shared/optical-job-validation';
import { createTestDatabase, destroyTestDatabase, TEST_CLIENT, type TestDatabase } from './helpers';

const migrationId = '008_work_date_and_optional_revision_reason';
const stableMigrations = getAvailableMigrations().slice(0, 7);

function makeVersion12Fixture(path: string) {
  const db = openSqliteDatabase(path);
  applyMigrations(db, stableMigrations);
  db.exec(`
    INSERT INTO clients (id, first_name, last_name) VALUES (1, 'Cliente', 'Ficticio');
    INSERT INTO prescriptions (id, client_id, prescription_date) VALUES (5, 1, '2025-01-20');
    INSERT INTO prescription_values (prescription_id, distance, eye, sphere) VALUES (5, 'FAR', 'OD', 250);
    INSERT INTO optical_jobs (id, client_id, prescription_id, created_at, updated_at, frame_model)
      VALUES (12, 1, 5, '2026-01-01T12:00:00Z', '2026-01-02T12:00:00Z', 'Modelo ficticio'),
             (15, 1, NULL, '2026-01-03T12:00:00Z', '2026-01-03T12:00:00Z', NULL);
    INSERT INTO prescription_revisions
        (id, prescription_id, revision_number, reason, prescription_date, corrected_at, addition_od, notes)
      VALUES (7, 5, 1, 'Corrección anterior', '2025-01-19', '2026-01-02T12:00:00Z', 125, 'Nota histórica');
    INSERT INTO prescription_revision_values (id, revision_id, distance, eye, dip, sphere)
      VALUES (9, 7, 'FAR', 'OD', 3025, 150);
    UPDATE sqlite_sequence SET seq = 100
      WHERE name IN ('prescription_revisions', 'prescription_revision_values');
  `);
  return db;
}

describe('Occhiali 1.3: fecha de trabajo y motivo opcional', () => {
  let context: TestDatabase;

  beforeEach(() => {
    context = createTestDatabase();
  });

  afterEach(() => {
    destroyTestDatabase(context);
  });

  it('migra 007 → 008 preservando datos, índices, relaciones y secuencias', () => {
    const path = join(context.directory, 'version-1.2.sqlite3');
    const db = makeVersion12Fixture(path);
    try {
      const revisions = db.prepare('SELECT * FROM prescription_revisions').all();
      const values = db.prepare('SELECT * FROM prescription_revision_values').all();
      const jobs = db.prepare('SELECT * FROM optical_jobs ORDER BY id').all();
      const indices = db
        .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index' ORDER BY name")
        .all();
      applyMigrations(db);
      expect(db.prepare('SELECT * FROM prescription_revisions').all()).toEqual(revisions);
      expect(db.prepare('SELECT * FROM prescription_revision_values').all()).toEqual(values);
      expect(db.prepare('SELECT * FROM optical_jobs ORDER BY id').all()).toEqual(
        jobs.map((job) => ({ ...(job as Record<string, unknown>), work_date: null })),
      );
      expect(
        db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index' ORDER BY name").all(),
      ).toEqual(indices);
      expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
      expect(db.pragma('foreign_key_check')).toEqual([]);
      expect(db.pragma('integrity_check', { simple: true })).toBe('ok');
      expect(db.prepare('SELECT id FROM schema_migrations WHERE id = ?').get(migrationId)).toEqual({
        id: migrationId,
      });
      applyMigrations(db);
      expect(db.prepare('SELECT * FROM prescription_revisions').all()).toEqual(revisions);
    } finally {
      db.close();
    }
    const upgraded = ApplicationDatabase.open(path);
    try {
      expect(
        upgraded.opticalFiles.search().items.map(({ jobId, fileDate }) => [jobId, fileDate]),
      ).toEqual([
        [12, '2025-01-20'],
        [15, null],
      ]);
      expect(upgraded.opticalJobs.getById(12)?.workDate).toBeNull();
      upgraded.prescriptionJobs.update(12, {
        opticalJob: { prescriptionId: 5, frameModel: 'Modelo ficticio' },
        prescription: {
          prescriptionDate: '2025-01-20',
          values: [{ distance: 'FAR', eye: 'OD', sphere: '3' }],
        },
        confirmSharedPrescription: false,
      });
      const [latest, historical] = upgraded.prescriptions.listRevisions(5);
      expect(latest).toMatchObject({ id: 101, revisionNumber: 2, reason: null });
      expect(latest?.values[0]).toMatchObject({ id: 101, sphere: '2.50' });
      expect(historical).toMatchObject({
        id: 7,
        reason: 'Corrección anterior',
        correctedAt: '2026-01-02T12:00:00Z',
        additionOd: '1.25',
        notes: 'Nota histórica',
      });
      expect(historical?.values[0]).toMatchObject({ id: 9, dip: '30.25' });
      expect(upgraded.foreignKeyViolations()).toEqual([]);
    } finally {
      upgraded.close();
    }
  });

  it('revierte también el esquema si falla el registro de la migración', () => {
    const db = makeVersion12Fixture(join(context.directory, 'rollback-1.2.sqlite3'));
    try {
      db.exec(`
        CREATE TRIGGER refuse_008 BEFORE INSERT ON schema_migrations
        WHEN NEW.id = '${migrationId}' BEGIN
          SELECT RAISE(ABORT, 'Fallo de migración simulado');
        END;
      `);
      const schemaBefore = db.prepare('SELECT * FROM sqlite_master ORDER BY name').all();
      const revisions = db.prepare('SELECT * FROM prescription_revisions').all();
      const values = db.prepare('SELECT * FROM prescription_revision_values').all();
      const sequences = db.prepare('SELECT * FROM sqlite_sequence ORDER BY name').all();
      const jobs = db.prepare('SELECT * FROM optical_jobs ORDER BY id').all();
      expect(() => applyMigrations(db)).toThrow('Fallo de migración simulado');
      expect(db.prepare('SELECT * FROM sqlite_master ORDER BY name').all()).toEqual(schemaBefore);
      expect(db.prepare('SELECT * FROM prescription_revisions').all()).toEqual(revisions);
      expect(db.prepare('SELECT * FROM prescription_revision_values').all()).toEqual(values);
      expect(db.prepare('SELECT * FROM sqlite_sequence ORDER BY name').all()).toEqual(sequences);
      expect(db.prepare('SELECT * FROM optical_jobs ORDER BY id').all()).toEqual(jobs);
      expect(db.prepare('SELECT id FROM schema_migrations').all()).toHaveLength(7);
      expect(db.pragma('foreign_key_check')).toEqual([]);
      expect(db.pragma('integrity_check', { simple: true })).toBe('ok');
    } finally {
      db.close();
    }
  });

  it('conserva la fecha de trabajo propia de cada ficha y ordena por fecha efectiva', () => {
    const { database } = context;
    const client = database.clients.create(TEST_CLIENT);
    const { prescription, opticalJob: first } = database.prescriptionJobs.create({
      prescription: {
        clientId: client.id,
        prescriptionDate: '2025-05-01',
        values: [{ distance: 'FAR', eye: 'OD', sphere: '2' }],
      },
      opticalJob: { jobNumber: 'PRIMERA', workDate: '2025-08-01' },
    });
    const second = database.opticalJobs.createWithTreatments({
      clientId: client.id,
      prescriptionId: prescription.id,
      jobNumber: 'SEGUNDA',
      workDate: '2025-02-01',
    });
    const withoutPrescription = database.opticalJobs.createWithTreatments({
      clientId: client.id,
      jobNumber: 'INDEPENDIENTE',
      workDate: '2025-01-01',
    });
    expect(database.opticalJobs.getById(withoutPrescription.id)).toMatchObject({
      prescriptionId: null,
      workDate: '2025-01-01',
    });
    const edited = database.prescriptionJobs.update(second.id, {
      opticalJob: {
        prescriptionId: prescription.id,
        jobNumber: second.jobNumber,
        workDate: '2025-11-09',
      },
      prescription: null,
      confirmSharedPrescription: false,
    });
    expect(edited.opticalJob.createdAt).toBe(second.createdAt);
    expect(edited.opticalJob.workDate).toBe('2025-11-09');
    expect(edited.prescriptionRevisionCreated).toBe(false);
    expect(database.prescriptions.getById(prescription.id)?.prescriptionDate).toBe('2025-05-01');
    expect(database.opticalJobs.getById(first!.id)?.workDate).toBe('2025-08-01');
    expect(
      database.opticalJobs.update(second.id, {
        prescriptionId: prescription.id,
        jobNumber: second.jobNumber,
        observations: 'Prueba',
      }).workDate,
    ).toBe('2025-11-09');
    const ids = [second.id, first!.id, withoutPrescription.id];
    expect(database.opticalFiles.search().items.map((row) => row.jobId)).toEqual(ids);
    expect(
      database.opticalFiles.search({ clientId: client.id, limit: 1, offset: 1 }).items[0]?.jobId,
    ).toBe(first!.id);
    expect(
      database.opticalJobs.listByClientPage({ clientId: client.id }).items.map((row) => row.id),
    ).toEqual(ids);
  });

  it('valida fechas reales sin convertirlas en timestamps', () => {
    expect(parseCreateOpticalJobInput({ clientId: 1, workDate: '2024-02-29' }).workDate).toBe(
      '2024-02-29',
    );
    for (const workDate of ['2025-02-29', '2025-13-01', '2025-01-01T00:00:00Z']) {
      expect(() => parseCreateOpticalJobInput({ clientId: 1, workDate })).toThrow(
        'fecha de trabajo',
      );
    }
  });
});
