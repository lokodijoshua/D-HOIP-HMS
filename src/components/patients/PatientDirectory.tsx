"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { searchPatientsAction } from "@/modules/patient-registry/server/actions";
import type {
  PatientSummary,
  RegistrationFieldErrors,
} from "@/modules/patient-registry/domain/types";
import { PatientResultsTable } from "./PatientResultsTable";
import { PatientSearchForm } from "./PatientSearchForm";
import styles from "./Patients.module.css";

export function PatientDirectory({
  recordBasePath = "/patients",
  heading = "Find an existing patient",
  allowRegistration = true,
}: Readonly<{
  recordBasePath?: string;
  heading?: string;
  allowRegistration?: boolean;
}>) {
  const [query, setQuery] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [results, setResults] = useState<PatientSummary[] | null>(null);
  const [capped, setCapped] = useState(false);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<RegistrationFieldErrors>({});
  const [serviceError, setServiceError] = useState<string | undefined>();

  const handleSearch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setFieldErrors({});
    setServiceError(undefined);
    setCapped(false);

    try {
      const response = await searchPatientsAction({
        query,
        dateOfBirth: dateOfBirth || undefined,
      });

      if (response.status === "invalid") {
        setResults(null);
        setSearched(false);
        setFieldErrors(response.errors);
        return;
      }

      setResults(response.results);
      setCapped(response.capped);
      setSearched(true);
    } catch {
      setResults(null);
      setSearched(false);
      setServiceError("The patient search is unavailable. Try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section
      className={`${styles.panel} ${styles.searchPanel}`}
      aria-labelledby="patient-search-heading"
      aria-busy={loading}
    >
      <div className={`${styles.panelHeader} ${styles.searchPanelHeader}`}>
        <p className={styles.panelEyebrow}>Search first</p>
        <h2
          id="patient-search-heading"
          className={`${styles.panelTitle} ${styles.searchPanelTitle}`}
        >
          {heading}
        </h2>
        <p className={styles.panelDescription}>
          Search by hospital ID, name in any order, phone, or exact date of
          birth. Only the fields needed to identify a patient are shown.
        </p>
      </div>

      <div className={`${styles.panelBody} ${styles.searchPanelBody}`}>
        <PatientSearchForm
          idPrefix="directory"
          query={query}
          dateOfBirth={dateOfBirth}
          onQueryChange={setQuery}
          onDateOfBirthChange={setDateOfBirth}
          onSubmit={handleSearch}
          loading={loading}
          error={fieldErrors.query}
          dateOfBirthError={fieldErrors.dateOfBirth}
        />

        {serviceError ? (
          <div className={styles.errorState} role="alert">
            <p className={styles.errorStateTitle}>Search unavailable</p>
            <p>{serviceError}</p>
          </div>
        ) : null}

        <div aria-live="polite" className={styles.stack}>
          {loading ? (
            <p className={styles.loading}>Searching patient records...</p>
          ) : null}

          {!loading &&
          !searched &&
          !serviceError &&
          !fieldErrors.query &&
          !fieldErrors.dateOfBirth ? (
            <div className={styles.emptyState}>
              <p className={styles.emptyStateTitle}>Start with a search</p>
              <p className={styles.emptyStateText}>
                Enter at least two characters, or use an exact date of birth.
                Search first to avoid creating a duplicate patient record.
              </p>
            </div>
          ) : null}

          {!loading && searched && results ? (
            results.length === 0 ? (
              <div className={styles.emptyState}>
                <p className={styles.emptyStateTitle}>
                  No patients matched this search
                </p>
                <p className={styles.emptyStateText}>
                  Check the hospital ID, name, phone, or date of birth. If this
                  is a new patient, register a new record.
                </p>
                {allowRegistration ? (
                  <Link
                    className={`${styles.button} ${styles.secondary}`}
                    href="/patients/new"
                  >
                    Register a new patient
                  </Link>
                ) : null}
              </div>
            ) : (
              <>
                <div className={styles.resultMeta}>
                  <span>
                    {`${results.length} patient${results.length === 1 ? "" : "s"} found.`}
                  </span>
                  {capped ? (
                    <span>Showing the first 20 matches. Refine the search.</span>
                  ) : null}
                </div>
                <PatientResultsTable
                  results={results}
                  caption="Patient search results"
                  emptyMessage="No patients matched this search. Check the details or register a new patient."
                  recordBasePath={recordBasePath}
                />
              </>
            )
          ) : null}
        </div>
      </div>
    </section>
  );
}
