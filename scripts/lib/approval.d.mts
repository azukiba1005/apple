import type { NotificationProviderMode } from './slack.mjs';

export declare const DEFAULT_PORTAL_APPLICATIONS_URL: string;

export declare function mapApplicationRow(row: unknown): Record<string, any> | null;
export declare function verifyTurnstileToken(args: {
  token: unknown;
  remoteIp?: string;
  env?: Record<string, unknown>;
}): Promise<{
  verified: boolean;
  skipped: boolean;
  hostname?: string;
  action?: string;
  errorCodes?: string[];
}>;
export declare function buildPortalApplicationsUrl(originUrl?: string): string;
export declare function isResendConfigured(env?: Record<string, unknown>): boolean;
export declare function buildApprovalEmailContent(args: {
  applicantName: string;
  email: string;
  developersUrl?: string;
  termsUrl?: string;
  privacyUrl?: string;
}): { subject: string; text: string; html: string };
export declare function sendApprovalEmailViaResend(args: {
  email: string;
  applicantName: string;
  env?: Record<string, unknown>;
  originUrl?: string;
}): Promise<{
  sent: boolean;
  skipped: boolean;
  reason?: string;
  emailId?: string | null;
  error?: string;
}>;
export declare function buildDiscordApplicationPayload(args: {
  application: Record<string, any>;
  source?: 'web' | 'slack' | 'discord';
  accessSync?: Record<string, any> | null;
  emailDelivery?: Record<string, any> | null;
  portalUrl?: string;
  includeComponents?: boolean;
}): Record<string, any>;
export declare function isDiscordBotConfigured(env?: Record<string, unknown>): boolean;
export declare function isDiscordWebhookConfigured(env?: Record<string, unknown>): boolean;
export declare function isDiscordConfigured(env?: Record<string, unknown>): boolean;
export declare function sendDiscordApplicationNotification(args: {
  application: Record<string, any>;
  env?: Record<string, unknown>;
  originUrl?: string;
}): Promise<{
  sent: boolean;
  skipped?: boolean;
  mode: 'bot' | 'webhook' | 'none';
  messageId: string | null;
}>;
export declare function dispatchApplicationNotifications(args: {
  db?: unknown;
  application: Record<string, any>;
  env?: Record<string, unknown>;
  originUrl?: string;
}): Promise<{
  providerMode: NotificationProviderMode;
  anySent: boolean;
  slack: {
    sent: boolean;
    skipped: boolean;
    mode: 'bot' | 'webhook' | 'none';
    channelId: string | null;
    messageTs: string | null;
    error?: string;
  };
  discord: {
    sent: boolean;
    skipped?: boolean;
    mode: 'bot' | 'webhook' | 'none';
    messageId: string | null;
    error?: string;
  };
}>;
export declare function updateDiscordMessageOnWebReview(args: {
  discordMessageId: string;
  payload: Record<string, any>;
  env?: Record<string, unknown>;
}): Promise<{ updated: boolean; skipped: boolean; error?: string }>;
export declare function reviewApiApplication(args: {
  db: unknown;
  env?: Record<string, unknown>;
  applicationId: string;
  action: 'approve' | 'reject';
  reviewerLabel: string;
  rejectReason?: string;
  source?: 'web' | 'slack' | 'discord';
  originUrl?: string;
}): Promise<Record<string, any>>;
export declare function verifyDiscordEd25519Signature(args: {
  rawBody: string;
  signatureHex: string;
  timestamp: string;
  publicKeyHex: string;
}): Promise<boolean>;
