import { describe, expect, it, vi } from "vitest";
import {
  openActivityRow,
  openActivityRowFromKeyboard,
} from "./activity-row-activate";

function mouseEvent(target: unknown): MouseEvent {
  return { target } as unknown as MouseEvent;
}

function keyEvent(
  key: string,
  preventDefault: () => void = () => {},
): KeyboardEvent {
  return { key, preventDefault } as unknown as KeyboardEvent;
}

describe("openActivityRow", () => {
  it("opens the detail for a click on the row itself", () => {
    const onOpen = vi.fn();
    const event = mouseEvent({ closest: () => null });

    openActivityRow(event, "a1", onOpen);

    expect(onOpen).toHaveBeenCalledWith("a1");
  });

  it("leaves a click that landed on a link or button inside the row alone", () => {
    const onOpen = vi.fn();
    const event = mouseEvent({ closest: () => ({ tagName: "A" }) });

    openActivityRow(event, "a1", onOpen);

    expect(onOpen).not.toHaveBeenCalled();
  });
});

describe("openActivityRowFromKeyboard", () => {
  it("opens the detail on Enter and prevents the default", () => {
    const onOpen = vi.fn();
    const preventDefault = vi.fn();

    openActivityRowFromKeyboard(
      keyEvent("Enter", preventDefault),
      "a1",
      onOpen,
    );

    expect(onOpen).toHaveBeenCalledWith("a1");
    expect(preventDefault).toHaveBeenCalled();
  });

  it("opens the detail on Space", () => {
    const onOpen = vi.fn();

    openActivityRowFromKeyboard(keyEvent(" "), "a1", onOpen);

    expect(onOpen).toHaveBeenCalledWith("a1");
  });

  it("ignores every other key without preventing the default", () => {
    const onOpen = vi.fn();
    const preventDefault = vi.fn();

    openActivityRowFromKeyboard(
      keyEvent("Tab", preventDefault),
      "a1",
      onOpen,
    );

    expect(onOpen).not.toHaveBeenCalled();
    expect(preventDefault).not.toHaveBeenCalled();
  });
});
