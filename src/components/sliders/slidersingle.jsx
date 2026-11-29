import React, { Component } from "react";
import DateTimePicker from "react-datetime-picker";
import "./slider.css";
import SliderSelect from "../SliderSelect/SliderSelect";

class SliderSingle extends Component {
  formatDate = (raw) => {
    return new Date(raw * 1000);
  };

  // time typed in the picker but not yet applied
  state = { draft: null };

  commitDelay = 1000;

  componentWillUnmount() {
    clearTimeout(this.commitTimer);
  }

  onSelectTime = (d) => {
    // jump to the profile nearest to d
    clearTimeout(this.commitTimer);
    if (!(d instanceof Date) || isNaN(d)) {
      this.setState({ draft: null });
      return;
    }
    var { files, file, onChange } = this.props;
    var t = d.getTime();
    var nearest = 0;
    for (var i = 1; i < files.length; i++) {
      if (
        Math.abs(files[i].ave.getTime() - t) <
        Math.abs(files[nearest].ave.getTime() - t)
      )
        nearest = i;
    }
    // Clearing the draft re-renders, so the picker and slider handle snap back
    // to the plotted profile even when the parent doesn't change (nearest
    // profile already plotted).
    this.setState({ draft: null });
    if (!file.map((f) => parseInt(f)).includes(nearest)) onChange(d);
  };

  onPickerChange = (d) => {
    // the picker fires on every keystroke, so wait for the user to finish
    clearTimeout(this.commitTimer);
    if (!(d instanceof Date) || isNaN(d)) return;
    this.setState({ draft: d });
    this.commitTimer = setTimeout(() => this.commitDraft(), this.commitDelay);
  };

  commitDraft = () => {
    if (this.state.draft) this.onSelectTime(this.state.draft);
  };

  onPickerBlur = (e) => {
    // ignore focus moving between the picker's own fields
    if (e.currentTarget.contains(e.relatedTarget)) return;
    this.commitDraft();
  };

  onPickerKeyDown = (e) => {
    if (e.key === "Enter") this.commitDraft();
  };

  render() {
    var { value, type, min, max, file, files, onChangeFileInt } =
      this.props;
    var { language } = this.props;
    var valueStr;
    if (type === "time") {
      valueStr =
        new Date(value).toDateString() +
        " " +
        new Date(value).toLocaleTimeString();
      min = this.formatDate(min);
      max = this.formatDate(max);
    } else if (type === "depth") {
      valueStr = value.toString();
    }
    var currentfile = file[file.length - 1];
    const availability = files.map((f) => [
      new Date(f.mindatetime),
      new Date(f.maxdatetime),
    ]);
    return (
      <div
        className="datetime-selector"
        title="Hint: use arrow keys to move between timesteps"
      >
        <div>
          <div
            className="slider-arrow"
            onClick={() =>
              onChangeFileInt(
                Math.min(files.length - 1, parseInt(currentfile) + 1)
              )
            }
          >
            &#60;
          </div>
          <div
            className="single-value"
            onBlur={this.onPickerBlur}
            onKeyDown={this.onPickerKeyDown}
          >
            {/* the picker throws on an invalid date, e.g. no current profile */}
            {type === "time" && value && !isNaN(new Date(value)) ? (
              <DateTimePicker
                onChange={this.onPickerChange}
                value={this.state.draft || new Date(value)}
                minDate={min}
                maxDate={max}
                clearIcon={null}
                calendarIcon={null}
                disableClock={true}
                format={"dd.MM.y HH:mm:ss"}
                locale={language}
              />
            ) : (
              valueStr
            )}
          </div>
          <div
            className="slider-arrow"
            onClick={() =>
              onChangeFileInt(Math.max(0, parseInt(currentfile) - 1))
            }
          >
            &#62;
          </div>
        </div>
        <SliderSelect
          type="single"
          min={min}
          max={max}
          value={value}
          data={availability}
          onChangeValue={this.onSelectTime}
        />
      </div>
    );
  }
}

export default SliderSingle;
