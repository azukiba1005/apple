export declare const SLACK_API_BASE: string;
export declare const SLACK_SIGNATURE_VERSION: string;
export declare const SLACK_MAX_TIMESTAMP_SKEW_SECONDS: number;
export declare const SLACK_ACTION_APPROVE_APP: string;
export declare const SLACK_ACTION_REJECT_APP: string;
export declare const SLACK_ACTION_OPEN_PORTAL: string;
export declare const SLACK_REVIEW_BLOCK_ID: string;

export type NotificationProviderMode = 'auto' | 'slack' | 'discord' | 'both' | 'none';

export declare function isPlaceholderSlackValue(raw: unknown): boolean;
export declare function resolveSlackBotToken(env?: Record<string, unknown>): string;
export declare function resolveSlackChannelId(
  env?: Record<string, unknown>,
  explicitChannelId?: string,
): string;
export declare function resolveSlackSigningSecret(env?: Record<string, unknown>): string;
export declare function resolveSlackWebhookUrl(env?: Record<string, unknown>): string;
export declare function isSlackBotConfigured(env?: Record<string, unknown>): boolean;
export declare function isSlackWebhookConfigured(env?: Record<string, unknown>): boolean;
export declare function isSlackConfigured(env?: Record<string, unknown>): boolean;
export declare function resolveNotificationTargets(
  env?: Record<string, unknown>,
  opts?: { discordConfigured?: boolean },
): {
  providerMode: NotificationProviderMode;
  slack: boolean;
  discord: boolean;
};

export declare function escapeSlackMrkdwn(raw: unknown): string;
export declare function buildSlackApplicationPayload(args: {
  application: Record<string, any>;
  source?: 'web' | 'slack' | 'discord';
  accessSync?: Record<string, any> | null;
  emailDelivery?: Record<string, any> | null;
  portalUrl?: string;
  includeComponents?: boolean;
}): {
  text: string;
  blocks: Array<Record<string, any>>;
};

export declare function sendSlackNotification(args: {
  text: string;
  blocks?: Array<Record<string, any>>;
  channelId?: string;
  env?: Record<string, unknown>;
}): Promise<{
  sent: boolean;
  skipped: boolean;
  mode: 'bot' | 'webhook' | 'none';
  channelId: string | null;
  messageTs: string | null;
}>;

export interface DataHealthIssueProduct {
  id: string;
  name?: string;
  category?: string;
  releaseDate?: string | null;
  isDiscontinued?: boolean;
  missingFields?: string[];
}

export declare function buildDataHealthAlertSlackPayload(args?: {
  missingMasterProducts?: DataHealthIssueProduct[];
  incompleteCurrentProducts?: DataHealthIssueProduct[];
  source?: string;
}): {
  text: string;
  blocks: Array<Record<string, any>>;
};

export declare function sendDataHealthAlertSlack(
  env?: Record<string, unknown>,
  args?: {
    missingMasterProducts?: DataHealthIssueProduct[];
    incompleteCurrentProducts?: DataHealthIssueProduct[];
    source?: string;
  },
): Promise<{
  sent: boolean;
  skipped: boolean;
  mode: 'bot' | 'webhook' | 'none';
  channelId: string | null;
  messageTs: string | null;
}>;

export declare function sendSlackApplicationNotification(args: {
  application: Record<string, any>;
  env?: Record<string, unknown>;
  portalUrl?: string;
}): Promise<{
  sent: boolean;
  skipped: boolean;
  mode: 'bot' | 'webhook' | 'none';
  channelId: string | null;
  messageTs: string | null;
}>;

export declare function updateSlackMessageOnReview(args: {
  slackChannelId?: string | null;
  slackMessageTs?: string | null;
  payload: { text: string; blocks?: Array<Record<string, any>> };
  env?: Record<string, unknown>;
}): Promise<{ updated: boolean; skipped: boolean; error?: string }>;

export declare function postSlackInteractionResponseUrl(
  responseUrl: string,
  body: Record<string, any>,
): Promise<{ ok: boolean; skipped?: boolean; error?: string }>;

export declare function verifySlackSignature(args: {
  rawBody: string;
  signature: string;
  timestamp: string;
  signingSecret: string;
  nowEpochSeconds?: number;
  maxSkewSeconds?: number;
}): Promise<boolean>;
