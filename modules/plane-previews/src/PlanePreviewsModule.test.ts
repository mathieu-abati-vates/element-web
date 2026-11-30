/*
Copyright 2026 Vates

SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE in the repository root for full details.
*/

import { afterEach, describe, expect, it, vi } from "vitest";
import type { Api, UrlPreviewHandler } from "@element-hq/element-web-module-api";

import PlanePreviewsModule from "./PlanePreviewsModule";

const createApi = (config: unknown) => {
    const registerPreviewHandler = vi.fn<(regex: RegExp, handler: UrlPreviewHandler) => void>();
    const api = {
        config: { get: () => config },
        urlPreviews: { registerPreviewHandler },
    } as unknown as Api;
    return { api, registerPreviewHandler };
};

describe("PlanePreviewsModule", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("does nothing when no config is present", async () => {
        vi.spyOn(console, "debug").mockImplementation(() => {});
        const { api, registerPreviewHandler } = createApi(undefined);

        await new PlanePreviewsModule(api).load();

        expect(registerPreviewHandler).not.toHaveBeenCalled();
    });

    it("does not register a handler when the config is invalid", async () => {
        const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
        const { api, registerPreviewHandler } = createApi({ instances: [] });

        await new PlanePreviewsModule(api).load();

        expect(registerPreviewHandler).not.toHaveBeenCalled();
        expect(consoleError).toHaveBeenCalled();
    });

    it("registers a handler for work item links on the configured instances", async () => {
        const { api, registerPreviewHandler } = createApi({ instances: ["https://plane.example.com"] });

        await new PlanePreviewsModule(api).load();

        expect(registerPreviewHandler).toHaveBeenCalledTimes(1);
        const [regex, handler] = registerPreviewHandler.mock.calls[0];
        expect(regex.test("https://plane.example.com/acme/browse/TEST-3/")).toBe(true);
        expect(regex.test("https://example.com/acme/browse/TEST-3/")).toBe(false);
        // Until the Plane API client exists, the handler leaves every link to the usual preview.
        await expect(handler("https://plane.example.com/acme/browse/TEST-3/")).resolves.toBeNull();
    });
});
