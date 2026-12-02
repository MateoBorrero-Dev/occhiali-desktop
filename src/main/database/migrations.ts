import type Database from 'better-sqlite3';

export interface Migration {
  id: string;
  up: (database: Database.Database) => void;
}

const migrations: readonly Migration[] = [
  {
    id: '001_initial_schema',
    up: (database) => {
      database.exec(`
        CREATE TABLE clients (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          first_name TEXT NOT NULL CHECK (length(trim(first_name)) > 0),
          last_name TEXT NOT NULL CHECK (length(trim(last_name)) > 0),
          document_number TEXT,
          phone TEXT,
          address TEXT,
          birth_date TEXT CHECK (
            birth_date IS NULL OR
            (birth_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(birth_date) = birth_date)
          ),
          notes TEXT,
          is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        ) STRICT;

        CREATE UNIQUE INDEX clients_document_number_unique
          ON clients(document_number)
          WHERE document_number IS NOT NULL;
        CREATE INDEX clients_name_index ON clients(last_name COLLATE NOCASE, first_name COLLATE NOCASE);
        CREATE INDEX clients_archived_index ON clients(is_archived);

        CREATE TABLE prescriptions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          client_id INTEGER NOT NULL,
          prescription_date TEXT NOT NULL CHECK (
            prescription_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND
            date(prescription_date) = prescription_date
          ),
          prescriber_name TEXT,
          notes TEXT,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          UNIQUE (id, client_id),
          FOREIGN KEY (client_id) REFERENCES clients(id) ON UPDATE RESTRICT ON DELETE RESTRICT
        ) STRICT;

        CREATE INDEX prescriptions_client_date_index
          ON prescriptions(client_id, prescription_date DESC, id DESC);

        CREATE TABLE prescription_values (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          prescription_id INTEGER NOT NULL,
          distance TEXT NOT NULL CHECK (distance IN ('FAR', 'NEAR')),
          eye TEXT NOT NULL CHECK (eye IN ('OD', 'OI')),
          sphere INTEGER,
          cylinder INTEGER,
          axis INTEGER CHECK (axis IS NULL OR axis BETWEEN 0 AND 180),
          dip INTEGER,
          height INTEGER,
          UNIQUE (prescription_id, distance, eye),
          FOREIGN KEY (prescription_id) REFERENCES prescriptions(id) ON UPDATE RESTRICT ON DELETE RESTRICT
        ) STRICT;

        CREATE INDEX prescription_values_prescription_index
          ON prescription_values(prescription_id);

        CREATE TABLE optical_jobs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          client_id INTEGER NOT NULL,
          prescription_id INTEGER,
          job_number TEXT,
          product TEXT,
          frame_condition TEXT CHECK (frame_condition IS NULL OR frame_condition IN ('NEW', 'USED')),
          frame_material TEXT CHECK (frame_material IS NULL OR frame_material IN ('ZILO', 'METAL')),
          frame_model TEXT,
          color_type TEXT CHECK (color_type IS NULL OR color_type IN ('FULL', 'GRADIENT')),
          observations TEXT,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          FOREIGN KEY (client_id) REFERENCES clients(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
          FOREIGN KEY (prescription_id, client_id)
            REFERENCES prescriptions(id, client_id) ON UPDATE RESTRICT ON DELETE RESTRICT
        ) STRICT;

        CREATE UNIQUE INDEX optical_jobs_job_number_unique
          ON optical_jobs(job_number)
          WHERE job_number IS NOT NULL;
        CREATE INDEX optical_jobs_client_index ON optical_jobs(client_id, created_at DESC, id DESC);
        CREATE INDEX optical_jobs_prescription_index ON optical_jobs(prescription_id);

        CREATE TABLE treatments (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL UNIQUE CHECK (length(trim(name)) > 0),
          is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        ) STRICT;

        CREATE TABLE optical_job_treatments (
          optical_job_id INTEGER NOT NULL,
          treatment_id TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          PRIMARY KEY (optical_job_id, treatment_id),
          FOREIGN KEY (optical_job_id) REFERENCES optical_jobs(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
          FOREIGN KEY (treatment_id) REFERENCES treatments(id) ON UPDATE RESTRICT ON DELETE RESTRICT
        ) STRICT;

        CREATE INDEX optical_job_treatments_treatment_index
          ON optical_job_treatments(treatment_id);
      `);
    },
  },
  {
    id: '002_seed_treatments',
    up: (database) => {
      database
        .prepare(
          `INSERT INTO treatments (id, name) VALUES
            ('anti-scratch-stark', 'Antirrayas Stark'),
            ('ar-asa-pro', 'AR ASA Pro'),
            ('ar-asa-plus', 'AR ASA Plus'),
            ('edge-polish', 'Pulido de bordes'),
            ('shape-change', 'Cambio de forma')
          ON CONFLICT(id) DO NOTHING`,
        )
        .run();
    },
  },
  {
    id: '003_prescription_revisions',
    up: (database) => {
      database.exec(`
        CREATE TABLE prescription_revisions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          prescription_id INTEGER NOT NULL,
          revision_number INTEGER NOT NULL CHECK (revision_number > 0),
          reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
          prescription_date TEXT NOT NULL CHECK (
            prescription_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND
            date(prescription_date) = prescription_date
          ),
          prescriber_name TEXT,
          notes TEXT,
          corrected_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          UNIQUE (prescription_id, revision_number),
          FOREIGN KEY (prescription_id) REFERENCES prescriptions(id) ON UPDATE RESTRICT ON DELETE RESTRICT
        ) STRICT;

        CREATE INDEX prescription_revisions_prescription_index
          ON prescription_revisions(prescription_id, revision_number DESC);

        CREATE TABLE prescription_revision_values (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          revision_id INTEGER NOT NULL,
          distance TEXT NOT NULL CHECK (distance IN ('FAR', 'NEAR')),
          eye TEXT NOT NULL CHECK (eye IN ('OD', 'OI')),
          sphere INTEGER,
          cylinder INTEGER,
          axis INTEGER CHECK (axis IS NULL OR axis BETWEEN 0 AND 180),
          dip INTEGER,
          height INTEGER,
          UNIQUE (revision_id, distance, eye),
          FOREIGN KEY (revision_id) REFERENCES prescription_revisions(id) ON UPDATE RESTRICT ON DELETE RESTRICT
        ) STRICT;

        CREATE INDEX prescription_revision_values_revision_index
          ON prescription_revision_values(revision_id);
      `);
    },
  },
  {
    id: '004_optical_job_product_details',
    up: (database) => {
      database.exec(`
        ALTER TABLE optical_jobs ADD COLUMN product_color TEXT;
        ALTER TABLE optical_jobs ADD COLUMN supplier TEXT;
      `);
    },
  },
  {
    id: '005_prescription_additions',
    up: (database) => {
      database.exec(`
        ALTER TABLE prescriptions ADD COLUMN addition_od INTEGER;
        ALTER TABLE prescriptions ADD COLUMN addition_oi INTEGER;
        ALTER TABLE prescription_revisions ADD COLUMN addition_od INTEGER;
        ALTER TABLE prescription_revisions ADD COLUMN addition_oi INTEGER;
      `);
    },
  },
  {
    id: '006_delivery_receipts',
    up: (database) => {
      database.exec(`
        CREATE TABLE delivery_receipt_sequence (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          last_number INTEGER NOT NULL CHECK (last_number >= 0)
        ) STRICT;

        INSERT INTO delivery_receipt_sequence (id, last_number) VALUES (1, 0);

        CREATE TABLE delivery_receipts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          receipt_number TEXT NOT NULL UNIQUE,
          optical_job_id INTEGER NOT NULL UNIQUE,
          delivered_at TEXT NOT NULL,
          registered_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          status TEXT NOT NULL DEFAULT 'CONFIRMED'
            CHECK (status IN ('CONFIRMED', 'CORRECTED', 'ANNULLED')),
          client_first_name TEXT NOT NULL,
          client_last_name TEXT NOT NULL,
          client_document_number TEXT,
          client_phone TEXT,
          job_number TEXT,
          product TEXT,
          frame_condition TEXT CHECK (frame_condition IS NULL OR frame_condition IN ('NEW', 'USED')),
          frame_material TEXT CHECK (frame_material IS NULL OR frame_material IN ('ZILO', 'METAL')),
          frame_model TEXT,
          product_color TEXT,
          supplier TEXT,
          color_type TEXT CHECK (color_type IS NULL OR color_type IN ('FULL', 'GRADIENT')),
          product_observations TEXT,
          treatment_names_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(treatment_names_json)),
          recipient_type TEXT NOT NULL CHECK (recipient_type IN ('OWNER', 'AUTHORIZED_THIRD_PARTY')),
          recipient_full_name TEXT NOT NULL,
          recipient_document_number TEXT,
          recipient_relationship TEXT,
          authorization_reference TEXT,
          authorization_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (authorization_confirmed IN (0, 1)),
          delivered_by TEXT NOT NULL,
          delivery_notes TEXT,
          delivery_confirmed INTEGER NOT NULL CHECK (delivery_confirmed = 1),
          FOREIGN KEY (optical_job_id) REFERENCES optical_jobs(id) ON UPDATE RESTRICT ON DELETE RESTRICT
        ) STRICT;

        CREATE INDEX delivery_receipts_registered_index
          ON delivery_receipts(registered_at DESC, id DESC);

        CREATE TABLE delivery_receipt_events (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          receipt_id INTEGER NOT NULL,
          event_type TEXT NOT NULL CHECK (event_type IN ('CORRECTION_NOTE', 'ANNULLED')),
          reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          FOREIGN KEY (receipt_id) REFERENCES delivery_receipts(id) ON UPDATE RESTRICT ON DELETE RESTRICT
        ) STRICT;

        CREATE INDEX delivery_receipt_events_receipt_index
          ON delivery_receipt_events(receipt_id, created_at, id);
      `);
    },
  },
  {
    id: '007_optical_job_commercial_details',
    up: (database) => {
      database.exec(`
        ALTER TABLE optical_jobs ADD COLUMN lens TEXT;
        ALTER TABLE optical_jobs ADD COLUMN brand TEXT;
        ALTER TABLE delivery_receipts ADD COLUMN lens TEXT;
        ALTER TABLE delivery_receipts ADD COLUMN brand TEXT;
      `);
    },
  },
  {
    id: '008_work_date_and_optional_revision_reason',
    up: (database) => {
      database.exec(`
        ALTER TABLE optical_jobs ADD COLUMN work_date TEXT CHECK (
          work_date IS NULL OR (
            work_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
            AND date(work_date, '+0 days') IS work_date
          )
        );

        -- Copy the parent and child together so foreign_keys can remain ON.
        CREATE TABLE prescription_revisions_008 (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          prescription_id INTEGER NOT NULL,
          revision_number INTEGER NOT NULL CHECK (revision_number > 0),
          reason TEXT CHECK (reason IS NULL OR length(trim(reason)) > 0),
          prescription_date TEXT NOT NULL CHECK (
            prescription_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND
            date(prescription_date) = prescription_date
          ),
          prescriber_name TEXT,
          notes TEXT,
          corrected_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          addition_od INTEGER,
          addition_oi INTEGER,
          UNIQUE (prescription_id, revision_number),
          FOREIGN KEY (prescription_id) REFERENCES prescriptions(id) ON UPDATE RESTRICT ON DELETE RESTRICT
        ) STRICT;

        CREATE TABLE prescription_revision_values_008 (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          revision_id INTEGER NOT NULL,
          distance TEXT NOT NULL CHECK (distance IN ('FAR', 'NEAR')),
          eye TEXT NOT NULL CHECK (eye IN ('OD', 'OI')),
          sphere INTEGER,
          cylinder INTEGER,
          axis INTEGER CHECK (axis IS NULL OR axis BETWEEN 0 AND 180),
          dip INTEGER,
          height INTEGER,
          UNIQUE (revision_id, distance, eye),
          FOREIGN KEY (revision_id) REFERENCES prescription_revisions_008(id)
            ON UPDATE RESTRICT ON DELETE RESTRICT
        ) STRICT;

        INSERT INTO prescription_revisions_008 (
          id, prescription_id, revision_number, reason, prescription_date, prescriber_name,
          notes, corrected_at, addition_od, addition_oi
        )
        SELECT id, prescription_id, revision_number, reason, prescription_date, prescriber_name,
          notes, corrected_at, addition_od, addition_oi FROM prescription_revisions;

        INSERT INTO prescription_revision_values_008 (
          id, revision_id, distance, eye, sphere, cylinder, axis, dip, height
        )
        SELECT id, revision_id, distance, eye, sphere, cylinder, axis, dip, height
          FROM prescription_revision_values;

        -- Preserve the sequence high-water mark, even if a higher ID was deleted.
        INSERT INTO sqlite_sequence (name, seq)
        SELECT old.name || '_008', old.seq
          FROM sqlite_sequence old
         WHERE old.name IN ('prescription_revisions', 'prescription_revision_values')
           AND NOT EXISTS (SELECT 1 FROM sqlite_sequence new WHERE new.name = old.name || '_008');
        UPDATE sqlite_sequence SET seq = max(seq, coalesce(
          (SELECT old.seq FROM sqlite_sequence old WHERE old.name || '_008' = sqlite_sequence.name),
          seq
        ))
        WHERE name IN ('prescription_revisions_008', 'prescription_revision_values_008');

        DROP TABLE prescription_revision_values;
        DROP TABLE prescription_revisions;
        ALTER TABLE prescription_revisions_008 RENAME TO prescription_revisions;
        ALTER TABLE prescription_revision_values_008 RENAME TO prescription_revision_values;

        CREATE INDEX prescription_revisions_prescription_index
          ON prescription_revisions(prescription_id, revision_number DESC);
        CREATE INDEX prescription_revision_values_revision_index
          ON prescription_revision_values(revision_id);
      `);
      if (
        database.pragma('foreign_key_check(prescription_revision_values)') instanceof Array &&
        (database.pragma('foreign_key_check(prescription_revision_values)') as unknown[]).length > 0
      ) {
        throw new Error('La migración de revisiones no conservó sus claves foráneas.');
      }
    },
  },
];

interface AppliedMigrationRow {
  id: string;
}

export function applyMigrations(
  database: Database.Database,
  availableMigrations: readonly Migration[] = migrations,
): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    ) STRICT;
  `);

  const appliedRows = database
    .prepare('SELECT id FROM schema_migrations ORDER BY id')
    .all() as AppliedMigrationRow[];
  const availableIds = new Set(availableMigrations.map((migration) => migration.id));

  for (const row of appliedRows) {
    if (!availableIds.has(row.id)) {
      throw new Error(`La base contiene una migración desconocida: ${row.id}.`);
    }
  }

  const appliedIds = new Set(appliedRows.map((row) => row.id));
  const recordMigration = database.prepare('INSERT INTO schema_migrations (id) VALUES (?)');

  for (const migration of availableMigrations) {
    if (appliedIds.has(migration.id)) {
      continue;
    }

    database.transaction(() => {
      migration.up(database);
      recordMigration.run(migration.id);
    })();
  }
}

export function getMigrationIds(): readonly string[] {
  return migrations.map((migration) => migration.id);
}

export function getAvailableMigrations(): readonly Migration[] {
  return migrations;
}
