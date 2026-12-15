import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { CampaignInterest } from '../businesses/entities/campaign-interest.entity';
import { Campaign } from '../businesses/entities/campaign.entity';
import { Business } from '../businesses/entities/business.entity';
import { Creator } from '../creators/entities/creator.entity';
import {
  normalizeProfileImageUrl,
  resolveCreatorHandle,
} from '../creators/utils/creator-handle.util';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { SendMessageDto } from './dto/send-message.dto';
import { StartConversationDto } from './dto/start-conversation.dto';
import { CampaignConversation } from './entities/campaign-conversation.entity';
import { CampaignMessage } from './entities/campaign-message.entity';
import type {
  ConversationDetail,
  ConversationListItem,
  MessageResponse,
} from './messaging.types';

@Injectable()
export class MessagingService {
  constructor(
    @InjectRepository(CampaignConversation)
    private readonly conversationsRepository: Repository<CampaignConversation>,
    @InjectRepository(CampaignMessage)
    private readonly messagesRepository: Repository<CampaignMessage>,
    @InjectRepository(Campaign)
    private readonly campaignsRepository: Repository<Campaign>,
    @InjectRepository(CampaignInterest)
    private readonly interestsRepository: Repository<CampaignInterest>,
    @InjectRepository(Creator)
    private readonly creatorsRepository: Repository<Creator>,
    @InjectRepository(Business)
    private readonly businessesRepository: Repository<Business>,
    private readonly notificationsGateway: NotificationsGateway,
    private readonly notificationsService: NotificationsService,
  ) {}

  async listForBusiness(businessId: string): Promise<ConversationListItem[]> {
    const conversations = await this.conversationsRepository.find({
      where: { businessId },
      order: { updatedAt: 'DESC' },
    });

    return this.mapConversationList(conversations);
  }

  async listForCreator(creatorId: string): Promise<ConversationListItem[]> {
    const conversations = await this.conversationsRepository.find({
      where: { creatorId },
      order: { updatedAt: 'DESC' },
    });

    return this.mapConversationList(conversations);
  }

  async getForBusiness(
    businessId: string,
    conversationId: string,
  ): Promise<ConversationDetail> {
    const conversation = await this.getConversationForBusiness(
      businessId,
      conversationId,
    );

    return this.mapConversationDetail(conversation);
  }

  async getForCreator(
    creatorId: string,
    conversationId: string,
  ): Promise<ConversationDetail> {
    const conversation = await this.getConversationForCreator(
      creatorId,
      conversationId,
    );

    return this.mapConversationDetail(conversation);
  }

  async startForBusiness(
    business: Business,
    dto: StartConversationDto,
  ): Promise<ConversationDetail> {
    const campaign = await this.campaignsRepository.findOne({
      where: { id: dto.campaignId },
    });

    if (!campaign || campaign.businessId !== business.id) {
      throw new NotFoundException('Campaign not found');
    }

    await this.assertAcceptedInterest(dto.campaignId, dto.creatorId);

    const existing = await this.conversationsRepository.findOne({
      where: { campaignId: dto.campaignId, creatorId: dto.creatorId },
    });

    if (existing) {
      await this.createMessage(
        existing,
        'business',
        business.id,
        dto.message.trim(),
      );
      return this.mapConversationDetail(existing);
    }

    const interest = await this.interestsRepository.findOne({
      where: {
        campaignId: dto.campaignId,
        creatorId: dto.creatorId,
        status: 'accepted',
      },
    });

    if (!interest) {
      throw new ForbiddenException(
        'You can only message creators with accepted interest',
      );
    }

    const conversation = this.conversationsRepository.create({
      campaignId: dto.campaignId,
      businessId: business.id,
      creatorId: dto.creatorId,
      interestId: interest.id,
    });

    const savedConversation =
      await this.conversationsRepository.save(conversation);

    await this.createMessage(
      savedConversation,
      'business',
      business.id,
      dto.message.trim(),
    );

    return this.mapConversationDetail(savedConversation);
  }

  async sendFromBusiness(
    business: Business,
    conversationId: string,
    dto: SendMessageDto,
  ): Promise<MessageResponse> {
    const conversation = await this.getConversationForBusiness(
      business.id,
      conversationId,
    );

    await this.assertAcceptedInterest(
      conversation.campaignId,
      conversation.creatorId,
    );

    return this.createMessage(
      conversation,
      'business',
      business.id,
      dto.message.trim(),
    );
  }

  async sendFromCreator(
    creator: Creator,
    conversationId: string,
    dto: SendMessageDto,
  ): Promise<MessageResponse> {
    const conversation = await this.getConversationForCreator(
      creator.id,
      conversationId,
    );

    await this.assertAcceptedInterest(
      conversation.campaignId,
      conversation.creatorId,
    );

    return this.createMessage(
      conversation,
      'creator',
      creator.id,
      dto.message.trim(),
    );
  }

  private async createMessage(
    conversation: CampaignConversation,
    senderType: 'business' | 'creator',
    senderId: string,
    body: string,
  ): Promise<MessageResponse> {
    const message = this.messagesRepository.create({
      conversationId: conversation.id,
      senderType,
      senderId,
      body,
    });

    const saved = await this.messagesRepository.save(message);
    conversation.updatedAt = saved.createdAt;
    await this.conversationsRepository.save(conversation);

    const response = this.toMessageResponse(saved);
    const event = {
      type: 'conversation_message' as const,
      conversationId: conversation.id,
      message: response,
    };

    if (senderType === 'business') {
      this.notificationsGateway.emitConversationMessageToCreator(
        conversation.creatorId,
        event,
      );
    } else {
      this.notificationsGateway.emitConversationMessageToBusiness(
        conversation.businessId,
        event,
      );

      const [campaign, creator] = await Promise.all([
        this.campaignsRepository.findOne({
          where: { id: conversation.campaignId },
        }),
        this.creatorsRepository.findOne({
          where: { id: conversation.creatorId },
        }),
      ]);

      if (campaign && creator) {
        const creatorHandle = `@${resolveCreatorHandle(creator.firstName, creator.handle)}`;
        const preview =
          body.length > 120 ? `${body.slice(0, 117)}…` : body;

        await this.notificationsService.notifyBusinessConversationMessage(
          conversation.businessId,
          'New message from creator',
          `${creatorHandle} sent you a message about "${campaign.title}".`,
          {
            conversationId: conversation.id,
            campaignId: campaign.id,
            campaignTitle: campaign.title,
            creatorHandle,
            messagePreview: preview,
          },
        );
      }
    }

    return response;
  }

  private async getConversationForBusiness(
    businessId: string,
    conversationId: string,
  ): Promise<CampaignConversation> {
    const conversation = await this.conversationsRepository.findOne({
      where: { id: conversationId },
    });

    if (!conversation || conversation.businessId !== businessId) {
      throw new NotFoundException('Conversation not found');
    }

    return conversation;
  }

  private async getConversationForCreator(
    creatorId: string,
    conversationId: string,
  ): Promise<CampaignConversation> {
    const conversation = await this.conversationsRepository.findOne({
      where: { id: conversationId },
    });

    if (!conversation || conversation.creatorId !== creatorId) {
      throw new NotFoundException('Conversation not found');
    }

    return conversation;
  }

  private async assertAcceptedInterest(
    campaignId: string,
    creatorId: string,
  ): Promise<CampaignInterest> {
    const interest = await this.interestsRepository.findOne({
      where: { campaignId, creatorId, status: 'accepted' },
    });

    if (!interest) {
      throw new ForbiddenException(
        'Messaging is only available for accepted creators',
      );
    }

    return interest;
  }

  private async mapConversationList(
    conversations: CampaignConversation[],
  ): Promise<ConversationListItem[]> {
    if (conversations.length === 0) {
      return [];
    }

    const campaignIds = [...new Set(conversations.map((c) => c.campaignId))];
    const creatorIds = [...new Set(conversations.map((c) => c.creatorId))];
    const businessIds = [...new Set(conversations.map((c) => c.businessId))];
    const conversationIds = conversations.map((c) => c.id);

    const [campaigns, creators, businesses, lastMessages] = await Promise.all([
      this.campaignsRepository.find({ where: { id: In(campaignIds) } }),
      this.creatorsRepository.find({ where: { id: In(creatorIds) } }),
      this.businessesRepository.find({ where: { id: In(businessIds) } }),
      this.getLastMessagesForConversations(conversationIds),
    ]);

    const campaignMap = new Map(campaigns.map((c) => [c.id, c]));
    const creatorMap = new Map(creators.map((c) => [c.id, c]));
    const businessMap = new Map(businesses.map((b) => [b.id, b]));

    return conversations.flatMap((conversation) => {
      const campaign = campaignMap.get(conversation.campaignId);
      const creator = creatorMap.get(conversation.creatorId);
      const business = businessMap.get(conversation.businessId);

      if (!campaign || !creator || !business) {
        return [];
      }

      const handle = resolveCreatorHandle(creator.firstName, creator.handle);

      return [
        {
          id: conversation.id,
          campaignId: conversation.campaignId,
          campaignTitle: campaign.title,
          companyName: business.companyName,
          creatorId: creator.id,
          creatorHandle: `@${handle}`,
          creatorProfileImageUrl: this.getCreatorProfileImage(creator),
          lastMessage: lastMessages[conversation.id] ?? null,
          updatedAt: conversation.updatedAt.toISOString(),
          createdAt: conversation.createdAt.toISOString(),
        },
      ];
    });
  }

  private async mapConversationDetail(
    conversation: CampaignConversation,
  ): Promise<ConversationDetail> {
    const [listItem] = await this.mapConversationList([conversation]);
    if (!listItem) {
      throw new NotFoundException('Conversation not found');
    }

    const messages = await this.messagesRepository.find({
      where: { conversationId: conversation.id },
      order: { createdAt: 'ASC' },
    });

    return {
      ...listItem,
      messages: messages.map((message) => this.toMessageResponse(message)),
    };
  }

  private async getLastMessagesForConversations(
    conversationIds: string[],
  ): Promise<Record<string, MessageResponse>> {
    if (conversationIds.length === 0) {
      return {};
    }

    const rows = await this.messagesRepository
      .createQueryBuilder('message')
      .distinctOn(['message.conversationId'])
      .where('message.conversationId IN (:...conversationIds)', {
        conversationIds,
      })
      .orderBy('message.conversationId', 'ASC')
      .addOrderBy('message.createdAt', 'DESC')
      .getMany();

    const map: Record<string, MessageResponse> = {};
    for (const row of rows) {
      map[row.conversationId] = this.toMessageResponse(row);
    }

    return map;
  }

  private getCreatorProfileImage(creator: Creator): string | null {
    if (creator.profileImageUrl) {
      return normalizeProfileImageUrl(creator.profileImageUrl);
    }

    for (const account of Object.values(creator.socialAccounts ?? {})) {
      if (account?.connected && account.avatarUrl) {
        return account.avatarUrl;
      }
    }

    return null;
  }

  private toMessageResponse(message: CampaignMessage): MessageResponse {
    return {
      id: message.id,
      conversationId: message.conversationId,
      senderType: message.senderType,
      senderId: message.senderId,
      body: message.body,
      createdAt: message.createdAt.toISOString(),
    };
  }
}
