import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';

export type CreateStaticVirtualAccountInput = {
  email: string;
  txRef: string;
  phoneNumber: string;
  countryCode: string;
  firstName: string;
  lastName: string;
  bvn: string;
  narration: string;
  flutterwaveCustomerId?: string | null;
};

export type NormalizedVirtualAccountResult = {
  flwRef: string;
  orderRef: string;
  accountNumber: string;
  bankName: string;
  note: string | null;
  flutterwaveCustomerId: string | null;
};

export type FlutterwaveBank = {
  id: string;
  code: string;
  name: string;
};

export type ResolvedBankAccount = {
  bankCode: string;
  accountNumber: string;
  accountName: string;
};

type AuthMode = 'v3' | 'v4' | 'none';

type OAuthTokenResponse = {
  access_token: string;
  expires_in: number;
};

type FlutterwaveV4ErrorBody = {
  status?: string;
  message?: string;
  error?: {
    type?: string;
    code?: string;
    message?: string;
    validation_errors?: { field_name?: string; message?: string }[];
  };
};

@Injectable()
export class FlutterwaveService implements OnModuleInit {
  private readonly logger = new Logger(FlutterwaveService.name);
  private readonly webhookHash: string;
  private readonly v3SecretKey: string;
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly environment: 'sandbox' | 'production';
  private readonly v3BaseUrl: string;
  private readonly v4BaseUrl: string;

  private cachedAccessToken: string | null = null;
  private tokenExpiresAt = 0;

  constructor(private readonly config: ConfigService) {
    this.v3SecretKey = (
      this.config.get<string>('FLUTTERWAVE_SECRET_KEY') ?? ''
    ).trim();
    this.clientId = (
      this.config.get<string>('FLUTTERWAVE_CLIENT_ID') ?? ''
    ).trim();
    this.clientSecret = (
      this.config.get<string>('FLUTTERWAVE_CLIENT_SECRET') ??
        this.config.get<string>('FLUTTERWAVE_SECRET_KEY') ??
        ''
    ).trim();
    this.webhookHash = (
      this.config.get<string>('FLUTTERWAVE_WEBHOOK_HASH') ?? ''
    ).trim();
    this.environment =
      this.config.get<string>('FLUTTERWAVE_ENV') === 'production'
        ? 'production'
        : 'sandbox';
    this.v3BaseUrl =
      this.config.get<string>('FLUTTERWAVE_BASE_URL') ??
      'https://api.flutterwave.com/v3';
    this.v4BaseUrl =
      this.config.get<string>('FLUTTERWAVE_V4_BASE_URL') ??
      (this.environment === 'production'
        ? 'https://api.flutterwave.com'
        : 'https://developersandbox-api.flutterwave.com');
  }

  onModuleInit() {
    const mode = this.getAuthMode();

    if (mode === 'none') {
      this.logger.warn(
        'Flutterwave is not configured. Set FLWSECK v3 keys or v4 FLUTTERWAVE_CLIENT_ID + FLUTTERWAVE_CLIENT_SECRET.',
      );
      return;
    }

    if (mode === 'v3') {
      this.logger.log('Flutterwave v3 API credentials loaded');
    } else {
      this.logger.log(
        `Flutterwave v4 OAuth credentials loaded (${this.environment})`,
      );
    }

    if (!this.webhookHash) {
      this.logger.warn('FLUTTERWAVE_WEBHOOK_HASH is not set');
    }
  }

  getAuthMode(): AuthMode {
    if (this.v3SecretKey.startsWith('FLWSECK')) {
      return 'v3';
    }

    if (this.clientId && this.clientSecret) {
      return 'v4';
    }

    return 'none';
  }

  isConfigured(): boolean {
    return this.getAuthMode() !== 'none';
  }

  getConfigStatus(): {
    authMode: AuthMode;
    secretKeySet: boolean;
    secretKeyValid: boolean;
    webhookHashSet: boolean;
    message: string | null;
  } {
    const authMode = this.getAuthMode();
    const secretKeySet = Boolean(this.v3SecretKey || this.clientSecret);
    const secretKeyValid = authMode !== 'none';
    const webhookHashSet = Boolean(this.webhookHash);

    let message: string | null = null;
    if (authMode === 'none') {
      if (this.clientSecret && !this.clientId) {
        message =
          'Flutterwave v4 Client Secret is set but FLUTTERWAVE_CLIENT_ID is missing. Add both from Dashboard → Developers → API credentials.';
      } else {
        message =
          'Flutterwave is not configured. Use v3 FLWSECK_TEST-... or v4 FLUTTERWAVE_CLIENT_ID + FLUTTERWAVE_CLIENT_SECRET in .env.';
      }
    }

    return {
      authMode,
      secretKeySet,
      secretKeyValid,
      webhookHashSet,
      message,
    };
  }

  verifyWebhookHash(headerValue: string | undefined): boolean {
    if (!this.webhookHash) {
      this.logger.warn(
        'FLUTTERWAVE_WEBHOOK_HASH is not set — skipping webhook verification',
      );
      return true;
    }

    return headerValue === this.webhookHash;
  }

  async createStaticVirtualAccount(
    input: CreateStaticVirtualAccountInput,
  ): Promise<NormalizedVirtualAccountResult> {
    const mode = this.getAuthMode();

    if (mode === 'v3') {
      return this.createStaticVirtualAccountV3(input);
    }

    if (mode === 'v4') {
      return this.createStaticVirtualAccountV4(input);
    }

    throw new Error(this.getConfigStatus().message ?? 'Flutterwave is not configured.');
  }

  async listBanks(country = 'NG'): Promise<FlutterwaveBank[]> {
    const mode = this.getAuthMode();

    if (mode === 'v4') {
      return this.listBanksV4(country);
    }

    if (mode === 'v3') {
      return this.listBanksV3(country);
    }

    throw new Error(this.getConfigStatus().message ?? 'Flutterwave is not configured.');
  }

  async resolveBankAccount(
    bankCode: string,
    accountNumber: string,
    currency = 'NGN',
  ): Promise<ResolvedBankAccount> {
    const mode = this.getAuthMode();

    if (mode === 'v4') {
      return this.resolveBankAccountV4(bankCode, accountNumber, currency);
    }

    if (mode === 'v3') {
      return this.resolveBankAccountV3(bankCode, accountNumber);
    }

    throw new Error(this.getConfigStatus().message ?? 'Flutterwave is not configured.');
  }

  private async listBanksV3(country: string): Promise<FlutterwaveBank[]> {
    const response = await fetch(
      `${this.v3BaseUrl}/banks/${country.toUpperCase()}`,
      {
        headers: {
          Authorization: `Bearer ${this.v3SecretKey}`,
          Accept: 'application/json',
        },
      },
    );

    const body = (await response.json()) as {
      status?: string;
      data?: { id: number; code: string; name: string }[];
    };

    if (!response.ok || body.status !== 'success' || !body.data) {
      throw new Error('Failed to fetch banks from Flutterwave (v3)');
    }

    return body.data.map((bank) => ({
      id: String(bank.id),
      code: bank.code,
      name: bank.name,
    }));
  }

  private async listBanksV4(country: string): Promise<FlutterwaveBank[]> {
    const accessToken = await this.getV4AccessToken();
    const response = await fetch(
      `${this.v4BaseUrl}/banks?country=${encodeURIComponent(country.toUpperCase())}`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
          'X-Trace-Id': randomUUID(),
        },
      },
    );

    const body = (await response.json()) as {
      data?: { id: string; code: string; name: string }[];
    };

    if (!response.ok || !body.data?.length) {
      const detail = this.formatFlutterwaveV4Error(
        body as FlutterwaveV4ErrorBody,
        `bank list (HTTP ${response.status})`,
      );
      throw new Error(detail);
    }

    return body.data.map((bank) => ({
      id: bank.id,
      code: bank.code,
      name: bank.name,
    }));
  }

  private async resolveBankAccountV3(
    bankCode: string,
    accountNumber: string,
  ): Promise<ResolvedBankAccount> {
    const response = await fetch(`${this.v3BaseUrl}/accounts/resolve`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.v3SecretKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        account_bank: bankCode,
        account_number: accountNumber,
      }),
    });

    const body = (await response.json()) as {
      status?: string;
      message?: string;
      data?: { account_number: string; account_name: string };
    };

    if (!response.ok || body.status !== 'success' || !body.data?.account_name) {
      throw new Error(
        body.message ?? 'Could not verify this bank account. Check the details and try again.',
      );
    }

    return {
      bankCode,
      accountNumber: body.data.account_number,
      accountName: body.data.account_name,
    };
  }

  private async resolveBankAccountV4(
    bankCode: string,
    accountNumber: string,
    currency: string,
  ): Promise<ResolvedBankAccount> {
    const accessToken = await this.getV4AccessToken();
    const response = await fetch(`${this.v4BaseUrl}/banks/account-resolve`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Trace-Id': randomUUID(),
      },
      body: JSON.stringify({
        currency,
        account: {
          code: bankCode,
          number: accountNumber,
        },
      }),
    });

    const body = (await response.json()) as FlutterwaveV4ErrorBody & {
      data?: {
        bank_code: string;
        account_number: string;
        account_name: string;
      };
    };

    if (!response.ok || !body.data?.account_name) {
      const detail = this.formatFlutterwaveV4Error(
        body,
        `bank account (HTTP ${response.status})`,
      );
      throw new Error(detail);
    }

    return {
      bankCode: body.data.bank_code ?? bankCode,
      accountNumber: body.data.account_number,
      accountName: body.data.account_name,
    };
  }

  async ensureV4Customer(input: {
    email: string;
    phoneNumber: string;
    countryCode: string;
    firstName: string;
    lastName: string;
    flutterwaveCustomerId?: string | null;
  }): Promise<string> {
    if (input.flutterwaveCustomerId) {
      return input.flutterwaveCustomerId;
    }

    const accessToken = await this.getV4AccessToken();
    return this.createOrGetV4Customer(accessToken, input);
  }

  private async createStaticVirtualAccountV3(
    input: CreateStaticVirtualAccountInput,
  ): Promise<NormalizedVirtualAccountResult> {
    const response = await fetch(`${this.v3BaseUrl}/virtual-account-numbers`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.v3SecretKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        email: input.email,
        tx_ref: input.txRef,
        phonenumber: input.phoneNumber,
        is_permanent: true,
        firstname: input.firstName,
        lastname: input.lastName,
        narration: input.narration,
        bvn: input.bvn,
      }),
    });

    const body = (await response.json()) as {
      status: string;
      message?: string;
      data?: {
        flw_ref: string;
        order_ref: string;
        account_number: string;
        bank_name: string;
        note?: string;
        response_message?: string;
      };
    };

    if (!response.ok || body.status !== 'success' || !body.data) {
      throw new Error(
        body.message ??
          body.data?.response_message ??
          'Failed to create Flutterwave virtual account (v3)',
      );
    }

    return {
      flwRef: body.data.flw_ref,
      orderRef: body.data.order_ref,
      accountNumber: body.data.account_number,
      bankName: body.data.bank_name,
      note: body.data.note ?? null,
      flutterwaveCustomerId: null,
    };
  }

  private async createStaticVirtualAccountV4(
    input: CreateStaticVirtualAccountInput,
  ): Promise<NormalizedVirtualAccountResult> {
    const accessToken = await this.getV4AccessToken();
    const customerId =
      input.flutterwaveCustomerId ??
      (await this.createOrGetV4Customer(accessToken, input));

    const response = await fetch(`${this.v4BaseUrl}/virtual-accounts`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Idempotency-Key': randomUUID(),
        'X-Trace-Id': randomUUID(),
      },
      body: JSON.stringify({
        reference: input.txRef,
        customer_id: customerId,
        amount: 0,
        currency: 'NGN',
        account_type: 'static',
        narration: input.narration,
        bvn: input.bvn,
      }),
    });

    const body = (await response.json()) as FlutterwaveV4ErrorBody & {
      data?: {
        id: string;
        account_number: string;
        account_bank_name: string;
        reference: string;
        note?: string;
        customer_id?: string;
      };
    };

    if (!response.ok || !body.data?.account_number) {
      const detail = this.formatFlutterwaveV4Error(
        body,
        `virtual account (HTTP ${response.status})`,
      );
      this.logger.warn(`Flutterwave v4 virtual account failed: ${detail}`);
      throw new Error(detail);
    }

    return {
      flwRef: body.data.id,
      orderRef: body.data.reference,
      accountNumber: body.data.account_number,
      bankName: body.data.account_bank_name,
      note: body.data.note ?? null,
      flutterwaveCustomerId: body.data.customer_id ?? customerId,
    };
  }

  private async createOrGetV4Customer(
    accessToken: string,
    input: {
      email: string;
      phoneNumber: string;
      countryCode: string;
      firstName: string;
      lastName: string;
    },
  ): Promise<string> {
    const response = await fetch(`${this.v4BaseUrl}/customers`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Idempotency-Key': randomUUID(),
        'X-Trace-Id': randomUUID(),
      },
      body: JSON.stringify({
        email: input.email,
        name: {
          first: input.firstName,
          last: input.lastName,
        },
        phone: {
          country_code: this.getDialCode(input.countryCode),
          number: this.formatPhoneForV4(input.countryCode, input.phoneNumber),
        },
      }),
    });

    const body = (await response.json()) as FlutterwaveV4ErrorBody & {
      data?: { id: string };
    };

    if (response.ok && body.data?.id) {
      return body.data.id;
    }

    if (response.status === 409) {
      const existingId = await this.findV4CustomerIdByEmail(
        accessToken,
        input.email,
      );
      if (existingId) {
        return existingId;
      }
    }

    const detail = this.formatFlutterwaveV4Error(
      body,
      `customer (HTTP ${response.status})`,
    );
    this.logger.warn(`Flutterwave v4 customer failed: ${detail}`);
    throw new Error(detail);
  }

  private async findV4CustomerIdByEmail(
    accessToken: string,
    email: string,
  ): Promise<string | null> {
    const response = await fetch(`${this.v4BaseUrl}/customers/search`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Trace-Id': randomUUID(),
      },
      body: JSON.stringify({ email }),
    });

    const body = (await response.json()) as {
      data?: { id: string }[];
    };

    if (!response.ok || !body.data?.length) {
      return null;
    }

    return body.data[0].id;
  }

  private formatFlutterwaveV4Error(
    body: FlutterwaveV4ErrorBody,
    context: string,
  ): string {
    const validationErrors = body.error?.validation_errors ?? [];
    const fieldMessages = validationErrors
      .filter((item) => item.field_name || item.message)
      .map((item) => {
        const field = item.field_name ?? 'field';
        const message = item.message ?? 'invalid';
        return `${field}: ${message}`;
      });

    if (fieldMessages.length > 0) {
      return fieldMessages.join('; ');
    }

    if (body.error?.message) {
      return body.error.message;
    }

    if (body.message) {
      return body.message;
    }

    return `Flutterwave rejected the ${context} request. Check your BVN and try again.`;
  }

  private formatPhoneForV4(countryCode: string, phone: string): string {
    let digits = phone.replace(/\D/g, '');

    if (countryCode.toUpperCase() === 'NG') {
      if (digits.startsWith('234')) {
        digits = digits.slice(3);
      }
      if (digits.startsWith('0')) {
        digits = digits.slice(1);
      }
    }

    return digits;
  }

  private async getV4AccessToken(): Promise<string> {
    const now = Date.now();
    if (this.cachedAccessToken && now < this.tokenExpiresAt - 60_000) {
      return this.cachedAccessToken;
    }

    const response = await fetch(
      'https://idp.flutterwave.com/realms/flutterwave/protocol/openid-connect/token',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: this.clientId,
          client_secret: this.clientSecret,
          grant_type: 'client_credentials',
        }),
      },
    );

    const body = (await response.json()) as OAuthTokenResponse & {
      error_description?: string;
    };

    if (!response.ok || !body.access_token) {
      throw new Error(
        body.error_description ??
          'Failed to authenticate with Flutterwave v4 OAuth',
      );
    }

    this.cachedAccessToken = body.access_token;
    this.tokenExpiresAt = now + body.expires_in * 1000;
    return body.access_token;
  }

  private getDialCode(countryCode: string): string {
    const map: Record<string, string> = {
      NG: '234',
      GH: '233',
      US: '1',
      GB: '44',
    };

    return map[countryCode.toUpperCase()] ?? '234';
  }
}
