export type MessageResponse = {
  id: string;
  conversationId: string;
  senderType: 'business' | 'creator';
  senderId: string;
  body: string;
  createdAt: string;
};

export type ConversationListItem = {
  id: string;
  campaignId: string;
  campaignTitle: string;
  companyName: string;
  creatorId: string;
  creatorHandle: string;
  creatorProfileImageUrl: string | null;
  lastMessage: MessageResponse | null;
  updatedAt: string;
  createdAt: string;
};

export type ConversationDetail = ConversationListItem & {
  messages: MessageResponse[];
};

export type ConversationMessageEvent = {
  type: 'conversation_message';
  conversationId: string;
  message: MessageResponse;
};
