export type CampaignOpportunityNotification = {
  id: string;
  type: 'campaign_opportunity';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  data: {
    campaignId: string;
    campaignTitle: string;
    companyName: string;
    budget: number;
    currency: string;
    niches: string[];
    objective: string;
  };
};

export type CampaignInterestUpdateData = {
  campaignId: string;
  campaignTitle: string;
  companyName: string;
  interest: {
    id: string;
    proposal: string;
    message: string | null;
    status: 'pending' | 'withdrawn' | 'accepted';
    createdAt: string;
  };
};

export type CampaignAcceptedData = CampaignInterestUpdateData;

export type CampaignUnacceptedData = CampaignInterestUpdateData;

export type CampaignAcceptedNotification = {
  id: string;
  type: 'campaign_accepted';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  data: CampaignAcceptedData;
};

export type CampaignUnacceptedNotification = {
  id: string;
  type: 'campaign_unaccepted';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  data: CampaignUnacceptedData;
};

export type PaymentReleasedData = {
  paymentId: string;
  campaignId: string;
  campaignTitle: string;
  companyName: string;
  grossAmount: string;
  platformFee: string;
  netAmount: string;
  currency: string;
};

export type PaymentReleasedNotification = {
  id: string;
  type: 'payment_released';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  data: PaymentReleasedData;
};

export type PaymentHeldInEscrowData = {
  paymentId: string;
  amount: string;
  currency: string;
  payerName: string | null;
  payerBank: string | null;
};

export type PaymentHeldInEscrowNotification = {
  id: string;
  type: 'payment_held_in_escrow';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  data: PaymentHeldInEscrowData;
};

export type PaymentDisputeData = {
  disputeId: string;
  paymentId: string;
  campaignId: string;
  campaignTitle: string;
  companyName: string;
  amount: string;
  currency: string;
  reason: string;
  openedBy: 'brand' | 'creator';
  resolution: 'release_creator' | 'refund_brand' | 'no_action' | null;
};

export type DeliverableRevisionData = {
  campaignId: string;
  campaignTitle: string;
  companyName: string;
  interestId: string;
  submissionId: string;
  feedback: string;
};

export type DeliverableApprovedData = {
  campaignId: string;
  campaignTitle: string;
  companyName: string;
  interestId: string;
  submissionId: string;
};

export type DeliverableRevisionNotification = {
  id: string;
  type: 'deliverable_revision_requested';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  data: DeliverableRevisionData;
};

export type DeliverableApprovedNotification = {
  id: string;
  type: 'deliverable_approved';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  data: DeliverableApprovedData;
};

export type PaymentDisputeOpenedNotification = {
  id: string;
  type: 'payment_dispute_opened';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  data: PaymentDisputeData;
};

export type PaymentDisputeResolvedNotification = {
  id: string;
  type: 'payment_dispute_resolved';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  data: PaymentDisputeData;
};

export type CreatorNotificationPayload =
  | CampaignOpportunityNotification
  | CampaignAcceptedNotification
  | CampaignUnacceptedNotification
  | PaymentReleasedNotification
  | PaymentHeldInEscrowNotification
  | PaymentDisputeOpenedNotification
  | PaymentDisputeResolvedNotification
  | DeliverableRevisionNotification
  | DeliverableApprovedNotification;

export type CampaignOpportunityData = CampaignOpportunityNotification['data'];

export type BusinessCampaignInterestEvent = {
  type: 'campaign_interest';
  campaignId: string;
  campaignTitle: string;
  interestCount: number;
  interest: {
    id: string;
    creatorId: string;
    handle: string;
    niches: string[];
    proposal: string;
    message: string | null;
    status: 'pending' | 'withdrawn' | 'accepted';
    createdAt: string;
    profileImageUrl: string | null;
    followersTotal: number;
    verified: boolean;
  };
};

export type CreatorCampaignAcceptedEvent = {
  type: 'campaign_accepted';
  campaignId: string;
  campaignTitle: string;
  companyName: string;
  interest: {
    id: string;
    proposal: string;
    message: string | null;
    status: 'pending' | 'withdrawn' | 'accepted';
    createdAt: string;
  };
};

export type BusinessPaymentDisputeEvent = {
  type: 'payment_dispute' | 'payment_dispute_resolved';
  disputeId: string;
  paymentId: string;
  campaignId: string;
  campaignTitle: string;
  openedBy?: 'brand' | 'creator';
  reason?: string;
  resolution?: 'release_creator' | 'refund_brand' | 'no_action';
  amount: string;
  currency: string;
};

export type BusinessCampaignInterestData = {
  campaignId: string;
  campaignTitle: string;
  interestCount: number;
  interest: BusinessCampaignInterestEvent['interest'];
};

export type BusinessConversationMessageData = {
  conversationId: string;
  campaignId: string;
  campaignTitle: string;
  creatorHandle: string;
  messagePreview: string;
};

export type BusinessPaymentReceivedData = {
  paymentId: string;
  campaignId: string;
  campaignTitle: string;
  creatorHandle: string;
  amount: string;
  currency: string;
};

export type BusinessPaymentDisputeResolvedData = {
  disputeId: string;
  paymentId: string;
  campaignId: string;
  campaignTitle: string;
  resolution: 'release_creator' | 'refund_brand' | 'no_action';
  amount: string;
  currency: string;
};

export type BusinessDeliverableSubmittedData = {
  campaignId: string;
  campaignTitle: string;
  interestId: string;
  submissionId: string;
  creatorHandle: string;
  summary: string;
};

export type BusinessDisputeRefundCreditedData = {
  transferId: string;
  disputeId: string;
  paymentId: string;
  campaignId: string;
  campaignTitle: string;
  amount: string;
  currency: string;
};

export type BusinessDisputeRefundWiredData = {
  transferId: string;
  disputeId: string;
  paymentId: string;
  campaignId: string;
  campaignTitle: string;
  amount: string;
  currency: string;
  payoutBankName: string | null;
  payoutAccountNumberLast4: string | null;
  payoutAccountName: string | null;
};

export type BusinessCampaignInterestNotification = {
  id: string;
  type: 'campaign_interest';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  data: BusinessCampaignInterestData;
};

export type BusinessConversationMessageNotification = {
  id: string;
  type: 'conversation_message';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  data: BusinessConversationMessageData;
};

export type BusinessPaymentReceivedNotification = {
  id: string;
  type: 'payment_received';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  data: BusinessPaymentReceivedData;
};

export type BusinessPaymentDisputeResolvedNotification = {
  id: string;
  type: 'payment_dispute_resolved';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  data: BusinessPaymentDisputeResolvedData;
};

export type BusinessDeliverableSubmittedNotification = {
  id: string;
  type: 'deliverable_submitted';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  data: BusinessDeliverableSubmittedData;
};

export type BusinessDisputeRefundCreditedNotification = {
  id: string;
  type: 'dispute_refund_credited';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  data: BusinessDisputeRefundCreditedData;
};

export type BusinessDisputeRefundWiredNotification = {
  id: string;
  type: 'dispute_refund_wired';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  data: BusinessDisputeRefundWiredData;
};

export type BusinessNotificationPayload =
  | BusinessCampaignInterestNotification
  | BusinessConversationMessageNotification
  | BusinessPaymentReceivedNotification
  | BusinessPaymentDisputeResolvedNotification
  | BusinessDeliverableSubmittedNotification
  | BusinessDisputeRefundCreditedNotification
  | BusinessDisputeRefundWiredNotification;

export type CreatorPaymentUpdatedPayload = {
  id: string;
  amount: string;
  currency: string;
  status: string;
  escrowStatus: 'held' | 'released' | 'disputed' | 'refunded';
  payerName: string | null;
  payerBank: string | null;
  campaignId: string | null;
  campaignTitle: string | null;
  platformFee: string | null;
  netAmount: string | null;
  approvedAt: string | null;
  releasedAt: string | null;
  createdAt: string;
};

export type CreatorPaymentUpdatedEvent = {
  type: 'payment_updated';
  payment: CreatorPaymentUpdatedPayload;
};

export type CreatorDeliverableUpdatedPayload = {
  id: string;
  campaignId: string;
  interestId: string;
  creatorId: string;
  creatorHandle: string | null;
  status: 'submitted' | 'revision_requested' | 'approved';
  summary: string;
  links: string[];
  notes: string | null;
  brandFeedback: string | null;
  submittedAt: string;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CreatorDeliverableUpdatedEvent = {
  type: 'deliverable_updated';
  submission: CreatorDeliverableUpdatedPayload;
};

export type BusinessDeliverableUpdatedEvent = {
  type: 'deliverable_updated';
  submission: CreatorDeliverableUpdatedPayload;
};
