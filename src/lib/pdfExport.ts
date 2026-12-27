import { jsPDF } from 'jspdf';
import type {
  ConstraintReport,
  CoverageReport,
  MissionConfig,
} from './orbital/types';

function usd(n: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(n);
}

/**
 * Exports a styled multi-page PDF Mission Proposal directly in the browser.
 */
export function exportMissionProposalPdf(
  config: MissionConfig,
  coverage: CoverageReport,
  constraints: ConstraintReport,
  markdown: string
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 44;
  const contentW = pageW - margin * 2;
  let y = 0;

  // Header Banner
  doc.setFillColor(10, 15, 26);
  doc.rect(0, 0, pageW, 112, 'F');
  doc.setFillColor(59, 130, 246);
  doc.rect(0, 108, pageW, 4, 'F');

  doc.setTextColor(148, 163, 184);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('ORBITWEAVER MISSION PROPOSAL', margin, 36);

  doc.setTextColor(248, 250, 252);
  doc.setFontSize(22);
  doc.text(config.name, margin, 66);

  doc.setTextColor(203, 213, 225);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(
    `${config.numSats} Sats · ${config.orbitType} · ${config.altitude} km · ${config.inclination.toFixed(1)}° inc · Generated ${new Date().toISOString().slice(0, 10)}`,
    margin,
    88
  );

  y = 138;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageH - margin) {
      doc.addPage();
      y = margin;
    }
  };

  // Executive KPI Strip
  const kpis = [
    { label: 'GLOBAL COVERAGE', value: `${coverage.globalCoveragePct.toFixed(1)}%` },
    { label: 'AVG REVISIT', value: `${coverage.avgRevisitHours.toFixed(2)} h` },
    { label: 'POWER MARGIN', value: `${constraints.power.marginW >= 0 ? '+' : ''}${constraints.power.marginW.toFixed(1)} W` },
    { label: 'EST. BUDGET', value: usd(constraints.cost.totalCostUsd) },
  ];
  const boxW = (contentW - 24) / 4;
  kpis.forEach((k, i) => {
    const bx = margin + i * (boxW + 8);
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(bx, y, boxW, 52, 4, 4, 'F');
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text(k.label, bx + 10, y + 18);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(k.value, bx + 10, y + 39);
  });
  y += 74;

  // Section writer
  const writeSectionTitle = (title: string) => {
    ensureSpace(32);
    doc.setTextColor(37, 99, 235);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(title, margin, y);
    y += 6;
    doc.setDrawColor(203, 213, 225);
    doc.line(margin, y, margin + contentW, y);
    y += 14;
  };

  const writeBody = (text: string) => {
    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    const lines = doc.splitTextToSize(text, contentW);
    for (const line of lines) {
      ensureSpace(14);
      doc.text(line, margin, y);
      y += 13;
    }
    y += 6;
  };

  const writeKeyValTable = (rows: Array<[string, string]>) => {
    for (let i = 0; i < rows.length; i++) {
      ensureSpace(18);
      if (i % 2 === 0) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y - 10, contentW, 16, 'F');
      }
      doc.setTextColor(71, 85, 105);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.text(rows[i][0], margin + 6, y + 1);
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.text(rows[i][1], margin + contentW - 6, y + 1, { align: 'right' });
      y += 16;
    }
    y += 10;
  };

  // 1. Mission Overview
  writeSectionTitle('1. Mission Overview');
  writeBody(`${config.goal}\n\n${config.reasoning ?? ''}`);

  // 2. Constellation & Orbital Design
  writeSectionTitle('2. Constellation & Orbital Parameters');
  writeKeyValTable([
    ['Orbit Regime', config.orbitType],
    ['Altitude / Inclination', `${config.altitude} km / ${config.inclination.toFixed(1)}°`],
    ['Walker Pattern', `${config.numSats} satellites across ${config.numPlanes} planes`],
    ['Orbital Period / Velocity', `${constraints.orbitalPeriodMin} min / ${constraints.orbitalVelocityKmS} km/s`],
    ['Payload', config.payload],
    ['Sensor FOV / Swath Width', `${config.sensorFOV}° / ${coverage.swathWidthKm} km`],
    ['Spacecraft Mass / Power', `${config.massPerSat} kg / ${config.powerPerSat} W`],
  ]);

  // 3. Constraint Budgets
  writeSectionTitle('3. Engineering Constraint Budgets');
  writeKeyValTable([
    ['Power Budget (Orbit Avg)', `${constraints.power.orbitAvgGenerationW} W gen vs ${constraints.power.totalDrawW} W draw (${constraints.power.marginW >= 0 ? '+' : ''}${constraints.power.marginW} W)`],
    ['Eclipse Fraction', `${(constraints.power.eclipseFraction * 100).toFixed(1)}% per orbit (${constraints.power.solarPanelAreaM2} m² array)`],
    ['S-Band Link Budget (2.4 GHz)', `${constraints.link.linkMarginDb >= 0 ? '+' : ''}${constraints.link.linkMarginDb} dB margin · ${constraints.link.dataRateMbps} Mbps · ${constraints.link.slantRangeKm} km slant`],
    ['Mass Budget', `${constraints.mass.totalKg} / ${constraints.mass.limitKg} kg class (margin: ${constraints.mass.marginKg} kg)`],
    ['Debris Risk Score (72h)', `${constraints.debris.riskScore} / 100 (${constraints.debris.criticalCount} critical, ${constraints.debris.moderateCount} moderate)`],
  ]);

  // 4. Cost Breakdown
  writeSectionTitle('4. Cost Estimate Breakdown');
  writeKeyValTable([
    [`Rideshare Launch (${usd(constraints.cost.launchRatePerKg)}/kg)`, usd(constraints.cost.launchCostUsd)],
    [`Spacecraft Buses (${config.numSats}×)`, usd(constraints.cost.spacecraftBusCostUsd)],
    ['Payload Integration', usd(constraints.cost.payloadCostUsd)],
    ['Ground Segment & Ops (2 yr)', usd(constraints.cost.groundOpsCostUsd)],
    ['Insurance & Contingency (12%)', usd(constraints.cost.insuranceAndContingencyUsd)],
    ['TOTAL MISSION BUDGET', usd(constraints.cost.totalCostUsd)],
  ]);

  // 5. Full Conjunction Summary
  writeSectionTitle('5. Top Conjunction Events (72-Hour Screen)');
  if (constraints.debris.conjunctions.length === 0) {
    writeBody('No conjunction events detected inside the 25 km screening threshold.');
  } else {
    writeKeyValTable(
      constraints.debris.conjunctions.slice(0, 5).map((c) => [
        `${c.debrisName} vs ${c.satName} (T+${Math.floor(c.tcaMinutes / 60)}h ${c.tcaMinutes % 60}m)`,
        `${c.missDistanceKm.toFixed(2)} km (${c.severity.toUpperCase()})`,
      ])
    );
  }

  // 6. Extended Proposal Narrative
  writeSectionTitle('6. Mission Execution & Next Steps');
  const nextStepsIdx = markdown.indexOf('## 8.');
  const closingText =
    nextStepsIdx >= 0
      ? markdown.slice(nextStepsIdx).replace(/^## .+\n+/, '').replace(/\*\*/g, '')
      : 'Lock rideshare launch manifest, complete flat-sat HIL verification, finalize ITU/FCC licensing, and deploy automated 72h CDM screening.';
  writeBody(closingText);

  // Page footer
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text('OrbitWeaver — SGP4 Orbital Simulation & Mission Planning', margin, pageH - 22);
    doc.text(`Page ${p} of ${totalPages}`, pageW - margin, pageH - 22, { align: 'right' });
  }

  const fileName = `${config.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-proposal.pdf`;
  doc.save(fileName);
}
