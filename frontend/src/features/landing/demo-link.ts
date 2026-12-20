export const DEMO_PATH = "/demo";

/** Link to the demo booking page, optionally pre-selecting a plan and the
 * visitor's student count (read back by DemoBookingPage). */
export function demoHref(choice?: { plan?: number | "custom"; students?: number | null }) {
  const params = new URLSearchParams();
  if (choice?.plan != null) params.set("plan", String(choice.plan));
  if (choice?.students != null && choice.students > 0) params.set("students", String(choice.students));
  const query = params.toString();
  return query ? `${DEMO_PATH}?${query}` : DEMO_PATH;
}
