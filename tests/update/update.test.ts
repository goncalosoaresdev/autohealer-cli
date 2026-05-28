import { createHash, generateKeyPairSync, sign } from "node:crypto";
import fs, { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { archiveBaseName, moveDirectoryIntoPlace, verifyChecksum } from "../../src/update/update.js";

const releaseKeyPair = generateKeyPairSync("ed25519");
const releasePublicKeyPem = releaseKeyPair.publicKey.export({ type: "spki", format: "pem" }).toString();
const previousPublicKey = process.env.AUTOHEALER_RELEASE_PUBLIC_KEY_PEM;
const previousDevMode = process.env.AUTOHEALER_DEV_MODE;

function signChecksum(checksum: string): string {
  return sign(null, Buffer.from(checksum, "utf8"), releaseKeyPair.privateKey).toString("base64");
}

describe("verifyChecksum", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    if (previousPublicKey === undefined) {
      delete process.env.AUTOHEALER_RELEASE_PUBLIC_KEY_PEM;
    } else {
      process.env.AUTOHEALER_RELEASE_PUBLIC_KEY_PEM = previousPublicKey;
    }

    if (previousDevMode === undefined) {
      delete process.env.AUTOHEALER_DEV_MODE;
    } else {
      process.env.AUTOHEALER_DEV_MODE = previousDevMode;
    }
  });

  it("throws on checksum mismatch", async () => {
    process.env.AUTOHEALER_DEV_MODE = "1";
    process.env.AUTOHEALER_RELEASE_PUBLIC_KEY_PEM = releasePublicKeyPem;
    const dir = await mkdtemp(join(tmpdir(), "autohealer-update-"));
    const archivePath = join(dir, "autohealer-1.0.0-darwin-arm64.tar.gz");
    const checksum = `${"0".repeat(64)}\n`;
    await writeFile(archivePath, "payload");

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith(".sig")) {
          return new Response(signChecksum(checksum), { status: 200 });
        }

        return new Response(checksum, { status: 200 });
      }),
    );

    await expect(verifyChecksum(archivePath, "https://example.test/checksum")).rejects.toThrow(
      "Checksum mismatch",
    );
  });

  it("throws when checksum fetch fails", async () => {
    process.env.AUTOHEALER_DEV_MODE = "1";
    process.env.AUTOHEALER_RELEASE_PUBLIC_KEY_PEM = releasePublicKeyPem;
    const dir = await mkdtemp(join(tmpdir(), "autohealer-update-"));
    const archivePath = join(dir, "autohealer-1.0.0-darwin-arm64.tar.gz");
    await writeFile(archivePath, "payload");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("service unavailable", { status: 503 })),
    );

    await expect(verifyChecksum(archivePath, "https://example.test/checksum")).rejects.toThrow(
      "Could not fetch checksum",
    );
  });

  it("throws when checksum file is missing", async () => {
    process.env.AUTOHEALER_DEV_MODE = "1";
    process.env.AUTOHEALER_RELEASE_PUBLIC_KEY_PEM = releasePublicKeyPem;
    const dir = await mkdtemp(join(tmpdir(), "autohealer-update-"));
    const archivePath = join(dir, "autohealer-1.0.0-darwin-arm64.tar.gz");
    await writeFile(archivePath, "payload");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("not found", { status: 404 })),
    );

    await expect(verifyChecksum(archivePath, "https://example.test/checksum")).rejects.toThrow(
      "Checksum file is missing",
    );
  });

  it("accepts a matching checksum", async () => {
    process.env.AUTOHEALER_DEV_MODE = "1";
    process.env.AUTOHEALER_RELEASE_PUBLIC_KEY_PEM = releasePublicKeyPem;
    const dir = await mkdtemp(join(tmpdir(), "autohealer-update-"));
    const payload = Buffer.from("payload");
    const archivePath = join(dir, "autohealer-1.0.0-darwin-arm64.tar.gz");
    await writeFile(archivePath, payload);

    const digest = createHash("sha256").update(payload).digest("hex");
    const checksum = `${digest}\n`;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith(".sig")) {
          return new Response(signChecksum(checksum), { status: 200 });
        }

        return new Response(checksum, { status: 200 });
      }),
    );

    await expect(verifyChecksum(archivePath, "https://example.test/checksum")).resolves.toBeUndefined();
  });

  it("rejects invalid checksum signatures", async () => {
    process.env.AUTOHEALER_DEV_MODE = "1";
    process.env.AUTOHEALER_RELEASE_PUBLIC_KEY_PEM = releasePublicKeyPem;
    const dir = await mkdtemp(join(tmpdir(), "autohealer-update-"));
    const payload = Buffer.from("payload");
    const archivePath = join(dir, "autohealer-1.0.0-darwin-arm64.tar.gz");
    await writeFile(archivePath, payload);

    const digest = createHash("sha256").update(payload).digest("hex");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith(".sig")) {
          return new Response(Buffer.from("invalid").toString("base64"), { status: 200 });
        }

        return new Response(`${digest}\n`, { status: 200 });
      }),
    );

    await expect(verifyChecksum(archivePath, "https://example.test/checksum")).rejects.toThrow(
      "Release signature verification failed",
    );
  });
});

describe("archiveBaseName", () => {
  it("strips tar.gz and zip extensions", () => {
    expect(archiveBaseName("/tmp/autohealer-1.0.0-darwin-arm64.tar.gz")).toBe(
      "autohealer-1.0.0-darwin-arm64",
    );
    expect(archiveBaseName("/tmp/autohealer-1.0.0-win32-x64.zip")).toBe("autohealer-1.0.0-win32-x64");
  });
});

describe("moveDirectoryIntoPlace", () => {
  it("falls back to copy and remove when rename crosses filesystems", async () => {
    const dir = await mkdtemp(join(tmpdir(), "autohealer-update-"));
    const source = join(dir, "source");
    const target = join(dir, "target");
    await fs.mkdir(join(source, "dist"), { recursive: true });
    await writeFile(join(source, "dist", "cli.js"), "console.log('ok');", "utf8");

    vi.spyOn(fs, "rename").mockRejectedValueOnce(Object.assign(new Error("cross-device"), { code: "EXDEV" }));

    await moveDirectoryIntoPlace(source, target);

    await expect(fs.readFile(join(target, "dist", "cli.js"), "utf8")).resolves.toBe("console.log('ok');");
    await expect(fs.stat(source)).rejects.toMatchObject({ code: "ENOENT" });
  });
});
