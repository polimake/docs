import { describe, expect, it } from "vitest";
import { ZOOM_MAX, ZOOM_MIN, limitarZoom, zoomDeTecla } from "../src/lib/zoom";

describe("zoom de la hoja", () => {
  it("se queda entre el mínimo y el máximo", () => {
    expect(limitarZoom(10)).toBe(ZOOM_MAX);
    expect(limitarZoom(0.1)).toBe(ZOOM_MIN);
    expect(limitarZoom(Number.NaN)).toBe(1);
  });

  it("Ctrl + «+», «−» y «0», como el del navegador", () => {
    expect(zoomDeTecla("+", 1)).toBe(1.1);
    expect(zoomDeTecla("=", 1)).toBe(1.1);
    expect(zoomDeTecla("-", 1.1)).toBe(1);
    expect(zoomDeTecla("0", 2)).toBe(1);
    expect(zoomDeTecla("a", 1)).toBeNull();
  });
});
