export type EscrowStatus = 'held' | 'released' | 'disputed' | 'refunded';

export const PLATFORM_COMMISSION_RATE = 0.15;

export type DisputeStatus = 'open' | 'under_review' | 'resolved';

export type DisputeOpenedBy = 'brand' | 'creator';

export type DisputeResolution =
  | 'release_creator'
  | 'refund_brand'
  | 'no_action';

export const DISPUTE_REASONS = [
  'deliverables_not_met',
  'scope_dispute',
  'quality_issue',
  'payment_issue',
  'other',
] as const;

export type DisputeReason = (typeof DISPUTE_REASONS)[number];
