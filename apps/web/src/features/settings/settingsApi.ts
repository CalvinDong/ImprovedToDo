import { queryOptions } from "@tanstack/react-query";
import type { SettingsDto, UpdateSettingsRequest } from "@todo/contracts";
import { getJson, sendJson } from "../../shared/apiHelper";

export const settingsQueryOptions = queryOptions({
  queryKey: ["settings"],
  queryFn: () => getJson<SettingsDto>("settings"),
  staleTime: 1000 * 60,
});

export function updateSettings(data: UpdateSettingsRequest): Promise<SettingsDto> {
  return sendJson<UpdateSettingsRequest, SettingsDto>("settings", "PATCH", data);
}
