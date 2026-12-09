export const LEAD_FIELDS = [
  "Client Name",
  "Client Mobile",
  "Client Email",
  "Applicant 1 Income",
  "Applicant 1 Employment Type",
  "Applicant 2 Income",
  "Applicant 2 Employment Type",
  "Dependants",
  "Credit Card Limit",
  "Other Loan Repayments",
  "Applicant 1 HECS (Y/N)",
  "Applicant 2 HECS (Y/N)",
  "Deposit Saved",
  "Maximum Purchase Price",
  "State",
] as const;
export type LeadField = (typeof LEAD_FIELDS)[number];
export type LeadPayload = Record<LeadField, string | number>;
export type Mapping = { source: LeadField; target: string; options?: Record<string, number> };
export type IntegrationConfig = {
  pipelineId: number;
  stageId: number;
  ownerId?: number;
  mappings: Mapping[];
};
export type PdField = {
  field_code: string;
  field_name: string;
  field_type: string;
  is_custom_field: boolean;
  options?: { id: number; label: string }[] | null;
};
export const SUPPORTED_TYPES = [
  "varchar",
  "varchar_auto",
  "text",
  "double",
  "monetary",
  "enum",
  "set",
  "phone",
];
export const SOURCE_OPTIONS: Partial<Record<LeadField, string[]>> = {
  "Applicant 1 Employment Type": ["permanent", "casual", "self-employed"],
  "Applicant 2 Employment Type": ["permanent", "casual", "self-employed"],
  "Applicant 1 HECS (Y/N)": ["Y", "N"],
  "Applicant 2 HECS (Y/N)": ["Y", "N"],
  State: ["NSW", "VIC", "QLD", "WA", "SA", "TAS", "ACT", "NT"],
};
