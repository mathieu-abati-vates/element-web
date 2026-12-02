/*
Copyright 2026 Vates

SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { buildWorkItemInstanceFinder, buildWorkItemUrlRegex, parseWorkItemUrl } from "./workItemUrl";

const INSTANCES = ["https://plane.example.com", "http://plane.vm.test"];
const PROJECT_ID = "072f4ec9-6f59-4fe9-83dd-bafb7986ffa6";
const WORK_ITEM_ID = "d2641062-7b7a-4409-93ec-faa4588407f1";
const CYCLE_ID = "d85a1ed2-82f8-4fc5-952f-d57cf1866d66";

const WORK_ITEM_LINKS = [
    "https://plane.example.com/acme/browse/TEST-3/",
    "https://plane.example.com/acme/browse/TEST-3",
    "https://plane.example.com/acme/browse/test-3/?tab=activity",
    "https://plane.example.com/acme/browse/TEST-3/#comment",
    "http://plane.vm.test/test/browse/TEST-3/",
    `https://plane.example.com/acme/projects/${PROJECT_ID}/issues/${WORK_ITEM_ID}`,
    `https://plane.example.com/acme/projects/${PROJECT_ID}/issues/${WORK_ITEM_ID}/`,
    // A page showing the work item in its side view.
    `http://plane.vm.test/test/projects/${PROJECT_ID}/issues/?workItem=TEST-7`,
    `https://plane.example.com/acme/projects/${PROJECT_ID}/issues/?layout=list&workItem=TEST-7`,
    `https://plane.example.com/acme/projects/${PROJECT_ID}/cycles/${CYCLE_ID}/?workItem=test-7#activity`,
];

const OTHER_LINKS = [
    // Another site, or a look-alike host.
    "https://example.com/acme/browse/TEST-3/",
    "https://plane.example.com.evil.test/acme/browse/TEST-3/",
    "https://evil.test/https://plane.example.com/acme/browse/TEST-3/",
    // Same host, other scheme or port.
    "http://plane.example.com/acme/browse/TEST-3/",
    "https://plane.example.com:8443/acme/browse/TEST-3/",
    // Other Plane pages.
    "https://plane.example.com/",
    "https://plane.example.com/acme/",
    `https://plane.example.com/acme/projects/${PROJECT_ID}/issues/`,
    "https://plane.example.com/acme/browse/TEST/",
    "https://plane.example.com/acme/browse/TEST-3/extra/",
    `https://plane.example.com/acme/projects/not-a-uuid/issues/${WORK_ITEM_ID}`,
    `https://plane.example.com/acme/projects/${PROJECT_ID}/issues/?workItem=TEST`,
    `https://plane.example.com/acme/projects/${PROJECT_ID}/issues/?workItem=TEST-7x`,
    `https://plane.example.com/acme/projects/${PROJECT_ID}/issues/?peek=TEST-7`,
    "https://plane.example.com/acme/?workItem=TEST-7",
    "not a url",
];

describe("parseWorkItemUrl", () => {
    it("reads a browse link and upper-cases the identifier", () => {
        expect(parseWorkItemUrl("https://plane.example.com/acme/browse/test-3/?tab=activity", INSTANCES)).toEqual({
            kind: "identifier",
            instance: "https://plane.example.com",
            workspace: "acme",
            identifier: "TEST-3",
        });
    });

    it("reads a project/issue link", () => {
        expect(
            parseWorkItemUrl(
                `https://plane.example.com/acme/projects/${PROJECT_ID.toUpperCase()}/issues/${WORK_ITEM_ID}/`,
                INSTANCES,
            ),
        ).toEqual({
            kind: "ids",
            instance: "https://plane.example.com",
            workspace: "acme",
            projectId: PROJECT_ID,
            workItemId: WORK_ITEM_ID,
        });
    });

    it("reads the work item shown in the side view of a page", () => {
        expect(
            parseWorkItemUrl(`http://plane.vm.test/test/projects/${PROJECT_ID}/issues/?workItem=test-7`, INSTANCES),
        ).toEqual({
            kind: "identifier",
            instance: "http://plane.vm.test",
            workspace: "test",
            identifier: "TEST-7",
        });
    });

    it.each(WORK_ITEM_LINKS)("finds a work item in %s", (link) => {
        expect(parseWorkItemUrl(link, INSTANCES)).not.toBeNull();
    });

    it.each(OTHER_LINKS)("ignores %s", (link) => {
        expect(parseWorkItemUrl(link, INSTANCES)).toBeNull();
    });
});

// The regex decides which links the module handles at all, so it must agree with the parser.
describe("buildWorkItemUrlRegex", () => {
    const regex = buildWorkItemUrlRegex(INSTANCES);

    it.each(WORK_ITEM_LINKS)("matches %s", (link) => {
        expect(regex.test(link)).toBe(true);
    });

    it.each(OTHER_LINKS)("does not match %s", (link) => {
        expect(regex.test(link)).toBe(false);
    });

    it("escapes regex characters in the origins", () => {
        const dotRegex = buildWorkItemUrlRegex(["https://plane.example.com"]);
        expect(dotRegex.test("https://planeXexample.com/a/browse/A-1/")).toBe(false);
    });
});

describe("buildWorkItemInstanceFinder", () => {
    const findInstances = buildWorkItemInstanceFinder(INSTANCES);

    it.each(WORK_ITEM_LINKS)("finds the instance of %s in a text", (link) => {
        expect(findInstances(`See (${link}) please`)).toEqual([new URL(link).origin]);
    });

    it.each(OTHER_LINKS)("finds nothing in a text with %s", (link) => {
        expect(findInstances(`See ${link} please`)).toEqual([]);
    });

    it("lists each instance once", () => {
        const text = [
            "https://plane.example.com/acme/browse/TEST-3/",
            '<a href="https://plane.example.com/acme/browse/TEST-4/">TEST-4</a>',
            "[TEST-5](http://plane.vm.test/test/browse/TEST-5/)",
        ].join("\n");
        expect(findInstances(text)).toEqual(["https://plane.example.com", "http://plane.vm.test"]);
    });

    it("does not take a longer identifier for a shorter one", () => {
        expect(findInstances("https://plane.example.com/acme/browse/TEST-3x/")).toEqual([]);
    });

    it("finds a side view link at the end of a sentence", () => {
        const text = `Look at http://plane.vm.test/test/projects/${PROJECT_ID}/issues/?workItem=TEST-7.`;
        expect(findInstances(text)).toEqual(["http://plane.vm.test"]);
    });
});
