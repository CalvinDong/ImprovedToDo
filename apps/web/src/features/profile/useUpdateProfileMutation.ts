import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { UpdateProfileRequest } from "@todo/contracts";
import { profileQueryOptions, updateProfile } from "./profileApi";

/** Shows a change straight away, and puts it back if the API refuses it. */
export function useUpdateProfileMutation() {
  const queryClient = useQueryClient();
  const { queryKey } = profileQueryOptions;

  return useMutation({
    mutationFn: updateProfile,

    onMutate: async (changes: UpdateProfileRequest) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData(queryKey);
      queryClient.setQueryData(queryKey, (old) => old && { ...old, ...changes });
      return { previous };
    },

    onError: (_error, _changes, context) => {
      if (context?.previous) queryClient.setQueryData(queryKey, context.previous);
    },

    onSuccess: (profile) => queryClient.setQueryData(queryKey, profile),
  });
}
