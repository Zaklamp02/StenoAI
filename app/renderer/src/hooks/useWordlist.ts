import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ipc, type WordlistEntry } from '@/lib/ipc';
import { unwrap } from '@/lib/result';

export const wordlistKeys = {
  all: ['wordlist'] as const,
};

/** The user's word list: words speech recognition gets wrong, each with an
 *  optional note for the summary model. */
export function useWordlist() {
  return useQuery({
    queryKey: wordlistKeys.all,
    queryFn: async () => unwrap(await ipc().wordlist.get()).entries,
  });
}

/** Saves the whole list; resolves to the cleaned list the backend will read
 *  (empty words and duplicates removed). */
export function useSaveWordlist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (entries: WordlistEntry[]) => unwrap(await ipc().wordlist.set(entries)).entries,
    onSuccess: (entries) => {
      queryClient.setQueryData(wordlistKeys.all, entries);
    },
  });
}
