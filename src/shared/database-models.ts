export type CalendarDate = string;
export type IsoTimestamp = string;
export type DecimalValue = string;

export interface Client {
  id: number;
  firstName: string;
  lastName: string;
  documentNumber: string | null;
  phone: string | null;
  address: string | null;
  birthDate: CalendarDate | null;
  notes: string | null;
  isArchived: boolean;
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
}

export interface CreateClientInput {
  firstName: string;
  lastName: string;
  documentNumber?: string | null;
  phone?: string | null;
  address?: string | null;
  birthDate?: CalendarDate | null;
  notes?: string | null;
}

export interface UpdateClientInput {
  firstName?: string;
  lastName?: string;
  documentNumber?: string | null;
  phone?: string | null;
  address?: string | null;
  birthDate?: CalendarDate | null;
  notes?: string | null;
  isArchived?: boolean;
}

export type ClientStatusFilter = 'active' | 'archived' | 'all';

export interface ClientListRequest {
  query?: string;
  status?: ClientStatusFilter;
  limit?: number;
  offset?: number;
}

export interface ClientListPage {
  items: Client[];
  total: number;
  limit: number;
  offset: number;
}

export type PrescriptionDistance = 'FAR' | 'NEAR';
export type Eye = 'OD' | 'OI';

export interface PrescriptionValue {
  id: number;
  prescriptionId: number;
  distance: PrescriptionDistance;
  eye: Eye;
  sphere: DecimalValue | null;
  cylinder: DecimalValue | null;
  axis: number | null;
  dip: DecimalValue | null;
  height: DecimalValue | null;
}

export interface CreatePrescriptionValueInput {
  distance: PrescriptionDistance;
  eye: Eye;
  sphere?: DecimalValue | null;
  cylinder?: DecimalValue | null;
  axis?: number | null;
  dip?: DecimalValue | null;
  height?: DecimalValue | null;
}

export interface Prescription {
  id: number;
  clientId: number;
  prescriptionDate: CalendarDate;
  prescriberName: string | null;
  additionOd: DecimalValue | null;
  additionOi: DecimalValue | null;
  notes: string | null;
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
  values: PrescriptionValue[];
}

export interface CreatePrescriptionInput {
  clientId: number;
  prescriptionDate: CalendarDate;
  prescriberName?: string | null;
  additionOd?: DecimalValue | null;
  additionOi?: DecimalValue | null;
  notes?: string | null;
  values?: CreatePrescriptionValueInput[];
}

export interface CorrectPrescriptionInput {
  prescriptionDate: CalendarDate;
  prescriberName?: string | null;
  additionOd?: DecimalValue | null;
  additionOi?: DecimalValue | null;
  notes?: string | null;
  values: CreatePrescriptionValueInput[];
  reason?: string | null;
}

export interface PrescriptionSummary {
  id: number;
  clientId: number;
  clientFirstName: string;
  clientLastName: string;
  prescriptionDate: CalendarDate;
  prescriberName: string | null;
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
  valueCount: number;
}

export interface PrescriptionListRequest {
  query?: string;
  dateFrom?: CalendarDate | null;
  dateTo?: CalendarDate | null;
  limit?: number;
  offset?: number;
}

export interface PrescriptionsByClientRequest {
  clientId: number;
  limit?: number;
  offset?: number;
}

export interface PrescriptionListPage {
  items: PrescriptionSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface PrescriptionRevisionValue {
  id: number;
  revisionId: number;
  distance: PrescriptionDistance;
  eye: Eye;
  sphere: DecimalValue | null;
  cylinder: DecimalValue | null;
  axis: number | null;
  dip: DecimalValue | null;
  height: DecimalValue | null;
}

export interface PrescriptionRevision {
  id: number;
  prescriptionId: number;
  revisionNumber: number;
  reason: string | null;
  prescriptionDate: CalendarDate;
  prescriberName: string | null;
  additionOd: DecimalValue | null;
  additionOi: DecimalValue | null;
  notes: string | null;
  correctedAt: IsoTimestamp;
  values: PrescriptionRevisionValue[];
}

export type FrameCondition = 'NEW' | 'USED';
export type FrameMaterial = 'ZILO' | 'METAL';
export type ColorType = 'FULL' | 'GRADIENT';

export interface OpticalJob {
  id: number;
  clientId: number;
  prescriptionId: number | null;
  workDate: CalendarDate | null;
  jobNumber: string | null;
  product: string | null;
  lens: string | null;
  brand: string | null;
  frameCondition: FrameCondition | null;
  frameMaterial: FrameMaterial | null;
  frameModel: string | null;
  productColor: string | null;
  supplier: string | null;
  colorType: ColorType | null;
  observations: string | null;
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
  treatments: Treatment[];
}

export interface CreateOpticalJobInput {
  clientId: number;
  prescriptionId?: number | null;
  workDate?: CalendarDate | null;
  jobNumber?: string | null;
  product?: string | null;
  lens?: string | null;
  brand?: string | null;
  frameCondition?: FrameCondition | null;
  frameMaterial?: FrameMaterial | null;
  frameModel?: string | null;
  productColor?: string | null;
  supplier?: string | null;
  colorType?: ColorType | null;
  observations?: string | null;
  treatmentIds?: string[];
  treatmentNames?: string[];
}

export type CreateIntegratedOpticalJobInput = Omit<
  CreateOpticalJobInput,
  'clientId' | 'prescriptionId'
>;

export interface CreatePrescriptionBundleInput {
  prescription: CreatePrescriptionInput;
  opticalJob: CreateIntegratedOpticalJobInput | null;
}

export interface CreatePrescriptionBundleResult {
  prescription: Prescription;
  opticalJob: OpticalJob | null;
}

export type OpticalFileClientMatch = Pick<
  Client,
  'id' | 'firstName' | 'lastName' | 'phone' | 'isArchived'
>;

export interface CreateOpticalFileInput {
  client:
    | { kind: 'existing'; id: number }
    | { kind: 'new'; input: CreateClientInput; confirmedMatchIds?: number[] };
  prescription: Omit<CreatePrescriptionInput, 'clientId'> | null;
  opticalJob: CreateIntegratedOpticalJobInput;
}

export interface CreateOpticalFileResult {
  prescription: Prescription | null;
  opticalJob: OpticalJob;
}

export interface UpdateOpticalFileInput {
  opticalJob: UpdateOpticalJobInput;
  prescription: CorrectPrescriptionInput | null;
  confirmSharedPrescription: boolean;
}

export interface UpdateOpticalFileResult {
  opticalJob: OpticalJob;
  prescription: Prescription | null;
  prescriptionRevisionCreated: boolean;
}

export interface UpdateOpticalJobInput {
  prescriptionId?: number | null;
  workDate?: CalendarDate | null;
  jobNumber?: string | null;
  product?: string | null;
  lens?: string | null;
  brand?: string | null;
  frameCondition?: FrameCondition | null;
  frameMaterial?: FrameMaterial | null;
  frameModel?: string | null;
  productColor?: string | null;
  supplier?: string | null;
  colorType?: ColorType | null;
  observations?: string | null;
  treatmentIds?: string[];
  treatmentNames?: string[];
}

export interface OpticalJobSummary {
  id: number;
  clientId: number;
  clientFirstName: string;
  clientLastName: string;
  prescriptionId: number | null;
  effectiveWorkDate: CalendarDate | null;
  jobNumber: string | null;
  product: string | null;
  frameModel: string | null;
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
}

export interface OpticalJobListRequest {
  query?: string;
  limit?: number;
  offset?: number;
}

export interface OpticalJobsByClientRequest {
  clientId: number;
  limit?: number;
  offset?: number;
}

export interface OpticalJobsByPrescriptionRequest {
  prescriptionId: number;
  limit?: number;
  offset?: number;
}

export interface OpticalJobListPage {
  items: OpticalJobSummary[];
  total: number;
  limit: number;
  offset: number;
}

export type OpticalFileKind = 'JOB' | 'PRESCRIPTION_ONLY';

export interface OpticalFileSummary {
  kind: OpticalFileKind;
  recordId: number;
  jobId: number | null;
  prescriptionId: number | null;
  clientId: number;
  clientFirstName: string;
  clientLastName: string;
  fileDate: CalendarDate | null;
  jobNumber: string | null;
  product: string | null;
  createdAt: IsoTimestamp;
  relatedJobCount: number;
}

export interface OpticalFileListRequest {
  clientId?: number;
  query?: string;
  limit?: number;
  offset?: number;
}

export interface OpticalFileListPage {
  items: OpticalFileSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface Treatment {
  id: string;
  name: string;
  isActive: boolean;
  createdAt: IsoTimestamp;
}

export interface OpticalJobTreatment {
  opticalJobId: number;
  treatmentId: string;
  createdAt: IsoTimestamp;
}

export type DeliveryRecipientType = 'OWNER' | 'AUTHORIZED_THIRD_PARTY';
export type DeliveryReceiptStatus = 'CONFIRMED' | 'CORRECTED' | 'ANNULLED';
export type DeliveryReceiptEventType = 'CORRECTION_NOTE' | 'ANNULLED';

export interface DeliveryReceiptEvent {
  id: number;
  receiptId: number;
  type: DeliveryReceiptEventType;
  reason: string;
  createdAt: IsoTimestamp;
}

export interface DeliveryReceipt {
  id: number;
  receiptNumber: string;
  opticalJobId: number;
  deliveredAt: IsoTimestamp;
  registeredAt: IsoTimestamp;
  status: DeliveryReceiptStatus;
  clientFirstName: string;
  clientLastName: string;
  clientDocumentNumber: string | null;
  clientPhone: string | null;
  jobNumber: string | null;
  product: string | null;
  lens: string | null;
  brand: string | null;
  frameCondition: FrameCondition | null;
  frameMaterial: FrameMaterial | null;
  frameModel: string | null;
  productColor: string | null;
  supplier: string | null;
  colorType: ColorType | null;
  productObservations: string | null;
  treatmentNames: string[];
  recipientType: DeliveryRecipientType;
  recipientFullName: string;
  recipientDocumentNumber: string | null;
  recipientRelationship: string | null;
  authorizationReference: string | null;
  authorizationConfirmed: boolean;
  deliveredBy: string;
  deliveryNotes: string | null;
  deliveryConfirmed: true;
  events: DeliveryReceiptEvent[];
}

export interface DeliveryReceiptSummary {
  id: number;
  receiptNumber: string;
  opticalJobId: number;
  deliveredAt: IsoTimestamp;
  registeredAt: IsoTimestamp;
  status: DeliveryReceiptStatus;
  clientFirstName: string;
  clientLastName: string;
  jobNumber: string | null;
}

export interface DeliveryReceiptListRequest {
  query?: string;
  status?: DeliveryReceiptStatus | null;
  dateFrom?: CalendarDate | null;
  dateTo?: CalendarDate | null;
  limit?: number;
  offset?: number;
}

export interface DeliveryReceiptListPage {
  items: DeliveryReceiptSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface CreateDeliveryReceiptInput {
  opticalJobId: number;
  deliveredAt: IsoTimestamp;
  recipientType: DeliveryRecipientType;
  recipientFullName: string;
  recipientDocumentNumber?: string | null;
  recipientRelationship?: string | null;
  authorizationReference?: string | null;
  authorizationConfirmed?: boolean;
  deliveredBy: string;
  deliveryNotes?: string | null;
  deliveryConfirmed: boolean;
}

export interface CreateDeliveryReceiptEventInput {
  receiptId: number;
  type: DeliveryReceiptEventType;
  reason: string;
}

export interface DeliveryReceiptExportResult {
  canceled: boolean;
  fileName: string | null;
}

export interface DeliveryReceiptWhatsAppInput {
  phone: string;
  message: string;
}

export interface DeliveryReceiptWhatsAppResult {
  fileName: string;
  normalizedPhone: string;
}

export interface DashboardSummary {
  activeClients: number;
  totalPrescriptions: number;
  totalOpticalJobs: number;
}

export interface GlobalSearchRequest {
  query: string;
  limit?: number;
}

export interface GlobalClientSearchResult {
  id: number;
  firstName: string;
  lastName: string;
  documentNumber: string | null;
  phone: string | null;
  isArchived: boolean;
}

export interface GlobalPrescriptionSearchResult {
  id: number;
  clientId: number;
  clientFirstName: string;
  clientLastName: string;
  prescriptionDate: CalendarDate;
}

export interface GlobalOpticalJobSearchResult {
  id: number;
  clientId: number;
  clientFirstName: string;
  clientLastName: string;
  jobNumber: string | null;
  product: string | null;
}

export interface GlobalSearchResults {
  clients: GlobalClientSearchResult[];
  prescriptions: GlobalPrescriptionSearchResult[];
  opticalJobs: GlobalOpticalJobSearchResult[];
  limit: number;
}

export interface SecurityStatus {
  configured: boolean;
  authenticated: boolean;
  inactivityMinutes: number;
  retryAfterSeconds: number;
}

export interface BackupStatus {
  localDirectory: string;
  exportDirectory: string | null;
  lastBackupAt: IsoTimestamp | null;
  lastBackupFile: string | null;
  lastBackupSizeBytes: number | null;
  lastBackupExists: boolean;
  lastBackupAgeHours: number | null;
  lastErrorAt: IsoTimestamp | null;
  lastExternalCopyAt: IsoTimestamp | null;
  nextExternalRetryAt: IsoTimestamp | null;
  externalRetryAttempts: number;
  lastRestoreAt: IsoTimestamp | null;
  lastAutomaticBackupAt: IsoTimestamp | null;
  lastAutomaticAttemptAt: IsoTimestamp | null;
  lastAutomaticErrorAt: IsoTimestamp | null;
  automaticEnabled: boolean;
  automaticHour: number;
  retentionCount: number;
  protectedCredentialState: 'MISSING' | 'READY' | 'UNAVAILABLE' | 'DAMAGED';
  automaticState: 'DISABLED' | 'READY' | 'PENDING' | 'RUNNING' | 'BLOCKED' | 'ERROR';
  due: boolean;
  alertLevel: 'NONE' | 'WARNING' | 'CRITICAL' | 'MISSING';
  externalCopyStatus: 'NOT_CONFIGURED' | 'UNKNOWN' | 'PENDING' | 'COPIED' | 'FAILED' | 'MISSING';
  historyAvailable: boolean;
  historyRecoveredFromDamage: boolean;
  busy: boolean;
  remoteSyncVerified: false;
}

export type BackupHistoryOperation = 'CREATE' | 'VERIFY' | 'EXPORT' | 'RESTORE' | 'RETENTION';
export type BackupHistoryResult = 'STARTED' | 'SUCCESS' | 'PARTIAL' | 'FAILURE';
export type BackupHistoryTrigger = 'MANUAL' | 'AUTOMATIC' | 'RETRY';
export type BackupLocalState = 'VALID' | 'MISSING' | 'FAILED' | 'NOT_APPLICABLE';
export type BackupExternalState =
  'NOT_CONFIGURED' | 'PENDING' | 'COPIED' | 'FAILED' | 'MISSING' | 'UNKNOWN' | 'NOT_APPLICABLE';

export interface BackupHistoryEvent {
  id: string;
  occurredAt: IsoTimestamp;
  operation: BackupHistoryOperation;
  trigger?: BackupHistoryTrigger;
  result: BackupHistoryResult;
  localState: BackupLocalState;
  externalState: BackupExternalState;
  fileName?: string;
  sizeBytes?: number;
  error?: string;
}

export interface BackupHistorySnapshot {
  events: BackupHistoryEvent[];
  available: boolean;
  recoveredFromDamage: boolean;
}

export interface BackupMetadata {
  formatVersion: number;
  createdAt: IsoTimestamp;
  appVersion: string;
  schemaMigrations: string[];
}

export interface BackupOperationResult {
  fileName: string;
  createdAt: IsoTimestamp;
  exportedToSyncFolder: boolean;
  exportError: boolean;
  externalCopyPending: boolean;
  remoteSyncVerified: false;
}
