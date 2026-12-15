import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Creator } from '../creators/entities/creator.entity';
import { resolveCreatorHandle } from '../creators/utils/creator-handle.util';
import { NotificationsService } from '../notifications/notifications.service';
import { RequestDeliverableRevisionDto } from './dto/request-deliverable-revision.dto';
import { SubmitDeliverableDto } from './dto/submit-deliverable.dto';
import { Business } from './entities/business.entity';
import {
  CampaignDeliverableSubmission,
  type DeliverableSubmissionStatus,
} from './entities/campaign-deliverable-submission.entity';
import { CampaignInterest } from './entities/campaign-interest.entity';
import { Campaign } from './entities/campaign.entity';

export type DeliverableSubmissionView = {
  id: string;
  campaignId: string;
  interestId: string;
  creatorId: string;
  creatorHandle: string | null;
  status: DeliverableSubmissionStatus;
  summary: string;
  links: string[];
  notes: string | null;
  brandFeedback: string | null;
  submittedAt: string;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

@Injectable()
export class CampaignDeliverablesService {
  constructor(
    @InjectRepository(CampaignDeliverableSubmission)
    private readonly submissionsRepository: Repository<CampaignDeliverableSubmission>,
    @InjectRepository(Campaign)
    private readonly campaignsRepository: Repository<Campaign>,
    @InjectRepository(CampaignInterest)
    private readonly interestsRepository: Repository<CampaignInterest>,
    @InjectRepository(Creator)
    private readonly creatorsRepository: Repository<Creator>,
    private readonly notificationsService: NotificationsService,
  ) {}

  async getForCreator(
    creator: Creator,
    campaignId: string,
  ): Promise<DeliverableSubmissionView | null> {
    const interest = await this.requireAcceptedInterest(campaignId, creator.id);
    const submission = await this.submissionsRepository.findOne({
      where: { interestId: interest.id },
    });

    if (!submission) {
      return null;
    }

    return this.toView(submission, creator);
  }

  async submitForCreator(
    creator: Creator,
    campaignId: string,
    dto: SubmitDeliverableDto,
  ): Promise<DeliverableSubmissionView> {
    const campaign = await this.getCampaign(campaignId);
    const interest = await this.requireAcceptedInterest(campaignId, creator.id);

    const existing = await this.submissionsRepository.findOne({
      where: { interestId: interest.id },
    });

    if (existing?.status === 'approved') {
      throw new BadRequestException(
        'Deliverables are already approved for this campaign.',
      );
    }

    const now = new Date();
    const links = dto.links.map((link) => link.trim()).filter(Boolean);
    const notes = dto.notes?.trim() || null;

    const submission = existing
      ? Object.assign(existing, {
          status: 'submitted' as const,
          summary: dto.summary.trim(),
          links,
          notes,
          brandFeedback: null,
          submittedAt: now,
          reviewedAt: null,
        })
      : this.submissionsRepository.create({
          campaignId: campaign.id,
          interestId: interest.id,
          creatorId: creator.id,
          businessId: campaign.businessId,
          status: 'submitted',
          summary: dto.summary.trim(),
          links,
          notes,
          brandFeedback: null,
          submittedAt: now,
          reviewedAt: null,
        });

    const saved = await this.submissionsRepository.save(submission);

    const handle = `@${resolveCreatorHandle(creator.firstName, creator.handle)}`;
    await this.notificationsService.notifyBusinessDeliverableSubmitted(
      campaign.businessId,
      'Deliverables submitted',
      `${handle} submitted deliverables for "${campaign.title}". Review before releasing escrow.`,
      {
        campaignId: campaign.id,
        campaignTitle: campaign.title,
        interestId: interest.id,
        submissionId: saved.id,
        creatorHandle: handle,
        summary: saved.summary,
      },
    );

    const view = this.toView(saved, creator);
    this.notificationsService.emitBusinessDeliverableUpdated(
      campaign.businessId,
      view,
    );

    return view;
  }

  async listForBusiness(
    business: Business,
    campaignId: string,
  ): Promise<DeliverableSubmissionView[]> {
    await this.getOwnedCampaign(business.id, campaignId);

    const submissions = await this.submissionsRepository.find({
      where: { campaignId },
      order: { submittedAt: 'DESC' },
    });

    return this.mapViews(submissions);
  }

  async getForBusinessByInterest(
    business: Business,
    campaignId: string,
    interestId: string,
  ): Promise<DeliverableSubmissionView | null> {
    await this.getOwnedCampaign(business.id, campaignId);
    await this.requireInterestOnCampaign(campaignId, interestId);

    const submission = await this.submissionsRepository.findOne({
      where: { interestId },
    });

    if (!submission) {
      return null;
    }

    const mapped = await this.mapViews([submission]);
    return mapped[0] ?? null;
  }

  async approveForBusiness(
    business: Business,
    campaignId: string,
    interestId: string,
  ): Promise<DeliverableSubmissionView> {
    const campaign = await this.getOwnedCampaign(business.id, campaignId);
    await this.requireInterestOnCampaign(campaignId, interestId);

    const submission = await this.requireSubmission(interestId);

    if (submission.status !== 'submitted') {
      throw new BadRequestException(
        'Only submitted deliverables can be approved.',
      );
    }

    submission.status = 'approved';
    submission.reviewedAt = new Date();
    submission.brandFeedback = null;

    const saved = await this.submissionsRepository.save(submission);
    const creator = await this.creatorsRepository.findOne({
      where: { id: submission.creatorId },
    });

    if (creator) {
      await this.notificationsService.notifyCampaignDeliverableApproved(
        creator.id,
        'Deliverables approved',
        `${business.companyName} approved your deliverables for "${campaign.title}". They can now release your escrow payment.`,
        {
          campaignId: campaign.id,
          campaignTitle: campaign.title,
          companyName: business.companyName,
          interestId: interestId,
          submissionId: saved.id,
        },
      );
    }

    const mapped = await this.mapViews([saved]);
    if (!mapped[0]) {
      throw new NotFoundException('Deliverable submission not found');
    }

    this.notificationsService.emitCreatorDeliverableUpdated(
      submission.creatorId,
      mapped[0],
    );

    return mapped[0];
  }

  async requestRevisionForBusiness(
    business: Business,
    campaignId: string,
    interestId: string,
    dto: RequestDeliverableRevisionDto,
  ): Promise<DeliverableSubmissionView> {
    const campaign = await this.getOwnedCampaign(business.id, campaignId);
    await this.requireInterestOnCampaign(campaignId, interestId);

    const submission = await this.requireSubmission(interestId);

    if (submission.status !== 'submitted') {
      throw new BadRequestException(
        'Only submitted deliverables can be sent back for revision.',
      );
    }

    submission.status = 'revision_requested';
    submission.reviewedAt = new Date();
    submission.brandFeedback = dto.feedback.trim();

    const saved = await this.submissionsRepository.save(submission);
    const creator = await this.creatorsRepository.findOne({
      where: { id: submission.creatorId },
    });

    if (creator) {
      await this.notificationsService.notifyCampaignDeliverableRevisionRequested(
        creator.id,
        'Revision requested',
        `${business.companyName} requested changes to your deliverables for "${campaign.title}".`,
        {
          campaignId: campaign.id,
          campaignTitle: campaign.title,
          companyName: business.companyName,
          interestId,
          submissionId: saved.id,
          feedback: saved.brandFeedback ?? '',
        },
      );
    }

    const mapped = await this.mapViews([saved]);
    if (!mapped[0]) {
      throw new NotFoundException('Deliverable submission not found');
    }

    this.notificationsService.emitCreatorDeliverableUpdated(
      submission.creatorId,
      mapped[0],
    );

    return mapped[0];
  }

  async requireApprovedForRelease(
    campaignId: string,
    interestId: string,
  ): Promise<void> {
    const submission = await this.submissionsRepository.findOne({
      where: { campaignId, interestId },
    });

    if (!submission) {
      throw new BadRequestException(
        'The creator has not submitted deliverables yet.',
      );
    }

    if (submission.status !== 'approved') {
      throw new BadRequestException(
        'Deliverables must be approved before escrow can be released.',
      );
    }
  }

  async getByInterestIds(
    interestIds: string[],
  ): Promise<Map<string, DeliverableSubmissionView>> {
    if (!interestIds.length) {
      return new Map();
    }

    const submissions = await this.submissionsRepository.find({
      where: { interestId: In(interestIds) },
    });
    const views = await this.mapViews(submissions);

    return new Map(views.map((view) => [view.interestId, view]));
  }

  private async requireSubmission(interestId: string) {
    const submission = await this.submissionsRepository.findOne({
      where: { interestId },
    });

    if (!submission) {
      throw new NotFoundException('Deliverable submission not found');
    }

    return submission;
  }

  private async requireAcceptedInterest(campaignId: string, creatorId: string) {
    const interest = await this.interestsRepository.findOne({
      where: { campaignId, creatorId, status: 'accepted' },
    });

    if (!interest) {
      throw new ForbiddenException(
        'You must be an accepted collaborator on this campaign.',
      );
    }

    return interest;
  }

  private async requireInterestOnCampaign(
    campaignId: string,
    interestId: string,
  ) {
    const interest = await this.interestsRepository.findOne({
      where: { id: interestId, campaignId },
    });

    if (!interest) {
      throw new NotFoundException('Campaign interest not found');
    }

    return interest;
  }

  private async getCampaign(campaignId: string) {
    const campaign = await this.campaignsRepository.findOne({
      where: { id: campaignId },
    });

    if (!campaign) {
      throw new NotFoundException('Campaign not found');
    }

    return campaign;
  }

  private async getOwnedCampaign(businessId: string, campaignId: string) {
    const campaign = await this.campaignsRepository.findOne({
      where: { id: campaignId, businessId },
    });

    if (!campaign) {
      throw new NotFoundException('Campaign not found');
    }

    return campaign;
  }

  private async mapViews(
    submissions: CampaignDeliverableSubmission[],
  ): Promise<DeliverableSubmissionView[]> {
    if (!submissions.length) {
      return [];
    }

    const creatorIds = [...new Set(submissions.map((item) => item.creatorId))];
    const creators = await this.creatorsRepository.find({
      where: { id: In(creatorIds) },
    });
    const creatorMap = new Map(creators.map((creator) => [creator.id, creator]));

    return submissions.map((submission) =>
      this.toView(submission, creatorMap.get(submission.creatorId)),
    );
  }

  private toView(
    submission: CampaignDeliverableSubmission,
    creator?: Creator | null,
  ): DeliverableSubmissionView {
    return {
      id: submission.id,
      campaignId: submission.campaignId,
      interestId: submission.interestId,
      creatorId: submission.creatorId,
      creatorHandle: creator
        ? resolveCreatorHandle(creator.firstName, creator.handle)
        : null,
      status: submission.status,
      summary: submission.summary,
      links: submission.links ?? [],
      notes: submission.notes,
      brandFeedback: submission.brandFeedback,
      submittedAt: submission.submittedAt.toISOString(),
      reviewedAt: submission.reviewedAt?.toISOString() ?? null,
      createdAt: submission.createdAt.toISOString(),
      updatedAt: submission.updatedAt.toISOString(),
    };
  }
}
