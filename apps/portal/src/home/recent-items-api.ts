import type { RecentItem, RecentItemReference } from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";

export const getRecentItems = (): Promise<{ items: RecentItem[] }> =>
  pantryApiClient.GET("/api/me/recent-items").then(unwrapApiResponse);

export const recordRecentItem = (item: RecentItemReference): Promise<{ items: RecentItem[] }> =>
  pantryApiClient
    .POST("/api/me/recent-items", {
      body: {
        item:
          item.id === undefined
            ? { type: item.type, link: item.link }
            : { type: item.type, id: item.id, link: item.link },
      },
    })
    .then(unwrapApiResponse);
