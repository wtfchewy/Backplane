import { EnvironmentId } from "@t3tools/contracts";
import type { SendHeldFile } from "@t3tools/backplane/attachments";
import * as Option from "effect/Option";
import { describe, expect, it } from "@effect/vitest";
import { beforeEach, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  canOperate: true,
  fileExists: true,
  held: [] as Array<SendHeldFile>,
  documentUri: "file:///documents",
  createAssetUrl: vi.fn(),
  createUploadUrl: Symbol("create-upload-url"),
  executeAtomQuery: vi.fn(),
  removeUpload: Symbol("remove-upload"),
  preparedConnection: Symbol("prepared-connection"),
  runAtomCommand: vi.fn(),
  readAtom: vi.fn(),
  upload: vi.fn(),
  writeFile: vi.fn(),
  deleteFile: vi.fn(),
  readBase64: vi.fn(),
  // Verification and minting run as Effects; tests steer them with the settled results above.
  settledEffect: (
    Effect: typeof import("effect/Effect"),
    settle: () => Promise<{
      readonly _tag: string;
      readonly value?: unknown;
      readonly error?: object;
    }>,
  ) =>
    Effect.promise(settle).pipe(
      Effect.flatMap((result) =>
        result._tag === "Success" ? Effect.succeed(result.value) : Effect.fail(result.error),
      ),
    ),
}));

vi.mock("@t3tools/client-runtime/state/runtime", async () => {
  const Effect = await import("effect/Effect");
  return {
    createEnvironmentRpcCommand: () => Symbol("rpc-command"),
    awaitAtomResult: (...args: ReadonlyArray<unknown>) =>
      mocks.settledEffect(Effect, () => mocks.executeAtomQuery(...args)),
    runAtomCommand: mocks.runAtomCommand,
    squashAtomCommandFailure: (result: { readonly error: unknown }) => result.error,
  };
});

vi.mock("@t3tools/backplane/attachments", () => ({
  holdUpload: (_id: string, send: SendHeldFile) => mocks.held.push(send),
}));

vi.mock("../state/atom-registry", () => ({
  appAtomRegistry: { get: mocks.readAtom },
}));

vi.mock("./composerAttachmentPreviewRetention", () => ({
  retainComposerAttachmentFileForPreview: () => () => {},
}));

vi.mock("../state/assets", () => ({
  assetEnvironment: { createUrl: mocks.createAssetUrl },
}));

vi.mock("../state/attachments", async () => {
  const Effect = await import("effect/Effect");
  return {
    attachmentEnvironment: {
      createUploadUrl: {
        run: (registry: unknown, input: unknown) =>
          mocks.settledEffect(Effect, () =>
            mocks.runAtomCommand(registry, mocks.createUploadUrl, input),
          ),
      },
      remove: mocks.removeUpload,
    },
  };
});

vi.mock("../state/session", () => ({
  readEnvironmentScope: () => mocks.canOperate,
  environmentSession: {
    preparedConnectionValueAtom: () => mocks.preparedConnection,
  },
}));

// Cuts the expo-crypto -> react-native import chain out of the test graph.
vi.mock("./uuid", () => ({
  uuidv4: () => "uuid",
}));

vi.mock("expo-file-system", () => ({
  File: class {
    readonly uri: string;
    get exists() {
      return mocks.fileExists;
    }
    constructor(uri: string, name?: string) {
      this.uri = name ? `${uri}/${name}` : uri;
    }
    create() {}
    write(bytes: string, options: unknown) {
      mocks.writeFile(this.uri, bytes, options);
    }
    delete() {
      mocks.deleteFile(this.uri);
    }

    async base64() {
      return mocks.readBase64(this.uri);
    }

    upload(url: string, options: unknown) {
      return mocks.upload(this.uri, url, options);
    }
  },
  Paths: {
    cache: "file:///cache",
    get document() {
      return { uri: mocks.documentUri };
    },
  },
  UploadType: { BINARY_CONTENT: 0 },
}));

import * as Effect from "effect/Effect";
import {
  prepareTurnAttachments as prepareWithUploads,
  uploadComposerAttachment,
} from "./attachmentUpload";

/** Uploads each attachment directly, as the shared registry does for one holder. */
const prepare = (input: Omit<Parameters<typeof prepareWithUploads>[0], "uploadAttachment">) =>
  prepareWithUploads({
    ...input,
    uploadAttachment: (attachment) => uploadComposerAttachment(input.environmentId, attachment),
  });

const ATTACH = {
  url: "https://hub.example/attach?thread=t1",
  headers: { Authorization: "Bearer phone" },
};

/** The message goes out: the hub layer sends what is held. */
const sendHeld = Effect.promise(() => Promise.all(mocks.held.map((send) => send(ATTACH))));
import type { DraftComposerAttachment } from "./composerImages";

const environmentId = EnvironmentId.make("environment-1");
const MINTED_ID = "pending-00000000-0000-4000-8000-000000000001-pdf";

const image = {
  id: "image-1",
  type: "image",
  name: "screenshot.png",
  mimeType: "image/png",
  sizeBytes: 3,
  dataUrl: "data:image/png;base64,YWJj",
  previewUri: "file:///images/screenshot.png",
} as const satisfies DraftComposerAttachment;

const fileBackedImage = {
  id: "image-2",
  type: "image",
  name: "photo.png",
  mimeType: "image/png",
  sizeBytes: 3,
  fileUri: "file:///documents/backplane-composer-attachments/photo.png",
  previewUri: "file:///documents/backplane-composer-attachments/photo.png",
} as const satisfies DraftComposerAttachment;

const file = {
  id: "file-1",
  type: "file",
  name: "report.pdf",
  mimeType: "application/pdf",
  sizeBytes: 42,
  fileUri: "file:///documents/report.pdf",
} as const satisfies DraftComposerAttachment;

describe("prepareTurnAttachments", () => {
  beforeEach(() => {
    mocks.canOperate = true;
    mocks.fileExists = true;
    mocks.held = [];
    mocks.documentUri = "file:///documents";
    mocks.createAssetUrl.mockReset();
    mocks.createAssetUrl.mockImplementation((target: unknown) => target);
    mocks.executeAtomQuery.mockReset();
    mocks.executeAtomQuery.mockResolvedValue({ _tag: "Success", value: {} });
    mocks.runAtomCommand.mockReset();
    mocks.readAtom.mockReset();
    mocks.upload.mockReset();
    mocks.writeFile.mockReset();
    mocks.deleteFile.mockReset();
    mocks.readBase64.mockReset();
    mocks.readBase64.mockResolvedValue("YWJj");
    mocks.readAtom.mockReturnValue(Option.some({ httpBaseUrl: "https://environment.example/" }));
    mocks.runAtomCommand.mockImplementation(async (_registry: unknown, command: unknown) =>
      command === mocks.createUploadUrl
        ? {
            _tag: "Success",
            value: {
              attachmentId: MINTED_ID,
              relativeUrl: "/api/attachments/upload/signed",
              expiresAt: 1,
            },
          }
        : { _tag: "Success", value: undefined },
    );
    mocks.upload.mockResolvedValue({ status: 200, body: "{}", headers: {} });
  });

  it.effect("does not mint or transfer attachments without task operation access", () =>
    Effect.gen(function* () {
      mocks.canOperate = false;
      expect(
        (yield* Effect.flip(
          prepare({
            environmentId,
            attachments: [fileBackedImage],
            supportsImageUploads: true,
          }),
        )).message,
      ).toContain("cannot upload attachments");
      expect(mocks.runAtomCommand).not.toHaveBeenCalled();
      expect(mocks.upload).not.toHaveBeenCalled();
    }),
  );

  it.effect("inlines a file-backed image lazily when the server lacks image uploads", () =>
    Effect.gen(function* () {
      const prepared = yield* prepare({
        environmentId,
        attachments: [fileBackedImage],
      });

      expect(prepared.status).toBe("ready");
      if (prepared.status !== "ready") return;
      expect(prepared.attachments).toEqual([
        {
          type: "image",
          name: "photo.png",
          mimeType: "image/png",
          sizeBytes: 3,
          dataUrl: "data:image/png;base64,YWJj",
        },
      ]);
      expect(mocks.readBase64).toHaveBeenCalledExactlyOnceWith(fileBackedImage.fileUri);
      expect(mocks.upload).not.toHaveBeenCalled();
    }),
  );

  // regression: #9713 read file-backed image drafts before enabling them
  it.effect("uploads a file-backed image from its owned copy without staging base64", () =>
    Effect.gen(function* () {
      const prepared = yield* prepare({
        environmentId,
        attachments: [fileBackedImage],
        supportsImageUploads: true,
      });
      expect(mocks.upload).not.toHaveBeenCalled();
      yield* sendHeld;
      expect(mocks.upload).toHaveBeenCalledWith(
        fileBackedImage.fileUri,
        ATTACH.url,
        expect.objectContaining({ headers: { ...ATTACH.headers, "Content-Type": "image/png" } }),
      );
      expect(mocks.readBase64).not.toHaveBeenCalled();
      expect(mocks.writeFile).not.toHaveBeenCalled();
      expect(mocks.deleteFile).not.toHaveBeenCalled();
      expect(prepared.status).toBe("ready");
      if (prepared.status !== "ready") return;
      expect(prepared.attachments).toEqual([
        {
          type: "image",
          id: MINTED_ID,
          name: "photo.png",
          mimeType: "image/png",
          sizeBytes: 3,
        },
      ]);
    }),
  );

  it.effect("uploads generic file bytes directly and keeps mixed attachment order", () =>
    Effect.gen(function* () {
      const pastedFile = {
        ...file,
        source: { _tag: "pasted-text" as const },
      };
      const prepared = yield* prepare({
        environmentId,
        attachments: [pastedFile, image],
      });
      yield* sendHeld;

      expect(mocks.upload).toHaveBeenCalledWith(
        "file:///documents/report.pdf",
        ATTACH.url,
        expect.objectContaining({
          httpMethod: "POST",
          uploadType: 0,
          headers: { ...ATTACH.headers, "Content-Type": "application/pdf" },
        }),
      );
      expect(prepared.status).toBe("ready");
      if (prepared.status !== "ready") return;
      expect(prepared.attachments[0]).toEqual({
        type: "file",
        id: MINTED_ID,
        name: "report.pdf",
        mimeType: "application/pdf",
        sizeBytes: 42,
        source: { _tag: "pasted-text" },
      });
      expect(prepared.attachments[1]?.type).toBe("image");
      expect(prepared.pendingAttachmentIds).toEqual([MINTED_ID]);
      expect(prepared.draftAttachments[0]).toEqual({
        ...pastedFile,
        uploadedAttachmentId: MINTED_ID,
        uploadEnvironmentId: environmentId,
      });
    }),
  );

  it.effect("uploads a restored draft file from the current iOS document container", () =>
    Effect.gen(function* () {
      const fileName = "33333333-3333-4333-8333-333333333333-report%20%23.pdf";
      const restoredFile = {
        ...file,
        fileUri: `file:///private/var/mobile/Containers/Data/Application/11111111-1111-4111-8111-111111111111/Documents/backplane-composer-attachments/${fileName}`,
      };
      mocks.documentUri =
        "file:///var/mobile/Containers/Data/Application/22222222-2222-4222-8222-222222222222/Documents";
      const currentUri = `${mocks.documentUri}/backplane-composer-attachments/${fileName}`;
      mocks.upload.mockImplementation(async (uri: string) => {
        if (uri !== currentUri) {
          throw new Error("File does not exist in the previous application container.");
        }
        return { status: 200, body: "{}", headers: {} };
      });

      const prepared = yield* prepare({
        environmentId,
        attachments: [restoredFile],
      });
      yield* sendHeld;

      expect(prepared.status).toBe("ready");
      expect(mocks.upload).toHaveBeenCalledWith(currentUri, ATTACH.url, expect.anything());
    }),
  );

  it.effect("reuses a pending file upload from a previous outbox attempt", () =>
    Effect.gen(function* () {
      const previouslyUploaded = {
        ...file,
        uploadedAttachmentId: "pending-existing-pdf",
        uploadEnvironmentId: environmentId,
      };

      const prepared = yield* prepare({
        environmentId,
        attachments: [previouslyUploaded, image],
      });

      expect(prepared.status).toBe("ready");
      if (prepared.status !== "ready") return;
      expect(prepared.attachments).toEqual([
        {
          type: "file",
          id: "pending-existing-pdf",
          name: "report.pdf",
          mimeType: "application/pdf",
          sizeBytes: 42,
        },
        {
          type: "image",
          name: "screenshot.png",
          mimeType: "image/png",
          sizeBytes: 3,
          dataUrl: "data:image/png;base64,YWJj",
        },
      ]);
      expect(prepared.pendingAttachmentIds).toEqual(["pending-existing-pdf"]);
      expect(mocks.upload).not.toHaveBeenCalled();
      expect(mocks.runAtomCommand).not.toHaveBeenCalled();
    }),
  );

  it.effect("uploads a file again when its saved pending upload has expired", () =>
    Effect.gen(function* () {
      mocks.executeAtomQuery.mockResolvedValueOnce({
        _tag: "Failure",
        error: { _tag: "AssetAttachmentNotFoundError" },
      });
      const previouslyUploaded = {
        ...file,
        uploadedAttachmentId: "pending-expired-pdf",
        uploadEnvironmentId: environmentId,
      };

      const prepared = yield* prepare({
        environmentId,
        attachments: [previouslyUploaded],
      });

      expect(mocks.held).toHaveLength(1);
      expect(prepared.status).toBe("ready");
      if (prepared.status !== "ready") return;
      expect(prepared.pendingAttachmentIds).toEqual([MINTED_ID]);
    }),
  );

  it.effect("uploads image bytes over HTTP while retaining the durable offline image", () =>
    Effect.gen(function* () {
      const persisted = vi.fn(() => Effect.succeed("persisted" as const));
      const prepared = yield* prepare({
        environmentId,
        attachments: [image],
        supportsImageUploads: true,
        persistUploadedReferences: persisted,
      });
      yield* sendHeld;
      expect(mocks.writeFile).toHaveBeenCalledWith("file:///cache/backplane-upload-uuid", "YWJj", {
        encoding: "base64",
      });
      expect(mocks.upload).toHaveBeenCalledWith(
        "file:///cache/backplane-upload-uuid",
        ATTACH.url,
        expect.objectContaining({ headers: { ...ATTACH.headers, "Content-Type": "image/png" } }),
      );
      expect(mocks.deleteFile).toHaveBeenCalledExactlyOnceWith(
        "file:///cache/backplane-upload-uuid",
      );
      expect(prepared.status).toBe("ready");
      if (prepared.status !== "ready") return;
      expect(prepared.attachments).toEqual([
        {
          type: "image",
          id: MINTED_ID,
          name: image.name,
          mimeType: image.mimeType,
          sizeBytes: image.sizeBytes,
        },
      ]);
      expect(prepared.draftAttachments).toEqual([
        { ...image, uploadedAttachmentId: MINTED_ID, uploadEnvironmentId: environmentId },
      ]);
      expect(persisted).toHaveBeenCalledWith(prepared.draftAttachments);
    }),
  );

  it.effect("does not reuse an image upload from another hub", () =>
    Effect.gen(function* () {
      const prepared = yield* prepare({
        environmentId,
        attachments: [
          {
            ...image,
            uploadedAttachmentId: "other-image",
            uploadEnvironmentId: EnvironmentId.make("other"),
          },
        ],
        supportsImageUploads: true,
      });
      expect(mocks.executeAtomQuery).not.toHaveBeenCalled();
      expect(mocks.held).toHaveLength(1);
      expect(prepared.status === "ready" && prepared.draftAttachments[0]?.uploadEnvironmentId).toBe(
        environmentId,
      );
    }),
  );
});
