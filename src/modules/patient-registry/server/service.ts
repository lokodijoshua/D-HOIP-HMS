import { createHash } from "node:crypto";
import {
  findDuplicateCandidates,
  hasStrongCandidate,
} from "../domain/duplicates";
import {
  formatPatientDateDisplay,
  normalizeHospitalId,
} from "../domain/normalization";
import {
  MIN_OVERRIDE_REASON_LENGTH,
  type AgeUnit,
  type PatientAuditEvent,
  type PatientProfile,
  type PatientRecord,
  type PatientSummary,
  type RegisterPatientInput,
  type RegisterPatientOptions,
  type RegisterPatientResult,
  type SearchPatientsInput,
  type SearchPatientsResult,
  type UpdatePatientContactInput,
} from "../domain/types";
import { parseRegisterPatientInput } from "../domain/validation";
import type { PatientRepository } from "./repository";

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

function registrationFingerprint(
  input: RegisterPatientInput,
  assertedHospitalId: string | undefined,
): string {
  return createHash("sha256")
    .update(
      JSON.stringify([
        input.familyName,
        input.givenName,
        input.middleName,
        input.preferredName,
        input.sex,
        input.dateOfBirth,
        input.estimatedAgeValue,
        input.estimatedAgeUnit,
        input.estimatedAgeAsOf,
        input.primaryPhone,
        input.secondaryPhone,
        input.email,
        input.addressLine1,
        input.addressLine2,
        input.city,
        input.state,
        input.postalCode,
        input.nextOfKinName,
        input.nextOfKinRelationship,
        input.nextOfKinPhone,
        normalizeHospitalId(assertedHospitalId ?? ""),
      ]),
    )
    .digest("hex");
}

function buildAuditEvents(
  patient: PatientRecord,
  candidatesCount: number,
  strongCandidate: boolean,
  source: "synthetic-preview" | "database",
): PatientAuditEvent[] {
  const baseTime = new Date(patient.registration.registeredAt).getTime();
  const at = (offsetMs: number) =>
    new Date(baseTime + offsetMs).toISOString();

  const events: PatientAuditEvent[] = [
    {
      id: globalThis.crypto.randomUUID(),
      at: at(0),
      action: "patient.registered",
      actor: patient.registration.registeredBy,
      detail:
        source === "database"
          ? "Patient registered in the database."
          : "Patient registered in the synthetic preview.",
    },
    {
      id: globalThis.crypto.randomUUID(),
      at: at(1),
      action: "patient.hospital_id.allocated",
      actor: patient.registration.registeredBy,
      detail: `Hospital ID ${patient.hospitalId} allocated.`,
    },
  ];

  events.push({
    id: globalThis.crypto.randomUUID(),
    at: at(2),
    action: "patient.identity.verified",
    actor: patient.registration.registeredBy,
    detail:
      "Internal registration verification completed by an authorized Registry employee; this is not a real-world identity-document verification.",
  });

  events.push({
    id: globalThis.crypto.randomUUID(),
    at: at(3),
    action: "patient.duplicate.searched",
    actor: patient.registration.registeredBy,
    detail: `${candidatesCount} candidate(s) evaluated before registration.`,
  });

  if (candidatesCount > 0) {
    events.push({
      id: globalThis.crypto.randomUUID(),
      at: at(4),
      action: "duplicate.reviewed",
      actor: patient.registration.registeredBy,
      detail: `${candidatesCount} candidate(s) reviewed; ${
        strongCandidate
          ? "a strong candidate was bypassed with a recorded reason."
          : "no strong candidate was present."
      }`,
    });
  }

  return events;
}

export function createPatientRegistryService(
  repository: PatientRepository,
  now: () => Date = () => new Date(),
) {
  return {
    async search(input: SearchPatientsInput): Promise<SearchPatientsResult> {
      return repository.search(input, now());
    },

    async register(
      input: unknown,
      options: RegisterPatientOptions = {},
    ): Promise<RegisterPatientResult> {
      const currentTime = now();
      const parsed = parseRegisterPatientInput(input, currentTime);

      if (!parsed.ok) {
        return { status: "invalid", errors: parsed.errors };
      }

      const submissionKey = options.submissionKey?.trim() ?? "";
      const payloadFingerprint = registrationFingerprint(
        parsed.value,
        options.assertedHospitalId,
      );

      return repository.transaction(async (tx) => {
        const scopedSubmissionKey = submissionKey
          ? `${tx.actorSubject}:${submissionKey}`
          : "";

        if (scopedSubmissionKey) {
          await tx.lockSubmissionKey(scopedSubmissionKey);
          const existing = await tx.findIdempotentResult(scopedSubmissionKey);

          if (existing) {
            if (existing.payloadFingerprint !== payloadFingerprint) {
              return {
                status: "invalid" as const,
                errors: {
                  submissionKey:
                    "This submission key was already used for different patient details.",
                },
              };
            }

            const existingPatient = await tx.findById(existing.patientId);
            if (!existingPatient) {
              return {
                status: "invalid" as const,
                errors: {
                  submissionKey:
                    "The previous submission no longer resolves to a patient. Start a new registration.",
                },
              };
            }

            return { status: "registered" as const, patient: existingPatient };
          }
        }

        await tx.lockRegistrationIdentity(parsed.value);

        const candidatePatients = await tx.findCandidatePatients(
          parsed.value,
          options.assertedHospitalId,
        );
        const candidates = findDuplicateCandidates(
          parsed.value,
          candidatePatients,
          options.assertedHospitalId,
        );
        const strongCandidate = hasStrongCandidate(candidates);
        const overrideReason = options.overrideReason?.trim() ?? "";

        if (candidates.length > 0) {
          const candidateSummaries = candidates.map(({ patient, ...candidate }) => ({
            ...candidate,
            patient: toSummary(patient, currentTime),
          }));

          if (!options.duplicateReviewAcknowledged) {
            return {
              status: "duplicate_review" as const,
              candidates: candidateSummaries,
              hasStrongCandidate: strongCandidate,
            };
          }

          if (
            strongCandidate &&
            overrideReason.length < MIN_OVERRIDE_REASON_LENGTH
          ) {
            return {
              status: "duplicate_review" as const,
              candidates: candidateSummaries,
              hasStrongCandidate: strongCandidate,
              overrideReasonError: `Provide an explanatory reason of at least ${MIN_OVERRIDE_REASON_LENGTH} characters.`,
            };
          }
        }

        const hospitalId = await tx.allocateHospitalId(currentTime);
        const registeredAt = currentTime.toISOString();
        const patient: PatientRecord = {
          id: globalThis.crypto.randomUUID(),
          hospitalId,
          identity: {
            familyName: parsed.value.familyName,
            givenName: parsed.value.givenName,
            middleName: parsed.value.middleName,
            preferredName: parsed.value.preferredName,
            nameStatus: "complete",
            sex: parsed.value.sex,
            dateOfBirth: parsed.value.dateOfBirth,
            dobPrecision: parsed.value.dateOfBirth ? "exact" : "estimated",
            estimatedAge: parsed.value.dateOfBirth
              ? null
              : {
                  value: Number(parsed.value.estimatedAgeValue),
                  unit: parsed.value.estimatedAgeUnit as AgeUnit,
                  asOf: parsed.value.estimatedAgeAsOf,
                },
          },
          contact: {
            primaryPhone: parsed.value.primaryPhone,
            secondaryPhone: parsed.value.secondaryPhone,
            email: parsed.value.email,
          },
          address: {
            line1: parsed.value.addressLine1,
            line2: parsed.value.addressLine2,
            city: parsed.value.city,
            state: parsed.value.state,
            postalCode: parsed.value.postalCode,
            country: "Nigeria",
          },
          nextOfKin: {
            fullName: parsed.value.nextOfKinName,
            relationship: parsed.value.nextOfKinRelationship,
            phone: parsed.value.nextOfKinPhone,
          },
          identityStatus: "verified",
          registration: {
            registeredAt,
            registeredBy: tx.actorLabel,
            source: tx.dataSource,
            duplicateReview:
              candidates.length > 0
                ? {
                    candidateCount: candidates.length,
                    hasStrongCandidate: strongCandidate,
                    overrideReason,
                  }
                : null,
          },
        };

        const events = buildAuditEvents(
          patient,
          candidates.length,
          strongCandidate,
          tx.dataSource,
        );

        await tx.save(patient);
        await tx.appendAuditEvents(patient.id, events);

        if (scopedSubmissionKey) {
          await tx.rememberIdempotentResult(
            scopedSubmissionKey,
            patient.id,
            payloadFingerprint,
          );
        }

        return { status: "registered" as const, patient };
      });
    },

    async getProfile(patientId: string): Promise<PatientProfile | null> {
      return repository.getProfile(patientId);
    },

    async verifyIdentity(patientId: string): Promise<PatientRecord | null> {
      return repository.transaction(async (tx) => {
        const existing = await tx.findById(patientId);
        if (!existing) {
          return null;
        }
        if (existing.identityStatus === "verified") {
          return existing;
        }
        const updated = await tx.verifyIdentity(patientId);
        if (!updated) {
          return null;
        }
        await tx.appendAuditEvents(patientId, [
          {
            id: globalThis.crypto.randomUUID(),
            at: now().toISOString(),
            action: "patient.identity.verified",
            actor: tx.actorLabel,
            detail:
              "Internal registration verification completed by an authorized Registry employee; this is not a real-world identity-document verification.",
          },
        ]);
        return updated;
      });
    },

    async updateContact(
      patientId: string,
      input: UpdatePatientContactInput,
    ): Promise<PatientRecord | null> {
      return repository.transaction(async (tx) => {
        const updated = await tx.updateContact(patientId, input);
        if (!updated) {
          return null;
        }
        await tx.appendAuditEvents(patientId, [
          {
            id: globalThis.crypto.randomUUID(),
            at: now().toISOString(),
            action: "patient.demographics.updated",
            actor: tx.actorLabel,
            detail: "Patient contact, address or next-of-kin details updated.",
          },
        ]);
        return updated;
      });
    },
  };
}

export type PatientRegistryService = ReturnType<
  typeof createPatientRegistryService
>;
