import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LoadRail } from "@/components/domain/load-rail";
import { Reveal } from "@/components/motion/reveal";
import { loadState, percent } from "@/lib/format";
import { nextRevealIndex } from "./helpers";

afterEach(cleanup);

describe("load state math (docs/design.md section 6)", () => {
  it("classifies empty, normal, near limit, full and over", () => {
    expect(loadState(0, 200)).toBe("empty");
    expect(loadState(60, 200)).toBe("normal");
    expect(loadState(170, 200)).toBe("near");
    expect(loadState(169, 200)).toBe("normal");
    expect(loadState(200, 200)).toBe("full");
    expect(loadState(240, 200)).toBe("over");
    expect(percent(490, 500)).toBeCloseTo(98);
    expect(percent(240, 200)).toBe(100);
  });
});

describe("LoadRail", () => {
  it("is an accessible meter with text values and a Near limit label", () => {
    render(<LoadRail name="Van A" load={490} capacity={500} />);
    const m = screen.getByRole("meter", { name: "Van A load" });
    expect(m.getAttribute("aria-valuenow")).toBe("490");
    expect(m.getAttribute("aria-valuemax")).toBe("500");
    expect(m.getAttribute("aria-valuetext")).toBe("490 of 500 kilograms, 10 kilograms free");
    expect(screen.getByText("490 / 500 kg · 10 kg free")).toBeTruthy();
    expect(screen.getByText("Near limit")).toBeTruthy();
  });
  it("shows Full as text at 100% and a refused preview with exact excess", () => {
    const { rerender } = render(<LoadRail name="Auto C" load={200} capacity={200} />);
    expect(screen.getByText("Full · 0 kg free")).toBeTruthy();
    rerender(<LoadRail name="Auto C" load={240} capacity={200} refusedExcessKg={40} />);
    expect(screen.getByRole("alert").textContent).toContain("over by 40 kg");
  });
});

describe("Reveal", () => {
  it("shows content immediately under reduced motion and never arms the hidden state", () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {}, media: q }));
    render(<Reveal as="h1">Plan the load.</Reveal>);
    const el = screen.getByText("Plan the load.");
    expect(el.dataset.revealed).toBe("true");
    expect(el.dataset.armed).toBeUndefined();
    vi.unstubAllGlobals();
  });
  it("caps the stagger index at 8", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    expect(nextRevealIndex(20)).toBe(8);
    render(<Reveal index={20}>x</Reveal>);
    expect(screen.getByText("x").style.getPropertyValue("--reveal-i")).toBe("8");
  });
});
