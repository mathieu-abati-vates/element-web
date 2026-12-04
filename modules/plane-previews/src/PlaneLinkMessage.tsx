/*
Copyright 2026 Vates

SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE in the repository root for full details.
*/

import { Fragment, type JSX, useCallback, useSyncExternalStore } from "react";
import type { I18nApi, Watchable } from "@element-hq/element-web-module-api";
import { TextButton } from "@vector-im/compound-web";

import type { PlaneAccounts } from "./PlaneAccounts";

/** Props of {@link PlaneLinkMessage}. */
export interface PlaneLinkMessageProps {
    /** The message as Element renders it, with its link previews. */
    original: JSX.Element;
    /** Origins of the Plane instances the message links to. */
    instances: string[];
    accounts: PlaneAccounts;
    i18n: I18nApi;
    /** Called when the user asks to connect to an instance. */
    onConnect: (instance: string) => void;
}

/**
 * A message with Plane links: the message itself, then an invitation to connect for each linked
 * instance the user has no valid credential for, and a way to connect to. The invitation shows where the user
 * misses the preview.
 */
export function PlaneLinkMessage({
    original,
    instances,
    accounts,
    i18n,
    onConnect,
}: PlaneLinkMessageProps): JSX.Element {
    useWatched(accounts.changes);
    const invitations = instances
        .filter((instance) => accounts.canConnect(instance))
        .map((instance) => ({ instance, state: accounts.getState(instance) }))
        .filter(({ state }) => state !== "connected");

    return (
        <>
            {/* Element only asks for link previews when it mounts the message: mount it again when the user
                connects, so that the previews use the new credential. */}
            <Fragment key={accounts.revision}>{original}</Fragment>
            {invitations.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
                    {invitations.map(({ instance, state }) => (
                        <TextButton key={instance} size="sm" onClick={() => onConnect(instance)}>
                            {i18n.translate(state === "rejected" ? "reconnect_invitation" : "connect_invitation", {
                                host: new URL(instance).host,
                            })}
                        </TextButton>
                    ))}
                </div>
            )}
        </>
    );
}

/**
 * Re-render when a watchable changes. The module API has `useWatchable`, but its build takes React from the
 * host page (`window.React`), which tests do not have.
 */
function useWatched<T>(watchable: Watchable<T>): T {
    const subscribe = useCallback(
        (onChange: () => void) => {
            watchable.watch(onChange);
            return () => watchable.unwatch(onChange);
        },
        [watchable],
    );
    return useSyncExternalStore(subscribe, () => watchable.value);
}
