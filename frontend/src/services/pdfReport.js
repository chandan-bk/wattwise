import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export function exportEnergyAuditPDF({ user, mode, summary, nilm, alerts, whatIf }) {
  const doc = new jsPDF();
  const timestamp = new Date().toLocaleString('en-IN');

  // Header band
  doc.setFillColor(9, 13, 22);
  doc.rect(0, 0, 210, 34, 'F');
  doc.setTextColor(16, 185, 129);
  doc.setFontSize(18);
  doc.text('WattWise Energy & Power-Quality Audit Report', 14, 16);
  doc.setTextColor(203, 213, 225);
  doc.setFontSize(9.5);
  doc.text(
    `Account: ${user?.name || 'Demo User'} (${user?.email || ''})  |  Mode: ${mode.toUpperCase()}  |  Generated: ${timestamp}`,
    14,
    25
  );

  // Executive KPIs
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.text('1. Executive Consumption & Power-Quality Summary', 14, 44);

  const kpiRows = [
    ['Month-to-Date Consumption', `${summary?.mtdKWh ?? 0} kWh`],
    ['Projected Monthly Total', `${summary?.projectedMonthKWh ?? 0} kWh`],
    ['Projected Monthly Bill', `INR ${summary?.projectedBill?.totalBillINR ?? 0}`],
    ['Power Factor Penalty', `INR ${summary?.projectedBill?.pfPenaltyINR ?? 0}`],
    ['Live Voltage / PF', `${summary?.live?.voltage_V ?? 230} V / PF ${summary?.live?.powerFactor ?? 0.94}`],
    ['WattWise Efficiency Score', `${summary?.efficiencyScore ?? 0} / 100`],
    [
      'Tariff Plan',
      summary?.tariff ? `${summary.tariff.provider} ${summary.tariff.category} (${summary.tariff.state})` : 'Standard',
    ],
  ];

  autoTable(doc, {
    startY: 48,
    head: [['Metric', 'Value']],
    body: kpiRows,
    theme: 'grid',
    headStyles: { fillColor: [16, 185, 129], textColor: [9, 13, 22] },
    styles: { fontSize: 9 },
  });

  // NILM Appliance Disaggregation
  let nextY = doc.lastAutoTable.finalY + 10;
  doc.setFontSize(12);
  doc.text('2. Virtual Appliance Load Breakdown (NILM)', 14, nextY);

  const nilmRows = (nilm?.appliances || []).map((a) => [
    a.name,
    a.category,
    `${a.estimatedKWh} kWh (${a.sharePercent}%)`,
    `INR ${a.estimatedCostINR}`,
    a.isOn ? 'ON' : 'OFF',
  ]);

  autoTable(doc, {
    startY: nextY + 4,
    head: [['Appliance / Load', 'Category', 'Usage Share', 'Est. Cost', 'Status']],
    body: nilmRows.length ? nilmRows : [['No appliance data available', '-', '-', '-', '-']],
    theme: 'striped',
    headStyles: { fillColor: [6, 182, 212], textColor: [9, 13, 22] },
    styles: { fontSize: 8.5 },
  });

  // Active Anomalies & Recommendations
  nextY = doc.lastAutoTable.finalY + 10;
  if (nextY > 240) {
    doc.addPage();
    nextY = 18;
  }
  doc.setFontSize(12);
  doc.text('3. Detected Anomalies & Wastage Diagnostics', 14, nextY);

  const alertRows = (alerts || []).slice(0, 8).map((al) => [
    al.type,
    al.severity?.toUpperCase() || 'MEDIUM',
    `${al.actual_kWh} vs ${al.expected_kWh} kWh`,
    `INR ${al.estimatedLossINR}`,
    al.resolved ? 'Resolved' : 'Open',
    al.recommendation,
  ]);

  autoTable(doc, {
    startY: nextY + 4,
    head: [['Type', 'Severity', 'Actual vs Exp', 'Est. Loss', 'Status', 'Recommendation']],
    body: alertRows.length ? alertRows : [['None', '-', '-', 'INR 0', 'Clean', 'No anomalies flagged']],
    theme: 'grid',
    headStyles: { fillColor: [245, 158, 11], textColor: [9, 13, 22] },
    styles: { fontSize: 8 },
    columnStyles: { 5: { cellWidth: 62 } },
  });

  // What-If Savings Simulation
  if (whatIf) {
    nextY = doc.lastAutoTable.finalY + 10;
    if (nextY > 240) {
      doc.addPage();
      nextY = 18;
    }
    doc.setFontSize(12);
    doc.text('4. What-If Optimization & Carbon Offset Projection', 14, nextY);
    autoTable(doc, {
      startY: nextY + 4,
      head: [['Projection Parameter', 'Result']],
      body: [
        ['Baseline Monthly Bill', `INR ${whatIf.baseline.monthlyBillINR} (${whatIf.baseline.monthlyKWh} kWh)`],
        ['Optimized Monthly Bill', `INR ${whatIf.optimized.monthlyBillINR} (${whatIf.optimized.monthlyKWh} kWh)`],
        ['Monthly Energy Saved', `${whatIf.savings.kWhSaved} kWh`],
        ['Monthly Financial Savings', `INR ${whatIf.savings.rupeesSaved}`],
        ['Annualized Savings', `INR ${whatIf.savings.annualizedSavingsINR}`],
        ['CO2 Avoided (0.82 kg CO2/kWh)', `${whatIf.savings.co2AvoidedKg} kg CO2 / month`],
      ],
      theme: 'grid',
      headStyles: { fillColor: [16, 185, 129], textColor: [9, 13, 22] },
      styles: { fontSize: 9 },
    });
  }

  doc.save(`WattWise_Energy_Audit_${mode}_${new Date().toISOString().slice(0, 10)}.pdf`);
}
