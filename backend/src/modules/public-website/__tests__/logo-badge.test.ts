import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { renderLogoBadge } from "../brand-icon.service";

const logo = (background: string, shape: string) =>
  sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600">${background}${shape}</svg>`)).png().toBuffer();
const WHITE = '<rect width="600" height="600" fill="#fff"/>';
const SMALL_CIRCLE = '<circle cx="330" cy="280" r="120" fill="#0a7a3c"/>';

const pixels = async (badge: Buffer) => {
  const { data, info } = await sharp(badge).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const at = (fx: number, fy: number) => {
    const i = (Math.round(fy * (info.height - 1)) * info.width + Math.round(fx * (info.width - 1))) * 4;
    return { green: data[i + 1] - data[i] > 40 && data[i + 3] > 200, alpha: data[i + 3] };
  };
  return { info, at };
};

describe("logo badge", () => {
  it.each([["white", WHITE], ["transparent", ""]])("removes the %s margin so the logo reaches every edge", async (_name, bg) => {
    const { info, at } = await pixels(await renderLogoBadge(await logo(bg, SMALL_CIRCLE)));
    expect([info.width, info.height]).toEqual([480, 480]);
    for (const [x, y] of [[0.03, 0.5], [0.97, 0.5], [0.5, 0.03], [0.5, 0.97]]) expect(at(x, y).green).toBe(true);
  });

  it("fits a wide logo whole instead of cutting its sides", async () => {
    const { at } = await pixels(await renderLogoBadge(await logo(WHITE, '<rect x="50" y="250" width="500" height="100" fill="#0a7a3c"/>')));
    expect(at(0.04, 0.5).green).toBe(true);
    expect(at(0.96, 0.5).green).toBe(true);
    expect(at(0.5, 0.1).alpha).toBe(0);
  });

  it.each([
    ["square", '<rect x="150" y="150" width="300" height="300" fill="#0a7a3c"/>'],
    ["slightly tall", '<rect x="150" y="130" width="300" height="340" fill="#0a7a3c"/>'],
    ["oval", '<ellipse cx="300" cy="300" rx="180" ry="205" fill="#0a7a3c"/>'],
  ])("keeps every part of a %s logo inside the circle", async (_name, shape) => {
    const { info, at } = await pixels(await renderLogoBadge(await logo(WHITE, shape)));
    const steps = info.width - 1;
    let outside = 0;
    for (let x = 0; x <= steps; x++) {
      for (let y = 0; y <= steps; y++) {
        if (Math.hypot(x / steps - 0.5, y / steps - 0.5) > 0.5 && at(x / steps, y / steps).green) outside++;
      }
    }
    expect(outside).toBe(0);
  });

  it("survives a blank logo", async () => {
    await expect(renderLogoBadge(await logo(WHITE, ""))).resolves.toBeInstanceOf(Buffer);
  });
});
