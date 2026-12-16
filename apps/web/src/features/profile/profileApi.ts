import { queryOptions } from "@tanstack/react-query";
import type { ProfileDto, UpdateProfileRequest } from "@todo/contracts";
import { getJson, sendJson } from "../../shared/apiHelper";

export const profileQueryOptions = queryOptions({
  queryKey: ["profile"],
  queryFn: () => getJson<ProfileDto>("profile"),
  staleTime: 1000 * 60 * 5,
});

export function updateProfile(data: UpdateProfileRequest): Promise<ProfileDto> {
  return sendJson<UpdateProfileRequest, ProfileDto>("profile", "PATCH", data);
}

/** Matches the API's limit on a display name. */
export const DISPLAY_NAME_MAX_LENGTH = 50;
