/*
Copyright 2026 Vates

SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE in the repository root for full details.
*/

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PlaneApiClient } from "./PlaneApiClient";
import { PlaneApiError } from "./PlaneApiError";
import type { PlaneProject, PlaneWorkItem } from "./planeApiSchemas";
import { WorkItemPreviews } from "./WorkItemPreviews";
import type { WorkItemByIdentifier } from "./workItemUrl";

const INSTANCE = "https://plane.example.com";
const LINK = `${INSTANCE}/acme/browse/TEST-3/`;
const ref = (identifier: string): WorkItemByIdentifier => ({
    kind: "identifier",
    instance: INSTANCE,
    workspace: "acme",
    identifier,
});

const PROJECT: PlaneProject = { id: "p", name: "Test project", identifier: "TEST" };
const workItem = (sequenceId: number): PlaneWorkItem => ({
    id: `w${sequenceId}`,
    name: `Work item ${sequenceId}`,
    sequence_id: sequenceId,
    project: "p",
});

describe("WorkItemPreviews", () => {
    const client = {
        getWorkItem: vi.fn<PlaneApiClient["getWorkItem"]>(),
        getProject: vi.fn<PlaneApiClient["getProject"]>(),
    };
    const onCredentialRefused = vi.fn<(instance: string) => void>();
    let previews: WorkItemPreviews;

    beforeEach(() => {
        client.getWorkItem.mockImplementation(async (r) =>
            workItem(Number((r as WorkItemByIdentifier).identifier.split("-")[1])),
        );
        client.getProject.mockResolvedValue(PROJECT);
        previews = new WorkItemPreviews(client as unknown as PlaneApiClient, (key) => key, false, onCredentialRefused);
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.resetAllMocks();
        vi.useRealTimers();
    });

    it("builds the preview from the work item and its project", async () => {
        await expect(previews.getPreview(LINK, ref("TEST-3"))).resolves.toMatchObject({
            link: LINK,
            title: "TEST-3 · Work item 3",
            siteName: "Plane · Test project",
            bundleMode: "url-only",
        });
        expect(client.getProject).toHaveBeenCalledWith(INSTANCE, "acme", "p");
    });

    it("caches previews, and keeps each caller's link", async () => {
        await previews.getPreview(LINK, ref("TEST-3"));
        const other = await previews.getPreview(`${LINK}?tab=activity`, ref("TEST-3"));

        expect(other?.link).toBe(`${LINK}?tab=activity`);
        expect(client.getWorkItem).toHaveBeenCalledTimes(1);
    });

    it("fetches a project once for its work items", async () => {
        await previews.getPreview(LINK, ref("TEST-3"));
        await previews.getPreview(`${INSTANCE}/acme/browse/TEST-4/`, ref("TEST-4"));

        expect(client.getWorkItem).toHaveBeenCalledTimes(2);
        expect(client.getProject).toHaveBeenCalledTimes(1);
    });

    it("fetches again after clear", async () => {
        await previews.getPreview(LINK, ref("TEST-3"));
        previews.clear();
        await previews.getPreview(LINK, ref("TEST-3"));

        expect(client.getWorkItem).toHaveBeenCalledTimes(2);
        expect(client.getProject).toHaveBeenCalledTimes(2);
    });

    it("returns null without a credential", async () => {
        vi.spyOn(console, "debug").mockImplementation(() => {});
        client.getWorkItem.mockResolvedValue(null);

        await expect(previews.getPreview(LINK, ref("TEST-3"))).resolves.toBeNull();
    });

    it("returns null, and logs at debug level, when Plane refuses access", async () => {
        const debug = vi.spyOn(console, "debug").mockImplementation(() => {});
        client.getWorkItem.mockRejectedValue(new PlaneApiError(403, LINK));

        await expect(previews.getPreview(LINK, ref("TEST-3"))).resolves.toBeNull();
        expect(debug).toHaveBeenCalled();
        expect(onCredentialRefused).toHaveBeenCalledWith(INSTANCE);
    });

    // A 404 is about the work item, never about the credential.
    it("does not report a 404 as a refused credential", async () => {
        vi.spyOn(console, "debug").mockImplementation(() => {});
        client.getWorkItem.mockRejectedValue(new PlaneApiError(404, LINK));

        await previews.getPreview(LINK, ref("TEST-3"));
        expect(onCredentialRefused).not.toHaveBeenCalled();
    });

    it("returns null, and warns, when Plane fails", async () => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        client.getProject.mockRejectedValue(new TypeError("Failed to fetch"));

        await expect(previews.getPreview(LINK, ref("TEST-3"))).resolves.toBeNull();
        expect(warn).toHaveBeenCalled();

        // The failure is cached too, so Plane is not asked again on the next render.
        await previews.getPreview(LINK, ref("TEST-3"));
        expect(client.getWorkItem).toHaveBeenCalledTimes(1);
    });

    // Element asks again on each render, so each outcome is kept for a while: longer when retrying is pointless.
    it.each([
        ["a preview", 5, () => {}],
        ["an access refusal", 15, () => client.getWorkItem.mockRejectedValue(new PlaneApiError(404, LINK))],
        ["a rate limit", 1, () => client.getWorkItem.mockRejectedValue(new PlaneApiError(429, LINK))],
        ["a missing credential", 1, () => client.getWorkItem.mockResolvedValue(null)],
    ])("keeps %s for %i minute(s)", async (_, minutes, setUp) => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.spyOn(console, "debug").mockImplementation(() => {});
        setUp();

        await previews.getPreview(LINK, ref("TEST-3"));
        vi.advanceTimersByTime(minutes * 60_000 - 1);
        await previews.getPreview(LINK, ref("TEST-3"));
        expect(client.getWorkItem).toHaveBeenCalledTimes(1);

        vi.advanceTimersByTime(1);
        await previews.getPreview(LINK, ref("TEST-3"));
        expect(client.getWorkItem).toHaveBeenCalledTimes(2);
    });
});
