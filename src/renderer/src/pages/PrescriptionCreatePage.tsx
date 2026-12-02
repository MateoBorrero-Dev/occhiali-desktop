import { ArrowLeft, Archive, UserRoundX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type {
  Client,
  CreateOpticalFileInput,
  CreateOpticalFileResult,
} from '../../../shared/database-models';
import { IntegratedPrescriptionForm } from '../components/prescriptions/IntegratedPrescriptionForm';
import { EmptyState } from '../components/common/EmptyState';
import { PageHeader } from '../components/common/PageHeader';
import { buttonStyles } from '../components/ui/buttonStyles';
import { Card } from '../components/ui/Card';
import { unwrapClientResult } from '../lib/client-api';
import { unwrapPrescriptionResult } from '../lib/prescription-api';

export function PrescriptionCreatePage(): React.JSX.Element {
  const { id } = useParams();
  const navigate = useNavigate();
  const fixedId = id ? Number(id) : null;
  const [client, setClient] = useState<Client | undefined>();
  const [clientState, setClientState] = useState<'loading' | 'ready' | 'error'>(
    fixedId ? 'loading' : 'ready',
  );

  useEffect(() => {
    if (!fixedId) return;
    let active = true;
    void window.optica.clients
      .get(fixedId)
      .then(unwrapClientResult)
      .then((result) => {
        if (active) {
          setClient(result);
          setClientState('ready');
        }
      })
      .catch(() => {
        if (active) setClientState('error');
      });
    return () => {
      active = false;
    };
  }, [fixedId]);

  const submit = async (input: CreateOpticalFileInput): Promise<CreateOpticalFileResult> => {
    let created: CreateOpticalFileResult;
    if (input.client.kind === 'existing' && input.prescription) {
      const bundle = unwrapPrescriptionResult(
        await window.optica.prescriptions.createIntegrated({
          prescription: { ...input.prescription, clientId: input.client.id },
          opticalJob: input.opticalJob,
        }),
      );
      if (!bundle.opticalJob) throw new Error('La operación no creó la ficha comercial esperada.');
      created = { prescription: bundle.prescription, opticalJob: bundle.opticalJob };
    } else {
      created = unwrapPrescriptionResult(await window.optica.prescriptions.createFile(input));
    }
    void navigate(`/fichas/trabajo/${created.opticalJob.id}`, {
      replace: true,
      state: { message: 'Ficha óptica registrada correctamente.' },
    });
    return created;
  };

  if (clientState === 'loading')
    return (
      <div className="py-24 text-center text-sm font-semibold text-slate-600" role="status">
        Cargando cliente…
      </div>
    );
  if (clientState === 'error' || (fixedId && !client))
    return (
      <Card>
        <EmptyState
          icon={UserRoundX}
          title="No se pudo abrir el cliente"
          description="La ficha solicitada no existe o no está disponible."
          action={
            <Link to="/clientes" className={buttonStyles()}>
              Volver a clientes
            </Link>
          }
        />
      </Card>
    );
  if (client?.isArchived)
    return (
      <Card>
        <EmptyState
          icon={Archive}
          title="El cliente está archivado"
          description="Reactivalo para registrar una nueva ficha. Su historial continúa disponible."
          action={
            <Link to={`/clientes/${client.id}`} className={buttonStyles()}>
              Volver a la ficha
            </Link>
          }
        />
      </Card>
    );

  return (
    <div>
      <PageHeader
        eyebrow="Historial óptico y gestión comercial"
        title="Nueva ficha óptica"
        description={
          client
            ? `La ficha quedará asociada exclusivamente a ${client.firstName} ${client.lastName}.`
            : 'Elegí o registrá un cliente y completá su ficha en una sola pantalla.'
        }
        action={
          <Link
            to={client ? `/clientes/${client.id}` : '/fichas'}
            className={buttonStyles({ variant: 'secondary' })}
          >
            <ArrowLeft size={17} aria-hidden="true" />
            Volver
          </Link>
        }
      />
      <IntegratedPrescriptionForm
        fixedClient={client}
        onSubmit={submit}
        onCancel={() => {
          void navigate(client ? `/clientes/${client.id}` : '/fichas');
        }}
      />
    </div>
  );
}
