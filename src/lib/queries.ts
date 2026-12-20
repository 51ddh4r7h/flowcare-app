import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query'
import { getBootstrap } from '~/server/fns'

/** One bootstrap query holds the profile, replay cursor, participants and dataset metadata. */
export const bootstrapQuery = queryOptions({
  queryKey: ['bootstrap'] as const,
  queryFn: () => getBootstrap(),
  staleTime: 15_000,
})

export function useBootstrap() {
  return useQuery(bootstrapQuery)
}

export function useInvalidateBootstrap() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: bootstrapQuery.queryKey })
}
