/**
 * 3.0.0 Phase D: friends, loan requests and the inbox (docs/PLAN-3.0.md, Part 3). Shared React Query hooks.
 * Online only: the server keeps these between two accounts.
 */
import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export interface Friend { id: number; userId: number; username: string; avatarUrl?: string | null }
export interface FriendsList { friends: Friend[]; incoming: Friend[]; outgoing: Friend[] }
export type LoanRequestStatus = 'requested' | 'approved' | 'declined' | 'cancelled' | 'sent' | 'received';
export interface LoanRequest {
  id: number;
  /** true = a friend asks me (I'm the lender). */
  incoming: boolean;
  friendId: number;
  friend: string;
  amount: number;
  note: string;
  status: LoanRequestStatus;
  reason: string;
  hasProof: boolean;
  createdAt: string;
  updatedAt: string;
}
export interface InboxItem { key: string; kind: string; name: string; amount?: number; id: number; action: boolean; group?: string }

export const useFriends = () => useQuery({ queryKey: ['friends'], queryFn: () => api<FriendsList>('/friends'), staleTime: 30_000 });
export const useLoanRequests = () => useQuery({ queryKey: ['loan-requests'], queryFn: () => api<{ requests: LoanRequest[] }>('/loan-requests') });

/**
 * What needs attention (friend requests, loan requests, group invitations). There is no push server, so it is
 * checked when the app opens, when it comes back to the screen, and about once a minute while it's open.
 */
export const useInbox = (enabled = true) =>
  useQuery({
    queryKey: ['inbox'],
    queryFn: () => api<{ items: InboxItem[] }>('/inbox'),
    enabled,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    staleTime: 20_000,
    retry: false,
  });
