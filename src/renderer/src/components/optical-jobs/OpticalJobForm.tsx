import { Save, Search, UserRoundPlus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type {
  Client,
  CreateOpticalJobInput,
  OpticalJob,
  PrescriptionSummary,
  UpdateOpticalJobInput,
} from '../../../../shared/database-models';
import {
  OPTICAL_JOB_FIELD_LIMITS,
  OpticalJobValidationError,
  parseCreateOpticalJobInput,
  parseUpdateOpticalJobInput,
} from '../../../../shared/optical-job-validation';
import { unwrapClientResult } from '../../lib/client-api';
import { OpticalJobRequestError, todayInArgentina } from '../../lib/optical-job-api';
import { formatPrescriptionDate, unwrapPrescriptionResult } from '../../lib/prescription-api';
import { Button } from '../ui/Button';
import { buttonStyles } from '../ui/buttonStyles';
import { Card } from '../ui/Card';

interface OpticalJobFormProps {
  fixedClient?: Client;
  initialJob?: OpticalJob;
  lockPrescription?: boolean;
  submitLabel: string;
  onSubmit: (input: CreateOpticalJobInput | UpdateOpticalJobInput) => Promise<OpticalJob>;
  onCancel: () => void;
}

interface FormValues {
  clientId: string;
  prescriptionId: string;
  workDate: string;
  jobNumber: string;
  product: string;
  lens: string;
  brand: string;
  frameCondition: string;
  frameMaterial: string;
  frameModel: string;
  productColor: string;
  supplier: string;
  colorType: string;
  observations: string;
  treatmentNames: string;
}

type FormErrors = Record<string, string | undefined>;

const inputClassName =
  'mt-2 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-950 shadow-sm outline-none transition focus:border-teal-700 focus:ring-3 focus:ring-teal-100 aria-[invalid=true]:border-red-600';

function initialValues(client?: Client, job?: OpticalJob): FormValues {
  return {
    clientId: String(client?.id ?? job?.clientId ?? ''),
    prescriptionId: job?.prescriptionId?.toString() ?? '',
    workDate: job ? (job.workDate ?? '') : todayInArgentina(),
    jobNumber: job?.jobNumber ?? '',
    product: job?.product ?? '',
    lens: job?.lens ?? '',
    brand: job?.brand ?? '',
    frameCondition: job?.frameCondition ?? '',
    frameMaterial: job?.frameMaterial ?? '',
    frameModel: job?.frameModel ?? '',
    productColor: job?.productColor ?? '',
    supplier: job?.supplier ?? '',
    colorType: job?.colorType ?? '',
    observations: job?.observations ?? '',
    treatmentNames: job?.treatments.map((item) => item.name).join('\n') ?? '',
  };
}

function errorsFromValidation(error: OpticalJobValidationError): FormErrors {
  return Object.fromEntries(error.issues.map((issue) => [issue.field, issue.message]));
}

function FieldError({ message }: { message?: string }): React.JSX.Element | null {
  return message ? (
    <p className="mt-1.5 text-xs font-semibold text-red-700" role="alert">
      {message}
    </p>
  ) : null;
}

export function OpticalJobForm({
  fixedClient,
  initialJob,
  lockPrescription = false,
  submitLabel,
  onSubmit,
  onCancel,
}: OpticalJobFormProps): React.JSX.Element {
  const [values, setValues] = useState<FormValues>(() => initialValues(fixedClient, initialJob));
  const [selectedClient, setSelectedClient] = useState<Client | undefined>(fixedClient);
  const [clientQuery, setClientQuery] = useState('');
  const [clientResults, setClientResults] = useState<Client[]>([]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionSummary[]>([]);
  const [prescriptionTotal, setPrescriptionTotal] = useState(0);
  const [prescriptionsLoading, setPrescriptionsLoading] = useState(
    !lockPrescription && Boolean(fixedClient || initialJob),
  );
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const clientSearchSequence = useRef(0);
  const prescriptionSequence = useRef(0);
  const editing = Boolean(initialJob);

  useEffect(() => {
    if (fixedClient || editing || clientQuery.trim().length < 2) {
      clientSearchSequence.current += 1;
      return;
    }
    const timer = window.setTimeout(() => {
      const request = ++clientSearchSequence.current;
      void window.optica.clients
        .list({ query: clientQuery, status: 'active', limit: 10, offset: 0 })
        .then(unwrapClientResult)
        .then((page) => {
          if (clientSearchSequence.current === request) setClientResults(page.items);
        })
        .catch(() =>
          setErrors((current) => ({ ...current, clientId: 'No se pudo buscar clientes.' })),
        );
    }, 300);
    return () => window.clearTimeout(timer);
  }, [clientQuery, editing, fixedClient]);

  useEffect(() => {
    if (lockPrescription) {
      prescriptionSequence.current += 1;
      return;
    }
    const clientId = Number(values.clientId);
    if (!Number.isSafeInteger(clientId) || clientId < 1) {
      prescriptionSequence.current += 1;
      return;
    }
    let active = true;
    const request = ++prescriptionSequence.current;
    void window.optica.prescriptions
      .listByClient({ clientId, limit: 50, offset: 0 })
      .then(unwrapPrescriptionResult)
      .then((page) => {
        if (active && prescriptionSequence.current === request) {
          setPrescriptions(page.items);
          setPrescriptionTotal(page.total);
          setPrescriptionsLoading(false);
        }
      })
      .catch(() => {
        if (active && prescriptionSequence.current === request) {
          setPrescriptionsLoading(false);
          setErrors((current) => ({
            ...current,
            prescriptionId: 'No se pudieron cargar las recetas del cliente.',
          }));
        }
      });
    return () => {
      active = false;
    };
  }, [lockPrescription, values.clientId]);

  const loadMorePrescriptions = (): void => {
    const clientId = Number(values.clientId);
    if (!Number.isSafeInteger(clientId) || prescriptionsLoading) return;
    const request = ++prescriptionSequence.current;
    setPrescriptionsLoading(true);
    void window.optica.prescriptions
      .listByClient({ clientId, limit: 50, offset: prescriptions.length })
      .then(unwrapPrescriptionResult)
      .then((page) => {
        if (prescriptionSequence.current === request) {
          setPrescriptions((current) => [...current, ...page.items]);
          setPrescriptionTotal(page.total);
          setPrescriptionsLoading(false);
        }
      })
      .catch(() => {
        if (prescriptionSequence.current === request) {
          setPrescriptionsLoading(false);
          setErrors((current) => ({
            ...current,
            prescriptionId: 'No se pudieron cargar más recetas del cliente.',
          }));
        }
      });
  };

  const update = (field: keyof FormValues, value: string): void => {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined, form: undefined }));
  };

  const selectClient = (client: Client): void => {
    setSelectedClient(client);
    setClientQuery('');
    setClientResults([]);
    setValues((current) => ({ ...current, clientId: String(client.id), prescriptionId: '' }));
    setPrescriptions([]);
    setPrescriptionTotal(0);
    setPrescriptionsLoading(true);
    setErrors((current) => ({ ...current, clientId: undefined, prescriptionId: undefined }));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (submittingRef.current) return;
    try {
      if (!editing && !values.workDate) {
        throw new OpticalJobValidationError([
          { field: 'workDate', message: 'Ingresá la fecha de trabajo.' },
        ]);
      }
      const core = {
        prescriptionId: values.prescriptionId ? Number(values.prescriptionId) : null,
        workDate: values.workDate || null,
        jobNumber: values.jobNumber,
        product: values.product,
        lens: values.lens,
        brand: values.brand,
        frameCondition: values.frameCondition || null,
        frameMaterial: values.frameMaterial || null,
        frameModel: values.frameModel,
        productColor: values.productColor,
        supplier: values.supplier,
        colorType: values.colorType || null,
        observations: values.observations,
        treatmentNames: values.treatmentNames
          .split(/[\n,;]+/)
          .map((item) => item.trim())
          .filter(Boolean),
      };
      const input = editing
        ? parseUpdateOpticalJobInput(core)
        : parseCreateOpticalJobInput({ ...core, clientId: Number(values.clientId) });
      setErrors({});
      submittingRef.current = true;
      setSubmitting(true);
      await onSubmit(input);
    } catch (error: unknown) {
      if (error instanceof OpticalJobValidationError) setErrors(errorsFromValidation(error));
      else if (error instanceof OpticalJobRequestError)
        setErrors(error.detail.fields ?? { form: error.detail.message });
      else setErrors({ form: 'No se pudo guardar la ficha. Volvé a intentarlo.' });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Card className="mt-6 p-6">
      <form onSubmit={(event) => void handleSubmit(event)} noValidate>
        {errors.form && (
          <div
            className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800"
            role="alert"
          >
            {errors.form}
          </div>
        )}
        <section aria-labelledby="job-client">
          <h2 id="job-client" className="text-base font-bold text-slate-950">
            Cliente
          </h2>
          {selectedClient || fixedClient ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-teal-200 bg-teal-50 px-4 py-3">
              <p className="text-sm font-semibold text-teal-950">
                {(selectedClient ?? fixedClient)?.lastName},{' '}
                {(selectedClient ?? fixedClient)?.firstName}
              </p>
              {!fixedClient && !editing && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setSelectedClient(undefined);
                    setValues((current) => ({ ...current, clientId: '', prescriptionId: '' }));
                    setPrescriptions([]);
                    setPrescriptionTotal(0);
                    setPrescriptionsLoading(false);
                  }}
                >
                  Cambiar cliente
                </Button>
              )}
            </div>
          ) : (
            <div className="mt-3">
              <label className="text-sm font-semibold text-slate-800">
                Buscar cliente por nombre, apellido, DNI o teléfono
                <div className="relative">
                  <Search
                    size={17}
                    className="pointer-events-none absolute top-1/2 left-3 mt-0.5 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    autoFocus
                    type="search"
                    className={`${inputClassName} pl-10`}
                    value={clientQuery}
                    onChange={(event) => setClientQuery(event.target.value)}
                    placeholder="Ingresá al menos dos caracteres"
                  />
                </div>
              </label>
              {clientQuery.trim().length >= 2 && clientResults.length > 0 && (
                <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
                  {clientResults.map((client) => (
                    <li key={client.id}>
                      <button
                        type="button"
                        className="w-full px-4 py-3 text-left text-sm hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-teal-700"
                        onClick={() => selectClient(client)}
                      >
                        <span className="font-semibold">
                          {client.lastName}, {client.firstName}
                        </span>
                        <span className="ml-2 text-slate-500">
                          {client.documentNumber ? `DNI ${client.documentNumber}` : 'Sin DNI'}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-3 flex items-center gap-2 text-sm text-slate-600">
                <span>¿No existe?</span>
                <Link
                  to="/clientes/nuevo"
                  className={buttonStyles({ variant: 'ghost', size: 'sm' })}
                >
                  <UserRoundPlus size={15} aria-hidden="true" />
                  Registrar cliente
                </Link>
              </div>
            </div>
          )}
          <FieldError message={errors.clientId} />
        </section>
        <div className="my-6 border-t border-slate-200" />
        <section aria-labelledby="job-product">
          <h2 id="job-product" className="text-base font-bold text-slate-950">
            Información del producto
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2">
            <label className="text-sm font-semibold text-slate-800">
              Producto <span className="font-normal text-slate-500">(opcional)</span>
              <input
                list="common-products"
                className={inputClassName}
                value={values.product}
                maxLength={OPTICAL_JOB_FIELD_LIMITS.product}
                onChange={(event) => update('product', event.target.value)}
                placeholder="Ej. Anteojos recetados"
                aria-invalid={Boolean(errors.product)}
              />
              <datalist id="common-products">
                <option value="Anteojos recetados" />
                <option value="Lentes de sol" />
                <option value="Lentes de contacto" />
              </datalist>
              <FieldError message={errors.product} />
            </label>
            <label className="text-sm font-semibold text-slate-800">
              Fecha de trabajo {!editing && <span className="text-red-700">*</span>}
              <input
                type="date"
                className={inputClassName}
                value={values.workDate}
                required={!editing}
                onChange={(event) => update('workDate', event.target.value)}
                aria-invalid={Boolean(errors.workDate)}
              />
              <FieldError message={errors.workDate} />
            </label>
            <label className="text-sm font-semibold text-slate-800">
              Número de ficha <span className="font-normal text-slate-500">(opcional)</span>
              <input
                className={inputClassName}
                value={values.jobNumber}
                maxLength={OPTICAL_JOB_FIELD_LIMITS.jobNumber}
                onChange={(event) => update('jobNumber', event.target.value)}
                placeholder="Ej. 000152"
                aria-invalid={Boolean(errors.jobNumber)}
              />
              <FieldError message={errors.jobNumber} />
            </label>
            <label className="text-sm font-semibold text-slate-800">
              Cristal <span className="font-normal text-slate-500">(opcional)</span>
              <input
                className={inputClassName}
                value={values.lens}
                maxLength={OPTICAL_JOB_FIELD_LIMITS.lens}
                onChange={(event) => update('lens', event.target.value)}
                aria-invalid={Boolean(errors.lens)}
              />
              <FieldError message={errors.lens} />
            </label>
            <label className="text-sm font-semibold text-slate-800">
              Marca <span className="font-normal text-slate-500">(opcional)</span>
              <input
                className={inputClassName}
                value={values.brand}
                maxLength={OPTICAL_JOB_FIELD_LIMITS.brand}
                onChange={(event) => update('brand', event.target.value)}
                aria-invalid={Boolean(errors.brand)}
              />
              <FieldError message={errors.brand} />
            </label>
            <label className="text-sm font-semibold text-slate-800">
              Color del producto <span className="font-normal text-slate-500">(opcional)</span>
              <input
                className={inputClassName}
                value={values.productColor}
                maxLength={OPTICAL_JOB_FIELD_LIMITS.productColor}
                onChange={(event) => update('productColor', event.target.value)}
                placeholder="Ej. Negro, carey o transparente"
                aria-invalid={Boolean(errors.productColor)}
              />
              <FieldError message={errors.productColor} />
            </label>
            <label className="text-sm font-semibold text-slate-800">
              Coloración
              <select
                className={inputClassName}
                value={values.colorType}
                onChange={(event) => update('colorType', event.target.value)}
              >
                <option value=""></option>
                <option value="FULL">Color pleno</option>
                <option value="GRADIENT">Color degradé</option>
              </select>
              <span className="mt-1.5 block text-xs font-normal text-slate-500">
                Es distinta del color del producto o armazón.
              </span>
            </label>
          </div>
        </section>
        <div className="my-6 border-t border-slate-200" />
        {!lockPrescription && (
          <section aria-labelledby="job-prescription">
            <h2 id="job-prescription" className="text-base font-bold text-slate-950">
              Receta asociada
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Opcional. Solo se muestran recetas del cliente seleccionado.
            </p>
            <label className="mt-3 block text-sm font-semibold text-slate-800">
              Receta
              <select
                className={inputClassName}
                value={values.prescriptionId}
                disabled={!values.clientId}
                onChange={(event) => update('prescriptionId', event.target.value)}
                aria-invalid={Boolean(errors.prescriptionId)}
              >
                <option value="">Sin receta asociada</option>
                {prescriptions.map((item) => (
                  <option key={item.id} value={item.id}>
                    {formatPrescriptionDate(item.prescriptionDate)} ·{' '}
                    {item.prescriberName ?? 'Profesional no informado'}
                  </option>
                ))}
              </select>
              <FieldError message={errors.prescriptionId} />
              {prescriptions.length < prescriptionTotal && (
                <Button
                  className="mt-2"
                  size="sm"
                  variant="secondary"
                  onClick={loadMorePrescriptions}
                  disabled={prescriptionsLoading}
                >
                  {prescriptionsLoading ? 'Cargando recetas…' : 'Cargar recetas anteriores'}
                </Button>
              )}
            </label>
          </section>
        )}
        {!lockPrescription && <div className="my-6 border-t border-slate-200" />}
        <section aria-labelledby="job-frame">
          <h2 id="job-frame" className="text-base font-bold text-slate-950">
            Armazón
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-3">
            <label className="text-sm font-semibold text-slate-800">
              Condición
              <select
                className={inputClassName}
                value={values.frameCondition}
                onChange={(event) => update('frameCondition', event.target.value)}
              >
                <option value="">Sin especificar</option>
                <option value="NEW">Nuevo</option>
                <option value="USED">Propio</option>
              </select>
            </label>
            <label className="text-sm font-semibold text-slate-800">
              Material
              <select
                className={inputClassName}
                value={values.frameMaterial}
                onChange={(event) => update('frameMaterial', event.target.value)}
              >
                <option value="">Sin especificar</option>
                <option value="ZILO">Zilo</option>
                <option value="METAL">Metal</option>
              </select>
            </label>
            <label className="text-sm font-semibold text-slate-800">
              Modelo <span className="font-normal text-slate-500">(opcional)</span>
              <input
                className={inputClassName}
                value={values.frameModel}
                maxLength={OPTICAL_JOB_FIELD_LIMITS.frameModel}
                onChange={(event) => update('frameModel', event.target.value)}
              />
            </label>
            <label className="text-sm font-semibold text-slate-800">
              Proveedor <span className="font-normal text-slate-500">(opcional)</span>
              <input
                className={inputClassName}
                value={values.supplier}
                maxLength={OPTICAL_JOB_FIELD_LIMITS.supplier}
                onChange={(event) => update('supplier', event.target.value)}
                placeholder="Ej. Proveedor local"
                aria-invalid={Boolean(errors.supplier)}
              />
              <FieldError message={errors.supplier} />
            </label>
          </div>
        </section>
        <div className="my-6 border-t border-slate-200" />
        <section aria-labelledby="job-treatments">
          <h2 id="job-treatments" className="text-base font-bold text-slate-950">
            Tratamientos y acabados de lentes
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Características comerciales del producto óptico; no son procedimientos médicos.
          </p>
          <label className="mt-4 block text-sm font-semibold text-slate-800">
            Tratamientos y acabados <span className="font-normal text-slate-500">(opcional)</span>
            <textarea
              rows={4}
              className={`${inputClassName} resize-y py-2.5`}
              value={values.treatmentNames}
              onChange={(event) => update('treatmentNames', event.target.value)}
              placeholder={'Ej. Antirreflejo premium\nEndurecido\nFiltro azul'}
              aria-invalid={Boolean(errors.treatmentNames)}
            />
            <span className="mt-1.5 block text-xs font-normal text-slate-500">
              Escribí uno por línea o separalos con comas. Podés usar los nombres que necesites.
            </span>
            <FieldError message={errors.treatmentNames} />
          </label>
        </section>
        <div className="my-6 border-t border-slate-200" />
        <label className="block text-sm font-semibold text-slate-800">
          Observaciones generales <span className="font-normal text-slate-500">(opcional)</span>
          <textarea
            rows={4}
            className={`${inputClassName} resize-y py-2.5`}
            value={values.observations}
            maxLength={OPTICAL_JOB_FIELD_LIMITS.observations}
            onChange={(event) => update('observations', event.target.value)}
          />
        </label>
        <div className="mt-6 flex flex-wrap justify-end gap-3 border-t border-slate-200 pt-5">
          <Button variant="secondary" onClick={onCancel} disabled={submitting}>
            <X size={17} aria-hidden="true" />
            Cancelar
          </Button>
          <Button type="submit" disabled={submitting}>
            <Save size={17} aria-hidden="true" />
            {submitting ? 'Guardando…' : submitLabel}
          </Button>
        </div>
      </form>
    </Card>
  );
}
