import { parse } from 'csv-parse/sync';
import { createHash } from 'crypto';

export interface SnaplandsRow {
  site_name: string;
  test_date: string;
  organic_matter_pct: string;
  water_infiltration_rate?: string;
  ph?: string;
  cec?: string;
  nitrogen_ppm?: string;
  phosphorus_ppm?: string;
  potassium_ppm?: string;
  snaplands_sample_id: string;
  lab_report_filename?: string;
}

export interface VanVlietRow {
  lot_id: string;
  test_date: string;
  omega3_mg: string;
  omega6_mg: string;
  vitamin_e_mg?: string;
  iron_mg?: string;
  b12_mcg?: string;
  zinc_mg?: string;
  cla?: string;
  cadmium_ppm?: string;
  lead_ppm?: string;
  arsenic_ppm?: string;
  nickel_ppm?: string;
  heavy_metals_clear: string;
  sample_id: string;
  lab_report_filename?: string;
}

export function parseSnaplandsCSV(csvBuffer: Buffer): {
  rows: SnaplandsRow[];
  fileHash: string;
  rowCount: number;
} {
  const fileHash = createHash('sha256').update(csvBuffer).digest('hex');
  const raw = parse(csvBuffer, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  }) as SnaplandsRow[];

  const required: (keyof SnaplandsRow)[] = ['site_name', 'test_date', 'organic_matter_pct', 'snaplands_sample_id'];
  raw.forEach((row, i) => {
    required.forEach((col) => {
      if (!row[col]) throw new Error(`Snaplands CSV row ${i + 2}: missing required column "${col}"`);
    });
    if (isNaN(parseFloat(row.organic_matter_pct))) {
      throw new Error(`Snaplands CSV row ${i + 2}: organic_matter_pct is not a number`);
    }
    if (isNaN(Date.parse(row.test_date))) {
      throw new Error(`Snaplands CSV row ${i + 2}: test_date is not a valid date`);
    }
  });

  return { rows: raw, fileHash, rowCount: raw.length };
}

export function parseVanVlietCSV(csvBuffer: Buffer): {
  rows: VanVlietRow[];
  fileHash: string;
  rowCount: number;
} {
  const fileHash = createHash('sha256').update(csvBuffer).digest('hex');
  const raw = parse(csvBuffer, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  }) as VanVlietRow[];

  const required: (keyof VanVlietRow)[] = ['lot_id', 'test_date', 'omega3_mg', 'omega6_mg', 'sample_id'];
  raw.forEach((row, i) => {
    required.forEach((col) => {
      if (!row[col]) throw new Error(`VanVliet CSV row ${i + 2}: missing required column "${col}"`);
    });
    if (isNaN(Date.parse(row.test_date))) {
      throw new Error(`VanVliet CSV row ${i + 2}: test_date is not a valid date`);
    }
  });

  return { rows: raw, fileHash, rowCount: raw.length };
}
