import { describe, expect, it, vi } from "vitest";
import { FeeService } from "../fee.service";

const makeService = (stored: Record<string, unknown> | null) => {
  const repository = {
    findBillingRules: vi.fn().mockResolvedValue(stored),
    updateBillingRules: vi.fn().mockResolvedValue({ id: 7 }),
  };
  return { repository, service: new FeeService(repository as any) };
};

describe("ফি সেটিংস -> বিলিং নিয়ম", () => {
  it("defaults: সেশন চার্জ ON, admission fee on promotion OFF", async () => {
    const { service } = makeService(null);
    await expect(service.getBillingRules(7)).resolves.toEqual({
      session_charge: true,
      promotion_admission_fee: false,
    });
  });

  it("saves a partial update on top of the stored rules", async () => {
    const { repository, service } = makeService({ sessionCharge: false });
    await expect(service.updateBillingRules(7, { promotion_admission_fee: true })).resolves.toEqual({
      session_charge: false,
      promotion_admission_fee: true,
    });
    expect(repository.updateBillingRules).toHaveBeenCalledWith(7, {
      sessionCharge: false,
      promotionAdmissionFee: true,
    });
  });

  it("rejects non-boolean values", async () => {
    const { repository, service } = makeService(null);
    await expect(service.updateBillingRules(7, { session_charge: "yes" as any })).rejects.toThrow();
    expect(repository.updateBillingRules).not.toHaveBeenCalled();
  });
});
