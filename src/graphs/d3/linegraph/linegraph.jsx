import React, { Component } from "react";
import { connect } from 'react-redux';
import * as d3 from "d3";
import isEqual from "lodash/isEqual";
import GraphHeader from "../graphheader/graphheader";
import plotlinegraph from "./plotlinegraph";
import {
  lineGraphCSV,
  csvFilename,
  downloadText,
} from "../export/csvexport";
import "./linegraph.css";

class D3LineGraph extends Component {
  state = {
    graphid: Math.round(Math.random() * 100000),
    download: false,
    fullscreen: false,
    fontSize: this.props.fontSize ? this.props.fontSize : 12,
  };

  editFontSize = (fontSize) => {
    this.setState({ fontSize });
  };

  toggleDownload = () => {
    this.setState({ download: !this.state.download });
  };

  toggleFullscreen = () => {
    this.setState({ fullscreen: !this.state.fullscreen }, () => {
      window.dispatchEvent(new Event("resize"));
    });
  };

  getDomain = (domain) => {
    var minarr = domain.map((d) => d[0]);
    var maxarr = domain.map((d) => d[1]);
    var min = d3.extent(minarr)[0];
    var max = d3.extent(maxarr)[1];
    return [min, max];
  };

  formatDate = (raw) => {
    return new Date(raw * 1000);
  };

  removeErrorWarning = (x) => {
    return;
  };

  downloadCSV = () => {
    try {
      var {
        data,
        xlabel,
        xunits,
        ylabel,
        yunits,
        title,
        processing,
        seriesLabels,
      } = this.props;
      var csv = lineGraphCSV({
        data,
        xlabel,
        xunits,
        ylabel,
        yunits,
        processing,
        seriesLabels,
      });
      downloadText(csv, csvFilename(title, processing));
      this.setState({ download: false });
    } catch (e) {
      console.error(e);
      alert("Failed to convert data to .csv, please download in .json format.");
    }
  };

  downloadJSON = () => {
    var { data, xlabel, xunits, ylabel, yunits, title } = this.props;
    var arr = { ...{ xlabel, xunits, ylabel, yunits, title }, ...data };
    var name = title.split(" ").join("_") + ".json";
    var encodedUri =
      "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(arr));
    var link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", name);
    document.body.appendChild(link);
    link.click();
    this.setState({ download: false });
  };

  removeCommaFromLabels = (gX) => {
    var labels = gX._groups[0][0].children;
    for (var i = 0; i < labels.length; i++) {
      if (labels[i].children.length > 1) {
        labels[i].children[1].innerHTML = labels[
          i
        ].children[1].innerHTML.replace(",", "");
      }
    }
  };

  setLanguage = (name) => {
    var lang = {
      de: {
        decimal: ",",
        thousands: ".",
        grouping: [3],
        currency: ["€", ""],
        dateTime: "%a %b %e %X %Y",
        date: "%d.%m.%Y",
        time: "%H:%M:%S",
        periods: ["AM", "PM"],
        days: [
          "Sonntag",
          "Montag",
          "Dienstag",
          "Mittwoch",
          "Donnerstag",
          "Freitag",
          "Samstag",
        ],
        shortDays: ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"],
        months: [
          "Januar",
          "Februar",
          "März",
          "April",
          "Mai",
          "Juni",
          "Juli",
          "August",
          "September",
          "Oktober",
          "November",
          "Dezember",
        ],
        shortMonths: [
          "Jan",
          "Feb",
          "Mär",
          "Apr",
          "Mai",
          "Jun",
          "Jul",
          "Aug",
          "Sep",
          "Okt",
          "Nov",
          "Dez",
        ],
      },
    };
    if (name in lang) {
      d3.timeFormatDefaultLocale(lang[name]);
    }
  };

  selectData = (region) => {
    // Store data selection
    // console.debug("selection", region);
    this.props.setSelection(region);
  };

  plot = async () => {
    var {
      data,
      xlabel,
      xunits,
      ylabel,
      yunits,
      x2label,
      x2units,
      y2label,
      y2units,
      xmax,
      xmin,
      ymax,
      ymin,
      xscale,
      yscale,
      bcolor,
      lcolor,
      lweight,
      title,
      legend,
      confidence,
      simple,
      yReverse,
      xReverse,
      y2Reverse,
      x2Reverse,
      plotdots,
      box,
      grid,
      language,
      curve,
      maintenance,
      events,
    } = this.props;
    var { graphid, fontSize } = this.state;

    for (var i = 0; i < data.length; i++) {
      data[i]["lineColor"] = lcolor[i] ? lcolor[i] : "black";
      data[i]["lineWeight"] = lweight[i] ? lweight[i] : 1;
      data[i]["time"] = legend && legend[i] && legend[i].value instanceof Date ? legend[i].value : "";
      data[i]["name"] = legend && legend[i] ? legend[i].text : "";
      data[i]["xaxis"] = legend && legend[i] ? legend[i].xaxis : "x";
      data[i]["yaxis"] = legend && legend[i] ? legend[i].yaxis : "y";
      data[i]["upper"] =
        confidence && confidence[i] ? confidence[i].CI_upper : "";
      data[i]["lower"] =
        confidence && confidence[i] ? confidence[i].CI_lower : "";
      data[i]["confidenceAxis"] = confidence && confidence[i] ? "y" : "";
      data[i]["confidenceAxis"] = confidence && confidence[i] ? "y" : "";
    }
    var options = {
      language,
      backgroundColor: bcolor,
      xLog: xscale === "Log",
      yLog: yscale === "Log",
      border: box,
      grid,
      xLabel: xlabel,
      yLabel: ylabel,
      xUnit: xunits,
      yUnit: yunits,
      x2Label: x2label,
      y2Label: y2label,
      x2Unit: x2units,
      y2Unit: y2units,
      title: title,
      zoom: !simple,
      yReverse,
      xReverse,
      y2Reverse,
      x2Reverse,
      fontSize,
      scatter: plotdots,
      tooltip: !simple,
      select: this.selectData,
      setDownloadGraphDiv: "png" + graphid,
      maintenance,
      events,
    };
    if (xmax) options["xMax"] = xmax;
    if (xmin) options["xMin"] = xmin;
    if (ymax) options["yMax"] = ymax;
    if (ymin) options["yMin"] = ymin;
    if (curve) options["curve"] = curve;
    plotlinegraph("vis" + graphid, data, options);
  };

  componentDidMount() {
    var { graphid } = this.state;
    this.plot();
    window.addEventListener("resize", this.plot, false);
    document
      .getElementById("vis" + graphid)
      .addEventListener("resize", this.plot, false);
  }

  componentWillUnmount() {
    var { graphid } = this.state;
    window.removeEventListener("resize", this.plot, false);
    document
      .getElementById("vis" + graphid)
      .removeEventListener("resize", this.plot, false);
  }

  componentDidUpdate(prevProps, prevState) {
    if (!isEqual(prevProps, this.props)) {
      this.plot();
    }
    if (prevState.fontSize !== this.state.fontSize) {
      this.plot();
    }
  }

  render() {
    var { graphid, download, fullscreen, fontSize } = this.state;
    var { title, simple } = this.props;
    return simple ? (
      <div className="linegraph-graph" id={"vis" + graphid} />
    ) : (
      <div className={fullscreen ? "vis-main full" : "vis-main"}>
        <div className="linegraph-main" id="lm">
          {this.props.header !== false && (
            <div className="linegraph-header">
              <GraphHeader
                id={graphid}
                title={title}
                download={download}
                fullscreen={fullscreen}
                fontSize={fontSize}
                toggleDownload={this.toggleDownload}
                toggleFullscreen={this.toggleFullscreen}
                editFontSize={this.editFontSize}
                downloadJSON={this.downloadJSON}
                downloadCSV={this.downloadCSV}
              />
            </div>
          )}
          <div
            className={
              this.props.header !== false
                ? "linegraph-graph"
                : "linegraph-graph full"
            }
            id={"vis" + graphid}
          />
        </div>
      </div>
    );
  }
}

const mapDispatchToProps = (dispatch) => ({
  setSelection: (data) => dispatch({ type: 'SET_SELECTION', payload: data })
});

export default connect(null, mapDispatchToProps)(D3LineGraph);