import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

type SendEmailInput = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  constructor(private readonly config: ConfigService) {}

  async send(input: SendEmailInput): Promise<void> {
    const apiKey = this.config.get<string>('RESEND_API_KEY');
    const from = this.config.get<string>(
      'EMAIL_FROM',
      'InfluenceHub <notifications@influencehub.com>',
    );

    if (!apiKey) {
      this.logger.log(
        `[email:dev] To: ${input.to} | Subject: ${input.subject}\n${input.text}`,
      );
      return;
    }

    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [input.to],
          subject: input.subject,
          text: input.text,
          html:
            input.html ??
            `<div style="font-family:sans-serif;line-height:1.5;color:#111">${input.text
              .split('\n')
              .map((line) => `<p>${this.escapeHtml(line)}</p>`)
              .join('')}</div>`,
        }),
      });

      if (!response.ok) {
        const body = await response.text();
        this.logger.warn(`Failed to send email to ${input.to}: ${body}`);
      }
    } catch (error) {
      this.logger.warn(
        `Failed to send email to ${input.to}: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
