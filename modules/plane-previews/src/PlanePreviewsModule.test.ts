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
    const registerLanguage = vi.fn();
    const api = {
        config: { get: () => config },
        urlPreviews: { registerPreviewHandler },
        i18n: { namespaced: () => ({ registerLanguage, translate: (key: string) => key }) },
    } as unknown as Api;
    return { api, registerPreviewHandler, registerLanguage };
};

describe("PlanePreviewsModule", () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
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

    it("registers its translations and a handler for work item links on the configured instances", async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal("fetch", fetchMock);
        vi.spyOn(console, "debug").mockImplementation(() => {});
        const { api, registerPreviewHandler, registerLanguage } = createApi({
            instances: ["https://plane.example.com"],
        });

        await new PlanePreviewsModule(api).load();

        expect(registerLanguage).toHaveBeenCalledWith(
            "en",
            expect.objectContaining({ priority_high: "High priority" }),
        );
        expect(registerPreviewHandler).toHaveBeenCalledTimes(1);
        const [regex, handler] = registerPreviewHandler.mock.calls[0];
        expect(regex.test("https://plane.example.com/acme/browse/TEST-3/")).toBe(true);
        expect(regex.test("https://example.com/acme/browse/TEST-3/")).toBe(false);
        // Until users can connect their Plane account, every link keeps its usual preview and Plane is not called.
        await expect(handler("https://plane.example.com/acme/browse/TEST-3/")).resolves.toBeNull();
        expect(fetchMock).not.toHaveBeenCalled();
    });
});
