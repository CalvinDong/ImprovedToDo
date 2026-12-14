import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { UpdateSettingsRequest } from "@todo/contracts";
import { settingsQueryOptions, updateSettings } from "./settingsApi";

const mutationKey = ["updateSettings"];

export function useUpdateSettingsMutation() {
  const queryClient = useQueryClient();
  const { queryKey } = settingsQueryOptions;

  return useMutation({
    mutationKey,
    mutationFn: updateSettings,
    // Saves one change at a time, so that the last one made is the one that stays.
    scope: { id: "settings" },

    onMutate: async (changes: UpdateSettingsRequest) => {
      await queryClient.cancelQueries({ queryKey });

      const previousSettings = queryClient.getQueryData(queryKey);
      queryClient.setQueryData(queryKey, (old) => old && { ...old, ...changes });

      return { previousSettings };
    },

    onError: (_error, _changes, context) => {
      queryClient.setQueryData(queryKey, context?.previousSettings);
    },

    onSettled: () => {
      // While another change is waiting, the server's answer would be out of date.
      if (queryClient.isMutating({ mutationKey }) === 1) {
        queryClient.invalidateQueries({ queryKey });
      }
    },
  });
}
