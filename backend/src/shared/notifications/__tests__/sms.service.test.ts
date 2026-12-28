import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { smsService, SmsBalanceConfig } from "../sms.service";

const config: SmsBalanceConfig = {
  apiUrl: "https://gateway.test/onetomany?acode=123&type=auto&transactionType=T&contentID=",
  apiKey: "KEY",
  senderId: "SENDER",
  httpMethod: "POST",
  paramApiKey: "api_key",
  paramSenderId: "senderid",
  paramNumber: "contacts",
  paramMessage: "msg",
  balanceUrl: "https://gateway.test/balance?acode=123",
  balanceHttpMethod: "POST",
  balanceParamApiKey: "api_key",
  balanceResponsePath: "info.balance",
};

const fetchMock = vi.fn();
const reply = (body: unknown) => fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status: 200 }));
const sentBody = () => JSON.parse(fetchMock.mock.calls[0][1].body);

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe("smsService with an RTCOM-style gateway", () => {
  it("sends every required param in the JSON body", async () => {
    reply({ response: { code: 200, message: "Success" } });
    const result = await smsService.send({ to: "01712-345678", message: "আসসালামু আলাইকুম" }, config);
    expect(result.success).toBe(true);
    expect(sentBody()).toEqual({
      acode: "123",
      api_key: "KEY",
      senderid: "SENDER",
      type: "unicode",
      msg: "আসসালামু আলাইকুম",
      contacts: "8801712345678",
      transactionType: "T",
      contentID: "",
    });
  });

  it("uses type=text for an English message", async () => {
    reply({ response: { code: 200 } });
    await smsService.send({ to: "+8801712345678", message: "Hello" }, config);
    expect(sentBody()).toMatchObject({ type: "text", contacts: "8801712345678" });
  });

  it("puts everything in the query string for GET", async () => {
    reply({ response: { code: 200 } });
    await smsService.send({ to: "01712345678", message: "Hello" }, { ...config, httpMethod: "GET" });
    const query = new URL(fetchMock.mock.calls[0][0]).searchParams;
    expect(query.get("acode")).toBe("123");
    expect(query.get("type")).toBe("text");
    expect(query.get("contacts")).toBe("8801712345678");
  });

  it("treats an error code inside an HTTP 200 body as a failure", async () => {
    reply({ response: { code: 301, message: "Failed for low balance" } });
    const result = await smsService.send({ to: "01712345678", message: "Hello" }, config);
    expect(result).toMatchObject({ success: false, errorMessage: "Gateway error 301: Failed for low balance" });
  });

  it("treats code: null as a failure", async () => {
    reply({ response: { code: null, message: "Invalid Json request" } });
    const expected = { success: false, errorMessage: "Gateway error: Invalid Json request" };
    expect(await smsService.send({ to: "01712345678", message: "Hello" }, config)).toMatchObject(expected);
    reply({ response: { code: null, message: "Invalid Json request" } });
    expect(await smsService.getBalance(config)).toMatchObject(expected);
  });

  it("reads the balance", async () => {
    reply({ response: { code: 200 }, info: { balance: "21.10" } });
    expect(await smsService.getBalance(config)).toEqual({ success: true, balance: "21.10" });
    expect(sentBody()).toEqual({ acode: "123", api_key: "KEY" });
  });

  it("reports a failed balance check", async () => {
    reply({ response: { code: 202, message: "Authentication failed" } });
    expect(await smsService.getBalance(config)).toMatchObject({ success: false });
  });
});
