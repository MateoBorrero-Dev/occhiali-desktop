import type {
  CreateOpticalFileInput,
  CreatePrescriptionBundleInput,
  UpdateOpticalFileInput,
} from './database-models';
import { parseCreateClientInput } from './client-validation';
import {
  parseCreateIntegratedOpticalJobInput,
  parseUpdateOpticalJobInput,
} from './optical-job-validation';
import {
  parseCorrectPrescriptionInput,
  parseCreatePrescriptionInput,
  parseIntegratedPrescriptionInput,
  parseIntegratedPrescriptionDetails,
  parsePrescriptionClientId,
  PrescriptionValidationError,
} from './prescription-validation';

const BUNDLE_KEYS = ['prescription', 'opticalJob'] as const;
const UPDATE_KEYS = ['opticalJob', 'prescription', 'confirmSharedPrescription'] as const;
export const OPTICAL_FILE_CLIENT_MATCH_LIMIT = 10;

function assertShape(
  value: unknown,
  keys: readonly string[],
  field: string,
): Record<string, unknown> {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !keys.includes(key))
  ) {
    throw new PrescriptionValidationError([
      { field, message: 'La solicitud integrada no es válida.' },
    ]);
  }
  return value as Record<string, unknown>;
}

export function requiresPrescriptionForProduct(product: string | null | undefined): boolean {
  const normalized = product?.trim().toLocaleLowerCase('es');
  return normalized === 'anteojos de receta' || normalized === 'anteojos recetados';
}

export function parseCreateOpticalFileInput(value: unknown): CreateOpticalFileInput {
  const record = assertShape(value, ['client', 'prescription', 'opticalJob'], 'form');
  const selection = assertShape(
    record.client,
    ['kind', 'id', 'input', 'confirmedMatchIds'],
    'clientId',
  );
  let client: CreateOpticalFileInput['client'];
  if (selection.kind === 'existing') {
    assertShape(selection, ['kind', 'id'], 'clientId');
    client = { kind: 'existing', id: parsePrescriptionClientId(selection.id) };
  } else if (selection.kind === 'new') {
    assertShape(selection, ['kind', 'input', 'confirmedMatchIds'], 'clientId');
    const ids = selection.confirmedMatchIds === undefined ? [] : selection.confirmedMatchIds;
    if (!Array.isArray(ids) || ids.length > OPTICAL_FILE_CLIENT_MATCH_LIMIT) {
      throw new PrescriptionValidationError([
        { field: 'clientId', message: 'La confirmación de coincidencias no es válida.' },
      ]);
    }
    const confirmedMatchIds = ids.map((id: unknown) => parsePrescriptionClientId(id));
    if (new Set(confirmedMatchIds).size !== confirmedMatchIds.length) {
      throw new PrescriptionValidationError([
        { field: 'clientId', message: 'La confirmación de coincidencias no es válida.' },
      ]);
    }
    client = { kind: 'new', input: parseCreateClientInput(selection.input), confirmedMatchIds };
  } else {
    throw new PrescriptionValidationError([
      { field: 'clientId', message: 'Seleccioná un cliente o ingresá uno nuevo.' },
    ]);
  }

  const opticalJob = parseCreateIntegratedOpticalJobInput(record.opticalJob);
  if (!opticalJob.workDate) {
    throw new PrescriptionValidationError([
      { field: 'workDate', message: 'Ingresá la fecha del trabajo.' },
    ]);
  }
  const requiresPrescription = requiresPrescriptionForProduct(opticalJob.product);
  if (record.prescription === null && requiresPrescription) {
    throw new PrescriptionValidationError([
      {
        field: 'prescription',
        message: 'Para anteojos de receta, incluí una receta con graduación.',
      },
    ]);
  }
  return {
    client,
    prescription:
      record.prescription === null
        ? null
        : parseIntegratedPrescriptionDetails(record.prescription, requiresPrescription),
    opticalJob,
  };
}

export function parseCreatePrescriptionBundleInput(value: unknown): CreatePrescriptionBundleInput {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new PrescriptionValidationError([
      { field: 'form', message: 'Los datos enviados no son válidos.' },
    ]);
  }
  const record = value as Record<string, unknown>;
  if (
    Object.keys(record).some((key) => !(BUNDLE_KEYS as readonly string[]).includes(key)) ||
    !Object.hasOwn(record, 'prescription') ||
    !Object.hasOwn(record, 'opticalJob')
  ) {
    throw new PrescriptionValidationError([
      { field: 'form', message: 'La solicitud integrada no es válida.' },
    ]);
  }

  const opticalJob =
    record.opticalJob === null ? null : parseCreateIntegratedOpticalJobInput(record.opticalJob);
  const requireOpticalData = opticalJob === null || opticalJob.product === 'Anteojos de receta';
  return {
    prescription: opticalJob
      ? parseIntegratedPrescriptionInput(record.prescription, requireOpticalData)
      : parseCreatePrescriptionInput(record.prescription),
    opticalJob,
  };
}

export function parseUpdateOpticalFileInput(value: unknown): UpdateOpticalFileInput {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new PrescriptionValidationError([
      { field: 'form', message: 'Los datos enviados no son válidos.' },
    ]);
  }
  const record = value as Record<string, unknown>;
  if (
    Object.keys(record).some((key) => !(UPDATE_KEYS as readonly string[]).includes(key)) ||
    !Object.hasOwn(record, 'opticalJob') ||
    !Object.hasOwn(record, 'prescription') ||
    typeof record.confirmSharedPrescription !== 'boolean'
  ) {
    throw new PrescriptionValidationError([
      { field: 'form', message: 'La solicitud de actualización integrada no es válida.' },
    ]);
  }
  return {
    opticalJob: parseUpdateOpticalJobInput(record.opticalJob),
    prescription:
      record.prescription === null
        ? null
        : parseCorrectPrescriptionInput(record.prescription, false),
    confirmSharedPrescription: record.confirmSharedPrescription,
  };
}
