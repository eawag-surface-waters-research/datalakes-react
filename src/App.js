import React, { Component } from "react";
import { BrowserRouter, Route, Switch } from "react-router-dom";
import asyncComponent from "./components/asynccomponent/asynccomponent";
import ErrorBoundary from "./errorboundary/errorboundary";
import Header from "./format/header/header";
import Footer from "./format/footer/footer";
import Home from "./pages/home/home";
import NotFound from "./pages/notfound/notfound";
import DataPortal from "./pages/dataportal/dataportal";
import AddDataset from "./pages/adddataset/adddataset";
import Monitor from "./pages/monitor/monitor";
import User from "./pages/user/user";
import GitlabUser from "./pages/user/gitlab";
import EawagUser from "./pages/user/eawag";
import GithubUser from "./pages/user/github";
import MapViewer from "./pages/mapviewer/mapviewer";
import "./index.css";

const AsyncDataDetail = asyncComponent(() =>
  import("./pages/datadetail/datadetail")
);
const AsyncAPI = asyncComponent(() => import("./pages/api/api"));

// The lake morphology page has moved to its own site, which uses the same lake
// ids. Old links named the lake in the query string (/lakemorphology?geneva_1).
class BathymetryRedirect extends Component {
  url = () => {
    var id = this.props.location.search.match(/_(\d+)/);
    return "https://bathymetry.info/" + (id ? "lake/" + id[1] : "");
  };

  componentDidMount() {
    window.location.replace(this.url());
  }

  render() {
    return (
      <p>
        Lake morphology has moved to <a href={this.url()}>bathymetry.info</a>.
      </p>
    );
  }
}

class App extends Component {
  render() {
    var iframe = window.location.href.includes("?iframe");
    return (
      <BrowserRouter>
        {!iframe && <Header />}
        <main>
          <Switch>
            <Route
              path="/map"
              exact
              render={(props) => (
                <ErrorBoundary {...props}>
                  <MapViewer {...props} />
                </ErrorBoundary>
              )}
            />

            <Route
              path="/data"
              render={(props) => (
                <ErrorBoundary {...props}>
                  <DataPortal {...props} />
                </ErrorBoundary>
              )}
            />

            <Route
              path="/datadetail"
              render={(props) => (
                <ErrorBoundary {...props}>
                  <AsyncDataDetail {...props} />
                </ErrorBoundary>
              )}
            />

            <Route
              path="/lakemorphology"
              render={(props) => (
                <ErrorBoundary {...props}>
                  <BathymetryRedirect {...props} />
                </ErrorBoundary>
              )}
            />

            <Route
              path="/API"
              render={(props) => (
                <ErrorBoundary {...props}>
                  <AsyncAPI {...props} />
                </ErrorBoundary>
              )}
            />

            <Route
              path="/adddataset"
              render={(props) => (
                <ErrorBoundary {...props}>
                  <AddDataset {...props} />
                </ErrorBoundary>
              )}
            />

            <Route
              path="/monitor"
              render={(props) => (
                <ErrorBoundary {...props}>
                  <Monitor {...props} />
                </ErrorBoundary>
              )}
            />

            <Route
              path="/user"
              render={(props) => (
                <ErrorBoundary {...props}>
                  <User {...props} />
                </ErrorBoundary>
              )}
            />

            <Route
              path="/gitlab"
              render={(props) => (
                <ErrorBoundary {...props}>
                  <GitlabUser {...props} />
                </ErrorBoundary>
              )}
            />

            <Route
              path="/eawag"
              render={(props) => (
                <ErrorBoundary {...props}>
                  <EawagUser {...props} />
                </ErrorBoundary>
              )}
            />

            <Route
              path="/github"
              render={(props) => (
                <ErrorBoundary {...props}>
                  <GithubUser {...props} />
                </ErrorBoundary>
              )}
            />

            <Route
              path="/"
              render={(props) => (
                <ErrorBoundary {...props}>
                  <Home {...props} />
                </ErrorBoundary>
              )}
              exact
            />

            <Route
              path="/"
              render={(props) => (
                <ErrorBoundary {...props}>
                  <NotFound {...props} />
                </ErrorBoundary>
              )}
            />
          </Switch>
        </main>
        {!iframe && <Footer />}
      </BrowserRouter>
    );
  }
}

export default App;
