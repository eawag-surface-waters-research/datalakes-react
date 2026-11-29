import React, { Component } from "react";
import { connect } from "react-redux";
import DateTimePicker from "react-datetime-picker";
import Select from "react-select";
import axios from "axios";
import { apiUrl } from "../../config.json";
import "./reportissue.css";
import { formatNumber } from "../../graphs/d3/linegraph/functions";
import {
  idProviderFromSsh,
  groupMaintenance,
  formatLocalTime,
  parseDepths,
} from "../../functions";
import { GitService } from "../../git";
import Loading from "../../components/loading/loading";
import { describeError } from "./errors";

const RESERVED_PARAMETER_IDS = [1, 2, 18, 27, 28, 29, 30];

class ReportIssue extends Component {
  state = {
    modal: false,
    message: "",
    email: "",
    start: new Date(),
    end: new Date(),
    parameters: null,
    title: "",
    description: "",
    reporter: "",
    maintainer: false,
    sensordepths: "",
    submitted: false,
    error: null,
    data: [],
    edited_ids: [],
    edited_issue: null,
    // issue id -> "checking" | "ok" | "missing" (absent = not checked)
    issue_status: {},
    git_service: new GitService(this.props.ssh),
    loading: false,
  };

  formRef = React.createRef();
  tableWrapRef = React.createRef();

  scrollToForm = () => {
    if (this.formRef.current)
      this.formRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  defaultTime = () => {
    // latest time in the current plot, otherwise now
    var maxTime = this.props.getMaxTime ? this.props.getMaxTime() : undefined;
    return maxTime ? new Date(maxTime) : new Date();
  };

  getUser = () => {
    // get user for this dataset
    return this.state.git_service.getGitUser();
  };

  isMaintainer = async () => {
    // authz check
    return await this.state.git_service.isGitProjectMaintainer();
  };

  openModal = async () => {
    // init maintenance form with selected data
    var { selectedData } = this.props;
    var { start, end, parameters, sensordepths, reporter, email, data } = this.state;
    start = this.defaultTime();
    end = this.defaultTime();
    parameters = [];
    sensordepths = "";

    // authz check
    var user = this.getUser();
    reporter = user?.name || "";
    email = user?.email || "";
    var maintainer = false;
    if (user) {
      maintainer = await this.isMaintainer();
    }

    if (user && maintainer) {
      const allIssuesIds = (data || []).map((d) => d.issue).filter((id) => id);
      // runs in the background, rows update as each issue is checked
      this.checkGitIssuesExist(allIssuesIds);
    }

    if (selectedData?.bbox && selectedData.bbox.length > 0) {
      // brush corners are in screen order, so sort them
      const bboxRange = (dim) => {
        const a = selectedData.bbox[0][dim];
        const b = selectedData.bbox[1][dim];
        return a <= b ? [a, b] : [b, a];
      };
      if (selectedData.xTime || selectedData.yTime) {
        [start, end] = bboxRange(selectedData.xTime ? 0 : 1).map(
          (t) => new Date(t)
        );
      } else if (selectedData.times && selectedData.times.length > 0) {
        // ensure Date objects
        selectedData.times = selectedData.times.map((t) =>
          t instanceof Date ? t : new Date(t)
        );
        // get min/max from selected times array
        start = new Date(Math.min(...selectedData.times));
        end = new Date(Math.max(...selectedData.times));
      }
      const depthDim =
        selectedData.yLabel === "Depth"
          ? 1
          : selectedData.xLabel === "Depth"
          ? 0
          : undefined;
      if (depthDim !== undefined) {
        const [d0, d1] = bboxRange(depthDim);
        sensordepths = `${formatNumber(d0)}-${formatNumber(d1)}`;
      }
    }
    if (selectedData?.yLabel) {
      // find parameter with same name
      var parameter = this.props.datasetparameters
        .filter((d) => !RESERVED_PARAMETER_IDS.includes(d.parameters_id))
        .find((d) => d.name === selectedData.yLabel);

      // if no parameter found, try with zLabel
      if (!parameter && selectedData.zLabel) {
        parameter = this.props.datasetparameters
          .filter((d) => !RESERVED_PARAMETER_IDS.includes(d.parameters_id))
          .find((d) => d.name === selectedData.zLabel);
      }

      // case the x axis is not time
      if (!parameter && selectedData.xLabel && !selectedData.xTime) {
        parameter = this.props.datasetparameters
          .filter((d) => !RESERVED_PARAMETER_IDS.includes(d.parameters_id))
          .find((d) => d.name === selectedData.xLabel);
      }

      // prefill form with found parameter
      if (parameter) parameters = [parameter];
    }

    // otherwise default to the parameters currently being viewed
    if (parameters.length === 0 && this.props.getPlotParameters) {
      parameters = this.props
        .getPlotParameters()
        .filter((d) => !RESERVED_PARAMETER_IDS.includes(d.parameters_id));
    }

    parameters = parameters.map((p) => ({
      value: p.id,
      label: p.name + (p.detail !== "none" ? ` (${p.detail})` : ""),
      id: p.parameters_id,
    }));

    this.setState({
      start,
      end,
      parameters,
      sensordepths,
      reporter,
      email,
      maintainer,
      modal: true,
      error: null,
      edited_ids: [],
      edited_issue: null,
      title: "",
      description: "",
    });
  };

  closeModal = (event) => {
    if (
      event.target.className === "report-modal" ||
      event.target.className === "close-modal"
    )
      this.setState({ modal: false });
  };

  updateState = (parameter, event) => {
    if (event == null) {
      this.setState({ [parameter]: null });
    } else if (!("target" in event)) this.setState({ [parameter]: event });
  };

  addAllParameters = () => {
    var parameters = this.props.datasetparameters
      .filter((d) => !RESERVED_PARAMETER_IDS.includes(d.parameters_id))
      .map((p) => {
        return {
          value: p.id,
          label: p.name + (p.detail !== "none" ? ` (${p.detail})` : ""),
          id: p.parameters_id,
        };
      });
    this.setState({ parameters });
  };

  updateInput = (parameter, event) => {
    this.setState({ [parameter]: event.target.value });
  };

  issueState = (issueId) => {
    // "checking" | "ok" | "missing", undefined when not checked
    return issueId ? this.state.issue_status[issueId] : undefined;
  };

  checkGitIssuesExist = async (issueIds, concurrency = 6) => {
    // check issues in parallel, newest first, updating each row as it resolves
    const run = {};
    this.checkRun = run;
    const known = this.state.issue_status;
    // issues already found to exist are not checked again
    const queue = [...new Set(issueIds.map(String))]
      .filter((id) => known[id] !== "ok")
      .sort((a, b) => Number(b) - Number(a));
    if (queue.length === 0) return;

    this.setState((prev) => {
      const issue_status = { ...prev.issue_status };
      queue.forEach((id) => (issue_status[id] = "checking"));
      return { issue_status };
    });

    const missing = [];
    const worker = async () => {
      while (queue.length > 0) {
        const id = queue.shift();
        let exists = false;
        try {
          exists = await this.state.git_service.checkGitIssueExist(id);
        } catch (e) {
          exists = false;
        }
        if (this.checkRun !== run) return; // modal reopened or unmounted
        if (!exists) missing.push(id);
        this.setState((prev) => ({
          issue_status: { ...prev.issue_status, [id]: exists ? "ok" : "missing" },
        }));
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(concurrency, queue.length) }, worker)
    );
    if (this.checkRun === run && missing.length > 0) {
      console.warn(
        `The following issues are missing or inaccessible: ${missing.join(", ")}`
      );
    }
  };

  errorMessage = (step, e, options = {}) => {
    return describeError(step, e, {
      provider: this.capitalizeFirstLetter(idProviderFromSsh(this.props.ssh)),
      person: this.props.person,
      ...options,
    });
  };

  actionFailed = (action, e) => {
    console.error(e);
    var step = e?.isAxiosError ? "save" : "git";
    this.setState({
      error: { scope: "table", ...this.errorMessage(step, e, { action }) },
    });
  };

  deleteMaintenance = async (ids, issueId) => {
    this.setState({ loading: true, error: null });
    try {
      await this.state.git_service.closeGitIssue(issueId);
      for (let i = 0; i < ids.length; i++) {
        await axios.delete(apiUrl + "/maintenance/" + ids[i]);
      }
      this.updateMaintenances();
    } catch (e) {
      this.actionFailed("delete", e);
    } finally {
      this.setState({ loading: false });
    }
  };

  editMaintenance = (ids, issueId) => {
    // find the first maintenance request in the list
    var { data } = this.state;
    var maintenances = data.filter((d) => ids.includes(d.id));
    if (!maintenances || maintenances.length === 0) {
      window.alert("No issue report found to edit.");
      return;
    }
    const event = this.makeEvent(maintenances);
    this.setState({
      ...event,
      title: "",
      error: null,
      edited_ids: ids,
      edited_issue: issueId || null,
    }, this.scrollToForm);
  };

  duplicateMaintenance = (ids) => {
    // find the first maintenance request in the list
    var { data } = this.state;
    var maintenances = data.filter((d) => ids.includes(d.id));
    if (!maintenances || maintenances.length === 0) {
      window.alert("No issue report found to edit.");
      return;
    }
    const event = this.makeEvent(maintenances);
    this.setState({
      ...event,
      title: "",
      error: null,
      edited_ids: [],
      edited_issue: null,
    }, this.scrollToForm);
  };

  makeEvent = (maintenances) => {
    const content = maintenances[0];
    var pids = maintenances.map((m) => m.datasetparameters_id);
    var parameters = this.props.datasetparameters
      .filter((d) => pids.includes(d.id))
      .map((p) => {
        return {
          value: p.id,
          label: p.name + (p.detail !== "none" ? ` (${p.detail})` : ""),
          id: p.parameters_id,
          parseparameter: p.parseparameter,
        };
      });

    return {
      start: new Date(content.starttime),
      end: new Date(content.endtime),
      parameters,
      description: content.description,
      reporter: content.reporter,
      sensordepths: content.depths || "",
    };
  };

  confirmMaintenance = async (ids, issueId) => {
    this.setState({ loading: true, error: null });
    try {
      if (!issueId) {
        // create issue if not exists
        // find the first maintenance request in the list
        var { data } = this.state;
        var content = data.find((d) => ids.includes(d.id));
        if (!content) {
          window.alert("No issue report found to confirm.");
          return;
        }
        const ttl = `[maintenance] ${content.description.slice(0, 50)}`;
        const message = `Please check the maintenance request at: ${
          window.location.href
        }\n\n\`\`\`json\n${JSON.stringify(content, null, 2)}\n\`\`\``;
        issueId = await this.state.git_service.createGitIssue(ttl, message);
        // update the content with the issue ID
        await axios.put(apiUrl + "/maintenance/" + content.id + "/issue", {
          issue: issueId,
        });
      }
      await this.state.git_service.applyGitIssueLabels(issueId, ["confirmed"]);
      for (let i = 0; i < ids.length; i++) {
        await axios.put(apiUrl + "/maintenance/" + ids[i] + "/state", {
          state: "confirmed",
        });
      }
      this.updateMaintenances();
    } catch (e) {
      this.actionFailed("confirm", e);
    } finally {
      this.setState({ loading: false });
    }
  };

  unconfirmMaintenance = async (ids, issueId) => {
    this.setState({ loading: true, error: null });
    try {
      await this.state.git_service.applyGitIssueLabels(issueId, []);
      for (let i = 0; i < ids.length; i++) {
        await axios.put(apiUrl + "/maintenance/" + ids[i] + "/state", {
          state: "reported",
        });
      }
      this.updateMaintenances();
    } catch (e) {
      this.actionFailed("un-confirm", e);
    } finally {
      this.setState({ loading: false });
    }
  };

  resolveMaintenance = async (ids, issueId) => {
    this.setState({ loading: true, error: null });
    try {
      var { data, git_service } = this.state;
      var maintenances = data.filter((d) => ids.includes(d.id));
      if (!maintenances || maintenances.length === 0) {
        window.alert("No issue report found to edit.");
        return;
      }
      const event = this.makeEvent(maintenances);
      const requestId = await git_service.makeEventsMergeRequest(
        issueId,
        event,
        (this.props.eventsfile || "").trim() || "notes/events.csv"
      );
      await git_service.applyGitIssueLabels(issueId, ["resolved"]);
      for (let i = 0; i < ids.length; i++) {
        await axios.put(apiUrl + "/maintenance/" + ids[i] + "/state", {
          state: "resolved",
          request: `${requestId}`,
        });
      }
      this.updateMaintenances();
    } catch (e) {
      this.actionFailed("resolve", e);
    } finally {
      this.setState({ loading: false });
    }
  };

  updateMaintenances = async (notify = true) => {
    var { data } = await axios.get(apiUrl + "/maintenance/" + this.props.id);
    this.setState({ data });
    // let the plot re-apply masks after a report changed
    if (notify && this.props.onMaintenanceChange)
      this.props.onMaintenanceChange(data);
  };

  submitMaintenance = async () => {
    this.setState({ loading: true, error: null });
    try {
      var {
        start,
        end,
        parameters,
        title,
        description,
        reporter,
        sensordepths,
        edited_ids,
        edited_issue,
      } = this.state;
      var { id } = this.props;

      if (!edited_issue && !title) {
        window.alert("Please enter an issue title.");
        return;
      }
      if (!description) {
        window.alert("Please enter an issue description.");
        return;
      }

      var user = this.getUser();

      if (parameters === null) {
        window.alert("You must select at least one parameter.");
        return;
      }
      if (!parseDepths(sensordepths)) {
        window.alert(
          "Sensor depths must be a list (1.6,4.5,18.0) or a range (1.6-18.0)."
        );
        return;
      }
      var p = parameters.map((p) => p.id);
      var dp = parameters.map((p) => p.value);
      var content = {
        id,
        start,
        end,
        parameters: p,
        description,
        reporter,
        sensordepths,
        datasetparameters: dp,
      };

      // track progress so the error message can say what failed
      var step = "git";
      var commenting =
        edited_issue && this.issueState(edited_issue) !== "missing";
      var createdIssue = null;
      try {
        const message = `${description}\n\n---\n\nPlease check the maintenance request at: ${
          window.location.href
        }\n\n\`\`\`json\n${JSON.stringify(content, null, 2)}\n\`\`\``;
        if (commenting) {
          // comment issue
          await this.state.git_service.commentGitIssue(edited_issue, message);
          content.issue = `${edited_issue}`;
        } else {
          // create issue
          const ttl = `[maintenance] ${title || description.slice(0, 50)}`;
          const labels = ["reported"];
          const issueId = await this.state.git_service.createGitIssue(
            ttl,
            message,
            labels
          );
          content.issue = `${issueId}`;
          createdIssue = issueId;
        }

        // create maintenance reports
        step = "save";
        await axios.post(apiUrl + "/maintenance", content);
        if (edited_ids && edited_ids.length > 0) {
          // delete obsolete maintenance reports
          step = "cleanup";
          for (let i = 0; i < edited_ids.length; i++) {
            await axios.delete(apiUrl + "/maintenance/" + edited_ids[i]);
          }
        }
        this.updateMaintenances();
        this.setState({
          start: this.defaultTime(),
          end: this.defaultTime(),
          parameters: null,
          description: "",
          reporter: user?.name || "",
          sensordepths: "",
          error: null,
        });
      } catch (e) {
        console.error(e);
        var issue = step === "git" ? commenting && edited_issue : createdIssue;
        this.setState({
          error: {
            scope: "form",
            ...this.errorMessage(step, e, { issue: issue || null }),
          },
        });
        // the new report was saved, so show it
        if (step === "cleanup") this.updateMaintenances();
      }
    } finally {
      this.setState({ loading: false });
    }
  };

  formatLabel = (label, unit) => {
    return label + (unit ? " (" + unit + ")" : "");
  };

  capitalizeFirstLetter = (str) => {
    if (!str) return "";
    return str.charAt(0).toUpperCase() + str.slice(1);
  };

  renderError = (scope) => {
    var { error } = this.state;
    if (error?.scope !== scope) return null;
    return (
      <div className="alert alert-danger report-error" role="alert">
        <b>{error.title}</b>
        <div>{error.hint}</div>
        {error.detail && (
          <div className="report-error-detail">{error.detail}</div>
        )}
      </div>
    );
  };

  componentDidMount = async () => {
    this.updateMaintenances(false);
  };

  componentWillUnmount() {
    // drop results of any issue check still running
    this.checkRun = null;
  }

  componentDidUpdate(prevProps, prevState) {
    // show the latest issues: scroll the table to the bottom when the modal
    // opens (not on later reloads, so the user keeps their place)
    var wrap = this.tableWrapRef.current;
    if (wrap && this.state.modal && !prevState.modal) {
      wrap.scrollTop = wrap.scrollHeight;
    }
  }

  render() {
    var {
      modal,
      start,
      end,
      parameters,
      title,
      description,
      reporter,
      maintainer,
      sensordepths,
      data,
      loading,
      issue_status,
    } = this.state;
    var checkingCount = Object.values(issue_status).filter(
      (s) => s === "checking"
    ).length;
    var { ssh, datasetparameters, person } = this.props;
    var show = false;
    try {
      var idProvider = this.capitalizeFirstLetter(idProviderFromSsh(ssh));
      var user = this.getUser();
      var maintenance = user?.name;

      var dp = datasetparameters
        .filter((d) => !RESERVED_PARAMETER_IDS.includes(d.parameters_id))
        .map((p) => {
          return {
            value: p.id,
            label: p.name + (p.detail !== "none" ? ` (${p.detail})` : ""),
            id: p.parameters_id,
          };
        });
      var sd =
        datasetparameters.filter(
          (dp) => dp.parameters_id === 2 && ["x", "y"].includes(dp.axis)
        ).length > 0;

      var dict = groupMaintenance(data);

      var rows = [];

      for (var key in dict) {
        const row = dict[key];
        let ids = row.id;
        // check if the user is the reporter or a maintainer
        const reporterOrMaintainer = row.reporter === user?.name || maintainer;
        const issueId = row.issue;
        const requestId = row.request;
        const status = this.issueState(issueId);
        const rowChecking = status === "checking";
        const issueExists = issueId ? status !== "missing" : false;
        const canEdit = reporterOrMaintainer && !rowChecking && (!issueExists || (row.state !== "confirmed" && row.state !== "resolved"));
        const canConfirm = maintainer && !rowChecking && row.state !== "confirmed" && row.state !== "resolved" && issueExists;
        const canUnConfirm = maintainer && !rowChecking && row.state === "confirmed" && issueExists;
        const canResolve = maintainer && !rowChecking && row.state === "confirmed" && issueExists;
        const canDuplicate = reporterOrMaintainer && !rowChecking;
        const canDelete = reporterOrMaintainer && !rowChecking;
        rows.push(
          <tr key={key}>
            <td>{formatLocalTime(row.start)}</td>
            <td>{formatLocalTime(row.end)}</td>
            <td>{row.parameters.join(", ")}</td>
            <td>{row.depths}</td>
            <td>{row.description}</td>
            <td>
              <span className={rowChecking ? "badge" : (issueExists ? "badge badge-info" : "badge badge-danger")}>{row.state}</span>
            </td>
            <td>
              {issueId ? (
                <a
                  href={this.state.git_service.makeGitIssueLink(issueId)}
                  target="_blank"
                  title="Issue"
                  rel="noopener noreferrer"
                  style={{ color: issueExists ? "inherit" : "red" }}
                >
                  #{issueId}
                </a>
              ) : (
                ""
              )}
              {requestId ? (
                <a
                  href={this.state.git_service.makeGitRequestLink(requestId)}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Merge request"
                  style={{ marginLeft: "5px" }}
                >
                  (#{requestId})
                </a>
              ) : (
                ""
              )}
            </td>
            <td>{row.reporter}</td>
            <td>
              {reporterOrMaintainer && rowChecking ? (
                <span>...</span>
              ) : null}
              {canEdit ? (
                <div
                  className="inline"
                  style={{
                    width: "20px",
                    cursor: "pointer",
                    color: loading ? "#ccc" : "inherit",
                  }}
                  title="Edit report"
                  onClick={() =>
                    loading ? null : this.editMaintenance(ids, issueId)
                  }
                >
                  &#9998;
                </div>
              ) : null}
              {canConfirm ? (
                <div
                  className="inline"
                  style={{
                    width: "20px",
                    cursor: "pointer",
                    color: loading ? "#ccc" : "inherit",
                  }}
                  title="Confirm report"
                  onClick={() =>
                    loading ? null : this.confirmMaintenance(ids, issueId)
                  }
                >
                  &#8631;
                </div>
              ) : null}
              {canUnConfirm ? (
                <div
                  className="inline"
                  style={{
                    width: "20px",
                    cursor: "pointer",
                    color: loading ? "#ccc" : "inherit",
                  }}
                  title="Revert confirm report"
                  onClick={() =>
                    loading ? null : this.unconfirmMaintenance(ids, issueId)
                  }
                >
                  &#8630;
                </div>
              ) : null}
              {canResolve ? (
                <div
                  className="inline"
                  style={{
                    width: "20px",
                    cursor: "pointer",
                    color: loading ? "#ccc" : "inherit",
                  }}
                  title="Resolve report"
                  onClick={() =>
                    loading ? null : this.resolveMaintenance(ids, issueId)
                  }
                >
                  &#10003;
                </div>
              ) : null}
              {canDuplicate ? (
                <div
                  className="inline"
                  style={{
                    width: "20px",
                    color: loading ? "#ccc" : "green",
                    cursor: "pointer",
                  }}
                  title="Duplicate report"
                  onClick={() =>
                    loading ? null : this.duplicateMaintenance(ids)
                  }
                >
                  &#10011;
                </div>
              ) : null}
              {canDelete ? (
                <div
                  className="inline"
                  style={{
                    width: "20px",
                    color: loading ? "#ccc" : "red",
                    cursor: "pointer",
                  }}
                  title="Delete report"
                  onClick={() =>
                    loading ? null : this.deleteMaintenance(ids, issueId)
                  }
                >
                  &#10005;
                </div>
              ) : null}
            </td>
          </tr>
        );
      }
      show = true;
    } catch (e) {
      console.error(e);
    }
    return (
      <div className="report-issue">
        {show && (
          <div className="report-button">
            <button
              className="click"
              onClick={this.openModal}
              title="Does something not look right with this dataset?"
            >
              Report Issue
            </button>
          </div>
        )}
        {modal && (
          <div className="report-modal" onClick={this.closeModal}>
            <div className="report-modal-box">
              <div className="close-modal" onClick={this.closeModal}>
                &#215;
              </div>
              <h2>Report Issue {loading && <Loading size="sm" inline />}</h2>
              {maintenance ? (
                <React.Fragment>
                  {!maintainer || (
                    <p className="alert alert-success">
                      You are a Developer or Maintainer of this dataset and have
                      access to advanced reporting features.
                    </p>
                  )}
                  {this.renderError("table")}
                  {rows.length > 0 && (
                    <>
                      <p>Current data issues ({rows.length}): {checkingCount > 0 && <span style={{color: "red"}}>[checking Git issues... {checkingCount} left]</span>}</p>
                      <div className="issues-table-wrap" ref={this.tableWrapRef}>
                      <table className="table table-striped">
                        <thead>
                          <tr>
                            <th>Start</th>
                            <th>End</th>
                            <th>Parameters</th>
                            <th>Depths</th>
                            <th>Description</th>
                            <th>State</th>
                            <th>Issue</th>
                            <th>Reporter</th>
                            <th style={{ width: "80px" }}>Actions</th>
                          </tr>
                        </thead>
                        <tbody>{rows}</tbody>
                      </table>
                      </div>
                      <div style={{color: "gray"}}>
                        Actions hint: &#9998; Edit | &#8631; Confirm | &#8630; Revert Confirm | 
                        &#10003; Resolve | &#10011; Duplicate | &#10005; Delete
                      </div>
                    </>
                  )}
                  <div ref={this.formRef}>
                  <p>
                    Please complete the form below to report a period of bad
                    or missing data (e.g. sensor fault, maintenance, outliers). 
                  </p>
                  <p>
                    <b>Time is in local time and will be converted to UTC for the events file.</b>
                  </p>
                  <table className="report">
                    <tbody>
                      <tr>
                        <th>Start time</th>
                        <td>
                          <DateTimePicker
                            onChange={(event) =>
                              this.updateState("start", event)
                            }
                            value={start}
                            clearIcon={null}
                            calendarIcon={null}
                            disableClock={true}
                            format={"dd.MM.y H:mm"}
                          />
                        </td>
                      </tr>
                      <tr>
                        <th>End time</th>
                        <td>
                          <DateTimePicker
                            onChange={(event) => this.updateState("end", event)}
                            value={end}
                            clearIcon={null}
                            calendarIcon={null}
                            disableClock={true}
                            format={"dd.MM.y H:mm"}
                          />
                        </td>
                      </tr>
                      <tr>
                        <th>Parameters</th>
                        <td>
                          <Select
                            options={dp}
                            value={parameters}
                            isMulti
                            className="multi-select"
                            classNamePrefix="reportparameter"
                            onChange={(event) =>
                              this.updateState("parameters", event)
                            }
                          />
                          <div
                            className="addbutton"
                            onClick={this.addAllParameters}
                          >
                            Add all
                          </div>
                        </td>
                      </tr>
                      <tr>
                        <th></th>
                        <td>
                          <p className="alert alert-info">
                            <svg
                              className="info-icon"
                              viewBox="0 0 16 16"
                              aria-hidden="true"
                            >
                              <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.5" />
                              <circle cx="8" cy="4.75" r="1" fill="currentColor" />
                              <rect x="7.25" y="6.75" width="1.5" height="5" rx="0.75" fill="currentColor" />
                            </svg>
                            Events reported on derived parameters are ignored
                            by the processing pipeline. Please report the issue
                            against the raw parameters it is calculated from.
                          </p>
                        </td>
                      </tr>
                      {sd && (
                        <tr>
                          <th>Sensor Depths</th>
                          <td>
                            <textarea
                              value={sensordepths}
                              placeholder="List: 1.6,4.5,18.0 or Range: 1.6-18.0"
                              onChange={(event) =>
                                this.updateInput("sensordepths", event)
                              }
                            />
                          </td>
                        </tr>
                      )}
                      <tr>
                        <th>Title</th>
                        <td>
                          <input
                            value={title}
                            type="text"
                            onChange={(event) =>
                              this.updateInput("title", event)
                            }
                            disabled={!!this.state.edited_issue}
                          />
                        </td>
                      </tr>
                      <tr>
                        <th>Description</th>
                        <td>
                          <textarea
                            value={description}
                            onChange={(event) =>
                              this.updateInput("description", event)
                            }
                          />
                        </td>
                      </tr>
                      <tr>
                        <th>Reporter</th>
                        <td>
                          <input
                            value={reporter}
                            type="text"
                            onChange={(event) =>
                              this.updateInput("reporter", event)
                            }
                          />
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <div className="modal-submit">
                    {this.renderError("form")}
                    <button
                      className="click"
                      onClick={loading ? null : this.submitMaintenance}
                    >
                      Submit Report
                    </button>
                  </div>
                  </div>
                </React.Fragment>
              ) : (
                <React.Fragment>
                  {user?.name || (
                    <p className="alert alert-warning">
                      Please login with your <b>{idProvider}</b> account for
                      advanced reporting features.
                    </p>
                  )}
                  <p>
                    Don't use <b>{idProvider}</b>? No worries, you can still
                    report issues directly to the dataset maintainer:
                  </p>
                  <div className="person-name">{person.name}</div>
                  <div className="person-email">
                    <a href={`mailto:${person.email}`}>{person.email}</a>
                  </div>
                  <p>
                    If possible, please include the following information:
                    <ul>
                      <li>Dataset ID (The number in the URL)</li>
                      <li>Parameters impacted (e.g. Temperature)</li>
                      <li>Time period concerned</li>
                    </ul>
                  </p>
                  <p>
                    Thanks for helping us ensure data on Datalakes is high
                    quality!
                  </p>
                </React.Fragment>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }
}

const mapStateToProps = (state) => ({
  selectedData: state.selection.selectedData,
});

export default connect(mapStateToProps)(ReportIssue);
