import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { Client, type QueryResultRow } from "pg";
import {
  evaluateAdmissionBaseline,
  formatBaselineSummary,
  type BaselineRulesInput,
} from "../src/domain/eligibility/admission-baseline";
import type { ScreeningStudentInput } from "../src/domain/eligibility/rule-screening";
import { verifiedStandards } from "../src/domain/eligibility/verified-standards";
import { TRUST_DEFAULT_UNVERIFIED } from "../src/domain/eligibility/thresholds";

dotenv.config({ path: ".env.local" });
dotenv.config();

interface BaselineRequest {
  research_only: true;
  academicYear: number;
  programType: string;
  schoolCode: string;
  departmentCode: string;
  student: ScreeningStudentInput;
}

interface AdmissionRow extends QueryResultRow {
  academic_year: number;
  program_type: string;
  school_code: string;
  department_code: string;
  department_name: string | null;
  quota: number | null;
  source_type: string | null;
  source_name: string | null;
  registry_url: string | null;
  source_url: string | null;
  retrieved_at: string | null;
  parser_version: string | null;
  data_version: string | null;
  has_tech: boolean;
  has_apcs: boolean;
}

interface SubjectRow extends QueryResultRow {
  position: number;
  subject: string;
  requirement: string | null;
  multiplier: string | null;
  score_method: string | null;
  status: "active" | "not_applicable" | "unknown";
  source_text: string;
}

interface SequenceRow extends QueryResultRow {
  kind: "over_quota" | "tie_break";
  position: number;
  description: string;
  source_text: string;
}

interface StageRow extends QueryResultRow {
  name: string;
  requirement: string | null;
  weight: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== "string" || value.trim() === "") throw new Error(`input.${key} must be a non-empty string`);
  return value.trim();
}

function requiredYear(record: Record<string, unknown>, key: string): number {
  const value = record[key];
  if (!Number.isInteger(value) || typeof value !== "number" || value < 100 || value > 200) {
    throw new Error(`input.${key} must be an integer year between 100 and 200`);
  }
  return value;
}

function parseScores(value: unknown, key: string): Record<string, number | null> {
  if (!isRecord(value)) throw new Error(`input.${key} must be an object`);
  const scores: Record<string, number | null> = {};
  for (const [subject, score] of Object.entries(value)) {
    if (score !== null && typeof score !== "number") throw new Error(`input.${key}.${subject} must be a number or null`);
    scores[subject] = score;
  }
  return scores;
}

function parseStudent(value: unknown): ScreeningStudentInput {
  if (!isRecord(value)) throw new Error("input.student must be an object");
  const listening = value["listening"];
  const gender = value["gender"];
  if (listening !== null && listening !== undefined && typeof listening !== "string") {
    throw new Error("input.student.listening must be a string or null");
  }
  if (gender !== null && gender !== undefined && typeof gender !== "string") {
    throw new Error("input.student.gender must be a string or null");
  }
  const stageScores = value["stageScores"] === undefined ? undefined : parseScores(value["stageScores"], "student.stageScores");
  return {
    academicYear: requiredYear(value, "academicYear"),
    programType: requiredString(value, "programType"),
    scores: parseScores(value["scores"], "student.scores"),
    listening: listening ?? null,
    gender: gender ?? null,
    ...(stageScores === undefined ? {} : { stageScores }),
  };
}

function parseRequest(value: unknown): BaselineRequest {
  if (!isRecord(value)) throw new Error("input JSON must be an object");
  if (value["research_only"] !== true) {
    throw new Error("input.research_only must be true; this CLI accepts research-only scenarios only");
  }
  return {
    research_only: true,
    academicYear: requiredYear(value, "academicYear"),
    programType: requiredString(value, "programType"),
    schoolCode: requiredString(value, "schoolCode"),
    departmentCode: requiredString(value, "departmentCode"),
    student: parseStudent(value["student"]),
  };
}

function numericOrNull(value: string | null): number | null {
  if (value === null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

async function loadRules(client: Client, request: BaselineRequest): Promise<BaselineRulesInput> {
  const admissionResult = await client.query<AdmissionRow>(
    `SELECT da.year AS academic_year, ap.program_type, s.school_code,
            d.department_code, d.name AS department_name, da.quota,
            ds.source_type, ds.source_name, ds.source_url AS registry_url,
            da.source_url, ds.retrieved_at::text, ds.parser_version, ds.data_version,
            EXISTS (SELECT 1 FROM tech_screening_groups tsg WHERE tsg.admission_id = da.id) AS has_tech,
            EXISTS (SELECT 1 FROM apcs_requirements ar WHERE ar.admission_id = da.id) AS has_apcs,
            da.id AS admission_id
       FROM department_admissions da
       JOIN departments d ON d.id = da.department_id
       JOIN schools s ON s.id = d.school_id
       JOIN admission_programs ap ON ap.id = da.program_id
       JOIN data_sources ds ON ds.id = da.source_id AND ds.source_type = 'official'
      WHERE da.year = $1 AND ap.program_type = $2
        AND s.school_code = $3 AND d.department_code = $4`,
    [request.academicYear, request.programType, request.schoolCode, request.departmentCode],
  );
  if (admissionResult.rowCount !== 1) {
    throw new Error(
      admissionResult.rowCount === 0
        ? "No unique official admission record matches the exact year, channel, school, and department identifiers"
        : "Multiple official admission records match the exact identifiers; refusing ambiguous mapping",
    );
  }
  const admission = admissionResult.rows[0]!;
  const admissionId = admission["admission_id"] as string;

  const subjectsResult = await client.query<SubjectRow>(
    `SELECT position, subject, requirement, multiplier::text, score_method, status, source_text
       FROM screening_subject_rules WHERE admission_id = $1 ORDER BY position`,
    [admissionId],
  );
  const sequencesResult = await client.query<SequenceRow>(
    `SELECT kind, position, description, source_text
       FROM screening_sequences WHERE admission_id = $1 ORDER BY kind, position`,
    [admissionId],
  );
  const stageResult = await client.query<StageRow>(
    `SELECT name, requirement, weight FROM second_stage_items
      WHERE admission_id = $1 ORDER BY position`,
    [admissionId],
  );

  return {
    academicYear: admission["academic_year"],
    programType: admission["program_type"],
    schoolCode: admission["school_code"],
    departmentCode: admission["department_code"],
    departmentName: admission["department_name"],
    sourceUrl: admission["source_url"],
    dataVersion: admission["data_version"],
    subjects: subjectsResult.rows.map((row) => ({
      subject: row["subject"],
      requirement: row["requirement"],
      multiplier: numericOrNull(row["multiplier"]),
      scoreMethod: row["score_method"],
      status: row["status"],
    })),
    screeningSubjects: subjectsResult.rows.map((row) => ({
      position: row["position"],
      subject: row["subject"],
      requirement: row["requirement"],
      multiplier: numericOrNull(row["multiplier"]),
      scoreMethod: row["score_method"],
      status: row["status"],
      sourceText: row["source_text"],
    })),
    sequences: sequencesResult.rows.map((row) => ({
      kind: row["kind"],
      position: row["position"],
      description: row["description"],
      sourceText: row["source_text"],
    })),
    quota: admission["quota"],
    identityMapping: "verified",
    sourceType: admission["source_type"],
    sourceName: admission["source_name"],
    retrievedAt: admission["retrieved_at"],
    parserVersion: admission["parser_version"],
    genderRequirement: null,
    secondStage: stageResult.rows.map((row) => ({
      name: row["name"],
      requirement: row["requirement"],
      weight: row["weight"],
    })),
    hasTechScreening: admission["has_tech"],
    hasApcsRequirement: admission["has_apcs"],
    genderRequirementStatus: "unknown",
  };
}

function option(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main(): Promise<void> {
  const inputPath = option("--input");
  if (!inputPath) throw new Error("Usage: npx tsx scripts/p66-rule-baseline.ts --input <research-only-student.json> [--out <report.json>]");
  const input = parseRequest(JSON.parse(fs.readFileSync(inputPath, "utf8")) as unknown);
  if (input.student.academicYear !== input.academicYear || input.student.programType !== input.programType) {
    throw new Error("Student academicYear and programType must match the request");
  }
  const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL or DATABASE_URL_UNPOOLED is required");

  const client = new Client({ connectionString, ssl: { rejectUnauthorized: false } });
  await client.connect();
  let report: Record<string, unknown>;
  try {
    await client.query("BEGIN READ ONLY");
    const rules = await loadRules(client, input);
    const verified = verifiedStandards(input.academicYear);
    const verdict = evaluateAdmissionBaseline(
      rules,
      input.student,
      verified?.levels ?? {},
      verified?.trust ?? TRUST_DEFAULT_UNVERIFIED,
    );
    report = {
      generatedAt: new Date().toISOString(),
      researchOnly: input.research_only,
      databaseAccess: "read-only transaction",
      academicYear: input.academicYear,
      programType: input.programType,
      schoolCode: input.schoolCode,
      departmentCode: input.departmentCode,
      standardsEvidence: verified?.trust ?? TRUST_DEFAULT_UNVERIFIED,
      verdict,
      summary: formatBaselineSummary(verdict),
    };
    await client.query("ROLLBACK");
  } finally {
    await client.end();
  }

  const output = JSON.stringify(report, null, 2) + "\n";
  const outputPath = option("--out");
  if (outputPath) {
    const resolved = path.resolve(outputPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    fs.writeFileSync(resolved, output, "utf8");
    console.log(`Research-only report written to ${resolved}`);
  } else {
    process.stdout.write(output);
  }
}

main().catch((error: unknown) => {
  console.error("P6.6 rule baseline failed:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
