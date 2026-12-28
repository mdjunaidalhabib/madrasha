import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../platform-settings.repository", () => ({
  PlatformSettingsRepository: class {},
  platformSettingsRepository: {},
}));
vi.mock("../../../shared/utils/crypto.util", () => ({
  encryptSecret: (value: string) => `enc(${value})`,
  decryptSecret: (value: string) => value,
}));

import { PlatformSettingsService } from "../platform-settings.service";

const repository = { findSmsConfig: vi.fn(), upsertSmsConfig: vi.fn() };
const service = new PlatformSettingsService(repository as never);

beforeEach(() => vi.resetAllMocks());

describe("saveSmsConfig api key", () => {
  it("keeps the saved key when none is sent", async () => {
    repository.findSmsConfig.mockResolvedValue({ apiKeyEnc: "enc(old)" });
    await service.saveSmsConfig({ api_url: "https://gateway.test", api_key: " " });
    expect(repository.upsertSmsConfig).toHaveBeenCalledWith(expect.objectContaining({ apiKeyEnc: "enc(old)" }));
  });

  it("replaces the key when a new one is sent", async () => {
    repository.findSmsConfig.mockResolvedValue({ apiKeyEnc: "enc(old)" });
    await service.saveSmsConfig({ api_url: "https://gateway.test", api_key: "new" });
    expect(repository.upsertSmsConfig).toHaveBeenCalledWith(expect.objectContaining({ apiKeyEnc: "enc(new)" }));
  });

  it("requires a key the first time", async () => {
    repository.findSmsConfig.mockResolvedValue(null);
    await expect(service.saveSmsConfig({ api_url: "https://gateway.test" })).rejects.toThrow();
    expect(repository.upsertSmsConfig).not.toHaveBeenCalled();
  });
});
