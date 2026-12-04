// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { figureTemplates, movePoint, parseFigure, renderFigure } from "./figure";

const texts = (svg: string, className: string) => [...svg.matchAll(new RegExp(`class="${className}">([^<]*)<`, "g"))].map(match => match[1]);

describe("figures", () => {
	it("reads points, shapes and labels", () => {
		const figure = parseFigure("A = (0, 0)\nB = (2, 0)\nC = (0, 4) hidden\n\ntriangle A B C sides\nright-angle A\nsegment A B \"5 cm\"");

		expect(figure.errors).toEqual([]);
		expect(figure.points.get("C")).toEqual({ x: 0, y: 4, hidden: true });
		expect(figure.shapes.map(shape => shape.kind)).toEqual(["polygon", "angle", "segment"]);
	});

	it("names the line and the reason of what it cannot read, and draws the rest", () => {
		const figure = parseFigure("A = (0, 0)\nsegment A X\nwobble\nB = (1, two)\nray A 30°");

		expect(figure.errors).toEqual([
			{ line: 2, message: "Unknown point X" },
			{ line: 3, message: "Not understood: wobble" },
			{ line: 4, message: "Write coordinates like (2, 1.5)" },
		]);
		expect(figure.shapes).toHaveLength(1);
	});

	it("labels the points outside and the sides of a triangle after the opposite corner, in true size", () => {
		const svg = renderFigure(parseFigure("A = (0, 0)\nB = (4, 0)\nC = (0, 3)\ntriangle A B C sides"));

		expect(texts(svg, "figure-point")).toEqual(["A", "B", "C"]);
		expect(texts(svg, "figure-label")).toEqual(["c", "a", "b"]);
		expect(svg).toMatch(/viewBox="\S+ \S+ ([\d.]+) ([\d.]+)" width="\1cm" height="\2cm"/);
	});

	it("shows a measured angle, and asks for one with its answer for the solution", () => {
		const svg = renderFigure(parseFigure("S = (0, 0) hidden\nray S 0°\nray S 65°\nray S 90°\nangle S 0° 65°\nangle S 65° 90° \"?\"\nangle S 0° 90° \"α\" solution=\"90°\""));

		expect(texts(svg, "figure-label")).toEqual(["65°"]);
		expect(texts(svg, "figure-ask")).toEqual(["?", "α"]);
		expect(texts(svg, "figure-answer")).toEqual(["25°", "90°"]);
		expect(texts(svg, "figure-point")).toEqual([]);
	});

	it("measures the angle between three points without going around the outside", () => {
		const svg = renderFigure(parseFigure("A = (0, 0)\nB = (4, 0)\nC = (1, 1)\nangle C A B"));

		expect(texts(svg, "figure-label")).toEqual(["45°"]);
	});

	it("marks a right corner of a triangle with an arc and a dot", () => {
		const svg = renderFigure(parseFigure("A = (0, 0)\nB = (3, 0)\nC = (0, 4)\ntriangle A B C\nright-angle A"));

		expect(svg).toContain('class="figure-arc"');
		expect(svg).toContain('class="figure-dot"');
		expect(parseFigure("A = (0, 0)\nright-angle A").errors[0].message).toBe("A is no corner of a triangle or polygon");
	});

	it("adds a handle to drag every point only when asked", () => {
		const figure = parseFigure("A = (0, 0)\nB = (2, 1) hidden\nsegment A B");

		expect(renderFigure(figure)).not.toContain("figure-handle");
		expect([...renderFigure(figure, { handles: true }).matchAll(/data-point="(\w)"/g)].map(match => match[1])).toEqual(["A", "B"]);
	});

	it("moves a point in its own line and keeps the rest as written", () => {
		const source = "A = (0, 0)\n  B=(2, 1) hidden\nsegment A B";

		expect(movePoint(source, "B", 2.54, -1.06)).toBe("A = (0, 0)\n  B=(2.5, -1.1) hidden\nsegment A B");
	});

	it("draws every template without errors", () => {
		for (const template of figureTemplates) {
			const figure = parseFigure(template.source);

			expect(figure.errors).toEqual([]);
			expect(renderFigure(figure)).toContain("<svg");
		}
	});
});
