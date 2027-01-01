import { ApiFail } from "./client";

export function locate(): Promise<{ latitude: number; longitude: number }> {
  return new Promise((resolve, reject) => {
    const fail = (message: string) => reject(new ApiFail(403, message, "LOCATION_NEEDED"));
    if (!navigator.geolocation) return fail("This browser can't share a location. Ask a member of staff to check you in.");
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude }),
      (e) => fail(e.code === e.PERMISSION_DENIED
        ? "Location is blocked for this site. Allow it in your browser's settings and try again, or ask a member of staff."
        : "Your phone couldn't find its location. Try again, or ask a member of staff."),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
    );
  });
}
