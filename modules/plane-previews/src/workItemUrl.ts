/*
Copyright 2026 Vates

SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE in the repository root for full details.
*/

/**
 * A work item referenced by its readable identifier, from a `/{workspace}/browse/{PROJ-123}/` link, or from a page
 * showing the work item in its side view (`?workItem=PROJ-123`).
 */
export interface WorkItemByIdentifier {
    kind: "identifier";
    /** Origin of the Plane instance. */
    instance: string;
    /** Workspace slug. */
    workspace: string;
    /** Project identifier and sequence number, e.g. `PROJ-123`, upper-cased. */
    identifier: string;
}

/** A work item referenced by ids, from an older `/{workspace}/projects/{projectId}/issues/{issueId}` link. */
export interface WorkItemByIds {
    kind: "ids";
    /** Origin of the Plane instance. */
    instance: string;
    /** Workspace slug. */
    workspace: string;
    /** Project UUID. */
    projectId: string;
    /** Work item UUID. */
    workItemId: string;
}

/** A Plane work item found in a link. */
export type WorkItemRef = WorkItemByIdentifier | WorkItemByIds;

const WORKSPACE = "[A-Za-z0-9_-]+";
const IDENTIFIER = "[A-Za-z0-9]+-[0-9]+";
const UUID = "[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}";

const WORKSPACE_RE = new RegExp(`^${WORKSPACE}$`);
const IDENTIFIER_RE = new RegExp(`^${IDENTIFIER}$`);
const UUID_RE = new RegExp(`^${UUID}$`);

function escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

/**
 * Build the regex given to the URL preview API. It only matches work item links on the configured
 * instances, so links to anything else (other Plane pages, other sites) keep their usual preview.
 * @param instances - origins from the module configuration.
 */
export function buildWorkItemUrlRegex(instances: string[]): RegExp {
    const origins = instances.map(escapeRegExp).join("|");
    const workItemPage = `(?:browse/${IDENTIFIER}|projects/${UUID}/issues/${UUID})/?(?:[?#].*)?`;
    const sideView = `[^?#]+\\?(?:[^#]*&)?workItem=${IDENTIFIER}(?:[&#].*)?`;
    return new RegExp(`^(?:${origins})/${WORKSPACE}/(?:${workItemPage}|${sideView})$`, "i");
}

/**
 * Build a function that finds the instances whose work items a text links to, e.g. a message body.
 * Each link found is checked with {@link parseWorkItemUrl}, so it agrees with the preview handler.
 * @param instances - origins from the module configuration.
 * @returns a function giving the origins of the linked instances, without duplicates.
 */
export function buildWorkItemInstanceFinder(instances: string[]): (text: string) => string[] {
    const origins = instances.map(escapeRegExp).join("|");
    // A link starts after a space, quote or bracket (not inside another URL), and ends after the work item,
    // maybe with a slash, a query or a hash: a longer path is another page. A side view link ends after the
    // `workItem` parameter, maybe with more parameters or a hash.
    const start = `(?<![\\w/.:@%+-])`;
    const workItemPage = `(?:browse/${IDENTIFIER}|projects/${UUID}/issues/${UUID})(?=/?(?:[\\s?#"'<>()[\\].,;:!]|$))`;
    const sideView = `[^\\s?#"'<>]+\\?(?:[^\\s#"'<>]*&)?workItem=${IDENTIFIER}(?=[\\s&#"'<>()[\\].,;:!]|$)`;
    const pattern = `${start}(?:${origins})/${WORKSPACE}/(?:${workItemPage}|${sideView})`;
    return (text) => {
        const found = new Set<string>();
        for (const [link] of text.matchAll(new RegExp(pattern, "gi"))) {
            const workItem = parseWorkItemUrl(link, instances);
            if (workItem) found.add(workItem.instance);
        }
        return [...found];
    };
}

/**
 * Find the work item a link points to.
 * @param link - the URL found in a message.
 * @param instances - origins from the module configuration. Links to any other origin are ignored, so
 *   credentials are only ever used against a configured instance.
 * @returns the work item, or null if the link is not a work item link on a configured instance.
 */
export function parseWorkItemUrl(link: string, instances: string[]): WorkItemRef | null {
    let url: URL;
    try {
        url = new URL(link);
    } catch {
        return null;
    }
    if (!instances.includes(url.origin)) return null;

    const segments = url.pathname.split("/").filter((segment) => segment.length > 0);
    const [workspace] = segments;
    if (!workspace || !WORKSPACE_RE.test(workspace)) return null;

    if (segments.length === 3 && segments[1] === "browse" && IDENTIFIER_RE.test(segments[2])) {
        return { kind: "identifier", instance: url.origin, workspace, identifier: segments[2].toUpperCase() };
    }

    if (
        segments.length === 5 &&
        segments[1] === "projects" &&
        UUID_RE.test(segments[2]) &&
        segments[3] === "issues" &&
        UUID_RE.test(segments[4])
    ) {
        return {
            kind: "ids",
            instance: url.origin,
            workspace,
            projectId: segments[2].toLowerCase(),
            workItemId: segments[4].toLowerCase(),
        };
    }

    // Any page of the workspace can show a work item in its side view.
    const sideViewItem = url.searchParams.get("workItem");
    if (segments.length >= 2 && sideViewItem && IDENTIFIER_RE.test(sideViewItem)) {
        return { kind: "identifier", instance: url.origin, workspace, identifier: sideViewItem.toUpperCase() };
    }

    return null;
}
