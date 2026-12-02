import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openSqliteDatabase } from '../../src/main/database/connection';
import { createPrescriptionIpcHandlers } from '../../src/main/ipc/prescription-handlers';
import type { CreateOpticalFileInput } from '../../src/shared/database-models';
import { createTestDatabase, destroyTestDatabase, type TestDatabase } from './helpers';

const newClient = {
  kind: 'new',
  input: { firstName: 'Álba', lastName: 'Ficticia', phone: '(351) 000-1122' },
} as const;

function request(
  client: CreateOpticalFileInput['client'] = newClient,
  hasPrescription = true,
): CreateOpticalFileInput {
  return {
    client,
    prescription: hasPrescription
      ? {
          prescriptionDate: '2025-04-09',
          values: [
            { distance: 'FAR', eye: 'OD', sphere: '-1,25', cylinder: '0', axis: 90, dip: '30,5' },
            { distance: 'FAR', eye: 'OI', sphere: '1,25', dip: '30' },
            { distance: 'NEAR', eye: 'OD', height: '17,25' },
            { distance: 'NEAR', eye: 'OI', sphere: '0', dip: '0' },
          ],
        }
      : null,
    opticalJob: {
      workDate: '2025-04-09',
      jobNumber: 'QA-ETAPA-4',
      product: hasPrescription ? 'Anteojos de receta' : 'Lentes de sol',
      lens: 'Cristal de prueba',
      frameModel: 'Armazón ficticio',
      observations: 'Observación ficticia',
      treatmentNames: ['Tratamiento sintético QA'],
    },
  };
}

function snapshot(path: string) {
  const db = openSqliteDatabase(path);
  try {
    const tables = [
      'clients',
      'prescriptions',
      'prescription_values',
      'optical_jobs',
      'optical_job_treatments',
      'treatments',
      'sqlite_sequence',
    ];
    return tables.map((table) => db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all());
  } finally {
    db.close();
  }
}

describe('Occhiali 1.3: alta unificada con cliente opcionalmente nuevo', () => {
  let context: TestDatabase;

  beforeEach(() => {
    context = createTestDatabase();
  });
  afterEach(() => {
    destroyTestDatabase(context);
  });

  it.each([
    ['nuevo', true],
    ['existente', true],
    ['nuevo', false],
    ['existente', false],
  ] as const)('crea la ficha para cliente %s con receta=%s', (kind, hasPrescription) => {
    const { database } = context;
    const existing = kind === 'existente' ? database.clients.create(newClient.input) : null;
    const result = database.prescriptionJobs.createFile(
      request(existing ? { kind: 'existing', id: existing.id } : newClient, hasPrescription),
    );
    const { opticalJob, prescription } = result;
    expect(database.clients.list()).toHaveLength(1);
    expect(opticalJob.clientId).toBe(existing?.id ?? database.clients.list()[0]?.id);
    expect(database.clients.getById(opticalJob.clientId)?.birthDate).toBeNull();
    expect(opticalJob).toMatchObject({
      prescriptionId: prescription?.id ?? null,
      workDate: '2025-04-09',
      lens: 'Cristal de prueba',
      frameModel: 'Armazón ficticio',
      observations: 'Observación ficticia',
      treatments: [{ name: 'Tratamiento sintético QA' }],
    });
    expect(database.prescriptions.listByClient(opticalJob.clientId)).toHaveLength(
      hasPrescription ? 1 : 0,
    );
    if (hasPrescription) {
      expect(database.prescriptions.getById(prescription!.id)).toMatchObject({
        clientId: opticalJob.clientId,
        prescriptionDate: opticalJob.workDate,
        values: [
          { distance: 'FAR', eye: 'OD', sphere: '-1.25', cylinder: '0.00', axis: 90, dip: '30.50' },
          { distance: 'FAR', eye: 'OI', sphere: '1.25', dip: '30.00' },
          { distance: 'NEAR', eye: 'OD', height: '17.25' },
          { distance: 'NEAR', eye: 'OI', sphere: '0.00', dip: '0.00' },
        ],
      });
    } else {
      expect(prescription).toBeNull();
    }
    expect(database.opticalJobs.getById(opticalJob.id)).toEqual(opticalJob);
    expect(database.foreignKeyViolations()).toEqual([]);
  });

  it('conserva la fecha de nacimiento y las fechas históricas distintas al agregar otra ficha', () => {
    const { database } = context;
    const client = database.clients.create({ ...newClient.input, birthDate: '1985-04-12' });
    const input = request({ kind: 'existing', id: client.id });
    const historical = database.prescriptionJobs.create({
      prescription: { ...input.prescription!, clientId: client.id, prescriptionDate: '2024-03-04' },
      opticalJob: { ...input.opticalJob, workDate: '2024-03-05', jobNumber: 'QA-HISTORICA' },
    });

    database.prescriptionJobs.createFile(input);

    expect(database.clients.getById(client.id)).toEqual(client);
    expect(database.prescriptions.getById(historical.prescription.id)).toEqual(
      historical.prescription,
    );
    expect(database.opticalJobs.getById(historical.opticalJob!.id)).toEqual(historical.opticalJob);
  });

  it('rechaza DNI duplicado aunque se envíe con otro formato', () => {
    const { database, filePath } = context;
    database.clients.create({ ...newClient.input, documentNumber: '30555123' });
    const before = snapshot(filePath);
    const result = createPrescriptionIpcHandlers(database).createFile(
      request({
        kind: 'new',
        input: { ...newClient.input, documentNumber: '30.555.123' },
      }),
    );
    expect(result).toMatchObject({ ok: false, error: { code: 'DUPLICATE_DOCUMENT' } });
    expect(snapshot(filePath)).toEqual(before);
  });

  it('advierte coincidencias normalizadas por nombre o teléfono y exige confirmar la lista vigente', () => {
    const { database, filePath } = context;
    const byName = database.clients.create({ firstName: 'ALBA', lastName: 'FICTICIA' });
    const byPhone = database.clients.create({
      firstName: 'Persona',
      lastName: 'Distinta',
      phone: '351 000 1122',
    });
    const ipc = createPrescriptionIpcHandlers(database);
    const before = snapshot(filePath);
    expect(ipc.createFile(request())).toMatchObject({
      ok: false,
      error: {
        code: 'POSSIBLE_DUPLICATE_CLIENT',
        clientMatches: [{ id: byName.id }, { id: byPhone.id }],
      },
    });
    expect(ipc.createFile(request({ ...newClient, confirmedMatchIds: [byName.id] }))).toMatchObject(
      {
        ok: false,
        error: { code: 'POSSIBLE_DUPLICATE_CLIENT' },
      },
    );
    expect(snapshot(filePath)).toEqual(before);
    const separate = database.prescriptionJobs.createFile(
      request({
        ...newClient,
        confirmedMatchIds: [byName.id, byPhone.id],
      }),
    );
    expect([byName.id, byPhone.id]).not.toContain(separate.opticalJob.clientId);
    expect(database.clients.list()).toHaveLength(3);
  });

  it('rechaza seleccionar un cliente archivado y lo señala en las coincidencias', () => {
    const { database, filePath } = context;
    const client = database.clients.create(newClient.input);
    database.clients.archive(client.id);
    const before = snapshot(filePath);
    const ipc = createPrescriptionIpcHandlers(database);
    expect(ipc.createFile(request({ kind: 'existing', id: client.id }, false))).toMatchObject({
      ok: false,
      error: { code: 'ARCHIVED_CLIENT' },
    });
    expect(ipc.createFile(request())).toMatchObject({
      ok: false,
      error: {
        code: 'POSSIBLE_DUPLICATE_CLIENT',
        clientMatches: [{ id: client.id, isArchived: true }],
      },
    });
    expect(snapshot(filePath)).toEqual(before);
  });

  it('respeta la unicidad del número de una ficha anterior sin dejar altas parciales', () => {
    const { database, filePath } = context;
    const old = database.clients.create({ firstName: 'Cliente', lastName: 'Anterior' });
    const legacy = database.opticalJobs.createWithTreatments({
      clientId: old.id,
      jobNumber: 'QA-ETAPA-4',
    });
    const before = snapshot(filePath);
    expect(createPrescriptionIpcHandlers(database).createFile(request())).toMatchObject({
      ok: false,
      error: { code: 'DUPLICATE_JOB_NUMBER' },
    });
    expect(snapshot(filePath)).toEqual(before);
    expect(database.opticalJobs.getById(legacy.id)).toEqual(legacy);
  });

  it('valida el formulario y el contrato IPC antes de dar de alta el cliente', () => {
    const { database, filePath } = context;
    const ipc = createPrescriptionIpcHandlers(database);
    const before = snapshot(filePath);
    const input = request();
    expect(
      ipc.createFile(request({ kind: 'new', input: { firstName: '', lastName: 'Ficticia' } })),
    ).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION', fields: { 'newClient.firstName': 'El nombre es obligatorio.' } },
    });
    expect(
      ipc.createFile({ ...input, opticalJob: { ...input.opticalJob, workDate: '2025-02-30' } }),
    ).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION', fields: { workDate: 'Ingresá una fecha de trabajo válida.' } },
    });
    expect(ipc.createFile({ ...input, prescription: null })).toMatchObject({
      ok: false,
      error: {
        code: 'VALIDATION',
        fields: { prescription: 'Para anteojos de receta, incluí una receta con graduación.' },
      },
    });
    expect(ipc.createFile({ ...input, client: { ...newClient, id: 1 } })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' },
    });
    expect(ipc.createFile(input, 'argumento adicional')).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' },
    });
    expect(snapshot(filePath)).toEqual(before);
  });

  it.each([
    ['AFTER INSERT ON clients', 'durante alta del cliente'],
    ['BEFORE INSERT ON prescriptions', 'después del cliente y antes de la receta'],
    ['BEFORE INSERT ON optical_jobs', 'después de la receta y antes de la ficha'],
    ['BEFORE INSERT ON optical_job_treatments', 'al guardar las relaciones de tratamientos'],
  ])('revierte filas y secuencias si falla %s (%s)', (trigger, step) => {
    const { database, filePath } = context;
    const existing = database.clients.create({ firstName: 'Cliente', lastName: 'Anterior' });
    database.opticalJobs.createWithTreatments({ clientId: existing.id, jobNumber: 'QA-PREVIA' });
    const aux = openSqliteDatabase(filePath);
    try {
      aux.exec(`CREATE TRIGGER fail_unified ${trigger} BEGIN
        SELECT RAISE(ABORT, 'Fallo ficticio ${step}');
      END;`);
    } finally {
      aux.close();
    }
    const before = snapshot(filePath);
    expect(() => database.prescriptionJobs.createFile(request())).toThrow(`Fallo ficticio ${step}`);
    expect(snapshot(filePath)).toEqual(before);
    expect(database.integrityCheck()).toBe('ok');
    expect(database.foreignKeyViolations()).toEqual([]);
  });
});
