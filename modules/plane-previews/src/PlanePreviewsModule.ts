/*
Copyright 2026 Vates

SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE in the repository root for full details.
*/

import type { Api, Module, UrlPreviewHandler } from "@element-hq/element-web-module-api";
import { CONFIG_KEY, parsePlanePreviewsConfig, type PlanePreviewsConfig } from "./config";
import { PlaneApiClient } from "./PlaneApiClient";
import type { PlaneCredentialProvider } from "./PlaneCredentialProvider";
import { WorkItemPreviews } from "./WorkItemPreviews";
import { buildWorkItemUrlRegex, parseWorkItemUrl } from "./workItemUrl";
import { name as ModuleName } from "../package.json";
import Translations from "./translations.json";

type ModuleApi = Pick<Api, "config" | "urlPreviews" | "i18n">;

// Placeholder until users can connect their Plane account: without a credential, every link keeps its usual preview.
const noCredentials: PlaneCredentialProvider = { getAuthHeaders: async () => null };

/**
 * Module that shows authenticated previews of links to Plane work items: each viewer's client fetches
 * the work item with that viewer's own Plane credentials.
 */
export default class PlanePreviewsModule implements Module {
    public static readonly moduleApiVersion = "^2.6.0";

    private config?: PlanePreviewsConfig;
    private previews?: WorkItemPreviews;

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

        const i18n = this.api.i18n.namespaced(CONFIG_KEY);
        for (const [language, translations] of Object.entries(Translations)) {
            i18n.registerLanguage(language, translations);
        }

        this.previews = new WorkItemPreviews(
            new PlaneApiClient(noCredentials),
            (key, variables) => i18n.translate(key, variables),
            isDesktop(),
        );
        this.api.urlPreviews.registerPreviewHandler(buildWorkItemUrlRegex(this.config.instances), this.preview);
    }

    /**
     * Preview handler for work item links. Returning null lets Element fall back to its usual preview.
     */
    private readonly preview: UrlPreviewHandler = async (url) => {
        const workItem = this.config && parseWorkItemUrl(url, this.config.instances);
        if (!workItem || !this.previews) return null;
        return await this.previews.getPreview(url, workItem);
    };
}

/**
 * Whether the module runs in Element Desktop, which exposes `window.electron`. The module API has no
 * platform information.
 */
function isDesktop(): boolean {
    return typeof window !== "undefined" && "electron" in window;
}
