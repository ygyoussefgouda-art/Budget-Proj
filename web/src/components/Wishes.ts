import { useQuery } from '@tanstack/react-query';
import { api } from '../api';
import type { Wish } from '../domain/wishes';

/** 4.1.5: the things saved for later, shared by the "Can I afford it?" page and the More list (kept out of the lazy page). */
export const wishesKey = ['wishes'];
export const useWishes = () => useQuery({ queryKey: wishesKey, queryFn: () => api<{ wishes: Wish[] }>('/wishes'), staleTime: 60_000 });
