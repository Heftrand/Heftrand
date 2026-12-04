import { language, t } from "../i18n";

/**
 * A geometric figure written as lines of text, one element each, in centimetres on the printed page with y pointing up:
 * `A = (0, 0)`, `segment A B "5 cm"`, `ray S 65°`, `line S 30°`, `triangle A B C sides`, `polygon A B C D`,
 * `circle M 2`, `angle S 0° 65° "?"`, `angle B A C`, `right-angle A`, `text (1, 2) "…"` and `grid`.
 */
export interface Figure {
	points: Map<string, Point>;
	shapes: Shape[];
	grid: boolean;
	errors: { line: number; message: string }[];
}

export interface Point {
	x: number;
	y: number;
	hidden: boolean;
}

type Direction = { point: string } | { degrees: number };

type Shape =
	| { kind: "segment"; from: string; to: string; label: string }
	| { kind: "ray" | "line"; from: string; toward: Direction; length: number }
	| { kind: "polygon"; points: string[]; sides: boolean }
	| { kind: "circle"; center: string; radius: number }
	| { kind: "angle"; vertex: string; from: Direction; to: Direction; reflex: boolean; right: boolean; label?: string; solution?: string }
	| { kind: "text"; at: Point | string; text: string };

const defaultLength = 3;

export function parseFigure(source: string): Figure {
	const figure: Figure = { points: new Map(), shapes: [], grid: false, errors: [] };
	source.split("\n").forEach((text, index) => {
		const tokens = [...text.matchAll(/([\w-]+)="([^"]*)"|"([^"]*)"|\(([^)]*)\)|(\S+)/g)].map(([, key, value, quoted, pair, word]) =>
			key !== undefined ? { key, value } : quoted !== undefined ? { quoted } : pair !== undefined ? { pair } : { word });
		if (tokens.length === 0 || tokens[0].word?.startsWith("//")) {
			return;
		}
		try {
			readLine(figure, tokens);
		} catch (error) {
			figure.errors.push({ line: index + 1, message: (error as Error).message });
		}
	});
	return figure;
}

type Token = { key?: string; value?: string; quoted?: string; pair?: string; word?: string };

function readLine(figure: Figure, tokens: Token[]) {
	const words = tokens.filter(token => token.word !== undefined).map(token => token.word!);
	const quoted = tokens.find(token => token.quoted !== undefined)?.quoted;
	const option = (name: string) => tokens.find(token => token.key === name)?.value;
	const point = (name: string | undefined) => {
		if (!name || !figure.points.has(name)) {
			throw new Error(name ? t("Unknown point {name}", { name }) : t("A point is missing"));
		}
		return name;
	};
	const direction = (word: string | undefined): Direction => {
		const degrees = /^(-?\d+(?:\.\d+)?)°?$/.exec(word ?? "");
		return degrees ? { degrees: Number(degrees[1]) } : { point: point(word) };
	};
	const number = (text: string | undefined, fallback?: number) => {
		const value = text === undefined ? fallback : Number(text);
		if (value === undefined || !Number.isFinite(value)) {
			throw new Error(t("A number is missing"));
		}
		return value;
	};
	const [command, ...rest] = words;
	if (tokens[1]?.word === "=" && tokens[2]?.pair !== undefined) {
		if (!/^[A-Za-z][A-Za-z0-9']*$/.test(command)) {
			throw new Error(t("Points are named with letters, like A or P1"));
		}
		figure.points.set(command, { ...coordinates(tokens[2].pair), hidden: words.includes("hidden") });
		return;
	}
	switch (command) {
		case "segment":
			figure.shapes.push({ kind: "segment", from: point(rest[0]), to: point(rest[1]), label: quoted ?? "" });
			return;
		case "ray":
		case "line":
			figure.shapes.push({ kind: command, from: point(rest[0]), toward: direction(rest[1]), length: number(option("length"), defaultLength) });
			return;
		case "triangle":
		case "polygon": {
			const names = rest.filter(word => word !== "sides").map(point);
			if (names.length < 3 || (command === "triangle" && names.length !== 3)) {
				throw new Error(command === "triangle" ? t("A triangle needs three points") : t("A polygon needs at least three points"));
			}
			figure.shapes.push({ kind: "polygon", points: names, sides: rest.includes("sides") });
			return;
		}
		case "circle":
			figure.shapes.push({ kind: "circle", center: point(rest[0]), radius: number(rest[1]) });
			return;
		case "angle":
		case "right-angle": {
			const right = command === "right-angle";
			const label = right ? undefined : quoted;
			const solution = option("solution");
			if (rest.length === 1 && right) {
				const corner = cornerOf(figure, point(rest[0]));
				figure.shapes.push({ kind: "angle", vertex: rest[0], from: { point: corner[0] }, to: { point: corner[1] }, reflex: false, right, label, solution });
			} else if (/^-?\d/.test(rest[1] ?? "")) {
				figure.shapes.push({ kind: "angle", vertex: point(rest[0]), from: direction(rest[1]), to: direction(rest[2]), reflex: true, right, label, solution });
			} else {
				figure.shapes.push({ kind: "angle", vertex: point(rest[1]), from: { point: point(rest[0]) }, to: { point: point(rest[2]) }, reflex: false, right, label, solution });
			}
			return;
		}
		case "text": {
			const at = tokens[1]?.pair !== undefined ? { ...coordinates(tokens[1].pair), hidden: false } : point(rest[0]);
			figure.shapes.push({ kind: "text", at, text: quoted ?? "" });
			return;
		}
		case "grid":
			figure.grid = true;
			return;
	}
	throw new Error(t("Not understood: {line}", { line: command ?? "" }));
}

function coordinates(pair: string): { x: number; y: number } {
	const [x, y, ...more] = pair.split(",").map(part => Number(part.trim()));
	if (more.length > 0 || !Number.isFinite(x) || !Number.isFinite(y)) {
		throw new Error(t("Write coordinates like (2, 1.5)"));
	}
	return { x, y };
}

/** The neighbours of a corner in the polygon that has it, so `right-angle A` marks the corner of a triangle. */
function cornerOf(figure: Figure, vertex: string): [string, string] {
	for (const shape of figure.shapes) {
		const index = shape.kind === "polygon" ? shape.points.indexOf(vertex) : -1;
		if (shape.kind === "polygon" && index >= 0) {
			const count = shape.points.length;
			return [shape.points[(index + 1) % count], shape.points[(index + count - 1) % count]];
		}
	}
	throw new Error(t("{name} is no corner of a triangle or polygon", { name: vertex }));
}

/** Replaces the coordinates of a point in its line, keeping everything else the teacher wrote. */
export function movePoint(source: string, name: string, x: number, y: number): string {
	const round = (value: number) => String(Math.round(value * 10) / 10);
	return source.split("\n").map(line => {
		const match = /^(\s*)(\S+)(\s*=\s*)\([^)]*\)/.exec(line);
		return match && match[2] === name ? `${match[1]}${name}${match[3]}(${round(x)}, ${round(y)})${line.slice(match[0].length)}` : line;
	}).join("\n");
}

interface Options {
	/** Draws a handle on every point, to drag it. */
	handles?: boolean;
}

const unit = (degrees: number) => ({ x: Math.cos(degrees * Math.PI / 180), y: Math.sin(degrees * Math.PI / 180) });
const directionOf = (from: { x: number; y: number }, to: { x: number; y: number }) => (Math.atan2(to.y - from.y, to.x - from.x) * 180 / Math.PI + 360) % 360;
const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const n = (value: number) => String(Math.round(value * 1000) / 1000);

/**
 * Draws the figure as SVG in centimetres. Labels with an answer are drawn twice, as asked on the worksheet
 * and as answered in the solution, and the style sheet shows the one of the current mode.
 */
export function renderFigure(figure: Figure, options: Options = {}): string {
	const parts: string[] = [];
	const labels: string[] = [];
	const xs: number[] = [];
	const ys: number[] = [];
	const extend = (p: { x: number; y: number }, margin = 0) => {
		xs.push(p.x - margin, p.x + margin);
		ys.push(p.y - margin, p.y + margin);
	};
	const at = (name: string) => figure.points.get(name)!;
	const along = (from: Point, toward: Direction) => "degrees" in toward ? toward.degrees : directionOf(from, at(toward.point));
	const line = (a: { x: number; y: number }, b: { x: number; y: number }) => {
		extend(a);
		extend(b);
		parts.push(`<line x1="${n(a.x)}" y1="${n(-a.y)}" x2="${n(b.x)}" y2="${n(-b.y)}"/>`);
	};
	const text = (p: { x: number; y: number }, content: string, className: string) => {
		extend(p, 0.3);
		labels.push(`<text x="${n(p.x)}" y="${n(-p.y)}" class="${className}">${escape(content)}</text>`);
	};
	const away = new Map<string, { x: number; y: number }>([...figure.points.keys()].map(name => [name, { x: 0, y: 0 }]));
	const push = (name: string, degrees: number) => {
		const direction = unit(degrees);
		const sum = away.get(name)!;
		away.set(name, { x: sum.x + direction.x, y: sum.y + direction.y });
	};
	const pointNames = [...figure.points.keys()];
	const centre = pointNames.length > 0
		? { x: pointNames.reduce((sum, name) => sum + at(name).x, 0) / pointNames.length, y: pointNames.reduce((sum, name) => sum + at(name).y, 0) / pointNames.length }
		: { x: 0, y: 0 };
	const used = new Set<string>();
	const arcsAt = new Map<string, number>();

	for (const shape of figure.shapes) {
		switch (shape.kind) {
			case "segment": {
				const a = at(shape.from);
				const b = at(shape.to);
				line(a, b);
				push(shape.from, directionOf(a, b));
				push(shape.to, directionOf(b, a));
				used.add(shape.from).add(shape.to);
				if (shape.label) {
					text(outward({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, centre, 0.3), shape.label, "figure-label");
				}
				break;
			}
			case "ray":
			case "line": {
				const from = at(shape.from);
				const degrees = along(from, shape.toward);
				const direction = unit(degrees);
				const reach = "point" in shape.toward ? Math.hypot(at(shape.toward.point).x - from.x, at(shape.toward.point).y - from.y) + 1 : shape.length;
				const end = { x: from.x + direction.x * reach, y: from.y + direction.y * reach };
				const start = shape.kind === "line" ? { x: from.x - direction.x * reach, y: from.y - direction.y * reach } : from;
				line(start, end);
				push(shape.from, degrees);
				if (shape.kind === "line") {
					push(shape.from, degrees + 180);
				}
				used.add(shape.from);
				break;
			}
			case "polygon": {
				const corners = shape.points.map(at);
				corners.forEach(corner => extend(corner));
				parts.push(`<polygon points="${corners.map(corner => `${n(corner.x)},${n(-corner.y)}`).join(" ")}"/>`);
				const middle = { x: corners.reduce((sum, c) => sum + c.x, 0) / corners.length, y: corners.reduce((sum, c) => sum + c.y, 0) / corners.length };
				shape.points.forEach((name, index) => {
					push(name, directionOf(middle, at(name)) + 180);
					used.add(name);
					if (shape.sides) {
						const a = corners[index];
						const b = corners[(index + 1) % corners.length];
						const side = shape.points.length === 3 ? shape.points[(index + 2) % 3] : name;
						text(outward({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, middle, 0.3), side.toLowerCase(), "figure-label");
					}
				});
				break;
			}
			case "circle": {
				const centreOf = at(shape.center);
				extend(centreOf, shape.radius);
				parts.push(`<circle cx="${n(centreOf.x)}" cy="${n(-centreOf.y)}" r="${n(shape.radius)}"/>`);
				used.add(shape.center);
				break;
			}
			case "angle": {
				const vertex = at(shape.vertex);
				let from = along(vertex, shape.from);
				let span = (along(vertex, shape.to) - from + 360) % 360;
				if (!shape.reflex && span > 180) {
					from = (from + span) % 360;
					span = 360 - span;
				}
				const count = arcsAt.get(shape.vertex) ?? 0;
				arcsAt.set(shape.vertex, count + 1);
				const radius = shape.right ? 0.4 : 0.55 + count * 0.18;
				const start = unit(from);
				const end = unit(from + span);
				extend(vertex, radius);
				parts.push(`<path class="figure-arc" d="M${n(vertex.x + start.x * radius)} ${n(-(vertex.y + start.y * radius))} A${n(radius)} ${n(radius)} 0 ${span > 180 ? 1 : 0} 0 ${n(vertex.x + end.x * radius)} ${n(-(vertex.y + end.y * radius))}"/>`);
				const middle = unit(from + span / 2);
				if (shape.right) {
					parts.push(`<circle class="figure-dot" cx="${n(vertex.x + middle.x * radius * 0.45)}" cy="${n(-(vertex.y + middle.y * radius * 0.45))}" r="0.04"/>`);
					break;
				}
				const distance = radius + (span < 35 ? 0.5 : 0.32);
				const place = { x: vertex.x + middle.x * distance, y: vertex.y + middle.y * distance };
				const measured = `${(Math.round(span * 10) / 10).toLocaleString(language)}°`;
				if (shape.label === "?" || shape.solution !== undefined) {
					text(place, shape.label ?? "?", "figure-ask");
					text(place, shape.solution ?? measured, "figure-answer");
				} else if (shape.label !== "") {
					text(place, shape.label ?? measured, "figure-label");
				}
				break;
			}
			case "text": {
				const place = typeof shape.at === "string" ? at(shape.at) : shape.at;
				text(place, shape.text, "figure-label");
				break;
			}
		}
	}

	for (const [name, point] of figure.points) {
		extend(point);
		if (!used.has(name) && !point.hidden) {
			parts.push(`<circle class="figure-dot" cx="${n(point.x)}" cy="${n(-point.y)}" r="0.05"/>`);
		}
		if (!point.hidden) {
			const sum = away.get(name)!;
			const length = Math.hypot(sum.x, sum.y);
			const direction = length < 0.01 ? unit(45) : { x: -sum.x / length, y: -sum.y / length };
			text({ x: point.x + direction.x * 0.32, y: point.y + direction.y * 0.32 }, name, "figure-point");
		}
	}

	if (xs.length === 0) {
		return "";
	}
	let left = Math.min(...xs) - 0.15;
	let right = Math.max(...xs) + 0.15;
	let bottom = Math.min(...ys) - 0.15;
	let top = Math.max(...ys) + 0.15;
	const grid: string[] = [];
	if (figure.grid) {
		[left, right, bottom, top] = [Math.floor(left), Math.ceil(right), Math.floor(bottom), Math.ceil(top)];
		for (let x = left; x <= right; x += 0.5) {
			grid.push(`<line x1="${n(x)}" y1="${n(-top)}" x2="${n(x)}" y2="${n(-bottom)}"/>`);
		}
		for (let y = bottom; y <= top; y += 0.5) {
			grid.push(`<line x1="${n(left)}" y1="${n(-y)}" x2="${n(right)}" y2="${n(-y)}"/>`);
		}
	}
	const handles = options.handles
		? [...figure.points].map(([name, point]) => `<circle class="figure-handle" data-point="${escape(name)}" cx="${n(point.x)}" cy="${n(-point.y)}" r="0.14"/>`)
		: [];
	const width = right - left;
	const height = top - bottom;
	return `<svg xmlns="http://www.w3.org/2000/svg" class="figure-drawing" viewBox="${n(left)} ${n(-top)} ${n(width)} ${n(height)}" width="${n(width)}cm" height="${n(height)}cm" role="img">`
		+ (grid.length ? `<g class="figure-grid">${grid.join("")}</g>` : "")
		+ `<g class="figure-shapes">${parts.join("")}</g>${labels.join("")}${handles.join("")}</svg>`;
}

/** Moves a label from the middle of a side away from the middle of the figure, so it sits outside. */
function outward(p: { x: number; y: number }, middle: { x: number; y: number }, distance: number) {
	const dx = p.x - middle.x;
	const dy = p.y - middle.y;
	const length = Math.hypot(dx, dy) || 1;
	return { x: p.x + dx / length * distance, y: p.y + dy / length * distance };
}

export const figureTemplates: { name: string; source: string }[] = [
	{ name: "Triangle", source: "A = (0, 0)\nB = (4, 0)\nC = (1.5, 3)\ntriangle A B C sides" },
	{ name: "Right triangle", source: "A = (0, 0)\nB = (3, 0)\nC = (0, 4)\ntriangle A B C sides\nright-angle A" },
	{ name: "Quadrilateral", source: "A = (0, 0)\nB = (4, 0)\nC = (4.5, 2.5)\nD = (0.5, 2.5)\npolygon A B C D sides" },
	{ name: "Angle", source: "S = (0, 0)\nray S 0°\nray S 50°\nangle S 0° 50° \"?\"" },
	{ name: "Split right angle", source: "S = (0, 0) hidden\nray S 0°\nray S 65°\nray S 90°\nright-angle S 0° 90°\nangle S 0° 65°\nangle S 65° 90° \"?\"" },
	{ name: "Supplementary angles", source: "S = (0, 0) hidden\nline S 0°\nray S 135°\nangle S 0° 135°\nangle S 135° 180° \"?\"" },
	{ name: "Vertical angles", source: "S = (0, 0) hidden\nline S 30°\nline S 140°\nangle S 30° 140°\nangle S 210° 320° \"?\"" },
	{ name: "Circle", source: "M = (0, 0)\nP = (2, 0) hidden\ncircle M 2\nsegment M P \"r = 2 cm\"" },
	{ name: "Empty with grid", source: "grid\nA = (0, 0) hidden\nB = (5, 3) hidden" },
];
