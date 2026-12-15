import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BusinessNotification } from './entities/business-notification.entity';
import { CreatorNotification } from './entities/creator-notification.entity';
import { EmailService } from './email.service';
import { NotificationsGateway } from './notifications.gateway';
import type {
  BusinessCampaignInterestData,
  BusinessConversationMessageData,
  BusinessDeliverableSubmittedData,
  BusinessDisputeRefundCreditedData,
  BusinessDisputeRefundWiredData,
  BusinessNotificationPayload,
  BusinessPaymentDisputeResolvedData,
  BusinessPaymentReceivedData,
  CampaignAcceptedData,
  CampaignOpportunityData,
  CampaignUnacceptedData,
  CreatorNotificationPayload,
  CreatorDeliverableUpdatedPayload,
  CreatorPaymentUpdatedPayload,
  DeliverableApprovedData,
  DeliverableRevisionData,
  PaymentDisputeData,
  PaymentHeldInEscrowData,
  PaymentReleasedData,
} from './types/notification.types';

@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(CreatorNotification)
    private readonly notificationsRepository: Repository<CreatorNotification>,
    @InjectRepository(BusinessNotification)
    private readonly businessNotificationsRepository: Repository<BusinessNotification>,
    private readonly notificationsGateway: NotificationsGateway,
    private readonly emailService: EmailService,
  ) {}

  async listForCreator(creatorId: string): Promise<CreatorNotificationPayload[]> {
    const notifications = await this.notificationsRepository.find({
      where: { creatorId },
      order: { createdAt: 'DESC' },
      take: 50,
    });

    return notifications.map((notification) => this.toPayload(notification));
  }

  async countUnread(creatorId: string): Promise<number> {
    return this.notificationsRepository.count({
      where: { creatorId, read: false },
    });
  }

  async markRead(creatorId: string, notificationId: string) {
    const notification = await this.notificationsRepository.findOne({
      where: { id: notificationId, creatorId },
    });

    if (!notification) {
      return null;
    }

    notification.read = true;
    await this.notificationsRepository.save(notification);
    return this.toPayload(notification);
  }

  async markAllRead(creatorId: string) {
    await this.notificationsRepository.update(
      { creatorId, read: false },
      { read: true },
    );

    return { message: 'All notifications marked as read' };
  }

  async notifyCampaignOpportunity(
    creatorId: string,
    title: string,
    message: string,
    data: CampaignOpportunityData,
  ): Promise<CreatorNotificationPayload> {
    const notification = this.notificationsRepository.create({
      creatorId,
      type: 'campaign_opportunity',
      title,
      message,
      data,
      read: false,
    });

    const saved = await this.notificationsRepository.save(notification);
    const payload = this.toPayload(saved);
    this.notificationsGateway.emitToCreator(creatorId, payload);
    return payload;
  }

  async notifyCampaignAccepted(
    creatorId: string,
    title: string,
    message: string,
    data: CampaignAcceptedData,
  ): Promise<CreatorNotificationPayload> {
    const notification = this.notificationsRepository.create({
      creatorId,
      type: 'campaign_accepted',
      title,
      message,
      data,
      read: false,
    });

    const saved = await this.notificationsRepository.save(notification);
    const payload = this.toPayload(saved);
    this.notificationsGateway.emitToCreator(creatorId, payload);
    return payload;
  }

  async notifyCampaignUnaccepted(
    creatorId: string,
    title: string,
    message: string,
    data: CampaignUnacceptedData,
  ): Promise<CreatorNotificationPayload> {
    const notification = this.notificationsRepository.create({
      creatorId,
      type: 'campaign_unaccepted',
      title,
      message,
      data,
      read: false,
    });

    const saved = await this.notificationsRepository.save(notification);
    const payload = this.toPayload(saved);
    this.notificationsGateway.emitToCreator(creatorId, payload);
    return payload;
  }

  async notifyPaymentReleased(
    creatorId: string,
    title: string,
    message: string,
    data: PaymentReleasedData,
  ): Promise<CreatorNotificationPayload> {
    const notification = this.notificationsRepository.create({
      creatorId,
      type: 'payment_released',
      title,
      message,
      data,
      read: false,
    });

    const saved = await this.notificationsRepository.save(notification);
    const payload = this.toPayload(saved);
    this.notificationsGateway.emitToCreator(creatorId, payload);
    return payload;
  }

  async notifyPaymentHeldInEscrow(
    creatorId: string,
    title: string,
    message: string,
    data: PaymentHeldInEscrowData,
  ): Promise<CreatorNotificationPayload> {
    const notification = this.notificationsRepository.create({
      creatorId,
      type: 'payment_held_in_escrow',
      title,
      message,
      data,
      read: false,
    });

    const saved = await this.notificationsRepository.save(notification);
    const payload = this.toPayload(saved);
    this.notificationsGateway.emitToCreator(creatorId, payload);
    return payload;
  }

  async notifyPaymentDisputeOpened(
    creatorId: string,
    title: string,
    message: string,
    data: PaymentDisputeData,
  ): Promise<CreatorNotificationPayload> {
    const notification = this.notificationsRepository.create({
      creatorId,
      type: 'payment_dispute_opened',
      title,
      message,
      data,
      read: false,
    });

    const saved = await this.notificationsRepository.save(notification);
    const payload = this.toPayload(saved);
    this.notificationsGateway.emitToCreator(creatorId, payload);
    return payload;
  }

  async notifyPaymentDisputeResolved(
    creatorId: string,
    title: string,
    message: string,
    data: PaymentDisputeData,
  ): Promise<CreatorNotificationPayload> {
    const notification = this.notificationsRepository.create({
      creatorId,
      type: 'payment_dispute_resolved',
      title,
      message,
      data,
      read: false,
    });

    const saved = await this.notificationsRepository.save(notification);
    const payload = this.toPayload(saved);
    this.notificationsGateway.emitToCreator(creatorId, payload);
    return payload;
  }

  async notifyCampaignDeliverableRevisionRequested(
    creatorId: string,
    title: string,
    message: string,
    data: DeliverableRevisionData,
  ): Promise<CreatorNotificationPayload> {
    const notification = this.notificationsRepository.create({
      creatorId,
      type: 'deliverable_revision_requested',
      title,
      message,
      data,
      read: false,
    });

    const saved = await this.notificationsRepository.save(notification);
    const payload = this.toPayload(saved);
    this.notificationsGateway.emitToCreator(creatorId, payload);
    return payload;
  }

  async notifyCampaignDeliverableApproved(
    creatorId: string,
    title: string,
    message: string,
    data: DeliverableApprovedData,
  ): Promise<CreatorNotificationPayload> {
    const notification = this.notificationsRepository.create({
      creatorId,
      type: 'deliverable_approved',
      title,
      message,
      data,
      read: false,
    });

    const saved = await this.notificationsRepository.save(notification);
    const payload = this.toPayload(saved);
    this.notificationsGateway.emitToCreator(creatorId, payload);
    return payload;
  }

  emitCreatorPaymentUpdated(
    creatorId: string,
    payment: CreatorPaymentUpdatedPayload,
  ): void {
    this.notificationsGateway.emitPaymentUpdatedToCreator(creatorId, {
      type: 'payment_updated',
      payment,
    });
  }

  emitCreatorDeliverableUpdated(
    creatorId: string,
    submission: CreatorDeliverableUpdatedPayload,
  ): void {
    this.notificationsGateway.emitDeliverableUpdatedToCreator(creatorId, {
      type: 'deliverable_updated',
      submission,
    });
  }

  emitBusinessDeliverableUpdated(
    businessId: string,
    submission: CreatorDeliverableUpdatedPayload,
  ): void {
    this.notificationsGateway.emitDeliverableUpdatedToBusiness(businessId, {
      type: 'deliverable_updated',
      submission,
    });
  }

  async listForBusiness(
    businessId: string,
  ): Promise<BusinessNotificationPayload[]> {
    const notifications = await this.businessNotificationsRepository.find({
      where: { businessId },
      order: { createdAt: 'DESC' },
      take: 50,
    });

    return notifications.map((notification) =>
      this.toBusinessPayload(notification),
    );
  }

  async countUnreadForBusiness(businessId: string): Promise<number> {
    return this.businessNotificationsRepository.count({
      where: { businessId, read: false },
    });
  }

  async markReadForBusiness(businessId: string, notificationId: string) {
    const notification = await this.businessNotificationsRepository.findOne({
      where: { id: notificationId, businessId },
    });

    if (!notification) {
      return null;
    }

    notification.read = true;
    await this.businessNotificationsRepository.save(notification);
    return this.toBusinessPayload(notification);
  }

  async markAllReadForBusiness(businessId: string) {
    await this.businessNotificationsRepository.update(
      { businessId, read: false },
      { read: true },
    );

    return { message: 'All notifications marked as read' };
  }

  async notifyBusinessCampaignInterest(
    businessId: string,
    title: string,
    message: string,
    data: BusinessCampaignInterestData,
  ): Promise<BusinessNotificationPayload> {
    const notification = this.businessNotificationsRepository.create({
      businessId,
      type: 'campaign_interest',
      title,
      message,
      data,
      read: false,
    });

    const saved = await this.businessNotificationsRepository.save(notification);
    const payload = this.toBusinessPayload(saved);
    this.notificationsGateway.emitToBusiness(businessId, payload);
    return payload;
  }

  async notifyBusinessConversationMessage(
    businessId: string,
    title: string,
    message: string,
    data: BusinessConversationMessageData,
  ): Promise<BusinessNotificationPayload> {
    const notification = this.businessNotificationsRepository.create({
      businessId,
      type: 'conversation_message',
      title,
      message,
      data,
      read: false,
    });

    const saved = await this.businessNotificationsRepository.save(notification);
    const payload = this.toBusinessPayload(saved);
    this.notificationsGateway.emitToBusiness(businessId, payload);
    return payload;
  }

  async notifyBusinessPaymentReceived(
    businessId: string,
    title: string,
    message: string,
    data: BusinessPaymentReceivedData,
  ): Promise<BusinessNotificationPayload> {
    const notification = this.businessNotificationsRepository.create({
      businessId,
      type: 'payment_received',
      title,
      message,
      data,
      read: false,
    });

    const saved = await this.businessNotificationsRepository.save(notification);
    const payload = this.toBusinessPayload(saved);
    this.notificationsGateway.emitToBusiness(businessId, payload);
    return payload;
  }

  async notifyBusinessPaymentDisputeResolved(
    businessId: string,
    title: string,
    message: string,
    data: BusinessPaymentDisputeResolvedData,
  ): Promise<BusinessNotificationPayload> {
    const notification = this.businessNotificationsRepository.create({
      businessId,
      type: 'payment_dispute_resolved',
      title,
      message,
      data,
      read: false,
    });

    const saved = await this.businessNotificationsRepository.save(notification);
    const payload = this.toBusinessPayload(saved);
    this.notificationsGateway.emitToBusiness(businessId, payload);
    return payload;
  }

  async notifyBusinessDeliverableSubmitted(
    businessId: string,
    title: string,
    message: string,
    data: BusinessDeliverableSubmittedData,
  ): Promise<BusinessNotificationPayload> {
    const notification = this.businessNotificationsRepository.create({
      businessId,
      type: 'deliverable_submitted',
      title,
      message,
      data,
      read: false,
    });

    const saved = await this.businessNotificationsRepository.save(notification);
    const payload = this.toBusinessPayload(saved);
    this.notificationsGateway.emitToBusiness(businessId, payload);
    return payload;
  }

  async notifyBusinessDisputeRefundCredited(
    businessId: string,
    recipientEmail: string,
    title: string,
    message: string,
    data: BusinessDisputeRefundCreditedData,
  ): Promise<BusinessNotificationPayload> {
    const notification = this.businessNotificationsRepository.create({
      businessId,
      type: 'dispute_refund_credited',
      title,
      message,
      data,
      read: false,
    });

    const saved = await this.businessNotificationsRepository.save(notification);
    const payload = this.toBusinessPayload(saved);
    this.notificationsGateway.emitToBusiness(businessId, payload);

    await this.emailService.send({
      to: recipientEmail,
      subject: title,
      text: `${message}\n\nCampaign: ${data.campaignTitle}\nAmount: ${this.formatCurrency(data.amount, data.currency)}\n\nView details in your InfluenceHub dashboard settings.`,
    });

    return payload;
  }

  async notifyBusinessDisputeRefundWired(
    businessId: string,
    recipientEmail: string,
    title: string,
    message: string,
    data: BusinessDisputeRefundWiredData,
  ): Promise<BusinessNotificationPayload> {
    const notification = this.businessNotificationsRepository.create({
      businessId,
      type: 'dispute_refund_wired',
      title,
      message,
      data,
      read: false,
    });

    const saved = await this.businessNotificationsRepository.save(notification);
    const payload = this.toBusinessPayload(saved);
    this.notificationsGateway.emitToBusiness(businessId, payload);

    const bankLabel = data.payoutBankName
      ? `${data.payoutBankName} ····${data.payoutAccountNumberLast4 ?? ''}`
      : 'your payout bank';

    await this.emailService.send({
      to: recipientEmail,
      subject: title,
      text: `${message}\n\nCampaign: ${data.campaignTitle}\nAmount: ${this.formatCurrency(data.amount, data.currency)}\nDestination: ${bankLabel}\n\nView details in your InfluenceHub dashboard settings.`,
    });

    return payload;
  }

  private formatCurrency(amount: string, currency: string): string {
    return new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(Number(amount));
  }

  private toPayload(
    notification: CreatorNotification,
  ): CreatorNotificationPayload {
    const base = {
      id: notification.id,
      title: notification.title,
      message: notification.message,
      read: notification.read,
      createdAt: notification.createdAt.toISOString(),
    };

    if (notification.type === 'campaign_accepted') {
      return {
        ...base,
        type: 'campaign_accepted',
        data: notification.data as CampaignAcceptedData,
      };
    }

    if (notification.type === 'campaign_unaccepted') {
      return {
        ...base,
        type: 'campaign_unaccepted',
        data: notification.data as CampaignUnacceptedData,
      };
    }

    if (notification.type === 'payment_released') {
      return {
        ...base,
        type: 'payment_released',
        data: notification.data as PaymentReleasedData,
      };
    }

    if (notification.type === 'payment_held_in_escrow') {
      return {
        ...base,
        type: 'payment_held_in_escrow',
        data: notification.data as PaymentHeldInEscrowData,
      };
    }

    if (notification.type === 'payment_dispute_opened') {
      return {
        ...base,
        type: 'payment_dispute_opened',
        data: notification.data as PaymentDisputeData,
      };
    }

    if (notification.type === 'payment_dispute_resolved') {
      return {
        ...base,
        type: 'payment_dispute_resolved',
        data: notification.data as PaymentDisputeData,
      };
    }

    if (notification.type === 'deliverable_revision_requested') {
      return {
        ...base,
        type: 'deliverable_revision_requested',
        data: notification.data as DeliverableRevisionData,
      };
    }

    if (notification.type === 'deliverable_approved') {
      return {
        ...base,
        type: 'deliverable_approved',
        data: notification.data as DeliverableApprovedData,
      };
    }

    return {
      ...base,
      type: 'campaign_opportunity',
      data: notification.data as CampaignOpportunityData,
    };
  }

  private toBusinessPayload(
    notification: BusinessNotification,
  ): BusinessNotificationPayload {
    const base = {
      id: notification.id,
      title: notification.title,
      message: notification.message,
      read: notification.read,
      createdAt: notification.createdAt.toISOString(),
    };

    if (notification.type === 'conversation_message') {
      return {
        ...base,
        type: 'conversation_message',
        data: notification.data as BusinessConversationMessageData,
      };
    }

    if (notification.type === 'payment_received') {
      return {
        ...base,
        type: 'payment_received',
        data: notification.data as BusinessPaymentReceivedData,
      };
    }

    if (notification.type === 'payment_dispute_resolved') {
      return {
        ...base,
        type: 'payment_dispute_resolved',
        data: notification.data as BusinessPaymentDisputeResolvedData,
      };
    }

    if (notification.type === 'deliverable_submitted') {
      return {
        ...base,
        type: 'deliverable_submitted',
        data: notification.data as BusinessDeliverableSubmittedData,
      };
    }

    if (notification.type === 'dispute_refund_credited') {
      return {
        ...base,
        type: 'dispute_refund_credited',
        data: notification.data as BusinessDisputeRefundCreditedData,
      };
    }

    if (notification.type === 'dispute_refund_wired') {
      return {
        ...base,
        type: 'dispute_refund_wired',
        data: notification.data as BusinessDisputeRefundWiredData,
      };
    }

    return {
      ...base,
      type: 'campaign_interest',
      data: notification.data as BusinessCampaignInterestData,
    };
  }
}
