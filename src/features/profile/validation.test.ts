import { describe, expect, it } from "vitest";
import { AVATAR_RULES, CHAT_IMAGE_RULES, formatBytes, validateImageFile } from "./validation";

function fakeFile(type: string, size: number) {
  return new File([new Uint8Array(size)], "photo", { type });
}

describe("validateImageFile", () => {
  it("accepts a small JPEG avatar", () => {
    expect(validateImageFile(fakeFile("image/jpeg", 50_000), AVATAR_RULES)).toBeNull();
  });

  it("rejects unsupported types", () => {
    expect(validateImageFile(fakeFile("application/pdf", 1000), AVATAR_RULES)).toMatch(/Unsupported file type/);
    expect(validateImageFile(fakeFile("image/gif", 1000), AVATAR_RULES)).toMatch(/Unsupported/);
  });

  it("allows GIFs in chat but not as avatars", () => {
    expect(validateImageFile(fakeFile("image/gif", 1000), CHAT_IMAGE_RULES)).toBeNull();
  });

  it("rejects files over the size limit", () => {
    expect(validateImageFile(fakeFile("image/png", AVATAR_RULES.maxBytes + 1), AVATAR_RULES)).toMatch(/too large.*Max 2 MB/);
  });
});

describe("formatBytes", () => {
  it("formats human-readable sizes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5 MB");
  });
});
