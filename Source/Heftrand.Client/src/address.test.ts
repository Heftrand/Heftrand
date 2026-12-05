// @vitest-environment jsdom
import "fake-indexeddb/auto";
import type { Editor } from "@tiptap/core";
import { afterAll, expect, it } from "vitest";
import { addressOf, fileInAddress } from "./address";
import { GitServer, token } from "./test/git-server";
import { addMissingBrowserApis, loadPage } from "./test/page";

declare const jsdom: { reconfigure(options: { url: string }): void };

const server = new GitServer();
await server.start();
const repository = "reloaded";
const url = server.createRepository(repository);
server.commit(repository, "Physics/forces.md", "---\ntitle: Forces\n---\n\nPush and pull.\n");
server.commit(repository, "Physics/Grade 8/levers.md", "---\ntitle: Levers\n---\n\nLift the stone.\n");
jsdom.reconfigure({ url: `${server.origin}/?file=Physics/Grade%208/levers.md` });
loadPage();
addMissingBrowserApis();
sessionStorage.setItem("heftrand.position", JSON.stringify({ file: "Physics/Grade 8/levers.md", scroll: 120, from: 6, to: 9 }));
localStorage.setItem("heftrand.settings", JSON.stringify({ url, token, name: "Teacher", email: "teacher@example.com" }));
await import("./main");
afterAll(() => server.stop());

it("opens the worksheet of an old link, with the cursor where it was, and gives the link its new form", async () => {
	const title = document.getElementById("title") as HTMLInputElement;
	for (let waited = 0; sessionStorage.getItem("heftrand.position") !== null; waited += 50) {
		expect(waited, `the position, but the title is "${title.value}"`).toBeLessThan(20000);
		await new Promise(resolve => setTimeout(resolve, 50));
	}

	expect(title.value).toBe("Levers");
	expect(location.pathname + location.search).toBe("/library/Physics/Grade%208/levers");
	const { state } = (document.querySelector(".ProseMirror") as HTMLElement & { editor: Editor }).editor;
	expect(state.doc.textBetween(state.selection.from, state.selection.to)).toBe("the");
}, 30000);

it("keeps the worksheet in the path, without its .md and with each folder encoded on its own", () => {
	expect(addressOf("Mathematik/Klasse 6/lp4-geometrie-m6-gn.md")).toBe("/library/Mathematik/Klasse%206/lp4-geometrie-m6-gn");
	expect(addressOf("Bruch & Zahl/50%.md")).toBe("/library/Bruch%20%26%20Zahl/50%25");
	expect(addressOf(undefined)).toBe("/");
});

it("reads the worksheet back from the path and from the query of old links", () => {
	expect(fileInAddress({ pathname: addressOf("Bruch & Zahl/Übung 1.md"), search: "" })).toBe("Bruch & Zahl/Übung 1.md");
	expect(fileInAddress({ pathname: "/", search: "?file=Mathematik/Klasse%206/lp4.md" })).toBe("Mathematik/Klasse 6/lp4.md");
	expect(fileInAddress({ pathname: "/", search: "" })).toBeUndefined();
	expect(fileInAddress({ pathname: "/library/", search: "" })).toBeUndefined();
	expect(fileInAddress({ pathname: "/library/50%", search: "" })).toBeUndefined();
});
