/*
Copyright 2026 Vates

SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE in the repository root for full details.
*/

import { PlaneApiError } from "./PlaneApiError";
import type { PlaneApiClient } from "./PlaneApiClient";
import type { PlaneProject } from "./planeApiSchemas";
import { TtlCache } from "./TtlCache";
import { toUrlPreview, type Translate, type UrlPreview } from "./workItemPreview";
import type { WorkItemRef } from "./workItemUrl";

/** What came of loading a preview: it decides how long the result is kept. */
type Outcome = "found" | "denied" | "unavailable";

interface LoadedPreview {
    preview: UrlPreview | null;
    outcome: Outcome;
}

/**
 * How long each outcome is kept. Element only asks again for a preview when it renders the event again (e.g.
 * when the user comes back to the room), so a longer time costs little freshness and saves requests to Plane.
 * - found: the work item preview.
 * - denied: Plane refused the user; access rarely changes.
 * - unavailable: no credential, Plane unreachable or rate limited; worth trying again soon.
 */
const PREVIEW_TTL_MS: Record<Outcome, number> = {
    found: 5 * 60_000,
    denied: 15 * 60_000,
    unavailable: 60_000,
};
/** How long a project is kept. Projects are rarely renamed. */
const PROJECT_TTL_MS = 10 * 60_000;
const MAX_CACHED = 500;

/**
 * Builds work item previews, with a cache.
 * The cache is needed: Element does not cache module previews, and asks for them again each time an event
 * showing the link is rendered.
 */
export class WorkItemPreviews {
    private readonly previews = new TtlCache<LoadedPreview>(({ outcome }) => PREVIEW_TTL_MS[outcome], MAX_CACHED);
    private readonly projects = new TtlCache<PlaneProject | null>(PROJECT_TTL_MS, MAX_CACHED);

    /**
     * @param showTooltipOnLink - whether the platform lacks a tooltip on links (see `UrlPreview`).
     * @param onCredentialRefused - called with the instance when Plane answers 401 or 403, which may mean that
     *   the user's credential is no longer valid, or only that the user cannot see the work item.
     */
    public constructor(
        private readonly client: PlaneApiClient,
        private readonly translate: Translate,
        private readonly showTooltipOnLink: boolean,
        private readonly onCredentialRefused: (instance: string) => void = () => {},
    ) {}

    /**
     * Get the preview of a work item.
     * @param link - the previewed URL; links that differ only by query or hash share one cached preview.
     * @returns the preview, or null when the user cannot see the work item or Plane cannot be reached, so that
     *   Element falls back to its usual preview.
     */
    public async getPreview(link: string, ref: WorkItemRef): Promise<UrlPreview | null> {
        const { preview } = await this.previews.get(workItemKey(ref), () => this.loadPreview(link, ref));
        return preview && { ...preview, link };
    }

    /** Forget every cached preview and project, e.g. when the user's credentials change. */
    public clear(): void {
        this.previews.clear();
        this.projects.clear();
    }

    private async loadPreview(link: string, ref: WorkItemRef): Promise<LoadedPreview> {
        try {
            const workItem = await this.client.getWorkItem(ref);
            if (!workItem) {
                console.debug(`[PlanePreviews] No Plane credential for ${ref.instance}`);
                return { preview: null, outcome: "unavailable" };
            }

            const projectKey = `${ref.instance}/${ref.workspace}/${workItem.project}`;
            const project = await this.projects.get(projectKey, () =>
                this.client.getProject(ref.instance, ref.workspace, workItem.project),
            );
            if (!project) return { preview: null, outcome: "unavailable" };

            return {
                preview: toUrlPreview(link, workItem, project, this.translate, this.showTooltipOnLink),
                outcome: "found",
            };
        } catch (error) {
            if (error instanceof PlaneApiError && error.isAccessDenied) {
                console.debug("[PlanePreviews] Plane refused access to the work item", error);
                if (error.status !== 404) this.onCredentialRefused(ref.instance);
                return { preview: null, outcome: "denied" };
            }
            if (error instanceof PlaneApiError && error.isRateLimited) {
                console.debug("[PlanePreviews] Plane rate limit reached, waiting", error);
            } else {
                console.warn("[PlanePreviews] Could not load the work item", error);
            }
            return { preview: null, outcome: "unavailable" };
        }
    }
}

function workItemKey(ref: WorkItemRef): string {
    const id = ref.kind === "identifier" ? ref.identifier : `${ref.projectId}/${ref.workItemId}`;
    return `${ref.instance}/${ref.workspace}/${id}`;
}
