/*
Copyright 2026 Vates

SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE in the repository root for full details.
*/

import { Watchable } from "@element-hq/element-web-module-api";

import type { OAuthTokens } from "./OAuthTokens";
import type { AccountState, PersonalTokens } from "./PersonalTokens";
import type { PlaneApiClient } from "./PlaneApiClient";
import type { PlaneCredentialProvider } from "./PlaneCredentialProvider";

/**
 * The user's connection to each Plane instance, with a personal API token or through OAuth. The user has one or
 * the other on an instance; OAuth wins if both were stored.
 */
export class PlaneAccounts implements PlaneCredentialProvider {
    /** Increases on any change of credentials or of their state, for the UI and the previews to update. */
    public readonly changes = new Watchable(0);

    /**
     * @param personal - personal tokens, unless the configuration disables them.
     * @param oauth - OAuth tokens, when the configuration has an OAuth app and the platform can use it.
     */
    public constructor(
        private readonly personal: PersonalTokens | undefined,
        private readonly oauth: OAuthTokens | undefined,
    ) {
        const onChange = (): void => {
            this.changes.value += 1;
        };
        personal?.changes.watch(onChange);
        oauth?.changes.watch(onChange);
    }

    /** Increases each time the user connects or disconnects. */
    public get revision(): number {
        return (this.personal?.revision ?? 0) + (this.oauth?.revision ?? 0);
    }

    public async getAuthHeaders(instance: string): Promise<Record<string, string> | null> {
        if (this.oauth?.has(instance)) return await this.oauth.getAuthHeaders(instance);
        return (await this.personal?.getAuthHeaders(instance)) ?? null;
    }

    public getState(instance: string): AccountState {
        if (this.oauth?.has(instance)) return this.oauth.getState(instance);
        return this.personal?.getState(instance) ?? "missing";
    }

    /**
     * After Plane answered 401 or 403, find out whether it refused the user's credential itself, which then needs
     * renewing or replacing.
     */
    public async checkRefusal(instance: string, client: PlaneApiClient): Promise<void> {
        if (this.oauth?.has(instance)) {
            await this.oauth.checkRefusal(instance, (headers) => client.getUser(instance, headers));
        } else {
            await this.personal?.checkRefusal(instance, (token) => client.getApiTokenUser(instance, token));
        }
    }
}
