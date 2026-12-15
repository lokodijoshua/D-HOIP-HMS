import {
  and,
  asc,
  eq,
  ilike,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { getLagosYear } from "../domain/dates";
import {
  formatPatientDateDisplay,
  normalizeHospitalId,
  normalizeNameForComparison,
} from "../domain/normalization";
import {
  MAX_SEARCH_RESULTS,
  type PatientAuditEvent,
  type PatientProfile,
  type PatientRecord,
  type PatientSummary,
  type RegisterPatientInput,
  type SearchPatientsInput,
  type SearchPatientsResult,
  type UpdatePatientContactInput,
} from "../domain/types";
import type { Database } from "@/server/db/client";
import {
  patientAuditEvents,
  patientSubmissionIdempotency,
  patients,
} from "@/server/db/schema/patient-registry";
import type {
  IdempotencyRecord,
  MaybePromise,
  PatientRepository,
} from "./repository";

type PatientRow = typeof patients.$inferSelect;
type AuditRow = typeof patientAuditEvents.$inferSelect;
type DbExecutor = Database;

function toSummary(patient: PatientRecord, now: Date): PatientSummary {
  return {
    id: patient.id,
    hospitalId: patient.hospitalId,
    familyName: patient.identity.familyName,
    givenName: patient.identity.givenName,
    sex: patient.identity.sex,
    dateOfBirthDisplay: formatPatientDateDisplay(patient.identity, now),
    primaryPhone: patient.contact.primaryPhone,
    identityStatus: patient.identityStatus,
  };
}

function mapPatient(row: PatientRow): PatientRecord {
  return {
    id: row.id,
    hospitalId: row.hospitalId,
    identity: {
      familyName: row.familyName,
      givenName: row.givenName,
      middleName: row.middleName,
      preferredName: row.preferredName,
      nameStatus: row.nameStatus,
      sex: row.sex,
      dateOfBirth: row.dateOfBirth ?? "",
      dobPrecision: row.dobPrecision,
      estimatedAge:
        row.estimatedAgeValue !== null &&
        row.estimatedAgeUnit !== null &&
        row.estimatedAgeAsOf !== null
          ? {
              value: row.estimatedAgeValue,
              unit: row.estimatedAgeUnit,
              asOf: row.estimatedAgeAsOf,
            }
          : null,
    },
    contact: {
      primaryPhone: row.primaryPhone,
      secondaryPhone: row.secondaryPhone,
      email: row.email,
    },
    address: {
      line1: row.addressLine1,
      line2: row.addressLine2,
      city: row.city,
      state: row.state,
      postalCode: row.postalCode,
      country: row.country as "Nigeria",
    },
    nextOfKin: {
      fullName: row.nextOfKinFullName,
      relationship: row.nextOfKinRelationship,
      phone: row.nextOfKinPhone,
    },
    identityStatus: row.identityStatus,
    registration: {
      registeredAt: row.registeredAt,
      registeredBy: row.registeredBy,
      source: row.registrationSource,
      duplicateReview:
        row.duplicateReviewCandidateCount !== null
          ? {
              candidateCount: row.duplicateReviewCandidateCount,
              hasStrongCandidate: Boolean(
                row.duplicateReviewHasStrongCandidate,
              ),
              overrideReason: row.duplicateReviewOverrideReason ?? "",
            }
          : null,
    },
  };
}

function mapAuditEvent(row: AuditRow): PatientAuditEvent {
  return {
    id: row.id,
    at: row.at,
    action: row.action,
    actor: row.actor,
    detail: row.detail,
  };
}

export type PatientRegistryActor = {
  subject: string;
  label: string;
  employeeId?: string;
  departmentIds?: string[];
};

export class DrizzlePatientRepository implements PatientRepository {
  readonly dataSource = "database" as const;

  constructor(
    private readonly db: DbExecutor,
    private readonly actor: PatientRegistryActor,
    private readonly inTransaction = false,
  ) {}

  get actorLabel(): string {
    return this.actor.label;
  }

  get actorSubject(): string {
    return this.actor.subject;
  }

  private async applyRuntimeIdentity(tx: DbExecutor): Promise<void> {
    const claims = JSON.stringify({
      sub: this.actor.subject,
      role: "authenticated",
    });
    await tx.execute(
      sql`select set_config('request.jwt.claims', ${claims}, true)`,
    );
    await tx.execute(
      sql`select set_config('request.jwt.claim.sub', ${this.actor.subject}, true)`,
    );
    if (this.actor.employeeId) {
      await tx.execute(
        sql`select set_config('request.dhoip.employee_id', ${this.actor.employeeId}, true)`,
      );
    }
    if (this.actor.departmentIds) {
      await tx.execute(
        sql`select set_config('request.dhoip.department_ids', ${this.actor.departmentIds.join(",")}, true)`,
      );
    }
    await tx.execute(sql.raw("SET LOCAL ROLE authenticated"));
  }

  private async withDb<T>(operation: (db: DbExecutor) => Promise<T>): Promise<T> {
    if (this.inTransaction) {
      return operation(this.db);
    }

    return this.db.transaction(async (tx) => {
      await this.applyRuntimeIdentity(tx as unknown as DbExecutor);
      return operation(tx as unknown as DbExecutor);
    });
  }

  async transaction<T>(
    operation: (repository: PatientRepository) => Promise<T> | T,
  ): Promise<T> {
    if (this.inTransaction) {
      return operation(this);
    }

    return this.db.transaction(async (tx) => {
      const transactionDb = tx as unknown as DbExecutor;
      await this.applyRuntimeIdentity(transactionDb);
      return operation(
        new DrizzlePatientRepository(transactionDb, this.actor, true),
      );
    });
  }

  async search(
    input: SearchPatientsInput,
    now: Date,
  ): Promise<SearchPatientsResult> {
    const query = input.query.trim();
    const hasDateFilter = Boolean(input.dateOfBirth);

    if (!query && !hasDateFilter) {
      return { results: [], capped: false };
    }

    if (query && query.length < 2) {
      return { results: [], capped: false };
    }

    return this.withDb(async (db) => {
      const exactHospitalId = normalizeHospitalId(query);
      if (exactHospitalId) {
        const rows = await db
          .select()
          .from(patients)
          .where(eq(patients.hospitalId, exactHospitalId))
          .limit(1);
        const patient = rows[0];
        return {
          results:
            patient &&
            (!input.dateOfBirth ||
              patient.dateOfBirth === input.dateOfBirth)
              ? [toSummary(mapPatient(patient), now)]
              : [],
          capped: false,
        };
      }

      const conditions: SQL[] = [];
      if (input.dateOfBirth) {
        conditions.push(eq(patients.dateOfBirth, input.dateOfBirth));
      }

      if (query) {
        const queryTokens = normalizeNameForComparison(query)
          .split(" ")
          .filter(Boolean);
        const queryDigits = query.replace(/\D/g, "");
        const queryConditions: SQL[] = [];

        if (queryTokens.length > 0) {
          queryConditions.push(
            and(
              ...queryTokens.map((token) =>
                or(
                  ilike(patients.familyName, `%${token}%`),
                  ilike(patients.givenName, `%${token}%`),
                  ilike(patients.middleName, `%${token}%`),
                  ilike(patients.preferredName, `%${token}%`),
                ),
              )!,
            )!,
          );
        }

        if (queryDigits.length >= 4) {
          queryConditions.push(
            or(
              sql`regexp_replace(${patients.primaryPhone}, '[^0-9]', '', 'g') like ${`%${queryDigits}%`}`,
              sql`regexp_replace(${patients.secondaryPhone}, '[^0-9]', '', 'g') like ${`%${queryDigits}%`}`,
            )!,
          );
        }

        if (query.toUpperCase().includes("D2C")) {
          queryConditions.push(
            ilike(patients.hospitalId, `%${query.toUpperCase()}%`),
          );
        }

        if (queryConditions.length === 0) {
          return { results: [], capped: false };
        }

        conditions.push(or(...queryConditions)!);
      }

      const rows = await db
        .select()
        .from(patients)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(
          asc(patients.familyName),
          asc(patients.givenName),
          asc(patients.hospitalId),
        )
        .limit(MAX_SEARCH_RESULTS + 1);

      return {
        results: rows
          .slice(0, MAX_SEARCH_RESULTS)
          .map((row) => toSummary(mapPatient(row), now)),
        capped: rows.length > MAX_SEARCH_RESULTS,
      };
    });
  }

  async findCandidatePatients(
    input: RegisterPatientInput,
    assertedHospitalId = "",
  ): Promise<PatientRecord[]> {
    return this.withDb(async (db) => {
      const conditions: SQL[] = [
        sql`lower(${patients.familyName}) = lower(${input.familyName})`,
        sql`lower(${patients.givenName}) = lower(${input.givenName})`,
        eq(patients.primaryPhone, input.primaryPhone),
      ];

      const normalizedHospitalId = normalizeHospitalId(assertedHospitalId);
      if (normalizedHospitalId) {
        conditions.push(eq(patients.hospitalId, normalizedHospitalId));
      }
      if (input.dateOfBirth) {
        conditions.push(eq(patients.dateOfBirth, input.dateOfBirth));
      }
      if (input.secondaryPhone) {
        conditions.push(eq(patients.secondaryPhone, input.secondaryPhone));
      }
      if (input.email) {
        conditions.push(eq(patients.email, input.email.toLowerCase()));
      }
      if (input.nextOfKinPhone) {
        conditions.push(eq(patients.nextOfKinPhone, input.nextOfKinPhone));
      }
      if (input.estimatedAgeValue) {
        conditions.push(
          and(
            eq(patients.sex, input.sex),
            eq(patients.estimatedAgeValue, Number(input.estimatedAgeValue)),
            eq(
              patients.estimatedAgeUnit,
              input.estimatedAgeUnit as "years" | "months" | "days",
            ),
          )!,
        );
      }

      const rows = await db
        .select()
        .from(patients)
        .where(or(...conditions))
        .orderBy(asc(patients.hospitalId))
        .limit(500);

      if (normalizedHospitalId) {
        const exactRows = await db
          .select()
          .from(patients)
          .where(eq(patients.hospitalId, normalizedHospitalId))
          .limit(1);
        const exact = exactRows[0];
        if (exact && !rows.some((row) => row.id === exact.id)) {
          rows.push(exact);
        }
      }

      return rows.map(mapPatient);
    });
  }

  async findById(patientId: string): Promise<PatientRecord | undefined> {
    return this.withDb(async (db) => {
      const rows = await db
        .select()
        .from(patients)
        .where(eq(patients.id, patientId))
        .limit(1);
      return rows[0] ? mapPatient(rows[0]) : undefined;
    });
  }

  async findByHospitalId(
    hospitalId: string,
  ): Promise<PatientRecord | undefined> {
    return this.withDb(async (db) => {
      const rows = await db
        .select()
        .from(patients)
        .where(eq(patients.hospitalId, hospitalId))
        .limit(1);
      return rows[0] ? mapPatient(rows[0]) : undefined;
    });
  }

  async getProfile(patientId: string): Promise<PatientProfile | null> {
    return this.withDb(async (db) => {
      const rows = await db
        .select()
        .from(patients)
        .where(eq(patients.id, patientId))
        .limit(1);
      const patient = rows[0];
      if (!patient) {
        return null;
      }

      const eventRows = await db
        .select()
        .from(patientAuditEvents)
        .where(eq(patientAuditEvents.patientId, patientId))
        .orderBy(asc(patientAuditEvents.at));

      return {
        ...mapPatient(patient),
        auditEvents: eventRows.map(mapAuditEvent),
      };
    });
  }

  async allocateHospitalId(date: Date): Promise<string> {
    return this.withDb(async (db) => {
      const year = getLagosYear(date);
      const rows = await db.execute<{ hospital_id: string }>(
        sql`select dhoip.allocate_hospital_id(${year}) as hospital_id`,
      );
      const hospitalId = rows[0]?.hospital_id;
      if (!hospitalId) {
        throw new Error("Hospital ID allocation failed.");
      }
      return hospitalId;
    });
  }

  async save(patient: PatientRecord): Promise<void> {
    await this.withDb(async (db) => {
      await db.insert(patients).values({
        id: patient.id,
        hospitalId: patient.hospitalId,
        familyName: patient.identity.familyName,
        givenName: patient.identity.givenName,
        middleName: patient.identity.middleName,
        preferredName: patient.identity.preferredName,
        nameStatus: patient.identity.nameStatus,
        sex: patient.identity.sex,
        dateOfBirth: patient.identity.dateOfBirth || null,
        dobPrecision: patient.identity.dobPrecision,
        estimatedAgeValue: patient.identity.estimatedAge?.value ?? null,
        estimatedAgeUnit: patient.identity.estimatedAge?.unit ?? null,
        estimatedAgeAsOf: patient.identity.estimatedAge?.asOf ?? null,
        primaryPhone: patient.contact.primaryPhone,
        secondaryPhone: patient.contact.secondaryPhone,
        email: patient.contact.email,
        addressLine1: patient.address.line1,
        addressLine2: patient.address.line2,
        city: patient.address.city,
        state: patient.address.state,
        postalCode: patient.address.postalCode,
        country: patient.address.country,
        nextOfKinFullName: patient.nextOfKin.fullName,
        nextOfKinRelationship: patient.nextOfKin.relationship,
        nextOfKinPhone: patient.nextOfKin.phone,
        identityStatus: patient.identityStatus,
        registeredAt: patient.registration.registeredAt,
        registeredBy: patient.registration.registeredBy,
        registrationSource: patient.registration.source,
        duplicateReviewCandidateCount:
          patient.registration.duplicateReview?.candidateCount ?? null,
        duplicateReviewHasStrongCandidate:
          patient.registration.duplicateReview?.hasStrongCandidate ?? null,
        duplicateReviewOverrideReason:
          patient.registration.duplicateReview?.overrideReason || null,
      });
    });
  }

  async updateContact(
    patientId: string,
    input: UpdatePatientContactInput,
  ): Promise<PatientRecord | undefined> {
    return this.withDb(async (db) => {
      const rows = await db
        .update(patients)
        .set({
          primaryPhone: input.primaryPhone,
          secondaryPhone: input.secondaryPhone,
          email: input.email,
          addressLine1: input.addressLine1,
          addressLine2: input.addressLine2,
          city: input.city,
          state: input.state,
          postalCode: input.postalCode,
          nextOfKinFullName: input.nextOfKinFullName,
          nextOfKinRelationship: input.nextOfKinRelationship,
          nextOfKinPhone: input.nextOfKinPhone,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(patients.id, patientId))
        .returning();
      return rows[0] ? mapPatient(rows[0]) : undefined;
    });
  }

  async verifyIdentity(patientId: string): Promise<PatientRecord | undefined> {
    return this.withDb(async (db) => {
      const rows = await db
        .update(patients)
        .set({ identityStatus: "verified", updatedAt: new Date().toISOString() })
        .where(eq(patients.id, patientId))
        .returning();
      return rows[0] ? mapPatient(rows[0]) : undefined;
    });
  }

  async appendAuditEvents(
    patientId: string,
    events: PatientAuditEvent[],
  ): Promise<void> {
    if (events.length === 0) {
      return;
    }

    await this.withDb(async (db) => {
      await db.insert(patientAuditEvents).values(
        events.map((event) => ({
          id: event.id,
          patientId,
          at: event.at,
          action: event.action,
          actor: event.actor,
          detail: event.detail,
        })),
      );
    });
  }

  async getAuditEvents(patientId: string): Promise<PatientAuditEvent[]> {
    return this.withDb(async (db) => {
      const rows = await db
        .select()
        .from(patientAuditEvents)
        .where(eq(patientAuditEvents.patientId, patientId))
        .orderBy(asc(patientAuditEvents.at));
      return rows.map(mapAuditEvent);
    });
  }

  async findIdempotentResult(
    submissionKey: string,
  ): Promise<IdempotencyRecord | undefined> {
    return this.withDb(async (db) => {
      const rows = await db
        .select({
          patientId: patientSubmissionIdempotency.patientId,
          payloadFingerprint:
            patientSubmissionIdempotency.payloadFingerprint,
        })
        .from(patientSubmissionIdempotency)
        .where(
          eq(patientSubmissionIdempotency.submissionKey, submissionKey),
        )
        .limit(1);
      return rows[0];
    });
  }

  async rememberIdempotentResult(
    submissionKey: string,
    patientId: string,
    payloadFingerprint: string,
  ): Promise<void> {
    await this.withDb(async (db) => {
      await db.insert(patientSubmissionIdempotency).values({
        submissionKey,
        patientId,
        payloadFingerprint,
      });
    });
  }

  async lockSubmissionKey(submissionKey: string): Promise<void> {
    await this.withDb(async (db) => {
      await db.execute(
        sql`select pg_advisory_xact_lock(hashtext(${submissionKey}))`,
      );
    });
  }

  async lockRegistrationIdentity(input: RegisterPatientInput): Promise<void> {
    const identityKey = [
      normalizeNameForComparison(input.familyName),
      normalizeNameForComparison(input.givenName),
      input.sex,
      input.dateOfBirth ||
        `${input.estimatedAgeValue}:${input.estimatedAgeUnit}:${input.estimatedAgeAsOf}`,
    ].join("|");

    await this.withDb(async (db) => {
      await db.execute(
        sql`select pg_advisory_xact_lock(hashtext(${identityKey}))`,
      );
    });
  }
}
