import { formatTemperature, getAgitationDescription, type DevPhase, type DevRecipe, type ProcessMode } from './recipe';
import type { UserSettings } from './userSettings';

/**
 * Built-in offline development chart.
 *
 * A curated set of published manufacturer starting points so the app can
 * still suggest a recipe with no network and no API key. Times are for box
 * speed at the listed temperature, compiled from manufacturer datasheets.
 * They are STARTING POINTS — the UI must always tell users to verify against
 * the current datasheet for their batch.
 *
 * When the requested temperature or EI differs from the chart entry, the
 * lookup scales the developer time with generic compensation factors
 * (temperature + push/pull) and flags the recipe as a rough estimate.
 */

export interface DevChartEntry {
  film: string;
  developer: string;
  dilution: string;
  iso: number;
  /** Developer phase duration in seconds at `tempC`. */
  devSeconds: number;
  tempC: number;
  agitationMode: 'every-60s' | 'every-30s' | 'stand';
  note?: string;
  /** Manufacturer document used for this entry. */
  source?: string;
}

const CHART_SOURCE = 'Built-in chart (manufacturer starting point)';
const VERIFY_NOTE = 'Offline starting point — verify against the current datasheet for your batch.';
const HP5_SOURCE = 'ILFORD HP5 Plus technical datasheet (November 2018)';
const FP4_SOURCE = 'ILFORD FP4 Plus technical datasheet (November 2018)';
const DELTA_100_SOURCE = 'ILFORD Delta 100 technical datasheet (April 2023)';
const DELTA_400_SOURCE = 'ILFORD Delta 400 technical datasheet';
const DELTA_3200_SOURCE = 'ILFORD Delta 3200 technical datasheet (June 2025)';
const SFX_200_SOURCE = 'ILFORD SFX 200 technical datasheet (November 2018)';
const KENTMERE_100_SOURCE = 'HARMAN Kentmere Pan 100 technical datasheet';
const KENTMERE_200_SOURCE = 'HARMAN Kentmere Pan 200 datasheet (March 2025)';
const KENTMERE_400_SOURCE = 'HARMAN Kentmere Pan 400 technical datasheet (July 2022)';
const KODAK_BW_SOURCE = 'KODAK Processing Black-and-White Films bulletin (March 2023)';
const FOMAPAN_100_SOURCE = 'FOMA Fomapan 100 Classic technical datasheet';
const FOMAPAN_200_SOURCE = 'FOMA Fomapan 200 Creative technical datasheet';
const FOMAPAN_400_SOURCE = 'FOMA Fomapan 400 Action technical datasheet';
const PAN_F_SOURCE = 'ILFORD Pan F Plus processing chart';
const ORTHO_PLUS_SOURCE = 'ILFORD Ortho Plus technical datasheet';
const TMAX_P3200_SOURCE = 'KODAK T-MAX P3200 technical datasheet';
const BERGGER_PANCRO_400_SOURCE = 'BERGGER Pancro 400 datasheet (January 2017)';
const ROLLEI_RPX_100_SOURCE = 'Rollei RPX 100 technical datasheet';
const ROLLEI_RPX_400_SOURCE = 'Rollei RPX 400 technical datasheet';
const ROLLEI_RETRO_80_SOURCE = 'Rollei Retro 80S technical datasheet';
const ROLLEI_RETRO_400_SOURCE = 'Rollei Retro 400S technical datasheet';
const CINESTILL_BWXX_SOURCE = 'CineStill BwXX development-times chart';

// Generic compensation factors for off-chart temperatures and pushed/pulled
// ratings. Temperature scaling follows a Q10-style curve sitting between the
// published Kodak and Ilford time/temperature charts; push/pull uses per-stop
// multipliers. Both are clamped to sane ranges and always flagged as rough
// estimates in the recipe notes.
const TEMP_Q10 = 2.5;
const MIN_TEMP_FACTOR = 0.4;
const MAX_TEMP_FACTOR = 2.5;
const PUSH_FACTOR_PER_STOP = 1.4;
const PULL_FACTOR_PER_STOP = 0.8;
const MAX_PUSH_STOPS = 3;
const MAX_PULL_STOPS = 2;
const DEFAULT_CHART_TEMP_C = 20;

// Developer name aliases: queries for any name in a group match entries for
// the others. D-76 and ID-11 are the classic near-identical formulas.
const DEVELOPER_ALIASES: string[][] = [
  ['d76', 'id11'],
  ['rodinal', 'r09', 'adonal'],
  ['hc110', 'ilfotechc'],
  ['ddx'],
  ['ilfosol3', 'ilfosol'],
  ['xtol'],
  ['microphen'],
];

// Film name aliases: Double-X is sold as CineStill BwXX (Eastman 5222), and
// T-Max P3200 is often shortened to TMZ.
const FILM_ALIASES: string[][] = [
  ['doublex', 'bwxx', '5222'],
  ['tmaxp3200', 'tmz'],
];

export const BW_DEV_CHART: DevChartEntry[] = [
  // Ilford HP5 Plus (ISO 400)
  { film: 'HP5 Plus', developer: 'DD-X', dilution: '1+4', iso: 400, devSeconds: 540, tempC: 20, agitationMode: 'every-60s', source: HP5_SOURCE },
  { film: 'HP5 Plus', developer: 'Ilfosol 3', dilution: '1+9', iso: 400, devSeconds: 390, tempC: 20, agitationMode: 'every-60s', source: HP5_SOURCE },
  { film: 'HP5 Plus', developer: 'Ilfosol 3', dilution: '1+14', iso: 400, devSeconds: 660, tempC: 20, agitationMode: 'every-60s', source: HP5_SOURCE },
  { film: 'HP5 Plus', developer: 'Ilfotec HC', dilution: '1+15', iso: 400, devSeconds: 210, tempC: 20, agitationMode: 'every-60s', source: HP5_SOURCE },
  { film: 'HP5 Plus', developer: 'Ilfotec HC', dilution: '1+31', iso: 400, devSeconds: 390, tempC: 20, agitationMode: 'every-60s', source: HP5_SOURCE },
  { film: 'HP5 Plus', developer: 'LC29', dilution: '1+9', iso: 400, devSeconds: 210, tempC: 20, agitationMode: 'every-60s', source: HP5_SOURCE },
  { film: 'HP5 Plus', developer: 'LC29', dilution: '1+19', iso: 400, devSeconds: 390, tempC: 20, agitationMode: 'every-60s', source: HP5_SOURCE },
  { film: 'HP5 Plus', developer: 'LC29', dilution: '1+29', iso: 400, devSeconds: 540, tempC: 20, agitationMode: 'every-60s', source: HP5_SOURCE },
  { film: 'HP5 Plus', developer: 'ID-11', dilution: 'Stock', iso: 400, devSeconds: 450, tempC: 20, agitationMode: 'every-60s', source: HP5_SOURCE },
  { film: 'HP5 Plus', developer: 'ID-11', dilution: '1+1', iso: 400, devSeconds: 780, tempC: 20, agitationMode: 'every-60s', source: HP5_SOURCE },
  { film: 'HP5 Plus', developer: 'ID-11', dilution: '1+3', iso: 400, devSeconds: 1200, tempC: 20, agitationMode: 'every-60s', source: HP5_SOURCE },
  { film: 'HP5 Plus', developer: 'Microphen', dilution: 'Stock', iso: 400, devSeconds: 390, tempC: 20, agitationMode: 'every-60s', source: HP5_SOURCE },
  { film: 'HP5 Plus', developer: 'Microphen', dilution: '1+1', iso: 400, devSeconds: 720, tempC: 20, agitationMode: 'every-60s', source: HP5_SOURCE },
  { film: 'HP5 Plus', developer: 'Microphen', dilution: '1+3', iso: 400, devSeconds: 1380, tempC: 20, agitationMode: 'every-60s', source: HP5_SOURCE },
  { film: 'HP5 Plus', developer: 'Rodinal', dilution: '1+25', iso: 400, devSeconds: 360, tempC: 20, agitationMode: 'every-60s', source: HP5_SOURCE },
  { film: 'HP5 Plus', developer: 'Rodinal', dilution: '1+50', iso: 400, devSeconds: 660, tempC: 20, agitationMode: 'every-60s', source: HP5_SOURCE },
  { film: 'HP5 Plus', developer: 'XTOL', dilution: 'Stock', iso: 400, devSeconds: 480, tempC: 20, agitationMode: 'every-60s', source: HP5_SOURCE },
  // Ilford FP4 Plus (ISO 125)
  { film: 'FP4 Plus', developer: 'DD-X', dilution: '1+4', iso: 125, devSeconds: 600, tempC: 20, agitationMode: 'every-60s', source: FP4_SOURCE },
  { film: 'FP4 Plus', developer: 'Ilfosol 3', dilution: '1+9', iso: 125, devSeconds: 255, tempC: 20, agitationMode: 'every-60s', source: FP4_SOURCE },
  { film: 'FP4 Plus', developer: 'Ilfosol 3', dilution: '1+14', iso: 125, devSeconds: 450, tempC: 20, agitationMode: 'every-60s', source: FP4_SOURCE },
  { film: 'FP4 Plus', developer: 'Ilfotec HC', dilution: '1+15', iso: 125, devSeconds: 240, tempC: 20, agitationMode: 'every-60s', source: FP4_SOURCE },
  { film: 'FP4 Plus', developer: 'Ilfotec HC', dilution: '1+31', iso: 125, devSeconds: 480, tempC: 20, agitationMode: 'every-60s', source: FP4_SOURCE },
  { film: 'FP4 Plus', developer: 'LC29', dilution: '1+9', iso: 125, devSeconds: 240, tempC: 20, agitationMode: 'every-60s', source: FP4_SOURCE },
  { film: 'FP4 Plus', developer: 'LC29', dilution: '1+19', iso: 125, devSeconds: 480, tempC: 20, agitationMode: 'every-60s', source: FP4_SOURCE },
  { film: 'FP4 Plus', developer: 'LC29', dilution: '1+29', iso: 125, devSeconds: 720, tempC: 20, agitationMode: 'every-60s', source: FP4_SOURCE },
  { film: 'FP4 Plus', developer: 'ID-11', dilution: 'Stock', iso: 125, devSeconds: 510, tempC: 20, agitationMode: 'every-60s', source: FP4_SOURCE },
  { film: 'FP4 Plus', developer: 'ID-11', dilution: '1+1', iso: 125, devSeconds: 660, tempC: 20, agitationMode: 'every-60s', source: FP4_SOURCE },
  { film: 'FP4 Plus', developer: 'ID-11', dilution: '1+3', iso: 125, devSeconds: 1200, tempC: 20, agitationMode: 'every-60s', source: FP4_SOURCE },
  { film: 'FP4 Plus', developer: 'Microphen', dilution: 'Stock', iso: 125, devSeconds: 480, tempC: 20, agitationMode: 'every-60s', source: FP4_SOURCE },
  { film: 'FP4 Plus', developer: 'Microphen', dilution: '1+1', iso: 125, devSeconds: 600, tempC: 20, agitationMode: 'every-60s', source: FP4_SOURCE },
  { film: 'FP4 Plus', developer: 'Microphen', dilution: '1+3', iso: 125, devSeconds: 840, tempC: 20, agitationMode: 'every-60s', source: FP4_SOURCE },
  { film: 'FP4 Plus', developer: 'Perceptol', dilution: 'Stock', iso: 125, devSeconds: 720, tempC: 20, agitationMode: 'every-60s', source: FP4_SOURCE },
  { film: 'FP4 Plus', developer: 'Perceptol', dilution: '1+1', iso: 125, devSeconds: 900, tempC: 20, agitationMode: 'every-60s', source: FP4_SOURCE },
  { film: 'FP4 Plus', developer: 'Perceptol', dilution: '1+3', iso: 125, devSeconds: 1260, tempC: 20, agitationMode: 'every-60s', source: FP4_SOURCE },
  { film: 'FP4 Plus', developer: 'Rodinal', dilution: '1+25', iso: 125, devSeconds: 540, tempC: 20, agitationMode: 'every-60s', source: FP4_SOURCE },
  { film: 'FP4 Plus', developer: 'Rodinal', dilution: '1+50', iso: 125, devSeconds: 900, tempC: 20, agitationMode: 'every-60s', source: FP4_SOURCE },
  { film: 'FP4 Plus', developer: 'XTOL', dilution: 'Stock', iso: 125, devSeconds: 510, tempC: 20, agitationMode: 'every-60s', source: FP4_SOURCE },
  // Ilford Delta 100
  { film: 'Delta 100', developer: 'DD-X', dilution: '1+4', iso: 100, devSeconds: 630, tempC: 20, agitationMode: 'every-60s', source: DELTA_100_SOURCE },
  { film: 'Delta 100', developer: 'Ilfosol 3', dilution: '1+9', iso: 100, devSeconds: 300, tempC: 20, agitationMode: 'every-60s', source: DELTA_100_SOURCE },
  { film: 'Delta 100', developer: 'Ilfosol 3', dilution: '1+14', iso: 100, devSeconds: 450, tempC: 20, agitationMode: 'every-60s', source: DELTA_100_SOURCE },
  { film: 'Delta 100', developer: 'Ilfotec HC', dilution: '1+31', iso: 100, devSeconds: 360, tempC: 20, agitationMode: 'every-60s', source: DELTA_100_SOURCE },
  { film: 'Delta 100', developer: 'LC29', dilution: '1+19', iso: 100, devSeconds: 360, tempC: 20, agitationMode: 'every-60s', source: DELTA_100_SOURCE },
  { film: 'Delta 100', developer: 'LC29', dilution: '1+29', iso: 100, devSeconds: 450, tempC: 20, agitationMode: 'every-60s', source: DELTA_100_SOURCE },
  { film: 'Delta 100', developer: 'ID-11', dilution: 'Stock', iso: 100, devSeconds: 510, tempC: 20, agitationMode: 'every-60s', source: DELTA_100_SOURCE },
  { film: 'Delta 100', developer: 'ID-11', dilution: '1+1', iso: 100, devSeconds: 660, tempC: 20, agitationMode: 'every-60s', source: DELTA_100_SOURCE },
  { film: 'Delta 100', developer: 'ID-11', dilution: '1+3', iso: 100, devSeconds: 1200, tempC: 20, agitationMode: 'every-60s', source: DELTA_100_SOURCE },
  { film: 'Delta 100', developer: 'Microphen', dilution: 'Stock', iso: 100, devSeconds: 390, tempC: 20, agitationMode: 'every-60s', source: DELTA_100_SOURCE },
  { film: 'Delta 100', developer: 'Microphen', dilution: '1+1', iso: 100, devSeconds: 600, tempC: 20, agitationMode: 'every-60s', source: DELTA_100_SOURCE },
  { film: 'Delta 100', developer: 'Microphen', dilution: '1+3', iso: 100, devSeconds: 840, tempC: 20, agitationMode: 'every-60s', source: DELTA_100_SOURCE },
  { film: 'Delta 100', developer: 'Perceptol', dilution: 'Stock', iso: 100, devSeconds: 900, tempC: 20, agitationMode: 'every-60s', source: DELTA_100_SOURCE },
  { film: 'Delta 100', developer: 'Perceptol', dilution: '1+1', iso: 100, devSeconds: 1020, tempC: 20, agitationMode: 'every-60s', source: DELTA_100_SOURCE },
  { film: 'Delta 100', developer: 'Perceptol', dilution: '1+3', iso: 100, devSeconds: 1320, tempC: 20, agitationMode: 'every-60s', source: DELTA_100_SOURCE },
  { film: 'Delta 100', developer: 'Rodinal', dilution: '1+25', iso: 100, devSeconds: 540, tempC: 20, agitationMode: 'every-60s', source: DELTA_100_SOURCE },
  { film: 'Delta 100', developer: 'Rodinal', dilution: '1+50', iso: 100, devSeconds: 840, tempC: 20, agitationMode: 'every-60s', source: DELTA_100_SOURCE },
  { film: 'Delta 100', developer: 'XTOL', dilution: 'Stock', iso: 100, devSeconds: 450, tempC: 20, agitationMode: 'every-60s', source: DELTA_100_SOURCE },
  // Ilford Delta 400
  { film: 'Delta 400', developer: 'ID-11', dilution: 'Stock', iso: 400, devSeconds: 570, tempC: 20, agitationMode: 'every-60s', source: DELTA_400_SOURCE },
  { film: 'Delta 400', developer: 'DD-X', dilution: '1+4', iso: 400, devSeconds: 480, tempC: 20, agitationMode: 'every-60s', source: DELTA_400_SOURCE },
  { film: 'Delta 400', developer: 'XTOL', dilution: 'Stock', iso: 400, devSeconds: 450, tempC: 20, agitationMode: 'every-60s', source: DELTA_400_SOURCE },
  // Ilford Delta 3200 at EI 3200
  { film: 'Delta 3200', developer: 'DD-X', dilution: '1+4', iso: 3200, devSeconds: 570, tempC: 20, agitationMode: 'every-60s', source: DELTA_3200_SOURCE },
  { film: 'Delta 3200', developer: 'Microphen', dilution: 'Stock', iso: 3200, devSeconds: 540, tempC: 20, agitationMode: 'every-60s', source: DELTA_3200_SOURCE },
  { film: 'Delta 3200', developer: 'XTOL', dilution: 'Stock', iso: 3200, devSeconds: 450, tempC: 20, agitationMode: 'every-60s', source: DELTA_3200_SOURCE },
  // Ilford Pan F Plus (ISO 50)
  { film: 'Pan F Plus', developer: 'ID-11', dilution: 'Stock', iso: 50, devSeconds: 390, tempC: 20, agitationMode: 'every-60s', source: PAN_F_SOURCE },
  { film: 'Pan F Plus', developer: 'ID-11', dilution: '1+1', iso: 50, devSeconds: 510, tempC: 20, agitationMode: 'every-60s', source: PAN_F_SOURCE },
  { film: 'Pan F Plus', developer: 'XTOL', dilution: 'Stock', iso: 50, devSeconds: 405, tempC: 20, agitationMode: 'every-60s', source: PAN_F_SOURCE },
  { film: 'Pan F Plus', developer: 'Ilfosol 3', dilution: '1+14', iso: 50, devSeconds: 270, tempC: 20, agitationMode: 'every-60s', source: PAN_F_SOURCE },
  { film: 'Pan F Plus', developer: 'Rodinal', dilution: '1+25', iso: 50, devSeconds: 360, tempC: 20, agitationMode: 'every-60s', source: PAN_F_SOURCE },
  { film: 'Pan F Plus', developer: 'Rodinal', dilution: '1+50', iso: 50, devSeconds: 660, tempC: 20, agitationMode: 'every-60s', source: PAN_F_SOURCE },
  // Ilford SFX 200 (ISO 200)
  { film: 'SFX 200', developer: 'ID-11', dilution: 'Stock', iso: 200, devSeconds: 600, tempC: 20, agitationMode: 'every-60s', source: SFX_200_SOURCE },
  { film: 'SFX 200', developer: 'ID-11', dilution: '1+1', iso: 200, devSeconds: 1020, tempC: 20, agitationMode: 'every-60s', source: SFX_200_SOURCE },
  { film: 'SFX 200', developer: 'Ilfosol 3', dilution: '1+9', iso: 200, devSeconds: 360, tempC: 20, agitationMode: 'every-60s', source: SFX_200_SOURCE },
  { film: 'SFX 200', developer: 'Ilfosol 3', dilution: '1+14', iso: 200, devSeconds: 540, tempC: 20, agitationMode: 'every-60s', source: SFX_200_SOURCE },
  { film: 'SFX 200', developer: 'XTOL', dilution: 'Stock', iso: 200, devSeconds: 420, tempC: 20, agitationMode: 'every-60s', source: SFX_200_SOURCE },
  // Ilford Ortho Plus (ISO 80)
  { film: 'Ortho Plus', developer: 'ID-11', dilution: 'Stock', iso: 80, devSeconds: 480, tempC: 20, agitationMode: 'every-60s', source: ORTHO_PLUS_SOURCE },
  { film: 'Ortho Plus', developer: 'ID-11', dilution: '1+1', iso: 80, devSeconds: 630, tempC: 20, agitationMode: 'every-60s', source: ORTHO_PLUS_SOURCE },
  { film: 'Ortho Plus', developer: 'Ilfosol 3', dilution: '1+9', iso: 80, devSeconds: 300, tempC: 20, agitationMode: 'every-60s', source: ORTHO_PLUS_SOURCE },
  { film: 'Ortho Plus', developer: 'Ilfosol 3', dilution: '1+14', iso: 80, devSeconds: 420, tempC: 20, agitationMode: 'every-60s', source: ORTHO_PLUS_SOURCE },
  // Kentmere 100 (ISO 100)
  { film: 'Kentmere 100', developer: 'DD-X', dilution: '1+4', iso: 100, devSeconds: 630, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_100_SOURCE },
  { film: 'Kentmere 100', developer: 'Ilfosol 3', dilution: '1+9', iso: 100, devSeconds: 300, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_100_SOURCE },
  { film: 'Kentmere 100', developer: 'Ilfosol 3', dilution: '1+14', iso: 100, devSeconds: 450, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_100_SOURCE },
  { film: 'Kentmere 100', developer: 'Ilfotec HC', dilution: '1+15', iso: 100, devSeconds: 240, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_100_SOURCE },
  { film: 'Kentmere 100', developer: 'Ilfotec HC', dilution: '1+31', iso: 100, devSeconds: 390, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_100_SOURCE },
  { film: 'Kentmere 100', developer: 'LC29', dilution: '1+9', iso: 100, devSeconds: 240, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_100_SOURCE },
  { film: 'Kentmere 100', developer: 'LC29', dilution: '1+19', iso: 100, devSeconds: 420, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_100_SOURCE },
  { film: 'Kentmere 100', developer: 'LC29', dilution: '1+29', iso: 100, devSeconds: 660, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_100_SOURCE },
  { film: 'Kentmere 100', developer: 'ID-11', dilution: 'Stock', iso: 100, devSeconds: 540, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_100_SOURCE },
  { film: 'Kentmere 100', developer: 'ID-11', dilution: '1+1', iso: 100, devSeconds: 690, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_100_SOURCE },
  { film: 'Kentmere 100', developer: 'ID-11', dilution: '1+3', iso: 100, devSeconds: 1260, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_100_SOURCE },
  { film: 'Kentmere 100', developer: 'Microphen', dilution: 'Stock', iso: 100, devSeconds: 510, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_100_SOURCE },
  { film: 'Kentmere 100', developer: 'Microphen', dilution: '1+1', iso: 100, devSeconds: 630, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_100_SOURCE },
  { film: 'Kentmere 100', developer: 'Microphen', dilution: '1+3', iso: 100, devSeconds: 870, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_100_SOURCE },
  { film: 'Kentmere 100', developer: 'Perceptol', dilution: 'Stock', iso: 100, devSeconds: 750, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_100_SOURCE },
  { film: 'Kentmere 100', developer: 'Perceptol', dilution: '1+1', iso: 100, devSeconds: 930, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_100_SOURCE },
  { film: 'Kentmere 100', developer: 'XTOL', dilution: 'Stock', iso: 100, devSeconds: 480, tempC: 20, agitationMode: 'every-60s' },
  // Kentmere Pan 200 (ISO 200). Manufacturer table:
  // https://www.ilfordphoto.com/kentmere-200-35mm
  { film: 'Kentmere 200', developer: 'DD-X', dilution: '1+4', iso: 200, devSeconds: 540, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_200_SOURCE },
  { film: 'Kentmere 200', developer: 'Ilfosol 3', dilution: '1+9', iso: 200, devSeconds: 330, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_200_SOURCE },
  { film: 'Kentmere 200', developer: 'Ilfosol 3', dilution: '1+14', iso: 200, devSeconds: 450, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_200_SOURCE },
  { film: 'Kentmere 200', developer: 'Ilfotec HC', dilution: '1+15', iso: 200, devSeconds: 240, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_200_SOURCE },
  { film: 'Kentmere 200', developer: 'Ilfotec HC', dilution: '1+31', iso: 200, devSeconds: 360, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_200_SOURCE },
  { film: 'Kentmere 200', developer: 'LC29', dilution: '1+9', iso: 200, devSeconds: 240, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_200_SOURCE },
  { film: 'Kentmere 200', developer: 'LC29', dilution: '1+19', iso: 200, devSeconds: 360, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_200_SOURCE },
  { film: 'Kentmere 200', developer: 'LC29', dilution: '1+29', iso: 200, devSeconds: 630, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_200_SOURCE },
  { film: 'Kentmere 200', developer: 'ID-11', dilution: 'Stock', iso: 200, devSeconds: 450, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_200_SOURCE },
  { film: 'Kentmere 200', developer: 'ID-11', dilution: '1+1', iso: 200, devSeconds: 525, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_200_SOURCE },
  { film: 'Kentmere 200', developer: 'Microphen', dilution: 'Stock', iso: 200, devSeconds: 330, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_200_SOURCE },
  { film: 'Kentmere 200', developer: 'Microphen', dilution: '1+1', iso: 200, devSeconds: 420, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_200_SOURCE },
  { film: 'Kentmere 200', developer: 'Microphen', dilution: '1+3', iso: 200, devSeconds: 585, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_200_SOURCE },
  { film: 'Kentmere 200', developer: 'Perceptol', dilution: 'Stock', iso: 200, devSeconds: 780, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_200_SOURCE },
  { film: 'Kentmere 200', developer: 'Perceptol', dilution: '1+1', iso: 200, devSeconds: 960, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_200_SOURCE },
  // Kentmere 400 (ISO 400)
  { film: 'Kentmere 400', developer: 'DD-X', dilution: '1+4', iso: 400, devSeconds: 690, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_400_SOURCE },
  { film: 'Kentmere 400', developer: 'Ilfosol 3', dilution: '1+9', iso: 400, devSeconds: 390, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_400_SOURCE },
  { film: 'Kentmere 400', developer: 'Ilfosol 3', dilution: '1+14', iso: 400, devSeconds: 660, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_400_SOURCE },
  { film: 'Kentmere 400', developer: 'Ilfotec HC', dilution: '1+15', iso: 400, devSeconds: 270, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_400_SOURCE },
  { film: 'Kentmere 400', developer: 'Ilfotec HC', dilution: '1+31', iso: 400, devSeconds: 480, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_400_SOURCE },
  { film: 'Kentmere 400', developer: 'LC29', dilution: '1+9', iso: 400, devSeconds: 270, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_400_SOURCE },
  { film: 'Kentmere 400', developer: 'LC29', dilution: '1+19', iso: 400, devSeconds: 480, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_400_SOURCE },
  { film: 'Kentmere 400', developer: 'LC29', dilution: '1+29', iso: 400, devSeconds: 660, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_400_SOURCE },
  { film: 'Kentmere 400', developer: 'ID-11', dilution: 'Stock', iso: 400, devSeconds: 570, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_400_SOURCE },
  { film: 'Kentmere 400', developer: 'ID-11', dilution: '1+1', iso: 400, devSeconds: 990, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_400_SOURCE },
  { film: 'Kentmere 400', developer: 'ID-11', dilution: '1+3', iso: 400, devSeconds: 1530, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_400_SOURCE },
  { film: 'Kentmere 400', developer: 'Microphen', dilution: 'Stock', iso: 400, devSeconds: 480, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_400_SOURCE },
  { film: 'Kentmere 400', developer: 'Microphen', dilution: '1+1', iso: 400, devSeconds: 900, tempC: 20, agitationMode: 'every-60s', source: KENTMERE_400_SOURCE },
  { film: 'Kentmere 400', developer: 'XTOL', dilution: 'Stock', iso: 400, devSeconds: 540, tempC: 20, agitationMode: 'every-60s' },
  // Kodak small-tank times assume 5 s of agitation every 30 seconds.
  // Kodak Tri-X 400
  { film: 'Tri-X 400', developer: 'D-76', dilution: 'Stock', iso: 400, devSeconds: 405, tempC: 20, agitationMode: 'every-30s', source: KODAK_BW_SOURCE },
  { film: 'Tri-X 400', developer: 'D-76', dilution: '1+1', iso: 400, devSeconds: 585, tempC: 20, agitationMode: 'every-30s', source: 'KODAK TRI-X 400 technical datasheet' },
  { film: 'Tri-X 400', developer: 'HC-110', dilution: '1+31', iso: 400, devSeconds: 360, tempC: 20, agitationMode: 'every-30s', note: 'Dilution B.', source: KODAK_BW_SOURCE },
  { film: 'Tri-X 400', developer: 'XTOL', dilution: 'Stock', iso: 400, devSeconds: 420, tempC: 20, agitationMode: 'every-30s', source: KODAK_BW_SOURCE },
  // Kodak T-Max 100
  { film: 'T-Max 100', developer: 'D-76', dilution: 'Stock', iso: 100, devSeconds: 390, tempC: 20, agitationMode: 'every-30s', source: KODAK_BW_SOURCE },
  { film: 'T-Max 100', developer: 'HC-110', dilution: '1+31', iso: 100, devSeconds: 360, tempC: 20, agitationMode: 'every-30s', note: 'Dilution B.', source: KODAK_BW_SOURCE },
  { film: 'T-Max 100', developer: 'XTOL', dilution: 'Stock', iso: 100, devSeconds: 450, tempC: 20, agitationMode: 'every-30s', source: KODAK_BW_SOURCE },
  // Kodak T-Max 400
  { film: 'T-Max 400', developer: 'D-76', dilution: 'Stock', iso: 400, devSeconds: 450, tempC: 20, agitationMode: 'every-30s', source: KODAK_BW_SOURCE },
  { film: 'T-Max 400', developer: 'HC-110', dilution: '1+31', iso: 400, devSeconds: 330, tempC: 20, agitationMode: 'every-30s', note: 'Dilution B.', source: KODAK_BW_SOURCE },
  { film: 'T-Max 400', developer: 'XTOL', dilution: 'Stock', iso: 400, devSeconds: 390, tempC: 20, agitationMode: 'every-30s', source: KODAK_BW_SOURCE },
  // Kodak T-Max P3200 at EI 3200
  { film: 'T-Max P3200', developer: 'D-76', dilution: 'Stock', iso: 3200, devSeconds: 840, tempC: 20, agitationMode: 'every-30s', source: TMAX_P3200_SOURCE },
  { film: 'T-Max P3200', developer: 'XTOL', dilution: 'Stock', iso: 3200, devSeconds: 810, tempC: 20, agitationMode: 'every-30s', source: TMAX_P3200_SOURCE },
  // CineStill BwXX (ISO 250; Eastman Double-X / 5222 emulsion)
  { film: 'CineStill BwXX', developer: 'D-76', dilution: 'Stock', iso: 250, devSeconds: 420, tempC: 20, agitationMode: 'every-60s', source: CINESTILL_BWXX_SOURCE },
  { film: 'CineStill BwXX', developer: 'D-76', dilution: '1+1', iso: 250, devSeconds: 600, tempC: 20, agitationMode: 'every-60s', source: CINESTILL_BWXX_SOURCE },
  { film: 'CineStill BwXX', developer: 'HC-110', dilution: '1+31', iso: 250, devSeconds: 360, tempC: 20, agitationMode: 'every-60s', source: CINESTILL_BWXX_SOURCE, note: 'Dilution B.' },
  { film: 'CineStill BwXX', developer: 'XTOL', dilution: 'Stock', iso: 250, devSeconds: 420, tempC: 20, agitationMode: 'every-60s', source: CINESTILL_BWXX_SOURCE },
  // Fujifilm Acros II (ISO 100)
  { film: 'Acros II', developer: 'XTOL', dilution: 'Stock', iso: 100, devSeconds: 480, tempC: 20, agitationMode: 'every-60s' },
  // Fomapan 100 (ISO 100)
  { film: 'Fomapan 100', developer: 'D-76', dilution: 'Stock', iso: 100, devSeconds: 420, tempC: 20, agitationMode: 'every-60s', source: FOMAPAN_100_SOURCE },
  { film: 'Fomapan 100', developer: 'Rodinal', dilution: '1+50', iso: 100, devSeconds: 510, tempC: 20, agitationMode: 'every-60s', source: FOMAPAN_100_SOURCE },
  { film: 'Fomapan 100', developer: 'XTOL', dilution: 'Stock', iso: 100, devSeconds: 360, tempC: 20, agitationMode: 'every-60s', note: 'Published time is 5–6 minutes; this recipe uses the upper end of the range.', source: FOMAPAN_100_SOURCE },
  // Fomapan 200 (ISO 200)
  { film: 'Fomapan 200', developer: 'D-76', dilution: 'Stock', iso: 200, devSeconds: 330, tempC: 20, agitationMode: 'every-60s', source: FOMAPAN_200_SOURCE },
  { film: 'Fomapan 200', developer: 'Rodinal', dilution: '1+50', iso: 200, devSeconds: 540, tempC: 20, agitationMode: 'every-60s', source: FOMAPAN_200_SOURCE },
  { film: 'Fomapan 200', developer: 'XTOL', dilution: 'Stock', iso: 200, devSeconds: 360, tempC: 20, agitationMode: 'every-60s', source: FOMAPAN_200_SOURCE },
  // Fomapan 400 (ISO 400)
  { film: 'Fomapan 400', developer: 'D-76', dilution: 'Stock', iso: 400, devSeconds: 450, tempC: 20, agitationMode: 'every-60s', source: FOMAPAN_400_SOURCE },
  { film: 'Fomapan 400', developer: 'Rodinal', dilution: '1+50', iso: 400, devSeconds: 660, tempC: 20, agitationMode: 'every-60s', source: FOMAPAN_400_SOURCE },
  { film: 'Fomapan 400', developer: 'XTOL', dilution: 'Stock', iso: 400, devSeconds: 420, tempC: 20, agitationMode: 'every-60s', source: FOMAPAN_400_SOURCE },
  // Bergger Pancro 400 (ISO 400)
  { film: 'Bergger Pancro 400', developer: 'D-76', dilution: 'Stock', iso: 400, devSeconds: 540, tempC: 20, agitationMode: 'every-60s', source: BERGGER_PANCRO_400_SOURCE },
  { film: 'Bergger Pancro 400', developer: 'D-76', dilution: '1+1', iso: 400, devSeconds: 1020, tempC: 20, agitationMode: 'every-60s', source: BERGGER_PANCRO_400_SOURCE },
  { film: 'Bergger Pancro 400', developer: 'Rodinal', dilution: '1+25', iso: 400, devSeconds: 480, tempC: 20, agitationMode: 'every-60s', source: BERGGER_PANCRO_400_SOURCE },
  { film: 'Bergger Pancro 400', developer: 'Rodinal', dilution: '1+50', iso: 400, devSeconds: 1320, tempC: 20, agitationMode: 'every-60s', source: BERGGER_PANCRO_400_SOURCE },
  { film: 'Bergger Pancro 400', developer: 'XTOL', dilution: 'Stock', iso: 400, devSeconds: 600, tempC: 20, agitationMode: 'every-60s', source: BERGGER_PANCRO_400_SOURCE },
  // Rollei RPX 100 (ISO 100)
  { film: 'Rollei RPX 100', developer: 'D-76', dilution: 'Stock', iso: 100, devSeconds: 540, tempC: 20, agitationMode: 'every-60s', source: ROLLEI_RPX_100_SOURCE },
  { film: 'Rollei RPX 100', developer: 'D-76', dilution: '1+1', iso: 100, devSeconds: 720, tempC: 20, agitationMode: 'every-60s', source: ROLLEI_RPX_100_SOURCE },
  { film: 'Rollei RPX 100', developer: 'Rodinal', dilution: '1+25', iso: 100, devSeconds: 540, tempC: 20, agitationMode: 'every-60s', source: ROLLEI_RPX_100_SOURCE },
  { film: 'Rollei RPX 100', developer: 'XTOL', dilution: 'Stock', iso: 100, devSeconds: 480, tempC: 20, agitationMode: 'every-60s', source: ROLLEI_RPX_100_SOURCE },
  // Rollei RPX 400 (ISO 400)
  { film: 'Rollei RPX 400', developer: 'D-76', dilution: 'Stock', iso: 400, devSeconds: 480, tempC: 20, agitationMode: 'every-60s', source: ROLLEI_RPX_400_SOURCE },
  { film: 'Rollei RPX 400', developer: 'D-76', dilution: '1+1', iso: 400, devSeconds: 840, tempC: 20, agitationMode: 'every-60s', source: ROLLEI_RPX_400_SOURCE },
  { film: 'Rollei RPX 400', developer: 'Rodinal', dilution: '1+25', iso: 400, devSeconds: 720, tempC: 20, agitationMode: 'every-60s', source: ROLLEI_RPX_400_SOURCE },
  { film: 'Rollei RPX 400', developer: 'Rodinal', dilution: '1+50', iso: 400, devSeconds: 1260, tempC: 20, agitationMode: 'every-60s', source: ROLLEI_RPX_400_SOURCE },
  { film: 'Rollei RPX 400', developer: 'XTOL', dilution: 'Stock', iso: 400, devSeconds: 540, tempC: 20, agitationMode: 'every-60s', source: ROLLEI_RPX_400_SOURCE },
  // Rollei Retro 80S (ISO 80)
  { film: 'Rollei Retro 80S', developer: 'Rodinal', dilution: '1+25', iso: 80, devSeconds: 480, tempC: 20, agitationMode: 'every-60s', source: ROLLEI_RETRO_80_SOURCE },
  { film: 'Rollei Retro 80S', developer: 'Rodinal', dilution: '1+50', iso: 80, devSeconds: 840, tempC: 20, agitationMode: 'every-60s', source: ROLLEI_RETRO_80_SOURCE },
  { film: 'Rollei Retro 80S', developer: 'XTOL', dilution: 'Stock', iso: 80, devSeconds: 540, tempC: 20, agitationMode: 'every-60s', source: ROLLEI_RETRO_80_SOURCE },
  // Rollei Retro 400S (ISO 400)
  { film: 'Rollei Retro 400S', developer: 'D-76', dilution: 'Stock', iso: 400, devSeconds: 720, tempC: 20, agitationMode: 'every-60s', source: ROLLEI_RETRO_400_SOURCE },
  { film: 'Rollei Retro 400S', developer: 'D-76', dilution: '1+1', iso: 400, devSeconds: 960, tempC: 20, agitationMode: 'every-60s', source: ROLLEI_RETRO_400_SOURCE },
  { film: 'Rollei Retro 400S', developer: 'Rodinal', dilution: '1+25', iso: 400, devSeconds: 630, tempC: 20, agitationMode: 'every-60s', source: ROLLEI_RETRO_400_SOURCE },
  { film: 'Rollei Retro 400S', developer: 'Rodinal', dilution: '1+50', iso: 400, devSeconds: 1320, tempC: 20, agitationMode: 'every-60s', source: ROLLEI_RETRO_400_SOURCE },
  { film: 'Rollei Retro 400S', developer: 'XTOL', dilution: 'Stock', iso: 400, devSeconds: 720, tempC: 20, agitationMode: 'every-60s' },
  // AgfaPhoto APX 100 (ISO 100)
  { film: 'AgfaPhoto APX 100', developer: 'XTOL', dilution: 'Stock', iso: 100, devSeconds: 480, tempC: 20, agitationMode: 'every-60s' },
  // AgfaPhoto APX 400 (ISO 400)
  { film: 'AgfaPhoto APX 400', developer: 'XTOL', dilution: 'Stock', iso: 400, devSeconds: 540, tempC: 20, agitationMode: 'every-60s' },
  // Adox specialty films
  { film: 'Adox CMS 20 II', developer: 'XTOL', dilution: 'Stock', iso: 25, devSeconds: 390, tempC: 20, agitationMode: 'every-60s', note: 'Published XTOL time is for EI 20; this entry uses the catalog rating of ISO 25 as a close starting point.' },
  // JCH, Kosmo Foto, and Lomography
  { film: 'JCH StreetPan 400', developer: 'XTOL', dilution: 'Stock', iso: 400, devSeconds: 765, tempC: 20, agitationMode: 'every-60s' },
  { film: 'Kosmo Foto Mono 100', developer: 'XTOL', dilution: 'Stock', iso: 100, devSeconds: 360, tempC: 20, agitationMode: 'every-60s', note: 'Published time is 5–6 minutes; this recipe uses the upper end of the range.' },
  { film: 'Lomography Lady Grey 400', developer: 'XTOL', dilution: 'Stock', iso: 400, devSeconds: 390, tempC: 20, agitationMode: 'every-60s' },
];

function normalizeName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * How well a query names a chart entry. Higher is better; 0 is no match.
 * Callers keep only the best-scoring tier, so an exact "D-76" query returns
 * the D-76 rows and only falls back to the near-identical ID-11 rows when the
 * chart has no D-76 data for that film.
 */
const MATCH_EXACT = 3;
const MATCH_PARTIAL = 2;
const MATCH_ALIAS = 1;

function matchScore(query: string, entryName: string, aliases: string[][]): number {
  const q = normalizeName(query);
  const e = normalizeName(entryName);

  if (!q || !e) {
    return 0;
  }

  if (q === e) {
    return MATCH_EXACT;
  }

  // Partial matches need some letters, so a bare "400" or "100" does not
  // match every film with that speed in its name.
  if (/[a-z]/.test(q) && (q.includes(e) || e.includes(q))) {
    return MATCH_PARTIAL;
  }

  const isAliasMatch = aliases.some(
    (group) =>
      group.some((alias) => q === alias || q.includes(alias)) &&
      group.some((alias) => e === alias || e.includes(alias)),
  );

  return isAliasMatch ? MATCH_ALIAS : 0;
}

function keepBestMatches<T>(items: T[], score: (item: T) => number): T[] {
  let best = 0;
  const scored = items.map((item) => {
    const value = score(item);
    best = Math.max(best, value);
    return { item, value };
  });

  return best === 0 ? [] : scored.filter(({ value }) => value === best).map(({ item }) => item);
}

// Dilution spellings that mean the same thing: "1:1" / "1+1", "Stock" /
// "undiluted" / blank, and Kodak's HC-110 letter dilutions.
const DILUTION_ALIASES: Record<string, string> = {
  '': 'stock',
  stock: 'stock',
  undiluted: 'stock',
  fullstrength: 'stock',
  b: '1+31',
  dilb: '1+31',
  dilutionb: '1+31',
  e: '1+47',
  dile: '1+47',
  dilutione: '1+47',
  h: '1+63',
  dilh: '1+63',
  dilutionh: '1+63',
};

function normalizeDilution(value: string): string {
  const compact = value.toLowerCase().replace(/\s+/g, '');
  const ratio = compact.match(/^(\d+)[+:/](\d+)$/);

  if (ratio) {
    return `${ratio[1]}+${ratio[2]}`;
  }

  const key = compact.replace(/[^a-z0-9]/g, '');
  return DILUTION_ALIASES[key] ?? key;
}

/**
 * Chart rows for a film/developer pair, best-matching names only. When the
 * film query is ambiguous (e.g. "Delta"), a requested ISO equal to one film's
 * box speed narrows it to that film.
 */
function findChartEntries(film: string, developer: string, iso?: number): DevChartEntry[] {
  let entries = keepBestMatches(BW_DEV_CHART, (entry) => matchScore(film, entry.film, FILM_ALIASES));

  const films = new Set(entries.map((entry) => entry.film));
  if (films.size > 1 && iso !== undefined) {
    const atBoxSpeed = entries.filter((entry) => entry.iso === iso);
    if (atBoxSpeed.length > 0) {
      entries = atBoxSpeed;
    }
  }

  if (!developer.trim()) {
    return entries;
  }

  return keepBestMatches(entries, (entry) => matchScore(developer, entry.developer, DEVELOPER_ALIASES));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Generic temperature compensation: time scales by Q10^((chart - target)/10),
 * i.e. warmer chemistry works faster. Sits between the published Kodak and
 * Ilford time/temperature curves. Rough estimate only.
 */
function temperatureFactor(chartTempC: number, targetTempC: number): number {
  return clamp(
    Math.pow(TEMP_Q10, (chartTempC - targetTempC) / 10),
    MIN_TEMP_FACTOR,
    MAX_TEMP_FACTOR,
  );
}

/**
 * Generic push/pull compensation: +1 stop ≈ ×1.4, −1 stop ≈ ×0.8, clamped to
 * +3/−2 stops. Rough estimate only.
 */
function exposureFactor(chartIso: number, targetIso: number): number {
  const stops = Math.log2(targetIso / chartIso);
  return stops >= 0
    ? Math.pow(PUSH_FACTOR_PER_STOP, Math.min(stops, MAX_PUSH_STOPS))
    : Math.pow(PULL_FACTOR_PER_STOP, Math.min(-stops, MAX_PULL_STOPS));
}

interface RecipeAdjustment {
  devSeconds: number;
  iso: number;
  tempC: number;
  estimateNote: string;
}

function buildBwRecipe(
  entry: DevChartEntry,
  settings: UserSettings,
  adjustment?: RecipeAdjustment,
): DevRecipe {
  const phases: DevPhase[] = [
    {
      name: 'Developer',
      duration: adjustment?.devSeconds ?? entry.devSeconds,
      agitation: getAgitationDescription(entry.agitationMode),
      agitationMode: entry.agitationMode,
    },
    { name: 'Stop Bath', duration: settings.defaultStopBath, agitation: 'Stand.', agitationMode: 'stand' },
    { name: 'Fixer', duration: settings.defaultFixer, agitation: 'Agitate every 1 minute.', agitationMode: 'every-60s' },
    { name: 'Wash', duration: settings.defaultWash, agitation: 'Stand.', agitationMode: 'stand' },
  ];

  return {
    film: entry.film,
    developer: entry.developer,
    dilution: entry.dilution,
    iso: adjustment?.iso ?? entry.iso,
    tempC: adjustment?.tempC ?? entry.tempC,
    processMode: 'bw',
    phases,
    notes: [entry.note, adjustment?.estimateNote, VERIFY_NOTE].filter(Boolean).join(' '),
    source: entry.source ?? CHART_SOURCE,
  };
}

function buildColorRecipes(film: string, iso: number, settings: UserSettings): DevRecipe[] {
  // Standard C-41 is film-independent: 3:15 developer at 37.8 °C.
  const c41: DevRecipe = {
    film: film || 'Color Negative',
    developer: 'C-41',
    dilution: 'Kit',
    iso: iso || 400,
    tempC: 38,
    processMode: 'color',
    phases: [
      {
        name: 'Developer',
        duration: 195,
        agitation: 'Agitate first 10 seconds, then every 30 seconds.',
        agitationMode: 'every-30s',
      },
      { name: 'Blix', duration: settings.defaultColorBlix, agitation: 'Agitate every 30 seconds.', agitationMode: 'every-30s' },
      { name: 'Wash', duration: settings.defaultColorWash, agitation: 'Stand.', agitationMode: 'stand' },
    ],
    notes: `Standard C-41 process at 38°C. Blix and wash times follow common home kits. ${VERIFY_NOTE}`,
    source: CHART_SOURCE,
  };

  return [c41];
}

/**
 * Look up offline starting-point recipes. Stop/fix/wash phases use the user's
 * configured defaults; only the developer time comes from the chart.
 *
 * When the requested `iso` or `tempC` differs from the chart entry (box speed,
 * 20 °C), the developer time is scaled with generic compensation factors and
 * the recipe notes flag it as a rough estimate to verify before use.
 */
export function findDevChartRecipes(
  film: string,
  developer: string,
  dilution: string,
  iso: number,
  processMode: ProcessMode,
  settings: UserSettings,
  tempC: number = DEFAULT_CHART_TEMP_C,
): DevRecipe[] {
  if (processMode === 'color') {
    const dev = normalizeName(developer);
    // Only claim a match for C-41-style processes; E-6/ECN-2 vary too much by kit.
    if (!dev || dev.includes('c41') || dev.includes('cs41')) {
      return buildColorRecipes(film, iso, settings);
    }

    return [];
  }

  const targetIso = Number.isFinite(iso) && iso > 0 ? iso : undefined;
  const targetTempC = Number.isFinite(tempC) && tempC > 0 ? tempC : DEFAULT_CHART_TEMP_C;

  const matches = developer.trim() ? findChartEntries(film, developer, targetIso) : [];

  if (matches.length === 0) {
    return [];
  }

  // Prefer the requested dilution when the chart has it.
  const requestedDilution = dilution.trim() ? normalizeDilution(dilution) : null;
  const dilutionMatches = requestedDilution
    ? matches.filter((entry) => normalizeDilution(entry.dilution) === requestedDilution)
    : [];
  const selected = dilutionMatches.length > 0 ? dilutionMatches : matches;

  return selected.map((entry) => {
    const adjustIso = targetIso !== undefined && targetIso !== entry.iso;
    const adjustTemp = targetTempC !== entry.tempC;

    if (!adjustIso && !adjustTemp) {
      return buildBwRecipe(entry, settings);
    }

    const factor =
      (adjustTemp ? temperatureFactor(entry.tempC, targetTempC) : 1) *
      (adjustIso ? exposureFactor(entry.iso, targetIso) : 1);

    const parts: string[] = [];
    if (adjustIso) {
      parts.push(`ISO ${entry.iso} → ${targetIso}`);
    }
    if (adjustTemp) {
      parts.push(`${entry.tempC}°C → ${targetTempC}°C`);
    }

    return buildBwRecipe(entry, settings, {
      devSeconds: Math.round(entry.devSeconds * factor),
      iso: targetIso ?? entry.iso,
      tempC: targetTempC,
      estimateNote: `Rough estimate (${parts.join(', ')}) — developer time scaled with generic compensation factors. Treat with caution and verify before committing chemistry.`,
    });
  });
}

const MAX_REFERENCE_ROWS = 10;

function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

/**
 * Chart rows to hand an AI model as grounding for a lookup: the requested
 * film/developer pair first, then other developers for the same film so the
 * model can calibrate. Rows stay at their published ISO and temperature; the
 * model is asked to do (and flag) any compensation itself.
 */
export function findDevChartReferences(
  film: string,
  developer: string,
  processMode: ProcessMode,
  iso?: number,
): DevChartEntry[] {
  if (processMode !== 'bw' || !film.trim()) {
    return [];
  }

  const targetIso = iso !== undefined && Number.isFinite(iso) && iso > 0 ? iso : undefined;
  const filmRows = findChartEntries(film, '', targetIso);
  const requested = developer.trim() ? findChartEntries(film, developer, targetIso) : [];
  const others = filmRows.filter((entry) => !requested.includes(entry));

  return [...requested, ...others].slice(0, MAX_REFERENCE_ROWS);
}

export function formatDevChartReference(entry: DevChartEntry): string {
  return [
    entry.film,
    entry.developer,
    entry.dilution,
    `EI ${entry.iso}`,
    formatTemperature(entry.tempC),
    `developer ${formatDuration(entry.devSeconds)} (${entry.devSeconds}s)`,
    `agitation ${entry.agitationMode}`,
    entry.source ?? 'source not recorded',
    entry.note,
  ].filter(Boolean).join(' | ');
}
