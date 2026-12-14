import React, { Component } from "react";
import { apiUrl } from "../../../../src/config.json";
import { LightAsync as SyntaxHighlighter } from "react-syntax-highlighter";
import github from "react-syntax-highlighter/dist/esm/styles/hljs/github";
import js from "react-syntax-highlighter/dist/esm/languages/hljs/javascript";
import python from "react-syntax-highlighter/dist/esm/languages/hljs/python";
import r from "react-syntax-highlighter/dist/esm/languages/hljs/r";
import yaml from "react-syntax-highlighter/dist/esm/languages/hljs/yaml";
import {
  urlFromSsh,
  idProviderFromSsh,
  repoPathFromLocal,
  repoFileBase,
} from "../../../functions";
import "../css/datadetail.css";

SyntaxHighlighter.registerLanguage("javascript", js);
SyntaxHighlighter.registerLanguage("python", python);
SyntaxHighlighter.registerLanguage("r", r);
SyntaxHighlighter.registerLanguage("yaml", yaml);

const LANGUAGES = {
  py: "python",
  r: "r",
  js: "javascript",
  yml: "yaml",
  yaml: "yaml",
};

const HOSTS = {
  github: "GitHub",
  gitlab: "GitLab",
  eawag: "Eawag GitLab",
};

const fileName = (name) => name.split("/").pop();

const language = (name) => {
  var file = fileName(name).toLowerCase();
  var dot = file.lastIndexOf(".");
  return (dot > 0 && LANGUAGES[file.slice(dot + 1)]) || "text";
};

// Files that describe the software environment, with the command to install it
const installCommand = (name) => {
  var path = repoPathFromLocal(name);
  switch (fileName(name).toLowerCase()) {
    case "requirements.txt":
      return `pip install -r ${path}`;
    case "environment.yml":
    case "environment.yaml":
      return `conda env create -f ${path}`;
    default:
      return false;
  }
};

// accompanyingdata is stored as a postgres array literal: {"a","b"}
const parseFileList = (value) => {
  if (Array.isArray(value)) return value;
  if (!value) return [];
  return value
    .replace(/[{}'"]/g, "")
    .split(",")
    .map((f) => f.trim())
    .filter((f) => f !== "");
};

const copyText = (text) => {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text);
  }
  return Promise.reject(new Error("Clipboard not available"));
};

class CopyButton extends Component {
  state = { copied: false };

  copy = () => {
    copyText(this.props.text)
      .then(() => {
        this.setState({ copied: true });
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.setState({ copied: false }), 2000);
      })
      .catch((e) => console.error(e));
  };

  componentWillUnmount() {
    clearTimeout(this.timer);
  }

  render() {
    return (
      <button type="button" className="copy-button" onClick={this.copy}>
        {this.state.copied ? "Copied" : "Copy"}
      </button>
    );
  }
}

const Command = ({ command }) => (
  <div className="reproduce-command">
    <code>{command}</code>
    <CopyButton text={command} />
  </div>
);

const Step = ({ number, title, children }) => (
  <section className="reproduce-step">
    <div className="reproduce-number">{number}</div>
    <div className="reproduce-body">
      <h3>{title}</h3>
      {children}
    </div>
  </section>
);

class Pipeline extends Component {
  state = {
    selected: 0,
  };

  render() {
    const { dataset, scripts } = this.props;
    const files = (scripts || []).filter(
      (s) => !s.name.toLowerCase().endsWith(".md")
    );
    const selected = Math.min(this.state.selected, files.length - 1);
    const file = files[selected];

    const repoUrl = dataset.ssh ? urlFromSsh(dataset.ssh) : undefined;
    const host = HOSTS[idProviderFromSsh(dataset.ssh || "")] || "the git host";
    const base = repoFileBase(dataset.datasourcelink);
    const packageFiles = parseFileList(dataset.accompanyingdata);
    // Environment files come from the attached file list, as the scripts
    // endpoint only serves code and markdown
    const dependencies = packageFiles.filter((f) => installCommand(f));
    const downloadlink = apiUrl + "/pipeline/files/" + dataset.id;

    return (
      <div className="reproduce">
        <Step number={1} title="Get the code">
          {repoUrl && (
            <React.Fragment>
              <p>
                The processing code for this dataset is kept in a repository
                on {host}. Clone it to work with the full history and raw data.
              </p>
              <Command command={`git clone ${repoUrl}.git`} />
              <a
                className="reproduce-link"
                href={repoUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open the repository on {host}
              </a>
              <p className="reproduce-note">
                Private repositories need access from the dataset owner: see
                the contact on the Information tab.
              </p>
            </React.Fragment>
          )}
          {packageFiles.length > 0 && (
            <div className="reproduce-package">
              <p>
                {repoUrl ? "Or download" : "Download"} the{" "}
                {packageFiles.length === 1
                  ? "file"
                  : `${packageFiles.length} files`}{" "}
                attached to this dataset as a zip: example data, scripts and
                environment files.
              </p>
              <details>
                <summary>Files in the download</summary>
                <ul>
                  {packageFiles.map((f) => (
                    <li key={f}>{repoPathFromLocal(f)}</li>
                  ))}
                </ul>
              </details>
              <a href={downloadlink} target="_blank" rel="noopener noreferrer">
                <button type="button">Download files</button>
              </a>
            </div>
          )}
          {!repoUrl && packageFiles.length === 0 && (
            <p>No repository or files are linked to this dataset.</p>
          )}
        </Step>

        <Step number={2} title="Install the dependencies">
          {dependencies.length > 0 ? (
            <React.Fragment>
              <p>From the repository folder, run:</p>
              {dependencies.map((d) => (
                <Command key={d} command={installCommand(d)} />
              ))}
            </React.Fragment>
          ) : (
            <p>
              No environment file (such as requirements.txt) is attached to
              this dataset. Check the repository README for setup instructions.
            </p>
          )}
        </Step>

        <Step number={3} title="Run the processing scripts">
          {file ? (
            <div className="reproduce-files">
              <div className="reproduce-tabs" role="tablist">
                {files.map((f, k) => (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={k === selected}
                    className={
                      k === selected ? "reproduce-tab active" : "reproduce-tab"
                    }
                    key={f.name}
                    title={repoPathFromLocal(f.name)}
                    onClick={() => this.setState({ selected: k })}
                  >
                    {fileName(f.name)}
                  </button>
                ))}
              </div>
              <div className="reproduce-filebar">
                <span className="reproduce-path">
                  {repoPathFromLocal(file.name)}
                </span>
                <span className="reproduce-actions">
                  {base && (
                    <a
                      href={base.blob + repoPathFromLocal(file.name)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      View on {host}
                    </a>
                  )}
                  <CopyButton text={file.data} />
                </span>
              </div>
              <div className="reproduce-code">
                <SyntaxHighlighter
                  language={language(file.name)}
                  style={github}
                  showLineNumbers={true}
                  customStyle={{ margin: 0, padding: "12px 16px" }}
                >
                  {file.data}
                </SyntaxHighlighter>
              </div>
            </div>
          ) : (
            <p>No processing scripts are attached to this dataset.</p>
          )}
        </Step>
      </div>
    );
  }
}

export default Pipeline;
