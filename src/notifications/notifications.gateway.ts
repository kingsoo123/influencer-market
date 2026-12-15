import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import type { ConversationMessageEvent } from '../messages/messaging.types';
import type {
  BusinessCampaignInterestEvent,
  BusinessDeliverableUpdatedEvent,
  BusinessNotificationPayload,
  BusinessPaymentDisputeEvent,
  CreatorCampaignAcceptedEvent,
  CreatorDeliverableUpdatedEvent,
  CreatorNotificationPayload,
  CreatorPaymentUpdatedEvent,
} from './types/notification.types';

type CreatorSocketData = {
  accountType: 'creator';
  creatorId: string;
};

type BusinessSocketData = {
  accountType: 'business';
  businessId: string;
};

@Injectable()
@WebSocketGateway({
  namespace: '/notifications',
  cors: {
    origin: process.env.FRONTEND_URL ?? 'http://localhost:3000',
    credentials: true,
  },
})
export class NotificationsGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  constructor(
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
  ) {}

  async handleConnection(client: Socket) {
    try {
      const token = this.extractToken(client);
      if (!token) {
        client.disconnect(true);
        return;
      }

      const payload = await this.jwtService.verifyAsync<{
        sub: string;
        email: string;
        accountType?: string;
      }>(token, {
        secret: this.config.getOrThrow<string>('JWT_SECRET'),
      });

      if (payload.accountType === 'business') {
        const businessId = payload.sub;
        client.data = { accountType: 'business', businessId } satisfies BusinessSocketData;
        await client.join(this.businessRoom(businessId));
        return;
      }

      const creatorId = payload.sub;
      client.data = { accountType: 'creator', creatorId } satisfies CreatorSocketData;
      await client.join(this.creatorRoom(creatorId));
    } catch {
      client.disconnect(true);
    }
  }

  handleDisconnect(_client: Socket) {
    // Rooms are cleared automatically.
  }

  emitToCreator(creatorId: string, notification: CreatorNotificationPayload) {
    this.server
      .to(this.creatorRoom(creatorId))
      .emit('notification', notification);
  }

  emitToBusiness(businessId: string, notification: BusinessNotificationPayload) {
    this.server
      .to(this.businessRoom(businessId))
      .emit('notification', notification);
  }

  emitPaymentUpdatedToCreator(
    creatorId: string,
    event: CreatorPaymentUpdatedEvent,
  ) {
    this.server
      .to(this.creatorRoom(creatorId))
      .emit('payment_updated', event);
  }

  emitDeliverableUpdatedToCreator(
    creatorId: string,
    event: CreatorDeliverableUpdatedEvent,
  ) {
    this.server
      .to(this.creatorRoom(creatorId))
      .emit('deliverable_updated', event);
  }

  emitDeliverableUpdatedToBusiness(
    businessId: string,
    event: BusinessDeliverableUpdatedEvent,
  ) {
    this.server
      .to(this.businessRoom(businessId))
      .emit('deliverable_updated', event);
  }

  emitCampaignInterestToBusiness(
    businessId: string,
    event: BusinessCampaignInterestEvent,
  ) {
    this.server.to(this.businessRoom(businessId)).emit('campaign_interest', event);
  }

  emitCampaignAcceptedToCreator(
    creatorId: string,
    event: CreatorCampaignAcceptedEvent,
  ) {
    this.server.to(this.creatorRoom(creatorId)).emit('campaign_accepted', event);
  }

  emitConversationMessageToCreator(
    creatorId: string,
    event: ConversationMessageEvent,
  ) {
    this.server
      .to(this.creatorRoom(creatorId))
      .emit('conversation_message', event);
  }

  emitConversationMessageToBusiness(
    businessId: string,
    event: ConversationMessageEvent,
  ) {
    this.server
      .to(this.businessRoom(businessId))
      .emit('conversation_message', event);
  }

  emitPaymentDisputeToBusiness(
    businessId: string,
    event: BusinessPaymentDisputeEvent,
  ) {
    this.server.to(this.businessRoom(businessId)).emit('payment_dispute', event);
  }

  private creatorRoom(creatorId: string) {
    return `creator:${creatorId}`;
  }

  private businessRoom(businessId: string) {
    return `business:${businessId}`;
  }

  private extractToken(client: Socket): string | null {
    const authToken = client.handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.length > 0) {
      return authToken;
    }

    const queryToken = client.handshake.query?.token;
    if (typeof queryToken === 'string' && queryToken.length > 0) {
      return queryToken;
    }

    const header = client.handshake.headers.authorization;
    if (typeof header === 'string' && header.startsWith('Bearer ')) {
      return header.slice(7);
    }

    return null;
  }
}
