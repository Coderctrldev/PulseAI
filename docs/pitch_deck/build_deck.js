const pptxgen = require("pptxgenjs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");
const {
  FaRoad, FaCloudRain, FaMapMarkedAlt, FaBrain, FaTrafficLight,
  FaUsers, FaShieldAlt, FaRandom, FaChartLine, FaCheckCircle,
  FaExclamationTriangle, FaDatabase, FaSyncAlt, FaBullseye,
} = require("react-icons/fa");

// ---- palette: deep navy dominant, traffic-signal amber accent (content-specific, not generic) ----
const NAVY = "0F1B2E";
const NAVY_LIGHT = "1B2D45";
const PAPER = "F7F8FA";
const INK = "1A2433";
const MUTED = "5C6B7E";
const AMBER = "F2A93B";
const GREEN = "3DAA6E";
const RED = "D4483F";
const WHITE = "FFFFFF";

function renderIconSvg(IconComponent, color, size = 256) {
  const hexColor = color.startsWith("#") ? color : `#${color}`;
  let svg = ReactDOMServer.renderToStaticMarkup(
    React.createElement(IconComponent, { color: hexColor, size: String(size) })
  );
  // sharp's SVG rasterizer (librsvg) does not resolve CSS currentColor
  // against the SVG `color` attribute the way a browser does -- it
  // silently falls back to black. Force an explicit fill instead.
  svg = svg.replace(/fill="currentColor"/g, `fill="${hexColor}"`);
  return svg;
}
async function iconToBase64Png(IconComponent, color, size = 256) {
  const svg = renderIconSvg(IconComponent, color, size);
  const pngBuffer = await sharp(Buffer.from(svg)).png().toBuffer();
  return "image/png;base64," + pngBuffer.toString("base64");
}

async function main() {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_WIDE"; // 13.3 x 7.5
  pres.author = "Traffic Command Team";
  pres.title = "Bengaluru Traffic Impact & Signal Optimization System";

  const icons = {};
  const iconDefs = {
    road: [FaRoad, AMBER], rain: [FaCloudRain, AMBER], map: [FaMapMarkedAlt, AMBER],
    brain: [FaBrain, AMBER], signal: [FaTrafficLight, AMBER], users: [FaUsers, AMBER],
    shield: [FaShieldAlt, AMBER], random: [FaRandom, AMBER], chart: [FaChartLine, AMBER],
    check: [FaCheckCircle, GREEN], warn: [FaExclamationTriangle, AMBER],
    db: [FaDatabase, AMBER], sync: [FaSyncAlt, AMBER], target: [FaBullseye, AMBER],
    roadNavy: [FaRoad, NAVY], signalNavy: [FaTrafficLight, NAVY], brainNavy: [FaBrain, NAVY],
    checkWhite: [FaCheckCircle, WHITE],
  };
  for (const [key, [Comp, color]] of Object.entries(iconDefs)) {
    icons[key] = await iconToBase64Png(Comp, color, 256);
  }

  function iconCircle(slide, iconKey, x, y, d, bg) {
    slide.addShape(pres.shapes.OVAL, { x, y, w: d, h: d, fill: { color: bg }, line: { type: "none" } });
    const pad = d * 0.26;
    slide.addImage({ data: icons[iconKey], x: x + pad, y: y + pad, w: d - 2 * pad, h: d - 2 * pad });
  }

  // ============================================================ SLIDE 1: TITLE
  {
    const slide = pres.addSlide();
    slide.background = { color: NAVY };

    // subtle layered "road" motif using thin lines, not a stripe accent
    slide.addText("BENGALURU TRAFFIC POLICE DATA · NOV 2023 – APR 2024", {
      x: 0.6, y: 0.5, w: 10, h: 0.4, fontSize: 11, color: AMBER, fontFace: "Calibri",
      charSpacing: 2, bold: true,
    });

    slide.addText("Traffic Impact &\nSignal Optimization System", {
      x: 0.6, y: 1.55, w: 11.5, h: 2.6, fontSize: 44, bold: true, color: WHITE,
      fontFace: "Cambria", lineSpacing: 50,
    });

    slide.addText(
      "From a raw incident log to operational decisions: impact prediction, resource allocation, " +
      "and signal re-timing — built on real data, with every claim disclosed.",
      { x: 0.6, y: 4.15, w: 8.6, h: 0.9, fontSize: 15, color: "C4CCD8", fontFace: "Calibri", lineSpacing: 21 }
    );

    iconCircle(slide, "signal", 10.3, 0.55, 0.9, NAVY_LIGHT);

    // headline stat row
    const stats = [
      ["8,170", "incidents analyzed"],
      ["348", "road network nodes"],
      ["0.52", "test R\u00B2 (honest)"],
    ];
    let sx = 0.6;
    stats.forEach(([num, label]) => {
      slide.addText(num, { x: sx, y: 5.35, w: 2.6, h: 0.65, fontSize: 30, bold: true, color: AMBER, fontFace: "Cambria" });
      slide.addText(label, { x: sx, y: 5.98, w: 2.6, h: 0.5, fontSize: 11.5, color: "9FACBC", fontFace: "Calibri" });
      sx += 2.85;
    });
  }

  // ============================================================ SLIDE 2: PROBLEM
  {
    const slide = pres.addSlide();
    slide.background = { color: PAPER };
    slide.addText("THE PROBLEM", { x: 0.6, y: 0.45, w: 6, h: 0.35, fontSize: 12, color: AMBER, bold: true, charSpacing: 2, fontFace: "Calibri" });
    slide.addText("Thousands of incidents logged.\nZero operational follow-through.", {
      x: 0.6, y: 0.82, w: 11.8, h: 1.5, fontSize: 30, bold: true, color: INK, fontFace: "Cambria", lineSpacing: 36,
    });

    const cards = [
      ["road", "Incidents pile up", "Breakdowns, accidents, waterlogging, road work — all logged, none triaged by predicted impact."],
      ["users", "Resourcing is reactive", "Manpower and barricades are dispatched by instinct, not by which incidents will actually disrupt the network most."],
      ["signal", "Signals stay static", "Junction timings rarely adapt to real conditions, even at chronically skewed-demand junctions like Silk Board."],
    ];
    let cx = 0.6;
    cards.forEach(([icon, title, body]) => {
      slide.addShape(pres.shapes.ROUNDED_RECTANGLE, {
        x: cx, y: 2.55, w: 3.85, h: 3.9, rectRadius: 0.08, fill: { color: WHITE },
        shadow: { type: "outer", color: "1A2433", blur: 10, offset: 3, angle: 90, opacity: 0.08 },
        line: { type: "none" },
      });
      iconCircle(slide, icon, cx + 0.35, 2.95, 0.85, NAVY);
      slide.addText(title, { x: cx + 0.35, y: 4.0, w: 3.15, h: 0.6, fontSize: 17, bold: true, color: INK, fontFace: "Cambria" });
      slide.addText(body, { x: cx + 0.35, y: 4.6, w: 3.15, h: 1.7, fontSize: 12.5, color: MUTED, fontFace: "Calibri", lineSpacing: 17 });
      cx += 4.15;
    });
  }

  // ============================================================ SLIDE 3: THE DATA
  {
    const slide = pres.addSlide();
    slide.background = { color: NAVY };
    slide.addText("THE DATA", { x: 0.6, y: 0.45, w: 6, h: 0.35, fontSize: 12, color: AMBER, bold: true, charSpacing: 2, fontFace: "Calibri" });
    slide.addText("8,170 real incidents.\nWe used exactly what's there — no more.", {
      x: 0.6, y: 0.82, w: 11.8, h: 1.5, fontSize: 28, bold: true, color: WHITE, fontFace: "Cambria", lineSpacing: 34,
    });

    // left: stat blocks
    const stats = [
      ["8,170", "total logged incidents"],
      ["54", "zones / police stations"],
      ["3,138", "with ground-truth resolution time"],
      ["5", "months of coverage (Nov '23 \u2013 Apr '24)"],
    ];
    let sy = 2.7;
    stats.forEach(([num, label]) => {
      slide.addText(num, { x: 0.6, y: sy, w: 2.2, h: 0.6, fontSize: 26, bold: true, color: AMBER, fontFace: "Cambria" });
      slide.addText(label, { x: 2.85, y: sy + 0.06, w: 3.6, h: 0.6, fontSize: 12.5, color: "C4CCD8", fontFace: "Calibri", valign: "middle" });
      sy += 0.95;
    });

    // right: honest callout box
    slide.addShape(pres.shapes.ROUNDED_RECTANGLE, {
      x: 7.0, y: 2.65, w: 5.7, h: 4.1, rectRadius: 0.08, fill: { color: NAVY_LIGHT }, line: { type: "none" },
    });
    iconCircle(slide, "warn", 7.4, 3.0, 0.7, NAVY);
    slide.addText("What this dataset is NOT", { x: 8.3, y: 3.05, w: 4.2, h: 0.6, fontSize: 16, bold: true, color: AMBER, fontFace: "Cambria" });
    slide.addText(
      "No vehicle counts. No speed sensors. No congestion measurement of any kind. " +
      "This is an incident log, not a traffic-flow dataset \u2014 and every model in this " +
      "system is scoped to respect that boundary, not paper over it.",
      { x: 7.4, y: 3.85, w: 5.0, h: 2.7, fontSize: 13.5, color: "DCE2EA", fontFace: "Calibri", lineSpacing: 19 }
    );
  }

  // ============================================================ SLIDE 4: ARCHITECTURE
  {
    const slide = pres.addSlide();
    slide.background = { color: PAPER };
    slide.addText("ARCHITECTURE", { x: 0.6, y: 0.4, w: 6, h: 0.35, fontSize: 12, color: AMBER, bold: true, charSpacing: 2, fontFace: "Calibri" });
    slide.addText("One pipeline, nine honest stages", {
      x: 0.6, y: 0.75, w: 11.8, h: 0.7, fontSize: 26, bold: true, color: INK, fontFace: "Cambria",
    });

    const stages = [
      ["db", "Event Data + Weather + Road Graph"],
      ["brain", "Feature Builder"],
      ["chart", "ML Impact Model (duration)"],
      ["target", "Impact Prediction Layer (risk score)"],
      ["users", "Manpower / Barricades / Diversions"],
      ["signal", "Signal Timing Recommendation"],
      ["random", "Simulation Engine"],
      ["sync", "Feedback + Retraining Loop"],
    ];
    const cols = 4;
    const cardW = 2.78, cardH = 1.95, gx = 0.18, gy = 0.18;
    const startX = 0.6, startY = 1.75;
    stages.forEach(([icon, label], i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const x = startX + col * (cardW + gx);
      const y = startY + row * (cardH + gy);
      slide.addShape(pres.shapes.ROUNDED_RECTANGLE, {
        x, y, w: cardW, h: cardH, rectRadius: 0.07, fill: { color: WHITE },
        shadow: { type: "outer", color: "1A2433", blur: 8, offset: 2, angle: 90, opacity: 0.07 },
        line: { type: "none" },
      });
      iconCircle(slide, icon, x + 0.22, y + 0.22, 0.6, NAVY);
      slide.addText(String(i + 1).padStart(2, "0"), { x: x + cardW - 0.7, y: y + 0.2, w: 0.5, h: 0.4, fontSize: 12, bold: true, color: "C4CCD8", fontFace: "Calibri", align: "right" });
      slide.addText(label, { x: x + 0.22, y: y + 0.95, w: cardW - 0.44, h: 0.9, fontSize: 12.5, bold: true, color: INK, fontFace: "Calibri", lineSpacing: 15 });
    });

    slide.addText(
      "Every stage above is real, working code \u2014 see docs/ARCHITECTURE.md for what's live-API vs. documented offline fallback.",
      { x: 0.6, y: 6.55, w: 12.1, h: 0.5, fontSize: 12, color: MUTED, italic: true, fontFace: "Calibri", align: "center" }
    );
  }

  // ============================================================ SLIDE 5: MODEL — HONEST PERFORMANCE
  {
    const slide = pres.addSlide();
    slide.background = { color: PAPER };
    slide.addText("THE ML MODEL", { x: 0.6, y: 0.4, w: 6, h: 0.35, fontSize: 12, color: AMBER, bold: true, charSpacing: 2, fontFace: "Calibri" });
    slide.addText("We predict what's actually measurable", {
      x: 0.6, y: 0.75, w: 11.8, h: 0.7, fontSize: 26, bold: true, color: INK, fontFace: "Cambria",
    });
    slide.addText(
      "Target: log(1 + incident resolution minutes) \u2014 the only genuine ground-truth label in the dataset.",
      { x: 0.6, y: 1.4, w: 11.5, h: 0.5, fontSize: 14, color: MUTED, italic: true, fontFace: "Calibri" }
    );

    const metricCards = [
      ["0.525", "Test R\u00B2 (log target)"],
      ["0.471 \u00B1 0.057", "5-fold CV R\u00B2"],
      ["+36.5%", "MAE improvement vs. baseline"],
      ["3,138 / 8,170", "rows with ground truth"],
    ];
    let mx = 0.6;
    metricCards.forEach(([num, label]) => {
      slide.addShape(pres.shapes.ROUNDED_RECTANGLE, {
        x: mx, y: 2.15, w: 2.85, h: 1.6, rectRadius: 0.07, fill: { color: NAVY }, line: { type: "none" },
      });
      slide.addText(num, { x: mx + 0.2, y: 2.32, w: 2.45, h: 0.7, fontSize: 22, bold: true, color: AMBER, fontFace: "Cambria" });
      slide.addText(label, { x: mx + 0.2, y: 3.0, w: 2.45, h: 0.65, fontSize: 11, color: "C4CCD8", fontFace: "Calibri", lineSpacing: 13 });
      mx += 3.05;
    });

    iconCircle(slide, "warn", 0.6, 4.15, 0.65, "FCEFD9");
    slide.addText("A bug we found and fixed", { x: 1.4, y: 4.2, w: 5.5, h: 0.5, fontSize: 15, bold: true, color: INK, fontFace: "Cambria" });
    slide.addText(
      "veh_type looked like a top predictor (>90% importance) \u2014 until we found it's only populated for " +
      "vehicle_breakdown events. It was silently re-deriving event_cause, not learning anything new. We dropped it.",
      { x: 1.4, y: 4.75, w: 5.6, h: 1.3, fontSize: 12, color: MUTED, fontFace: "Calibri", lineSpacing: 16 }
    );

    iconCircle(slide, "check", 6.95, 4.15, 0.65, "DCF0E3");
    slide.addText("Why R\u00B2 = 0.52 is a good number here", { x: 7.75, y: 4.2, w: 5.0, h: 0.5, fontSize: 15, bold: true, color: INK, fontFace: "Cambria" });
    slide.addText(
      "Incident duration depends on dispatch latency and field conditions this dataset can't capture. " +
      "A claimed R\u00B2 > 0.9 here would be the red flag, not this number.",
      { x: 7.75, y: 4.75, w: 5.0, h: 1.3, fontSize: 12, color: MUTED, fontFace: "Calibri", lineSpacing: 16 }
    );
  }

  // ============================================================ SLIDE 6: CONGESTION SCORE
  {
    const slide = pres.addSlide();
    slide.background = { color: NAVY };
    slide.addText("IMPACT PREDICTION LAYER", { x: 0.6, y: 0.45, w: 7, h: 0.35, fontSize: 12, color: AMBER, bold: true, charSpacing: 2, fontFace: "Calibri" });
    slide.addText("The Congestion Risk Score is a\ndocumented composite \u2014 not a second model", {
      x: 0.6, y: 0.82, w: 11.8, h: 1.5, fontSize: 26, bold: true, color: WHITE, fontFace: "Cambria", lineSpacing: 32,
    });

    const weights = [
      ["Predicted resolution duration", 45],
      ["Junction network criticality", 25],
      ["Weather severity", 15],
      ["Road closure flag", 10],
      ["Peak-hour flag", 5],
    ];
    let wy = 2.75;
    const barMaxW = 6.2;
    weights.forEach(([label, pct]) => {
      slide.addText(label, { x: 0.6, y: wy, w: 4.3, h: 0.4, fontSize: 13, color: "DCE2EA", fontFace: "Calibri", valign: "middle" });
      slide.addShape(pres.shapes.RECTANGLE, { x: 5.0, y: wy + 0.06, w: barMaxW, h: 0.28, fill: { color: NAVY_LIGHT }, line: { type: "none" } });
      slide.addShape(pres.shapes.RECTANGLE, { x: 5.0, y: wy + 0.06, w: barMaxW * (pct / 45), h: 0.28, fill: { color: AMBER }, line: { type: "none" } });
      slide.addText(pct + "%", { x: 11.3, y: wy, w: 0.8, h: 0.4, fontSize: 13, bold: true, color: AMBER, fontFace: "Calibri", valign: "middle" });
      wy += 0.62;
    });

    slide.addShape(pres.shapes.ROUNDED_RECTANGLE, {
      x: 0.6, y: 6.05, w: 12.1, h: 0.95, rectRadius: 0.06, fill: { color: NAVY_LIGHT }, line: { type: "none" },
    });
    slide.addText(
      "Why fixed weights, not learned ones: there is no ground-truth congestion measurement in this dataset " +
      "to learn weights against. Presenting a learned-looking number here would be unsupportable \u2014 so we show our work instead.",
      { x: 0.95, y: 6.2, w: 11.4, h: 0.65, fontSize: 12.5, color: "DCE2EA", italic: true, fontFace: "Calibri", lineSpacing: 16, valign: "middle" }
    );
  }

  // ============================================================ SLIDE 7: SIGNAL OPTIMIZATION
  {
    const slide = pres.addSlide();
    slide.background = { color: PAPER };
    slide.addText("SIGNAL TIMING ENGINE", { x: 0.6, y: 0.4, w: 7, h: 0.35, fontSize: 12, color: AMBER, bold: true, charSpacing: 2, fontFace: "Calibri" });
    slide.addText("Webster's Method (1958) \u2014 real traffic engineering, not a heuristic", {
      x: 0.6, y: 0.75, w: 11.8, h: 0.8, fontSize: 24, bold: true, color: INK, fontFace: "Cambria", lineSpacing: 28,
    });

    slide.addShape(pres.shapes.ROUNDED_RECTANGLE, {
      x: 0.6, y: 1.75, w: 5.7, h: 2.1, rectRadius: 0.08, fill: { color: NAVY }, line: { type: "none" },
    });
    slide.addText("C = (1.5L + 5) / (1 \u2212 Y)", { x: 0.95, y: 1.95, w: 5.0, h: 0.6, fontSize: 22, bold: true, color: AMBER, fontFace: "Cambria" });
    slide.addText(
      "Optimal cycle length. L = total lost time per cycle, Y = sum of critical flow ratios across phases. " +
      "Green time per phase allocated proportionally to relative demand.",
      { x: 0.95, y: 2.6, w: 5.05, h: 1.1, fontSize: 12, color: "C4CCD8", fontFace: "Calibri", lineSpacing: 16 }
    );

    slide.addShape(pres.shapes.ROUNDED_RECTANGLE, {
      x: 6.55, y: 1.75, w: 6.15, h: 2.1, rectRadius: 0.08, fill: { color: WHITE },
      shadow: { type: "outer", color: "1A2433", blur: 8, offset: 2, angle: 90, opacity: 0.07 }, line: { type: "none" },
    });
    iconCircle(slide, "warn", 6.9, 2.05, 0.6, "FCEFD9");
    slide.addText("The honest proxy", { x: 7.65, y: 2.1, w: 4.8, h: 0.45, fontSize: 14.5, bold: true, color: INK, fontFace: "Cambria" });
    slide.addText(
      "No loop-detector vehicle counts exist in this dataset. Per-approach demand is derived from " +
      "congestion risk score \u2014 a documented proxy, disclosed everywhere it's used. The formula itself is exact.",
      { x: 7.65, y: 2.62, w: 4.85, h: 1.15, fontSize: 11.5, color: MUTED, fontFace: "Calibri", lineSpacing: 15 }
    );

    // example: Silk Board
    slide.addText("EXAMPLE: SILK BOARD JUNCTION", { x: 0.6, y: 4.15, w: 6, h: 0.35, fontSize: 11, bold: true, color: AMBER, charSpacing: 1.5, fontFace: "Calibri" });
    const approaches = [
      ["North (Hosur Rd)", 68, 37.0], ["South (Hosur Rd)", 52, 30.2],
      ["East (ORR)", 74, 39.5], ["West (ORR)", 45, 27.3],
    ];
    let ax = 0.6;
    approaches.forEach(([name, risk, green]) => {
      slide.addShape(pres.shapes.ROUNDED_RECTANGLE, {
        x: ax, y: 4.55, w: 2.95, h: 1.95, rectRadius: 0.07, fill: { color: WHITE },
        shadow: { type: "outer", color: "1A2433", blur: 6, offset: 2, angle: 90, opacity: 0.06 }, line: { type: "none" },
      });
      slide.addText(name, { x: ax + 0.2, y: 4.72, w: 2.55, h: 0.5, fontSize: 12, bold: true, color: INK, fontFace: "Calibri" });
      slide.addText("Risk: " + risk, { x: ax + 0.2, y: 5.2, w: 2.55, h: 0.35, fontSize: 11, color: MUTED, fontFace: "Calibri" });
      slide.addText(green.toFixed(1) + "s", { x: ax + 0.2, y: 5.6, w: 2.55, h: 0.65, fontSize: 26, bold: true, color: NAVY, fontFace: "Cambria" });
      slide.addText("green time", { x: ax + 0.2, y: 6.2, w: 2.55, h: 0.3, fontSize: 10, color: MUTED, fontFace: "Calibri" });
      ax += 3.15;
    });
  }

  // ============================================================ SLIDE 8: SIMULATION RESULTS
  {
    const slide = pres.addSlide();
    slide.background = { color: PAPER };
    slide.addText("SIMULATION ENGINE", { x: 0.6, y: 0.4, w: 7, h: 0.35, fontSize: 12, color: AMBER, bold: true, charSpacing: 2, fontFace: "Calibri" });
    slide.addText("It knows when NOT to claim a win", {
      x: 0.6, y: 0.75, w: 11.8, h: 0.7, fontSize: 26, bold: true, color: INK, fontFace: "Cambria",
    });
    slide.addText(
      "Webster's delay formula, baseline (naive equal-split) vs. optimized plan, across multiple demand scenarios.",
      { x: 0.6, y: 1.4, w: 11.5, h: 0.45, fontSize: 13.5, color: MUTED, italic: true, fontFace: "Calibri" }
    );

    slide.addChart(pres.charts.BAR, [
      { name: "Avg delay reduction (%)", labels: ["Skewed\n(Silk Board)", "Heavily skewed\narterial", "Balanced\n4-way", "All approaches\nat severe load"], values: [11.4, 58.0, -16.2, -4.4] },
    ], {
      x: 0.6, y: 2.05, w: 7.1, h: 4.6, barDir: "col",
      chartColors: [AMBER],
      chartArea: { fill: { color: WHITE } },
      catAxisLabelColor: MUTED, valAxisLabelColor: MUTED,
      catAxisLabelFontSize: 10.5, valAxisLabelFontSize: 10.5,
      valGridLine: { color: "E2E8F0", size: 0.5 }, catGridLine: { style: "none" },
      showValue: true, dataLabelPosition: "outEnd", dataLabelColor: INK, dataLabelFontSize: 11,
      showLegend: false, showTitle: false,
    });

    slide.addShape(pres.shapes.ROUNDED_RECTANGLE, {
      x: 8.0, y: 2.05, w: 4.7, h: 4.6, rectRadius: 0.08, fill: { color: NAVY }, line: { type: "none" },
    });
    iconCircle(slide, "target", 8.35, 2.35, 0.65, NAVY_LIGHT);
    slide.addText("The finding that matters", { x: 8.35, y: 3.15, w: 4.0, h: 0.5, fontSize: 15, bold: true, color: AMBER, fontFace: "Cambria" });
    slide.addText(
      "When demand is skewed, optimization saves up to ~58% average delay per vehicle. " +
      "When demand is already balanced, our own simulator reports near-zero or negative " +
      "gains \u2014 and recommends keeping the current plan.\n\n" +
      "This is the textbook-correct behavior for Webster's method, and we built the system " +
      "to say so honestly instead of always claiming a win.",
      { x: 8.35, y: 3.75, w: 4.05, h: 2.7, fontSize: 12.5, color: "DCE2EA", fontFace: "Calibri", lineSpacing: 17 }
    );
  }

  // ============================================================ SLIDE 9: FULL SYSTEM / DASHBOARD
  {
    const slide = pres.addSlide();
    slide.background = { color: NAVY };
    slide.addText("THE PRODUCT", { x: 0.6, y: 0.45, w: 7, h: 0.35, fontSize: 12, color: AMBER, bold: true, charSpacing: 2, fontFace: "Calibri" });
    slide.addText("One dashboard, the full pipeline live", {
      x: 0.6, y: 0.82, w: 11.8, h: 0.8, fontSize: 28, bold: true, color: WHITE, fontFace: "Cambria",
    });

    const features = [
      ["map", "Risk Map", "Zone-level congestion risk, click-through incident detail"],
      ["chart", "Incident Feed", "Filterable, sortable live-scored incident table"],
      ["signal", "Signal Lab", "Interactive Webster's-method calculator, live in-browser"],
      ["brain", "Model Card", "Full transparency: metrics, weights, disclosed quirks"],
    ];
    let fx = 0.6;
    features.forEach(([icon, title, body]) => {
      slide.addShape(pres.shapes.ROUNDED_RECTANGLE, {
        x: fx, y: 2.0, w: 2.95, h: 3.6, rectRadius: 0.08, fill: { color: NAVY_LIGHT }, line: { type: "none" },
      });
      iconCircle(slide, icon, fx + 0.3, 2.35, 0.75, NAVY);
      slide.addText(title, { x: fx + 0.3, y: 3.3, w: 2.4, h: 0.5, fontSize: 15, bold: true, color: AMBER, fontFace: "Cambria" });
      slide.addText(body, { x: fx + 0.3, y: 3.85, w: 2.4, h: 1.6, fontSize: 11.5, color: "C4CCD8", fontFace: "Calibri", lineSpacing: 15 });
      fx += 3.18;
    });

    slide.addText(
      "Built with React + Recharts + FastAPI. JS signal-timing logic numerically cross-verified against the Python backend.",
      { x: 0.6, y: 6.85, w: 11.8, h: 0.4, fontSize: 11, color: "8694A8", italic: true, fontFace: "Calibri" }
    );
  }

  // ============================================================ SLIDE 10: CLOSING
  {
    const slide = pres.addSlide();
    slide.background = { color: PAPER };
    slide.addText("WHY THIS SUBMISSION", { x: 0.6, y: 0.5, w: 7, h: 0.35, fontSize: 12, color: AMBER, bold: true, charSpacing: 2, fontFace: "Calibri" });
    slide.addText("We built the system the data\nactually supports", {
      x: 0.6, y: 0.9, w: 11.8, h: 1.5, fontSize: 30, bold: true, color: INK, fontFace: "Cambria", lineSpacing: 36,
    });

    const points = [
      "Real ground-truth duration model, honestly evaluated (R\u00B2 = 0.52, 5-fold CV-verified)",
      "Found and fixed a real feature-leakage bug (veh_type) before it could inflate results",
      "Found and fixed a real simulation calibration bug that was masking the optimizer's benefit",
      "Congestion score and signal demand proxies are explicitly labeled as derived, never as measured",
      "Live, interactive Signal Lab \u2014 numerically verified to match the Python backend exactly",
      "Full pipeline, tests, docs, and an honest Model Card \u2014 not just a demo screenshot",
    ];
    let py = 2.55;
    points.forEach((p) => {
      slide.addShape(pres.shapes.OVAL, { x: 0.6, y: py + 0.04, w: 0.22, h: 0.22, fill: { color: AMBER }, line: { type: "none" } });
      slide.addText(p, { x: 1.0, y: py - 0.08, w: 11.3, h: 0.5, fontSize: 14, color: INK, fontFace: "Calibri", valign: "middle" });
      py += 0.62;
    });

    slide.addShape(pres.shapes.ROUNDED_RECTANGLE, {
      x: 0.6, y: 6.55, w: 12.1, h: 0.6, rectRadius: 0.06, fill: { color: NAVY }, line: { type: "none" },
    });
    slide.addText("github.com/your-team/blr-traffic-command  \u00B7  full docs in /docs", {
      x: 0.6, y: 6.55, w: 12.1, h: 0.6, fontSize: 12.5, color: AMBER, fontFace: "Calibri", align: "center", valign: "middle",
    });
  }

  await pres.writeFile({ fileName: "/home/claude/traffic-project/docs/pitch_deck/Traffic_Command_Pitch.pptx" });
  console.log("Deck written.");
}

main().catch(e => { console.error(e); process.exit(1); });
