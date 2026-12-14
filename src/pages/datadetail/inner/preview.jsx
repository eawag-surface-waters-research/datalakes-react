import React, { Component } from "react";
import Connect from "../img/connect.svg";
import "../css/datadetail.css";

const MAX_ROWS = 50;

// Parameter ids. Time is stored as Unix seconds and shown as ISO 8601 UTC, the
// same format as the CSV download. Binary Error Masks are hidden, as on the plot.
const TIME = 1;
const DEPTH = 2;
const ERROR_MASK = 27;

const splitAxis = (axis) => {
  const m = /^([a-zA-Z]+)(\d*)$/.exec(axis || "");
  return m ? [m[1], m[2] ? +m[2] : -1] : [String(axis), -1];
};

// Columns in reading order: time first, then the coordinate axes (depth,
// pressure ...), then the measured values. Which letter holds the coordinates
// depends on the dataset: x for time series, y for profiles, x and y for
// depth-time grids (anything with a z axis).
const sortColumns = (params) => {
  const letters = params.map((dp) => splitAxis(dp.axis)[0]);
  const coordinates = new Set(
    letters.includes("z")
      ? ["x", "y"]
      : params
          .filter((dp) => [TIME, DEPTH].includes(dp.parameters_id))
          .map((dp) => splitAxis(dp.axis)[0])
  );
  const letterRank = { x: 0, y: 1, z: 2 };
  const key = (dp) => {
    const [letter, num] = splitAxis(dp.axis);
    const group =
      dp.parameters_id === TIME ? 0 : coordinates.has(letter) ? 1 : 2;
    const rank = letter in letterRank ? letterRank[letter] : 3;
    return [group, rank, letter, num];
  };
  return params.slice().sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    for (let i = 0; i < ka.length; i++) {
      if (ka[i] < kb[i]) return -1;
      if (ka[i] > kb[i]) return 1;
    }
    return 0;
  });
};

const formatTime = (seconds) => {
  if (typeof seconds !== "number") return seconds;
  const date = new Date(seconds * 1000);
  if (isNaN(date.getTime())) return seconds;
  return date.toISOString().replace(".000Z", "Z");
};

// Spreadsheet-style column names: a ... z, aa, ab ...
const columnName = (n) => {
  let name = "";
  for (n += 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(97 + ((n - 1) % 26)) + name;
  }
  return name;
};

class Preview extends Component {
  tableHeader = (dp, getLabel) => {
    var detail = "";
    if (dp.detail !== null && dp.detail !== "none") {
      detail = `[${dp.detail}]`;
    }
    var unit = dp.parameters_id === TIME ? "UTC" : dp.unit;
    return `${getLabel("parameters", dp.parameters_id, "name")} ${detail} (${unit})`;
  };

  tableCell = (dp, l, data) => {
    var value = data[dp.axis] ? data[dp.axis][l] : undefined;
    if (value === null) return <td key={dp.axis}>null</td>;
    if (dp.parameters_id === TIME && typeof value === "number") {
      return (
        <td key={dp.axis} title={`Unix time: ${value}`}>
          {formatTime(value)}
        </td>
      );
    }
    return <td key={dp.axis}>{value}</td>;
  };

  render() {
    var { data, datasetparameters, getLabel } = this.props;
    var columns = sortColumns(
      datasetparameters.filter((dp) => dp.parameters_id !== ERROR_MASK)
    );
    var rows = [];
    var len = 0;
    if (data[0] !== false) {
      data = data[0];
      len = data.y ? data.y.length : data.x ? data.x.length : 0;
      for (let l = 0; l < Math.min(MAX_ROWS, len); l++) {
        const row = columns.map((dp) => this.tableCell(dp, l, data));
        rows.push(
          <tr key={"r" + l}>
            <th className="preview-index">{l + 2}</th>
            {row}
          </tr>
        );
      }
    }
    if (this.props.data[0] === false) {
      return (
        <div className="failed-download">
          <img src={Connect} alt="Disconnected" />
          Unable to download data from the Datalakes API. 
          <div><b>Please try refreshing the page or come back later.</b></div>
        </div>
      );
    } else {
      return (
        <div className="preview-table">
          <div className="preview-note">
            {len > MAX_ROWS
              ? `Showing the first ${MAX_ROWS} of ${len} rows.`
              : `Showing all ${len} rows.`}
          </div>
          <div className="preview-scroll">
            <table>
              <thead>
                <tr>
                  <th className="preview-index"></th>
                  {columns.map((dp, i) => (
                    <th key={dp.axis} className="preview-index">
                      {columnName(i)}
                    </th>
                  ))}
                </tr>
                <tr>
                  <th className="preview-index">1</th>
                  {columns.map((dp) => (
                    <th key={dp.axis} className="preview-param">
                      {this.tableHeader(dp, getLabel)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>{rows}</tbody>
            </table>
          </div>
        </div>
      );
    }
  }
}

export default Preview;
