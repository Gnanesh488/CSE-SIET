export const formats = ["pdf", "xlsx", "csv", "docx", "zip"] as const;
export type Format = typeof formats[number];
export const cadences = ["Once", "Daily", "Weekly", "Monthly", "Semester", "Annual"] as const;
export type Cadence = typeof cadences[number];
export type Spec = {
  source: string;
  title: string;
  columns: string[];
  filters: [string, string][];
  query: string;
  from: string;
  to: string;
  period: "Custom" | "Today" | "7 days" | "30 days";
  header: string;
  footer: string;
  signature: boolean;
};
export function blank(source = "overview"): Spec {
  return {
    source,
    title: "",
    columns: [],
    filters: [],
    query: "",
    from: "",
    to: "",
    period: "Custom",
    header: "",
    footer: "",
    signature: false
  };
}
export type Source = {
  id: string;
  title: string;
  group: string;
};
export type Sheet = {
  columns: string[];
  rows: string[][];
};
export type Snapshot = Sheet & {
  heading: string;
  signature: string;
  scope: string;
  title: string;
  header: string;
  footer: string;
  source: string;
  reference: string;
  generated: string;
  warnings: string[];
  totals: string[];
};
export type Preview = {
  spec: Spec;
  fields: string[];
  dateField: string;
  report: Snapshot;
};
export type Version = {
  id: string;
  spec: Spec;
  version: number;
  created: string;
};
export type Run = {
  id: string;
  title: string;
  at: string;
  source: string;
  format: Format;
  count: number;
  reference: string;
  version: string;
  origin: string;
  warnings: string[];
};
export type JobView = {
  id: string;
  title: string;
  next: string;
  status: string;
  cadence: Cadence;
  version: number;
  audience: string;
  error: string;
  format: Format;
};
export type Home = {
  sources: Source[];
  templates: Version[];
  runs: Run[];
  jobs: JobView[];
  today: string;
  identity: string;
  metrics: {
    label: string;
    value: string | number;
  }[];
  tasks: {
    label: string;
    count: number;
    path: string;
  }[];
  schedule: {
    time: string;
    title: string;
    room: string;
  }[];
  dates: {
    when: string;
    title: string;
    kind: string;
  }[];
  recipients: {
    key: string;
    name: string;
  }[];
  preferences: {
    quiet: boolean;
    alerts: boolean;
    pinned: string[];
    dark: boolean;
  };
  reviews: {
    id: string;
    title: string;
    owner: string;
    audience: string;
    stage: string;
    cadence: string;
    source: string;
  }[];
  canConfigure: boolean;
  chain: boolean;
  canSign: boolean;
};
export type Workspace = {
  home: Home;
  preview: Preview;
};
export function validDay(value: string) {
  return /^20\d\d-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
