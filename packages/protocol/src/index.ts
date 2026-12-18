/**
 * @lablo/protocol: the zod schemas and types the TV app and the backend share (architecture.md
 * §3.2-3.4). Built on `zod/mini`, whose functions tree-shake, so a TV bundle carries only the
 * schemas it uses; RELAY step 29b2a proved them on Chromium 53, 56 and 68 (the samples run by
 * the vectors page, `@lablo/protocol/check-samples`).
 *
 * Imports nothing internal (CLAUDE.md "Package boundaries").
 */
export {
  appVersion,
  base64UrlLength,
  base64UrlRange,
  bytes16,
  bytes32,
  country,
  epochMs,
  link,
  MAC_BYTES,
  nonce24,
  platform,
  platformName,
  PLATFORMS,
  signature64,
  text,
} from './wire';
export type { Platform } from './wire';

export {
  BLOCKLIST_MAX,
  CONFIG_DOC_MAX_CHARS,
  configDocSchema,
  configMessage,
  configResponseSchema,
  KILL_MODES,
  killRule,
  LICENCE_RULES_MAX,
  LICENCE_TOKEN_KEYS_MAX,
  OFFER_COUNTRIES_MAX,
  licencePolicy,
  licenceRule,
  licenceWebRule,
  ruleId,
  ruleMatch,
  signedConfigSchema,
  SPEED_TEST_MAX_BYTES,
  SPEED_TEST_MIN_BYTES,
  speedTest,
  tunables,
  tvConfigDocSchema,
  versionRange,
} from './config';
export type { ConfigDoc, ConfigResponse, KillMode, LicencePolicy, SignedConfig, TvConfigDoc } from './config';

export {
  BLOCK_REASONS,
  STOP_NOTICE_DAYS,
  WARN_DAYS_MAX,
  licenceWarnSchema,
  codeLicenceSchema,
  householdSeatRequestSchema,
  LICENCE_DEV_SEED_LABEL,
  LICENCE_KINDS,
  LICENCE_PLATFORMS,
  LICENCE_PRODUCTS,
  LICENCE_SEATS_MAX,
  LICENCE_STATES,
  LICENCE_STORES,
  LICENCE_TOKEN_MAX_CHARS,
  LICENCE_TOKEN_MAX_DAYS,
  RECEIPT_TOKEN,
  licenceCheckRequestSchema,
  licenceRedeemRequestSchema,
  licenceRefundRequestSchema,
  licenceSchema,
  licenceTokenDocSchema,
  licenceTokenResponseSchema,
  tokenRefundSchema,
  paymentStartRequestSchema,
  purchaseRequestSchema,
  SAMSUNG_LIST_PAGES_MAX,
  SAMSUNG_ZONES,
  samsungListRequestSchema,
  samsungListResponseSchema,
  SEAT_LABEL_CT_MAX_CHARS,
  SEAT_LABEL_MAX_BYTES,
  SEAT_REMOVALS_DAYS,
  SEAT_REMOVALS_MAX,
  sealedLabelSchema,
  seatListRequestSchema,
  seatListResponseSchema,
  seatRemoveRefusalSchema,
  seatRemoveRequestSchema,
  seatSchema,
  storeRef,
  voucherCode,
  WEB_PRODUCTS,
} from './licence';
export type {
  CodeLicence,
  HouseholdSeatRequest,
  Licence,
  LicenceCheckRequest,
  LicenceKind,
  LicencePlatform,
  LicenceProduct,
  LicenceRedeemRequest,
  LicenceState,
  BlockReason,
  LicenceWarn,
  LicenceStore,
  LicenceTokenDoc,
  LicenceTokenResponse,
  PaymentStartRequest,
  PurchaseRequest,
  SamsungListRequest,
  SamsungListResponse,
  SamsungZone,
  SealedLabel,
  Seat,
  SeatListRequest,
  SeatListResponse,
  SeatRemoveRefusal,
  SeatRemoveRequest,
  LicenceRefundRequest,
  TokenRefund,
  WebProduct,
} from './licence';

export { TV_DATA_PAGE_MS, TV_DATA_TOKEN, TV_ERASE_KEPT, telemetryEraseRequestSchema, tvDataRequestSchema, tvEraseResponseSchema } from './tv-data';
export type { TelemetryEraseRequest, TvDataRequest, TvDataResponse, TvEraseKept, TvEraseResponse, TvHeld, TvHeldAgreement, TvHeldCountry, TvHeldHousehold, TvHeldLicence, TvHeldRow, TvHeldSeat } from './tv-data';

export { compareVersions, licenceRuleFor, matchesRule, offeredIn, RULE_DAY_MS, trialEndsAt, versionParts } from './rules';
export type { OfferedCountries, RuleInput, RuleMatch } from './rules';

export {
  pairCode,
  pairCreateRequestSchema,
  pairCreateResponseSchema,
  PAIR_BODY_MAX_BYTES,
  PAIR_CT_MAX_CHARS,
  PAIR_EPG_MAX,
  PAIR_FILE_MAX_BYTES,
  PAIR_PAYLOAD_MAX_BYTES,
  PAIR_STATUSES,
  PAIR_CHECK_STATUSES,
  PAIR_LINK_STATUSES,
  PAIR_PURPOSES,
  pairFileSchema,
  pairFileUrlResponseSchema,
  pairPayloadSchema,
  pairPollResponseSchema,
  pairProgressResponseSchema,
  pairSourceSchema,
  pairStatusFits,
  pairStatusRequestSchema,
  pairTvKeyResponseSchema,
  pairUploadRequestSchema,
  pairUploadResponseSchema,
  presignedUrlSchema,
  sealedPayloadSchema,
} from './pairing';
export type {
  PairCreateRequest,
  PairCreateResponse,
  PairFile,
  PairFileUrlResponse,
  PairPayload,
  PairPollResponse,
  PairProgressResponse,
  PairPurpose,
  PairSource,
  PairStatus,
  PairStatusRequest,
  PairTvKeyResponse,
  PairUploadRequest,
  PairUploadResponse,
  SealedPayloadWire,
} from './pairing';

export { BACKUP_BODY_MAX_BYTES, BACKUP_CT_MAX_BYTES, BACKUP_CT_MAX_CHARS, BACKUP_KDF_NAME, BACKUP_WRITE_HEADER, backupEnvelopeSchema, lookupIdSchema, writeTokenSchema } from './backup';
export type { BackupEnvelopeWire } from './backup';

export {
  RELAY_CLOSE,
  RELAY_FRAME_MAX_BYTES,
  RELAY_FRAME_MIN_BYTES,
  RELAY_ROOM_IDLE_MS,
  RELAY_ROOM_TTL_MS,
  RELAY_SEATS,
  RELAY_SOCKET_BYTES,
  RELAY_SOCKET_FRAMES,
  relayId,
  relayNoticeSchema,
  relayOpenResponseSchema,
} from './relay';
export type { RelayNotice, RelayOpenResponse, RelayRate, RelaySeat } from './relay';
// The relay's bodies (step 77b2) are `@lablo/protocol/relay-frames` only: the workers that import
// this index would carry their schemas.

export {
  COUNT_BUCKETS,
  countBucket,
  FUNNEL_STEPS,
  RATE_BUCKETS,
  rateBucket,
  readTelemetryEvents,
  TELEMETRY_BATCH_MAX,
  TELEMETRY_BODY_MAX_BYTES,
  TELEMETRY_KINDS,
  telemetryBatchSchema,
  telemetryEventSchema,
  TIP_ANSWERS,
  TIP_IDS,
} from './telemetry';
export type { CountBucket, FunnelStep, RateBucket, TelemetryBatch, TelemetryEvent, TelemetryKind, TipAnswer, TipId } from './telemetry';

export {
  AGE_BUCKETS,
  ageBucket,
  DIAG_BODY_MAX_BYTES,
  DIAG_EVENTS_MAX,
  DIAG_GUIDES_MAX,
  DIAG_LOCALES,
  DIAG_SOURCES_MAX,
  diagCode,
  diagGuideSchema,
  diagReportSchema,
  diagRequestSchema,
  diagResponseSchema,
  diagSourceSchema,
} from './diag';
export type { AgeBucket, DiagGuide, DiagLocale, DiagReport, DiagRequest, DiagResponse, DiagSource } from './diag';

export { isTld, KNOWN_MIN_CHARS, SCRUB_INPUT_MAX_CHARS, SCRUB_MAX_CHARS, scrubText, TLDS } from './scrub';

export { parseTvId, TV_ID_CHARS, tvIdHashStarts, tvIdLabel } from './tv-id';
