import { z } from 'zod';
import { idSchema } from './project';
import type { Finish, SurfaceDesign, StoneSpec } from './finishes';
import type { RenderView } from './renders';

const stoneRef = z.object({ stoneId: z.string().min(1).max(120), stoneVersion: z.number().int().positive() }).strict();
/** Customer taste recorded with the request for the enterprise to follow up; rule generation does not read it. */
export const requestPreferencesSchema = z.object({
  tone: z.enum(['light', 'warm', 'dark', 'unsure']).optional(),
  patterns: z.array(z.enum(['straight', 'running-bond', 'herringbone', 'diagonal'])).max(4).optional(),
  border: z.enum(['yes', 'no', 'auto']).optional(),
}).strict();
export type RequestPreferences = z.infer<typeof requestPreferencesSchema>;
/** 方案需求. Demo villa: pick finishes and stones now. Drawing: upload next; finishes are derived after conversion. */
export const createFinishRequestSchema = z.discriminatedUnion('source', [
  z.object({ source: z.literal('demo-villa'), operationId: idSchema, finishIds: z.array(z.string().min(1).max(120)).min(1).max(50),
    stones: z.array(stoneRef).min(1).max(3), note: z.string().trim().max(500).optional(), preferences: requestPreferencesSchema.optional() }).strict(),
  z.object({ source: z.literal('drawing'), operationId: idSchema, stones: z.array(stoneRef).min(1).max(3),
    note: z.string().trim().max(500).optional(), preferences: requestPreferencesSchema.optional() }).strict(),
]);
export const publishFinishRequestSchema = z.object({ operationId: idSchema }).strict();
/** `conversion_failed` and `assisted_conversion` are derived from the drawing import (ADR-0013). */
export type FinishRequestStatus = 'awaiting_drawing' | 'converting' | 'conversion_failed' | 'assisted_conversion' | 'pending_review' | 'published';
/** `previewHref`: the 1280-wide copy of a wider still (phones, thumbnails); null when the still is 1280 or not done. */
export type StillView = Pick<RenderView, 'id' | 'status' | 'width' | 'height' | 'error' | 'label' | 'updatedAt'> & {
  imageHref: string | null; previewHref: string | null; trace: Pick<RenderView, 'snapshotHash' | 'assetVersion' | 'rendererVersion'> | null;
  /** K06-5: the camera the still was shot from (null for stills made before); equal keys can be compared with a split line. */
  camera: string | null;
};
export type FinishSchemeView = {
  id: string; ordinal: number; name: string; summary: string; revision: number; adoptable: boolean;
  issues: { code: string; objectId: string; message: string }[];
  surfaceDesign: SurfaceDesign;
  /**
   * `label` and `updatedAt` feed the scheme info overlay (the image itself only carries a corner disclaimer);
   * `trace` (snapshot, asset and renderer versions) is for enterprise members only, null for customers.
   */
  render: StillView | null;
  /** K06-9 (members only): a cover still asked for from a framed 3D camera, while it renders or after it failed; it replaces `render` once done. */
  nextCover?: Pick<StillView, 'id' | 'status' | 'error'> | null;
  /** K02: the revision's soft style and the styles the customer may switch to (empty for schemes made before soft styles). */
  softStyle: SoftStyleSummary | null;
  softChoices: SoftStyleSummary[];
  /** K03: adopted from an Agent candidate and not yet published by a member; never shown to customers. */
  pendingReview: boolean;
  /** K06-6: the Agent turn whose version was last adopted into this scheme (members only; absent for customers and hand-made schemes). */
  agentOrigin?: AgentOrigin;
};
/** K06-6: where a lead scheme came from — conversation, turn and version; `current` when that conversation is still the open one. */
export type AgentOrigin = { conversationId: string; taskId: string; turn: number; n: number; at: string; current: boolean };
/** Display data of one finish in a request: name, kind and owning level (for floor tabs). */
export type RequestFinishView = { id: string; name: string; kind: 'floor' | 'wall' | 'stair'; levelId: string | null; levelName: string | null;
  /** 饰面约定 (ADR-0026): the room it belongs to, e.g. 「一层老人房」 (null for stairs), and what stands against a wall (「电视背景墙」). */
  room?: string | null; roles?: string[] };
export type FinishRequestView = {
  id: string; workspaceId: string; projectId: string; /** Current space revision: Agent turns on the lead's space are tied to it. */ projectRevision: number; source: 'demo-villa' | 'drawing'; status: FinishRequestStatus;
  /** Project name; for drawings the uploaded file name once known. */
  title: string; origin: 'customer' | 'member'; drawingName: string | null;
  /** The requested finishes, then any other finish a visible scheme tiles (an Agent scheme may tile walls or rooms beyond the request). */
  finishes: RequestFinishView[]; preferences: RequestPreferences | null;
  /** Members only: every finish of the space (the convention's floors, walls and stairs), not just the requested ones. */
  spaceFinishes?: RequestFinishView[];
  /** Customer-facing explanation of the state; never claims recognition for assisted drawings. */
  statusLabel: string;
  /** Why the drawing could not be converted automatically (customer-readable); null otherwise. */
  conversionError: string | null;
  finishIds: string[]; stones: { stoneId: string; stoneVersion: number }[]; note: string | null;
  floorplanImportId: string | null;
  /** Published schemes only for customers; members also see schemes waiting for review. */
  schemes: FinishSchemeView[];
  /** Latest confirmation; `current` turns false once the confirmed scheme is adjusted again (needs re-confirming). */
  confirmation: { schemeId: string; revision: number; current: boolean; confirmedAt: string } | null;
  createdAt: string; updatedAt: string; publishedAt: string | null;
};
/** Plan outline of the demo villa for the finish picker (metres, plan x/z). */
export type DemoVillaPlanView = { levels: { id: string; name: string }[]; rooms: { id: string; name: string | null; levelId: string; outline: { x: number; z: number }[] }[];
  walls: { id: string; levelId: string; a: { x: number; z: number }; b: { x: number; z: number } }[];
  stairs: { id: string; levelId: string; outline: { x: number; z: number }[] }[] };
/** Active soft styles for display (K01); the furnishing rules stay on the server. */
export type SoftStyleSummary = { id: string; version: number; name: string; line: string; palette: string[] };
/** 石材与软装 (W05): members read every catalogue version of their workspace, retired ones marked. */
export type CatalogVersionStatus = 'active' | 'retired';
export type SoftStyleRoomView = { type: string; name: string; summary: string };
export type MemberCatalogView = {
  stones: { status: CatalogVersionStatus; stone: StoneSpec }[];
  softStyles: { status: CatalogVersionStatus; style: SoftStyleSummary; rooms: SoftStyleRoomView[] }[];
};
export type ClientCatalogView = { workspace: { slug: string; name: string }; stones: StoneSpec[]; softStyles: SoftStyleSummary[]; demoVilla: { finishes: Finish[]; plan: DemoVillaPlanView;
  /** The finishes a customer's request covers unless they choose others (every room has a floor; these are the demo's own). */ suggested: string[] } };
export type RequestEventView = { id: string; kind: 'confirmation' | 'message'; schemeId: string | null; schemeRevision: number | null;
  message: string | null; contactRequested: boolean; preferredTime: string | null; createdAt: string };
export type ShareView = { id: string; targetPhone: string | null; usedAt: string | null; expiresAt: string | null; revokedAt: string | null; createdAt: string };
export type BindingApplicationView = { id: string; shareId: string; applicant: { userId: string; phone: string | null }; note: string | null; status: 'pending' | 'approved' | 'rejected' | 'superseded'; createdAt: string };
export type BindingEventView = { kind: string; method: string | null; actorId: string; subjectId: string | null; createdAt: string };
/** 线索跟进 (S02). Members only: never part of client views or share previews. */
export const followStatuses = ['new', 'contacted', 'active', 'won', 'parked'] as const;
export type FollowStatus = (typeof followStatuses)[number];
export const followStatusNames: Record<FollowStatus, string> = { new: '新线索', contacted: '已联系', active: '跟进中', won: '已成交', parked: '已搁置' };
export const setFollowStatusSchema = z.object({ operationId: idSchema, status: z.enum(followStatuses) }).strict();
export const addLeadNoteSchema = z.object({ operationId: idSchema, note: z.string().trim().min(1).max(500) }).strict();
export const leadFilterSchema = z.object({
  status: z.enum(['awaiting_drawing', 'converting', 'conversion_failed', 'assisted_conversion', 'pending_review', 'published']).optional(),
  follow: z.enum(followStatuses).optional(),
  contact: z.enum(['1', 'true']).transform(() => true).optional(),
}).strict();
export type LeadMember = { userId: string; name: string | null };
export type LeadFollowView = {
  status: FollowStatus;
  /** Status changes, oldest first; the default 新线索 has no entry. */
  history: { status: FollowStatus; by: LeadMember; at: string }[];
  notes: { id: string; by: LeadMember; text: string; at: string }[];
};
/** Latest customer action on the lead: submitted, confirmed, left a message, asked for contact, applied for binding. */
export type CustomerActionView = { kind: 'submit' | 'confirm' | 'message' | 'contact' | 'apply'; at: string };
export type LeadView = FinishRequestView & { origin: 'customer' | 'member'; customer: { userId: string; phone: string | null; name: string | null } | null;
  reviewReason: string | null; events: RequestEventView[]; follow: LeadFollowView; lastCustomerAction: CustomerActionView | null;
  /** Whether the customer has asked to be contacted (any message with a contact request). */
  contactRequested: boolean;
  sharing: { shares: ShareView[]; applications: BindingApplicationView[]; history: BindingEventView[] } };
export const createMemberRequestSchema = z.object({ operationId: idSchema, name: z.string().trim().min(1).max(100),
  finishIds: z.array(z.string().min(1).max(120)).min(1).max(50), stones: z.array(stoneRef).min(1).max(3), note: z.string().trim().max(500).optional() }).strict();
/** Targeted share (phone) or, without a phone, a one-time binding code told to the customer separately. */
export const createShareSchema = z.object({ operationId: idSchema, phone: z.string().trim().min(5).max(20).optional(),
  expiresInDays: z.number().int().min(1).max(90).default(30) }).strict();
export const memberOperationSchema = z.object({ operationId: idSchema }).strict();
export const decideApplicationSchema = z.object({ operationId: idSchema, decision: z.enum(['approve', 'reject']) }).strict();
export const bindShareSchema = z.object({ operationId: idSchema }).strict();
export const applyBindingSchema = z.object({ operationId: idSchema, note: z.string().trim().max(200).optional() }).strict();
/** `code` (XXXX-XXXX) and `message` (the share message to copy) are returned only by the first call of an operation. */
export type CreatedShareView = { share: ShareView; code: string | null; message: string | null; note: string };
/** `viewer` is present when the visitor is signed in: whether the request is theirs and whether they applied. */
/** `binding`: `phone` when the member named the customer's phone, otherwise the first signed-in customer binds. */
export type SharePreviewView = { workspace: { slug: string; name: string }; request: FinishRequestView; bound: boolean; binding: 'phone' | 'open';
  viewer: { boundToMe: boolean; application: 'pending' | 'rejected' | null } | null };

const tileSize = z.object({ length: z.number().finite().positive().max(4), width: z.number().finite().positive().max(4) }).strict();
/** One option-based change to one finish of a scheme. Omitted fields keep their current value. */
export const adjustSchemeSchema = z.object({
  operationId: idSchema, expectedRevision: z.number().int().positive(), finishId: z.string().min(1).max(120),
  stone: stoneRef.optional(), tile: tileSize.optional(),
  pattern: z.enum(['straight', 'running-bond', 'herringbone', 'diagonal']).optional(), border: z.boolean().optional(),
}).strict().refine(value => value.stone || value.tile || value.pattern || value.border !== undefined, { message: 'No change requested' });
export const undoSchemeSchema = z.object({ operationId: idSchema, expectedRevision: z.number().int().positive() }).strict();
/** ADR-0010: the adjust page's pending option changes and optional soft style, applied as one revision with one render. */
const batchChange = z.object({ finishId: z.string().min(1).max(120), stone: stoneRef.optional(), tile: tileSize.optional(),
  pattern: z.enum(['straight', 'running-bond', 'herringbone', 'diagonal']).optional(), border: z.boolean().optional() }).strict();
export const adjustSchemeBatchSchema = z.object({ operationId: idSchema, expectedRevision: z.number().int().positive(),
  changes: z.array(batchChange).max(50), softStyle: z.object({ styleId: z.string().min(1).max(60), styleVersion: z.number().int().positive() }).strict().optional() }).strict()
  .refine(value => value.changes.length > 0 || !!value.softStyle, { message: 'No change requested' });
/** K02: switch a scheme to one of its soft style choices; a new revision, rendered in the background. */
export const switchSoftStyleSchema = z.object({ operationId: idSchema, expectedRevision: z.number().int().positive(),
  styleId: z.string().min(1).max(60), styleVersion: z.number().int().positive() }).strict();
export const confirmSchemeSchema = z.object({ operationId: idSchema, schemeId: idSchema, revision: z.number().int().positive(),
  message: z.string().trim().max(500).optional(), contactRequested: z.boolean().optional(), preferredTime: z.string().trim().max(40).optional() }).strict();
export const requestMessageSchema = z.object({ operationId: idSchema, message: z.string().trim().max(500).optional(),
  contactRequested: z.boolean(), preferredTime: z.string().trim().max(40).optional() }).strict()
  .refine(value => value.contactRequested || !!value.message, { message: 'Empty message' });
export type SchemeOptionsView = { schemeId: string; revision: number; finishes: { finishId: string; name: string; kind: 'floor' | 'wall' | 'stair';
  current: { stoneId: string; stoneVersion: number; tile: { length: number; width: number }; pattern: string; border: boolean } | null;
  stones: { stoneId: string; stoneVersion: number; name: string; sizes: { length: number; width: number }[] }[];
  patterns: string[]; border: boolean }[] };
