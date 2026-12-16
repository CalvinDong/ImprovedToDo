import { queryOptions } from "@tanstack/react-query";
import type { ProfileDto } from "@todo/contracts";
import { getJson } from "../../shared/apiHelper";

export const profileQueryOptions = queryOptions({
  queryKey: ["profile"],
  queryFn: () => getJson<ProfileDto>("profile"),
  staleTime: 1000 * 60 * 5,
});
