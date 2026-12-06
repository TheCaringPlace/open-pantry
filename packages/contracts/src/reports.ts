import { z } from "zod";
import { text, type ExactOptionalProperties } from "./common.js";

export const reportIdSchema = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/);

export const reportQuerySchema = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    facilityId: text().optional(),
  })
  .strict()
  .refine(({ from, to }) => from <= to, {
    path: ["to"],
    message: "The end date must be on or after the start date.",
  })
  .refine(
    ({ from, to }) => {
      const start = Date.parse(`${from}T00:00:00Z`);
      const end = Date.parse(`${to}T00:00:00Z`);
      return end - start <= 3660 * 24 * 60 * 60 * 1000;
    },
    { path: ["to"], message: "Choose a date range of 10 years or less." },
  );

export const dailyActivityQuerySchema = z
  .object({ from: z.iso.date(), to: z.iso.date() })
  .strict()
  .refine(({ from, to }) => from <= to, {
    path: ["to"],
    message: "The end date must be on or after the start date.",
  })
  .refine(
    ({ from, to }) =>
      Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`) < 30 * 24 * 60 * 60 * 1000,
    { path: ["to"], message: "Choose a date range of 30 days or less." },
  );

export const dailyActivityResponseSchema = z.object({
  filters: dailyActivityQuerySchema,
  totals: z
    .object({
      clientsServed: z.number().int().min(0),
      visits: z.number().int().min(0),
      volunteerHours: z.number().min(0),
    })
    .strict(),
  previousTotals: z
    .object({
      clientsServed: z.number().int().min(0),
      visits: z.number().int().min(0),
      volunteerHours: z.number().min(0),
    })
    .strict(),
});

const reportFieldSchema = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,63}$/);
const reportQueryIdSchema = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,63}$/);
const reportQueryDefinitionSchema = z
  .object({
    id: reportQueryIdSchema,
    sql: z.string().trim().min(1).max(100_000),
  })
  .strict();
const reportSectionFilterSchema = z
  .object({ field: reportFieldSchema, equals: z.string().max(120) })
  .strict();
const reportColumnSchema = z
  .object({
    key: reportFieldSchema,
    label: text().max(120),
    format: z.enum(["text", "number", "currency", "percent"]).default("text"),
  })
  .strict();

const headingSectionSchema = z
  .object({
    type: z.literal("heading"),
    title: text().max(160),
  })
  .strict();

const metricSectionSchema = z
  .object({
    type: z.literal("metric"),
    query: reportQueryIdSchema,
    label: text().max(120),
    valueField: reportFieldSchema,
    format: z.enum(["number", "decimal", "currency", "percent"]).default("number"),
    filter: reportSectionFilterSchema.optional(),
  })
  .strict();

const chartSeriesSchema = z
  .object({
    label: text().max(120).optional(),
    labelField: reportFieldSchema.optional(),
    valueField: reportFieldSchema,
  })
  .strict();

const chartSectionSchema = z
  .object({
    type: z.literal("chart"),
    query: reportQueryIdSchema,
    title: text().max(160),
    chartType: z.enum(["bar", "line", "pie"]).default("bar"),
    indexAxis: z.enum(["x", "y"]).default("x"),
    labelField: reportFieldSchema,
    series: z.array(chartSeriesSchema).min(1).max(8),
    filter: reportSectionFilterSchema.optional(),
  })
  .strict()
  .superRefine((section, context) => {
    const dynamicSeries = section.series.filter(({ labelField }) => labelField !== undefined);
    if (
      section.series.some(
        ({ label, labelField }) => (label === undefined) === (labelField === undefined),
      )
    ) {
      context.addIssue({
        code: "custom",
        path: ["series"],
        message: "Each chart series must have either a fixed label or a label field.",
      });
    }
    if (dynamicSeries.length > 0 && section.series.length !== 1) {
      context.addIssue({
        code: "custom",
        path: ["series"],
        message: "A chart with a dynamic series label must have exactly one series definition.",
      });
    }
    if (section.chartType === "pie" && section.series.length !== 1) {
      context.addIssue({
        code: "custom",
        path: ["series"],
        message: "Pie charts must have exactly one data series.",
      });
    }
  });

const tableSectionSchema = z
  .object({
    type: z.literal("table"),
    query: reportQueryIdSchema,
    caption: text().max(160),
    columns: z.array(reportColumnSchema).min(1).max(30),
    filter: reportSectionFilterSchema.optional(),
    limit: z.number().int().min(1).max(500).default(500),
  })
  .strict();

export const reportSectionSchema = z.discriminatedUnion("type", [
  headingSectionSchema,
  metricSectionSchema,
  chartSectionSchema,
  tableSectionSchema,
]);

export const reportDefinitionSchema = z
  .object({
    id: reportIdSchema,
    title: text().max(120),
    description: text().max(500),
    queries: z.array(reportQueryDefinitionSchema).min(1).max(10),
    sections: z.array(reportSectionSchema).min(1).max(30),
  })
  .strict();

export const publicReportDefinitionSchema = reportDefinitionSchema.omit({ queries: true });

export const reportsConfigurationSchema = z
  .object({
    format: z.literal("open-pantry-reports"),
    version: z.literal(1),
    reports: z.array(reportDefinitionSchema).max(50),
  })
  .strict()
  .superRefine(({ reports }, context) => {
    const ids = new Set<string>();
    for (const [index, report] of reports.entries()) {
      if (ids.has(report.id)) {
        context.addIssue({
          code: "custom",
          path: ["reports", index, "id"],
          message: "Report IDs must be unique.",
        });
      }
      ids.add(report.id);
      const queryIds = new Set<string>();
      for (const [queryIndex, query] of report.queries.entries()) {
        if (queryIds.has(query.id)) {
          context.addIssue({
            code: "custom",
            path: ["reports", index, "queries", queryIndex, "id"],
            message: "Query IDs must be unique within a report.",
          });
        }
        queryIds.add(query.id);
      }
      for (const [sectionIndex, section] of report.sections.entries()) {
        if (section.type !== "heading" && !queryIds.has(section.query)) {
          context.addIssue({
            code: "custom",
            path: ["reports", index, "sections", sectionIndex, "query"],
            message: `Section references unknown query: ${section.query}.`,
          });
        }
        let fields: string[];
        if (section.type === "heading") {
          fields = [];
        } else if (section.type === "table") {
          fields = section.columns.map(({ key }) => key);
        } else if (section.type === "chart") {
          fields = section.series.flatMap(({ valueField, labelField }) =>
            labelField ? [valueField, labelField] : [valueField],
          );
        } else {
          fields = [section.valueField];
        }
        if (section.type === "chart") {
          fields.push(section.labelField);
        }
        if (new Set(fields).size !== fields.length) {
          context.addIssue({
            code: "custom",
            path: ["reports", index, "sections", sectionIndex],
            message: "A section cannot reference the same data field more than once.",
          });
        }
      }
    }
  });

export const reportRowsSchema = z.array(z.record(z.string(), z.unknown()));
export const reportDatasetsSchema = z.record(reportQueryIdSchema, reportRowsSchema);

export const reportFacilitySchema = z.object({ id: text(), name: text() }).strict();

export const reportsCatalogSchema = z.object({
  reports: z.array(publicReportDefinitionSchema),
  facilities: z.array(reportFacilitySchema),
});

export const reportResultSchema = z.object({
  report: publicReportDefinitionSchema,
  filters: reportQuerySchema,
  generatedAt: z.iso.datetime({ offset: true }),
  datasets: reportDatasetsSchema,
});

export type ReportQuery = z.infer<typeof reportQuerySchema>;
export type ReportSection = z.infer<typeof reportSectionSchema>;
export type ReportQueryDefinition = z.infer<typeof reportQueryDefinitionSchema>;
export type ReportDefinition = z.infer<typeof reportDefinitionSchema>;
export type PublicReportDefinition = z.infer<typeof publicReportDefinitionSchema>;
export type ReportsConfiguration = z.infer<typeof reportsConfigurationSchema>;
export type ReportsConfigurationResponse = ExactOptionalProperties<ReportsConfiguration>;
export type ReportsConfigurationRequest = z.input<typeof reportsConfigurationSchema>;
export type ReportsConfigurationInput = ExactOptionalProperties<
  z.input<typeof reportsConfigurationSchema>
>;
export type ReportsCatalog = z.infer<typeof reportsCatalogSchema>;
export type ReportResult = z.infer<typeof reportResultSchema>;
export type ReportDatasets = z.infer<typeof reportDatasetsSchema>;
export type DailyActivityQuery = z.infer<typeof dailyActivityQuerySchema>;
export type DailyActivityResponse = z.infer<typeof dailyActivityResponseSchema>;
