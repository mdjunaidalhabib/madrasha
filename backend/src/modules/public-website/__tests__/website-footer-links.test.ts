import { describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import { footerLinksValue } from "../website.service";

describe("footer links (প্রয়োজনীয় লিংক)", () => {
  it("stores the default footer as NULL", () => {
    expect(footerLinksValue(null)).toBe(Prisma.DbNull);
    expect(footerLinksValue({ title: "  ", show_sections: true, links: [] })).toBe(Prisma.DbNull);
  });

  it("keeps title, section switch and valid links; adds https to bare domains", () => {
    expect(
      footerLinksValue({
        title: " দরকারি লিংক ",
        show_sections: false,
        links: [
          { label: "শিক্ষা বোর্ড", url: "www.educationboard.gov.bd" },
          { label: "ভর্তি", url: "/admission" },
          { label: "", url: "https://ignored.example" },
        ],
      }),
    ).toEqual({
      title: "দরকারি লিংক",
      show_sections: false,
      links: [
        { label: "শিক্ষা বোর্ড", url: "https://www.educationboard.gov.bd" },
        { label: "ভর্তি", url: "/admission" },
      ],
    });
  });

  it("rejects unsafe schemes and too many links", () => {
    expect(() => footerLinksValue({ links: [{ label: "x", url: "javascript:alert(1)" }] })).toThrow();
    expect(() =>
      footerLinksValue({ links: Array.from({ length: 21 }, (_, i) => ({ label: `L${i}`, url: "https://a.b" })) }),
    ).toThrow();
  });
});
