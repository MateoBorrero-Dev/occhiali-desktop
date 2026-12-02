import type { OpticalJobIpcError, OpticalJobIpcResult } from '../../../shared/ipc-contracts';
import type { ColorType, FrameCondition, FrameMaterial } from '../../../shared/database-models';
import { formatPrescriptionDate } from './prescription-api';

export class OpticalJobRequestError extends Error {
  public constructor(public readonly detail: OpticalJobIpcError) {
    super(detail.message);
    this.name = 'OpticalJobRequestError';
  }
}

export function unwrapOpticalJobResult<T>(result: OpticalJobIpcResult<T>): T {
  if (!result.ok) throw new OpticalJobRequestError(result.error);
  return result.data;
}

const workDateInputFormatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Argentina/Cordoba',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

export function todayInArgentina(now = new Date()): string {
  return workDateInputFormatter.format(now);
}

export function formatWorkDate(value: string | null): string {
  return value ? formatPrescriptionDate(value) : 'Sin informar';
}

export function frameConditionLabel(value: FrameCondition | null): string {
  if (value === 'NEW') return 'Nuevo';
  if (value === 'USED') return 'Propio';
  return 'Sin especificar';
}

export function frameMaterialLabel(value: FrameMaterial | null): string {
  if (value === 'ZILO') return 'Zilo';
  if (value === 'METAL') return 'Metal';
  return 'Sin especificar';
}

export function colorTypeLabel(value: ColorType | null): string {
  if (value === 'FULL') return 'Color pleno';
  if (value === 'GRADIENT') return 'Color degradé';
  return 'Sin especificar';
}
