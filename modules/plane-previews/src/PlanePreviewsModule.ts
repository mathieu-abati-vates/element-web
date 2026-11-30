/*
Copyright 2026 Vates

SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE in the repository root for full details.
*/

import type { Api, Module, UrlPreviewHandler } from "@element-hq/element-web-module-api";
import { CONFIG_KEY, parsePlanePreviewsConfig, type PlanePreviewsConfig } from "./config";
import { buildWorkItemUrlRegex, parseWorkItemUrl } from "./workItemUrl";
import { name as ModuleName } from "../package.json";

type ModuleApi = Pick<Api, "config" | "urlPreviews">;

/**
 * Module that shows authenticated previews of links to Plane work items: each viewer's client fetches
 * the work item with that viewer's own Plane credentials.
 */
export default class PlanePreviewsModule implements Module {
    public static readonly moduleApiVersion = "^2.0.0";

    private config?: PlanePreviewsConfig;

    public constructor(private readonly api: ModuleApi) {}

    public async load(): Promise<void> {
        const rawConfig = this.api.config.get(CONFIG_KEY);
        if (!rawConfig) {
            console.debug(`No configuration found for module "${ModuleName}", skipping initialization.`);
            return;
        }

        try {
            this.config = parsePlanePreviewsConfig(rawConfig);
        } catch (error) {
            console.error("[PlanePreviews] Invalid configuration, module disabled", error);
            return;
        }

        this.api.urlPreviews.registerPreviewHandler(buildWorkItemUrlRegex(this.config.instances), this.preview);
    }

    /**
     * Preview handler for work item links. Returning null lets Element fall back to its usual preview.
     */
    private readonly preview: UrlPreviewHandler = async (url) => {
        const workItem = this.config && parseWorkItemUrl(url, this.config.instances);
        if (!workItem) return null;

        // Fetching the work item from Plane comes with the API client.
        return null;
    };
}
