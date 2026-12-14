// Builds the CSV files offered in the graph download menu.
// Times are written as ISO 8601 in UTC, numbers keep full precision and
// missing values (null, undefined, NaN, invalid dates) are written as empty cells.

const isMissing = (v) =>
  v === null ||
  v === undefined ||
  (typeof v === "number" && isNaN(v)) ||
  (v instanceof Date && isNaN(v));

// Milliseconds are kept when they are not zero, so sub-second data stays distinct.
export const formatTime = (date) =>
  date.toISOString().replace(/\.000Z$/, "Z");

export const formatCell = (v) => {
  if (v instanceof Date) return isNaN(v) ? "" : formatTime(v);
  if (isMissing(v)) return "";
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const isTimeAxis = (values) => {
  if (!Array.isArray(values)) return false;
  const first = values.find((v) => !isMissing(v));
  return first instanceof Date;
};

const headerText = (label, unit, values, suffix) => {
  let header = label || "";
  if (isTimeAxis(values)) {
    header += " (UTC)";
  } else if (unit !== undefined && unit !== null && unit !== "") {
    header += ` (${unit})`;
  }
  if (suffix) header += ` - ${suffix}`;
  return header;
};

export const axisHeader = (label, unit, values, suffix) =>
  formatCell(headerText(label, unit, values, suffix));

const toLines = (rows) => rows.map((r) => r.join(",")).join("\n") + "\n";

// True when two axis arrays hold the same values in the same order.
// Dates are compared by time; missing values (null, undefined, NaN) match each other.
const sameValues = (a, b) => {
  if (a === b) return true;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    const u = a[i];
    const v = b[i];
    if (u instanceof Date && v instanceof Date) {
      if (u.getTime() !== v.getTime() && !(isNaN(u) && isNaN(v))) return false;
    } else if (!(isMissing(u) && isMissing(v)) && u !== v) {
      return false;
    }
  }
  return true;
};

// seriesLabels (optional, one per series): { axis: "x" | "y", label, unit, key }
// names the parameter plotted on that axis of that series, for graphs with
// several parameters, where xlabel/ylabel only describe the first one.
//
// With several series, if every series has identical values on the shared axis
// (time, or depth for profiles) that axis is written once, followed by one
// column per series. Otherwise each series keeps its own pair of columns.
//
// Points with no value apart from time are left out (e.g. masked points, whose
// partner is hidden too): with a shared axis, rows where every series is empty;
// otherwise, per series, points where every non-time coordinate is missing.
// Indices of the points in one series that have a value apart from time.
const keptPoints = (s) => {
  const valueAxes = ["x", "y"].filter((a) => !isTimeAxis(s[a]));
  // Two time axes: keep a point when either coordinate is set.
  const check = valueAxes.length > 0 ? valueAxes : ["x", "y"];
  const kept = [];
  const n = Math.max(s.x.length, s.y.length);
  for (let j = 0; j < n; j++) {
    if (check.some((a) => !isMissing(s[a][j]))) kept.push(j);
  }
  return kept;
};

export const lineGraphCSV = ({
  data,
  xlabel,
  xunits,
  ylabel,
  yunits,
  processing,
  seriesLabels,
}) => {
  const series = Array.isArray(data) ? data : [data];
  // The processing label goes on the value axis: y when x is time, otherwise x.
  const xTime = isTimeAxis(series[0].x);
  const xSuffix = processing && !xTime ? processing.label : undefined;
  const ySuffix = processing && xTime ? processing.label : undefined;

  const labelFor = (i, axis) => {
    const s = seriesLabels && seriesLabels[i];
    if (s && s.axis === axis) return { label: s.label, unit: s.unit };
    return axis === "x"
      ? { label: xlabel, unit: xunits }
      : { label: ylabel, unit: yunits };
  };

  const headers = { x: [], y: [] };
  series.forEach((s, i) => {
    const x = labelFor(i, "x");
    const y = labelFor(i, "y");
    headers.x.push(headerText(x.label, x.unit, s.x, xSuffix));
    headers.y.push(headerText(y.label, y.unit, s.y, ySuffix));
  });

  // Two plotted parameters can share a name and unit: add the axis key to tell them apart.
  if (seriesLabels) {
    ["x", "y"].forEach((axis) => {
      const counts = {};
      headers[axis].forEach((h) => (counts[h] = (counts[h] || 0) + 1));
      series.forEach((s, i) => {
        const sl = seriesLabels[i];
        if (!sl || !sl.key || sl.axis !== axis) return;
        if (counts[headers[axis][i]] > 1) headers[axis][i] += ` [${sl.key}]`;
      });
    });
  }

  // The shared axis is the one not labelled per series, or else the time axis.
  const labelledAxis = seriesLabels && seriesLabels[0] && seriesLabels[0].axis;
  let sharedAxis = null;
  if (labelledAxis) sharedAxis = labelledAxis === "x" ? "y" : "x";
  else if (xTime) sharedAxis = "x";
  else if (isTimeAxis(series[0].y)) sharedAxis = "y";
  const collapse =
    series.length > 1 &&
    sharedAxis !== null &&
    series.every((s) => sameValues(s[sharedAxis], series[0][sharedAxis]));

  let out;
  if (collapse) {
    const valueAxis = sharedAxis === "x" ? "y" : "x";
    const shared = series[0][sharedAxis];
    out = [[headers[sharedAxis][0]].concat(headers[valueAxis]).map(formatCell)];
    for (let j = 0; j < shared.length; j++) {
      const values = series.map((s) => s[valueAxis][j]);
      if (values.every(isMissing)) continue;
      out.push([formatCell(shared[j])].concat(values.map(formatCell)));
    }
  } else {
    const header = [];
    const points = series.map((s, i) => {
      header.push(headers.x[i], headers.y[i]);
      return keptPoints(s);
    });
    const rows = Math.max(0, ...points.map((p) => p.length));
    out = [header.map(formatCell)];
    for (let j = 0; j < rows; j++) {
      const row = [];
      points.forEach((p, i) => {
        const k = p[j];
        const s = series[i];
        row.push(formatCell(k === undefined ? null : s.x[k]));
        row.push(formatCell(k === undefined ? null : s.y[k]));
      });
      out.push(row);
    }
  }
  return toLines(out);
};

export const heatmapCSV = ({
  data,
  xlabel,
  ylabel,
  zlabel,
  xunits,
  yunits,
  zunits,
  processing,
}) => {
  const suffix = processing ? processing.label : undefined;
  const out = [
    ["", axisHeader(ylabel, yunits, data.y)],
    [axisHeader(xlabel, xunits, data.x), axisHeader(zlabel, zunits, [], suffix)],
    [""].concat(data.y.map(formatCell)),
  ];
  for (let i = 0; i < data.x.length; i++) {
    out.push(
      [formatCell(data.x[i])].concat(data.z.map((row) => formatCell(row[i])))
    );
  }
  return toLines(out);
};

const ordinal = (n) => {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return n + ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th");
};

// Mirrors the conditions under which plot.jsx applies decimation and averaging.
export const describeProcessing = ({
  average,
  averageType,
  decimate,
  timeaxis,
}) => {
  const labels = [];
  if (decimate > 1 && Number.isInteger(decimate)) {
    labels.push(`every ${ordinal(decimate)} value`);
  }
  if (average && average !== "None" && ["x", "y"].includes(timeaxis)) {
    labels.push(
      `${average.toLowerCase()} ${(averageType || "Mean").toLowerCase()}`
    );
  }
  if (labels.length === 0) return null;
  return {
    label: labels.join(", "),
    slug: labels.map((l) => l.replace(/\s+/g, "_")).join("_"),
  };
};

export const csvFilename = (title, processing) =>
  (title || "data").split(" ").join("_") +
  (processing ? "_" + processing.slug : "") +
  ".csv";

export const downloadText = (text, filename, mime = "text/csv;charset=utf-8") => {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
};
