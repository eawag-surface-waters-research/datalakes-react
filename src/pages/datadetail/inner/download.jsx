import React, { Component } from "react";
import SliderDouble from "../../../components/sliders/sliderdouble";
import Loading from "../../../components/loading/loading";
import FileExplorer from "../../../components/fileexplorer/fileexplorer";
import { bucket } from "../../../../src/config.json";
import axios from "axios";
import "../css/datadetail.css";

// Start on the range last chosen on the plot or map, clamped to the dataset;
// otherwise the whole dataset.
const initialRange = ({ min, max, lastRange }) => {
  if (Array.isArray(lastRange)) {
    const lower = Math.max(lastRange[0], min);
    const upper = Math.min(lastRange[1], max);
    if (lower < upper) return { lower, upper };
  }
  return { lower: min, upper: max };
};

class Download extends Component {
  state = {
    ...initialRange(this.props),
    loading: false,
  };

  onChangeTime = (values) => {
    const lower = values[0] / 1000;
    const upper = values[1] / 1000;
    if (
      Math.round(lower) !== Math.round(this.state.lower) ||
      Math.round(upper) !== Math.round(this.state.upper)
    ) {
      this.setState({ lower, upper });
    }
  };

  onChangeUpper = (value) => {
    var upper = value.getTime() / 1000;
    this.setState({ upper });
  };

  onChangeLower = (value) => {
    var lower = value.getTime() / 1000;
    this.setState({ lower });
  };

  fileIdSelect = (arr, filetype) => {
    var { files } = this.props;
    var out = [];
    if (filetype === "nc") {
      for (var i = 0; i < arr.length; i++) {
        out.push(files[arr[i]].filelineage);
      }
    } else {
      for (i = 0; i < arr.length; i++) {
        out.push(files[arr[i]].id);
      }
    }

    return out;
  };

  downloadFiles = (filetype, apiUrl, arr, title) => {
    if (arr.length === 0) {
      alert("No files are selected for download.");
      return;
    }
    this.setState({ loading: true }, () => {
      arr = this.fileIdSelect(arr, filetype);
      var { embargo } = this.props.dataset;
      var { upper } = this.state;
      var embargoDate =
        new Date().getTime() - embargo * 30.4167 * 24 * 60 * 60 * 1000;
      var datasetpassword = "";
      if (upper * 1000 > embargoDate) {
        datasetpassword = prompt(
          "Selection contains embargoed data. (after " +
            new Date(embargoDate) +
            ") Please enter the password to download data."
        );
        if (datasetpassword === null) {
          // prompt cancelled
          this.setState({ loading: false });
          return;
        }
      }
      var password = encodeURIComponent(datasetpassword);
      var url;
      if (filetype === "csv") {
        url = `${apiUrl}/download/csv?password=${password}`;
      } else {
        url = `${apiUrl}/download?password=${password}`;
      }
      var name =
        title.replace(/\s/g, "").toLowerCase() + "_datalakesdownload.zip";
      axios({
        method: "post",
        url: url,
        responseType: "blob",
        data: { ids: arr },
      })
        .then(({ data }) => {
          const downloadUrl = window.URL.createObjectURL(new Blob([data]));
          const link = document.createElement("a");
          link.href = downloadUrl;
          link.setAttribute("download", name);
          document.body.appendChild(link);
          link.click();
          link.remove();
          this.setState({ loading: false });
        })
        .catch((error) => {
          console.error(error);
          this.setState({ loading: false });
          if (error.response !== undefined && error.response.status === 403) {
            alert("Incorrect password provided");
          } else {
            alert(
              "Failed to download files, please select fewer files or access data directly from the git repository (a link can be found under the information tab)."
            );
          }
        });
    });
  };

  render() {
    const {
      getLabel,
      dataset,
      apiUrl,
      min,
      max,
      files,
      selectedFiles,
      datasetparameters,
      file_tree,
      prefix,
      repo,
    } = this.props;
    var { upper, lower, loading } = this.state;
    var csv =
      !/\d/.test(datasetparameters.map((dp) => dp.axis).join("")) ||
      !datasetparameters
        .map((dp) => dp.axis)
        .join("")
        .includes("z");
    var selectedArray = files.length === 1 ? [0] : [];
    if (files.length > 1) {
      selectedArray = selectedFiles(upper, lower, files, "download");
    }

    return (
      <div className="download">
        <div className="info-title">Licence</div>
        <a
          href={getLabel("licenses", dataset.licenses_id, "link")}
          title={getLabel("licenses", dataset.licenses_id, "description")}
        >
          {getLabel("licenses", dataset.licenses_id, "name")}
        </a>
        <div className="info-title">Citation</div>
        {dataset.citation}

        {dataset.embargo > 0 && (
          <div>
            <div className="info-title">Embargo Period</div>
            Data more recent than {dataset.embargo} months requires a password
            to download. <br />
            Please contact {getLabel("persons", dataset.persons_id, "email")} to
            request access to this data.
          </div>
        )}

        <div className="info-title">Download</div>
        <div>
          Select all files for a given time period.
          <div className="multipledownload">
            {files.length > 1 && (
              <div>
                {loading && (
                  <div className="download-loading">
                    Sending download request...
                    <Loading />
                  </div>
                )}
                <SliderDouble
                  onChange={this.onChangeTime}
                  onChangeLower={this.onChangeLower}
                  onChangeUpper={this.onChangeUpper}
                  min={min}
                  max={max}
                  lower={lower}
                  upper={upper}
                  files={files}
                />
                <div className="selected-download">
                  {selectedArray.length} of {files.length} files selected for
                  download.
                </div>
              </div>
            )}

            <div className="subheading">Select file type for download.</div>
            <button
              onClick={() =>
                this.downloadFiles("nc", apiUrl, selectedArray, dataset.title)
              }
              className="download-button"
              title="Download datasets in NetCDF format"
            >
              NetCDF
            </button>
            <button
              onClick={() =>
                this.downloadFiles("json", apiUrl, selectedArray, dataset.title)
              }
              className="download-button"
              title="Download datasets in JSON format"
            >
              JSON
            </button>
            {csv && (
              <button
                onClick={() =>
                  this.downloadFiles(
                    "csv",
                    apiUrl,
                    selectedArray,
                    dataset.title
                  )
                }
                className="download-button"
                title="Download datasets in CSV format"
              >
                CSV (Beta)
              </button>
            )}
          </div>
        </div>

        {file_tree.length > 0 && (
          <div>
            Explore all files in the repository.
            <table>
            <tbody>
              <tr>
                <th>Level 0</th>
                <td>Raw data</td>
              </tr>
              <tr>
                <th>Level 1</th>
                <td>Reformatted to NetCDF and quality assurance applied</td>
              </tr>
              <tr>
                <th>Level 2</th>
                <td>Resampled, interpolated, combined or further processed datasets</td>
              </tr>
            </tbody>
          </table>
            <div className="download-fileexplorer">
              <FileExplorer
                file_tree={file_tree}
                prefix={prefix}
                bucket={bucket.name}
                repo={repo}
              />
            </div>
          </div>
        )}

        <div className="info-title">Parse Data</div>
        <div className="parsedata">
          <p>
            Data is provided as a Zip file containing the files (in the format
            you have specified) for the selected time period.
          </p>
          <b>Reading from CSV</b>
          <p>
            Each column is named after its parameter and unit, for example
            "Secchi depth (m)". Times are ISO 8601 in UTC, for example
            2015-03-30T12:00:00Z. Values are comma separated with "." as the
            decimal point, and empty cells are missing values.
          </p>
          <b>Date and Time (JSON and NetCDF)</b>
          <p>
            Datetime is in Unix time format (
            <a
              href="https://www.unixtimestamp.com/"
              target="_blank"
              rel="noopener noreferrer"
            >
              details
            </a>
            ). Most languages have a function for parsing this format to a
            datetime object.
          </p>
          <table>
            <tbody>
              <tr>
                <th>Python</th>
                <td></td>
                <td>
                  from datetime import datetime <br /> dt =
                  datetime.utcfromtimestamp(unixdatetime)
                </td>
              </tr>
              <tr>
                <th>R</th>
                <td></td>
                <td>
                  library(anytime) <br /> dt {"<"}- anytime(unixdatetime)
                </td>
              </tr>
              <tr>
                <th>Javascript</th>
                <td></td>
                <td>var dt = new Date(unixdatetime * 1000)</td>
              </tr>
            </tbody>
          </table>
          <b>Reading from NetCDF</b>
          <p>
            There are a number of resources that give detailed information on
            how to read and interact with NetCDF files. Linked below are some
            suggested resources.
          </p>
          <table>
            <tbody>
              <tr>
                <th>Python</th>
                <td></td>
                <td>
                  <a
                    href="https://unidata.github.io/netcdf4-python/"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    https://unidata.github.io/netcdf4-python/
                  </a>
                </td>
              </tr>
              <tr>
                <th>R</th>
                <td></td>
                <td>
                  <a
                    href="https://cran.r-project.org/web/packages/ncdf4/ncdf4.pdf"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    https://cran.r-project.org/web/packages/ncdf4/ncdf4.pdf
                  </a>
                </td>
              </tr>
              <tr>
                <th>Javascript</th>
                <td></td>
                <td>
                  <a
                    href="https://github.com/cheminfo/netcdfjs"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    https://github.com/cheminfo/netcdfjs
                  </a>
                </td>
              </tr>
            </tbody>
          </table>
          <b>Reading from JSON</b>
          <p>
            Each JSON file contains "data", the values keyed by axis (x, y, y1
            ...), and "parameters", which gives the name, unit and NetCDF
            variable of each key. Times in "data" are Unix time (UTC) and null
            is a missing value. Significantly more metadata is available in the
            NetCDF file. Most languages have a native import function for JSON.
          </p>
          <table>
            <tbody>
              <tr>
                <th>Python</th>
                <td></td>
                <td>
                  import json <br /> d = json.load(open(filename)) <br />
                  d["parameters"]["y"]["name"], d["data"]["y"]
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    );
  }
}

export default Download;
