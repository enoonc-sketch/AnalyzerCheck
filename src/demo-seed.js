// Demo fleet — PURE logic, no Forge calls, no network.
// What a judge sees on a fresh site with zero configuration: 8 realistic
// online analytical instruments from a petrochemical plant (gas
// chromatographs, infrared, oxygen, H2S, TOC, NOx, moisture analysers —
// the instruments T maintains in his day job). Dates are stored as
// OFFSETS in days from "today" and materialised at load time, so the
// demo always shows the same mix — 2 overdue, 2 due soon, 4 healthy —
// no matter when the judge installs it. A fixed-date demo would go stale
// and read as broken a week after install.
//
// Mix (by design, verified in test/demo-seed.test.js):
//   GC-01  calibration overdue 5d + critical fault  -> NOT READY, low score
//   IR-02  calibration overdue 2d                    -> NOT READY
//   GC-03  calibration due in 6d, spares low         -> CAUTION
//   O2-04  maintenance due in 9d, minor fault        -> CAUTION
//   H2S-05 healthy, calibration due in 45d           -> READY
//   TOC-06 healthy                                   -> READY
//   NOX-07 healthy, spares low                       -> READY (95)
//   MOIST-08 healthy                                 -> READY (100)

import { addDays, formatDate } from './scoring.js';

// Offsets: negative = days ago, positive = days from today.
const DEMO_DEFS = [
  {
    id: 'GC-01', name: 'Process Gas Chromatograph', type: 'Gas Chromatograph',
    site: 'Ethylene Plant — Unit 1', model: 'Siemens Maxum II',
    lastCalibrationDaysAgo: 95, calibrationIntervalDays: 90,
    lastMaintenanceDaysAgo: 200, maintenanceIntervalDays: 180,
    spares: 'low', sopPresent: true,
    faults: [
      { key: 'AC-101', severity: 'critical', status: 'Open', summary: 'Carrier gas pressure unstable, repeatability out of spec' },
      { key: 'AC-102', severity: 'minor', status: 'Open', summary: 'Oven fan noisy at high temperature' },
    ],
  },
  {
    id: 'IR-02', name: 'Infrared Analyzer (CO / CO2)', type: 'Infrared Analyzer',
    site: 'Ethylene Plant — Unit 1', model: 'ABB AO2000',
    lastCalibrationDaysAgo: 182, calibrationIntervalDays: 180,
    lastMaintenanceDaysAgo: 100, maintenanceIntervalDays: 180,
    spares: 'ok', sopPresent: true,
    faults: [],
  },
  {
    id: 'GC-03', name: 'Process Gas Chromatograph', type: 'Gas Chromatograph',
    site: 'Polyethylene Plant — Unit 2', model: 'Yokogawa GC8000',
    lastCalibrationDaysAgo: 84, calibrationIntervalDays: 90,
    lastMaintenanceDaysAgo: 60, maintenanceIntervalDays: 180,
    spares: 'low', sopPresent: true,
    faults: [
      { key: 'AC-103', severity: 'minor', status: 'Open', summary: 'Sample line filter due for replacement' },
    ],
  },
  {
    id: 'O2-04', name: 'Zirconia Oxygen Analyzer', type: 'Oxygen Analyzer',
    site: 'Furnace — F-101', model: 'Yokogawa ZR22',
    lastCalibrationDaysAgo: 30, calibrationIntervalDays: 90,
    lastMaintenanceDaysAgo: 171, maintenanceIntervalDays: 180,
    spares: 'ok', sopPresent: true,
    faults: [
      { key: 'AC-104', severity: 'minor', status: 'Open', summary: 'Probe response slow after steam cleaning' },
    ],
  },
  {
    id: 'H2S-05', name: 'Hydrogen Sulfide Analyzer', type: 'H2S Analyzer',
    site: 'Sulfur Recovery Unit', model: 'ABB AO2000 (H2S)',
    lastCalibrationDaysAgo: 45, calibrationIntervalDays: 90,
    lastMaintenanceDaysAgo: 40, maintenanceIntervalDays: 180,
    spares: 'ok', sopPresent: true,
    faults: [],
  },
  {
    id: 'TOC-06', name: 'Total Organic Carbon Analyzer', type: 'TOC Analyzer',
    site: 'Wastewater Treatment', model: 'Shimadzu TOC-L',
    lastCalibrationDaysAgo: 20, calibrationIntervalDays: 90,
    lastMaintenanceDaysAgo: 30, maintenanceIntervalDays: 180,
    spares: 'ok', sopPresent: true,
    faults: [],
  },
  {
    id: 'NOX-07', name: 'NOx Analyzer (Chemiluminescence)', type: 'NOx Analyzer',
    site: 'CEMS — Stack 3', model: 'Thermo 42i',
    lastCalibrationDaysAgo: 10, calibrationIntervalDays: 90,
    lastMaintenanceDaysAgo: 25, maintenanceIntervalDays: 180,
    spares: 'low', sopPresent: true,
    faults: [],
  },
  {
    id: 'MOIST-08', name: 'Moisture Analyzer (Al2O3)', type: 'Moisture Analyzer',
    site: 'Ethylene Plant — Dryer Outlet', model: 'GE Moisture.IQ',
    lastCalibrationDaysAgo: 5, calibrationIntervalDays: 180,
    lastMaintenanceDaysAgo: 15, maintenanceIntervalDays: 180,
    spares: 'ok', sopPresent: true,
    faults: [],
  },
];

/** Materialise the demo fleet for a reference date (default today). */
export function buildDemoInstruments(asOf = new Date()) {
  const today = formatDate(asOf);
  return DEMO_DEFS.map((d) => ({
    id: d.id,
    name: d.name,
    type: d.type,
    site: d.site,
    model: d.model,
    lastCalibration: addDays(today, -d.lastCalibrationDaysAgo),
    calibrationIntervalDays: d.calibrationIntervalDays,
    lastMaintenance: addDays(today, -d.lastMaintenanceDaysAgo),
    maintenanceIntervalDays: d.maintenanceIntervalDays,
    spares: d.spares,
    sopPresent: d.sopPresent,
    faults: d.faults.map((f) => ({ ...f })),
  }));
}

/** The demo fleet definition (offsets only) — for tests and the admin page. */
export function demoDefinitions() {
  return DEMO_DEFS.map((d) => ({ ...d, faults: d.faults.map((f) => ({ ...f })) }));
}
